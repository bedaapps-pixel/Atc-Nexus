"""What Nexus does by itself at its hour: reports and alerts (`models.Regular`). It runs in the container of the
assistant, needs no key and costs nothing; and it asks each time whether the person may still have it.

What came of it last: `making`, it is being done; `sent`; `quiet`, nothing new to tell; `no_plan`; `not_allowed`;
`failed`.
"""

from __future__ import annotations

import hashlib
import logging
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import replace
from datetime import datetime, time, timedelta
from decimal import Decimal
from typing import Any

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from planning.models import Site, User
from planning.steps import standing
from planning.web import Stop
from team import faults, notices
from team.rights import may

from . import papers
from .ledger import Ledger
from .models import Regular
from .query import ROWS_MOST, SHOWN, Found, Query, Refused, bare, in_words
from .tables import TABLES
from .tools import Desk

log = logging.getLogger("nexus.ai")
MINE_MOST = 30  # of one person
SEEN_MOST = 5000
NAMED_MOST = 3
DONE_WITHIN = timedelta(minutes=15)  # whatever is still `making` after that was stopped in the middle
COMPARES = {"above": "above", "below": "below"}
GONE = "This is not there any more: it was removed in another window."
OTHER = "This was changed in another window. Look at it as it is now."


# ------------------------------------------------------------------ when


def next_after(days: Sequence[int], hour: time | None, now: datetime) -> datetime | None:
    if not days or hour is None:
        return None
    local = timezone.localtime(now)
    for ahead in range(8):
        day = local.date() + timedelta(days=ahead)
        at = timezone.make_aware(datetime.combine(day, hour))
        if day.weekday() in days and at > now:
            return at
    return None


def when_of(days: Any, hour: Any) -> tuple[list[int], time | None]:
    """No days: after every new plan. The words of a refusal are read by the person and by the provider."""
    if not isinstance(days, list) or not all(type(d) is int and 0 <= d <= 6 for d in days):
        raise ValueError("A day is a number from 0 for Monday to 6 for Sunday.")
    if not days:
        return [], None
    try:
        at = time.fromisoformat(hour) if isinstance(hour, str) and len(hour) == 5 else None
    except ValueError:
        at = None
    if at is None:
        raise ValueError("An hour is written as 07:00.")
    return sorted(set(days)), at


# ------------------------------------------------------------------ keeping them


def make(
    user: User, key: Any, kind: str, title: str, recipe: Mapping[str, Any], days: list[int], hour: Any,
    asked: bool = False,
) -> Regular:  # fmt: skip
    """A report under a name that the person has already takes the place of that one."""
    days, at = when_of(days, hour)
    with transaction.atomic():
        User.objects.select_for_update(no_key=True).get(pk=user.pk)
        if there := Regular.objects.filter(key=key, user=user).first():
            return there
        same = Regular.objects.select_for_update().filter(user=user, kind=kind, title=title)
        before = same.first() if kind == Regular.Kind.REPORT else None
        if before is None and Regular.objects.filter(user=user).count() >= MINE_MOST:
            raise Stop(409, "too_many", f"You have {MINE_MOST} of these, and more are not kept. Remove one first.")
        # An alert tells of what is there today only when it was not there before: today's rows are in the answer.
        site = Site.objects.select_related("active").get(pk=1)
        of = Regular(
            key=key, user=user, kind=kind, title=title, recipe=recipe, days=days, hour=at,
            asked=asked, next_at=next_after(days, at, timezone.now()), revision=site.revision,
        )  # fmt: skip
        if before:
            of.pk, of.version, of.last_at, of.last = before.pk, before.version + 1, before.last_at, before.last
        if kind == Regular.Kind.ALERT and site.active:
            of.seen = [x for x, _ in fitting(Desk(user, site, Ledger()), recipe)][:SEEN_MOST]
        of.save()
        return of


def change(user: User, pk: int, version: int, **to: Any) -> None:
    """`on`, or `days` with `hour` and `asked`."""
    with transaction.atomic():
        of = _mine(user, pk, version)
        for name, value in to.items():
            setattr(of, name, value)
        if of.on:
            of.next_at = next_after(of.days, of.hour, timezone.now())
        if to.get("on"):  # what happened while it was off is not told now
            of.revision = Site.objects.values_list("revision", flat=True).get(pk=1)
        of.version += 1
        of.save()


def soon(user: User, pk: int, version: int) -> None:
    """Made at the next look of the assistant's container, whatever its days are; they go on as they were."""
    with transaction.atomic():
        of = _mine(user, pk, version)
        if of.kind != Regular.Kind.REPORT or not of.on:
            raise Stop(409, "off", "This is turned off. Turn it on first.")
        if _making(of):  # a second press while it is made: that one is on its way
            return
        if papers.many_today(user):
            raise Stop(409, "many", papers.MANY)
        of.next_at = timezone.now()
        of.save(update_fields=["next_at"])


def remove(user: User, pk: int, version: int) -> None:
    with transaction.atomic():
        _mine(user, pk, version).delete()


def _mine(user: User, pk: int, version: int) -> Regular:
    of = Regular.objects.select_for_update().filter(user=user, pk=pk).first()
    if of is None:
        raise Stop(404, "gone", GONE)
    if of.version != version:
        raise Stop(409, "changed", OTHER)
    return of


def _making(of: Regular) -> bool:
    now = timezone.now()
    waits = of.on and of.next_at is not None and of.next_at <= now
    return waits or (of.last == "making" and of.last_at is not None and of.last_at > now - DONE_WITHIN)


def said_of(of: Regular) -> dict[str, Any]:
    making = _making(of)
    out = {
        "id": of.pk, "kind": of.kind, "title": of.title, "days": of.days, "on": of.on, "version": of.version,
        "hour": of.hour and f"{of.hour:%H:%M}", "next": of.next_at if of.on else None, "lastAt": of.last_at,
        "last": of.last if of.last != "making" else "" if making else "failed", "asked": of.asked, "making": making,
    }  # fmt: skip
    if of.kind == Regular.Kind.REPORT:
        return out | {"files": of.recipe["files"], "what": ", ".join(x["title"] for x in of.recipe["parts"])}
    return out | {"files": [], "what": condition_in_words(of.recipe)}


# ------------------------------------------------------------------ an alert


def condition_in_words(recipe: Mapping[str, Any]) -> str:
    query = Query.of(recipe["query"])
    edge = f"{recipe['head']} {recipe['op']} {recipe['value']}" if recipe["column"] else ""
    shown = ", ".join(x for x in (edge, in_words(query)) if x) or f"any of the {TABLES[query.table].noun[1]}"
    return f"{TABLES[query.table].page}: {shown}"


def fitting(desk: Desk, recipe: Mapping[str, Any]) -> list[tuple[str, str]]:
    """The rows that the alert is about, each with what tells it from the others and what a person calls it."""
    query = Query.of(recipe["query"])
    table, grouped = TABLES[query.table], bool(query.by or query.measures)
    if not grouped:  # whatever columns are shown, those that tell the rows apart are read
        shown = query.show or tuple(f.id for f in table.fields[:SHOWN])
        query = replace(query, show=tuple(dict.fromkeys((*shown, *table.tells))))
    found = desk.ask(query)
    if len(found.rows) == ROWS_MOST < found.total:
        raise Refused(f"An alert looks at {ROWS_MOST:,} rows at most, and here are more. Filter the set.")
    tells = [i for i, c in enumerate(found.columns) if (not c.how if grouped else c.id in table.tells)]
    at = found.at(recipe["column"])
    if recipe["column"] and at is None:
        raise Refused("The alert asks for a column that is not there any more.")
    edge = Decimal(recipe["value"]) if recipe["column"] else None
    out = []
    same: Counter[tuple[str, ...]] = Counter()
    for row in found.rows:
        if at is not None:
            value = bare(row[at])
            if not isinstance(value, (int, float, Decimal)) or isinstance(value, bool):
                continue
            if not (value > edge if recipe["op"] == "above" else value < edge):
                continue
        names = tuple(papers.shown(row[i], found.columns[i].kind) for i in tells)
        same[names] += 1  # two lines of one delivery bear the same: one more of them is news
        of_plan = str(desk.site.revision) if table.compares else ""
        key = hashlib.sha256("\n".join((*names, str(same[names]), of_plan)).encode()).hexdigest()[:16]
        out.append((key, _label(found, row, tells)))
    return out


def _label(found: Found, row: Sequence[Any], tells: Sequence[int]) -> str:
    """By a name, and where none stands there by the first thing that tells it: a state, a month."""
    named = [i for i in tells if found.columns[i].field and found.columns[i].field.hides]
    return next((said for i in (*named, *tells) if (said := papers.shown(row[i], found.columns[i].kind))), "")


# ------------------------------------------------------------------ one round


def round_of() -> int:
    """Whatever is due now, one after the other. How many there were."""
    done = 0
    while (of := _take()) is not None:
        _do(of)
        done += 1
    return done


def _take() -> Regular | None:
    """Its next turn is written down before it is done: a stop in the middle leaves one out, and never sends two."""
    site, now = Site.objects.select_related("active").get(pk=1), timezone.now()
    ready = site.active is not None and standing(site.active) == "ready"
    due = Q(next_at__lte=now)
    if ready:
        due |= Q(next_at=None, asked=False) & ~Q(revision=site.revision)
    with transaction.atomic():
        waiting = Regular.objects.select_for_update(skip_locked=True, of=("self",)).filter(due, on=True)
        of = waiting.select_related("user").order_by("next_at", "pk").first()
        if of:
            of.next_at, of.revision, of.last_at = next_after(of.days, of.hour, now), site.revision, now
            of.last = "making"
            of.save(update_fields=["next_at", "revision", "last_at", "last"])
        return of


def _do(of: Regular) -> None:
    try:
        last = _done(of)
    except Refused as e:
        log.warning("regular %s could not be done: %s", of.pk, type(e).__name__)
        last = "failed"
    except Exception as e:
        log.error("regular %s could not be done: %s", of.pk, type(e).__name__)
        faults.caught(e, "assistant")
        last = "failed"
    Regular.objects.filter(pk=of.pk).update(last=last)


def _done(of: Regular) -> str:
    user = of.user
    if not user.is_active or not may(user, "assistant") or (of.kind == "report" and not may(user, "export")):
        return "not_allowed"
    site = Site.objects.select_related("active").get(pk=1)
    if site.active is None or standing(site.active) != "ready":
        return "no_plan"
    if of.kind == Regular.Kind.REPORT:
        paper = papers.make(site, user, papers.of_now(of.recipe, site.active.cutoff))
        notices.from_nexus(
            user, notices.PAPER, timezone.now(), title=of.title, paper=str(paper.key), files=of.recipe["files"],
            rows=paper.rows, cutoff=site.active.cutoff.isoformat(),
        )  # fmt: skip
        return "sent"
    rows = fitting(Desk(user, site, Ledger()), papers.of_now(of.recipe, site.active.cutoff))
    before = {*of.seen}
    new = [(key, label) for key, label in rows if key not in before]
    Regular.objects.filter(pk=of.pk).update(seen=[key for key, _ in rows][:SEEN_MOST])
    if not new:
        return "quiet"
    notices.from_nexus(
        user, notices.ALERT, timezone.now(), title=of.title, new=len(new), all=len(rows),
        names=[label for _, label in new if label][:NAMED_MOST], cutoff=site.active.cutoff.isoformat(),
        table=of.recipe["query"]["table"],
    )  # fmt: skip
    return "sent"
