"""From a question to its answer: the provider asks Nexus for what it needs, a few times, and then writes. What it wrote
is shown only when every figure and every name in it is one that Nexus gave (`ledger.faults`)."""

from __future__ import annotations

import logging
from collections.abc import Mapping
from decimal import Decimal
from typing import Any

from django.db import connection
from django.db.models import F
from django.utils import timezone

from planning.models import Batch, Idle, Material, Site
from planning.steps import standing
from planning.web import DEFAULT_MONTHS
from team import faults
from team.rights import may

from . import money
from .ledger import Ledger
from .models import Ask, Setting, Talk
from .names import hidden
from .prompt import SYSTEM
from .provider import Away, Provider
from .query import Query, in_words
from .tables import TABLES
from .tools import TOOLS, Desk, carried_out, doing

log = logging.getLogger("nexus.ai")

STEPS_MOST = 10  # times the provider is asked for one answer
WRITTEN_AGAIN = 2  # times it may write an answer again that could not be shown
TALK_MOST = 150_000  # letters of what was said before: then a conversation begins anew by itself

LAST = "This was the last thing you could look up. Answer now with what you have, and say what is missing."
AGAIN = "Nexus could not show this answer. {} Write the whole answer again, with the symbols, and nothing about this."
EMPTY = "There were no words in it."


class Ended(Exception):
    """No answer comes of it. `why` is told to the person in the words of the page."""

    def __init__(self, why: str):
        super().__init__(why)
        self.why = why


class Stopped(Exception):
    """The person stopped it."""


def answer(ask: Ask, provider: Provider) -> None:
    """Whatever happens, the question is closed afterwards, and what it cost is written down."""
    try:
        said, places, about, plan = _asked(ask, provider)
    except Stopped:
        return
    except Ended as e:
        _close(ask, Ask.State.FAILED, why=e.why)
    except Away as e:
        Setting.objects.filter(pk=1).update(trouble="" if e.why == "away" else e.why)
        _close(ask, Ask.State.FAILED, why=e.why)
    except Exception as e:
        log.error("a question could not be answered: %s", type(e).__name__)  # its words can hold the question
        faults.caught(e, "assistant")
        _close(ask, Ask.State.FAILED, why="fault")
    else:
        Setting.objects.filter(pk=1).exclude(trouble="").update(trouble="")
        _close(ask, Ask.State.DONE, answer={"text": said, "places": places, "about": about, "plan": plan})


def _close(ask: Ask, state: str, **more: Any) -> None:
    """One that was stopped meanwhile stays stopped."""
    there = Ask.objects.filter(pk=ask.pk, state=Ask.State.WORKING)
    there.update(state=state, done_at=timezone.now(), doing="", **more)


def _asked(ask: Ask, provider: Provider) -> tuple[str, dict[str, Any], list[dict[str, Any]], dict[str, Any]]:
    talk, user = ask.talk, ask.talk.user
    site = Site.objects.select_related("active").get(pk=1)
    if site.active is None:
        raise Ended("no_plan")
    if standing(site.active) != "ready":
        raise Ended("plan")
    # The figures of another plan are no figures of this one, so nothing of before is carried on.
    same = talk.revision == site.revision and sum(len(str(m)) for m in talk.said) < TALK_MOST
    ledger = Ledger(talk.ledger if same else None)
    desk = Desk(user, site, ledger)
    messages = [*(talk.said if same else []), {"role": "user", "content": _question(ask, desk, first=not same)}]
    # What was said is thrown away with a question that failed: the next one goes on from the last answer.
    said = _said(ask, provider, desk, messages)
    Talk.objects.filter(pk=talk.pk).update(said=messages, ledger=ledger.kept(), revision=site.revision)
    about = [_about(ledger, x) for x in ledger.used(said)]
    return (
        said,
        _told_whole(ledger.places(said), desk),
        about,
        {"revision": site.revision, "cutoff": site.active.cutoff.isoformat()},
    )


def _told_whole(places: dict[str, dict[str, Any]], desk: Desk) -> dict[str, dict[str, Any]]:
    """A material goes out as its symbol alone. The person reads its description too, and its link needs the unit."""
    codes = [x["label"] for x in places.values() if x.get("kind") == "material"]
    found: dict[str, list[tuple[str, str]]] = {}
    for table in (Material, Idle):
        for code, name, uom in table.objects.filter(batch=desk.batch, code__in=codes).values_list(
            "code", "name", "uom"
        ):
            found.setdefault(code, []).append((name, uom))
    out = {}
    for symbol, x in places.items():
        there = found.get(x["label"], []) if x.get("kind") == "material" else []
        more = {"name": there[0][0]} if there else {}
        if len({uom for _, uom in there}) == 1:  # of one that is counted in two units the person chooses
            more["uom"] = there[0][1]
        out[symbol] = more | x
    return out


def _said(ask: Ask, provider: Provider, desk: Desk, messages: list[dict[str, Any]]) -> str:
    """`messages` only ever grows: the provider refuses a conversation whose past was changed."""
    again, spent, broken = 0, Decimal(0), False
    for step in range(1, STEPS_MOST + 1):
        _still_open(ask, desk)
        if not connection.in_atomic_block:
            connection.close()  # it can take a minute, and the database has only so many places
        reply = provider.say(SYSTEM, TOOLS, messages)
        cost = money.cost(provider.model, reply.used)
        spent += cost
        money.add(desk.user, cost=cost)
        Ask.objects.filter(pk=ask.pk).update(cost=F("cost") + cost, steps=step, model=provider.model)
        if reply.stop == "schema_enforcement_failed" and not broken:
            broken = True  # nothing of it is kept, and the same question often goes well the second time
            continue
        if reply.stop not in ("tool_use", "end_turn"):
            raise Ended("declined" if reply.stop == "refusal" else "long" if reply.stop == "max_tokens" else "fault")
        messages.append({"role": "assistant", "content": reply.content})
        if reply.stop == "tool_use":
            last = step >= STEPS_MOST - 1 - WRITTEN_AGAIN or spent >= money.ONE_MOST
            messages.append({"role": "user", "content": _looked_up(ask, desk, reply.calls, last)})
            continue
        wrong = desk.ledger.faults(reply.text) if reply.text else [EMPTY]
        if not wrong:
            return reply.text
        again += 1
        if again > WRITTEN_AGAIN:
            raise Ended("unsure")
        messages.append({"role": "user", "content": AGAIN.format(" ".join(wrong))})
    raise Ended("steps")


def _still_open(ask: Ask, desk: Desk) -> None:
    """Asked again before every step: somebody can stop it, take the right away, or reach the limit meanwhile."""
    if not Ask.objects.filter(pk=ask.pk, state=Ask.State.WORKING).exists():
        raise Stopped
    desk.user.refresh_from_db()
    if not desk.user.is_active or not may(desk.user, "assistant"):
        raise Ended("not_allowed")
    most = Setting.now().month_most
    if most is not None and money.spent_in_month() >= most:
        raise Ended("month")
    if Site.objects.values_list("revision", flat=True).get(pk=1) != desk.site.revision:
        raise Ended("plan")


def _looked_up(ask: Ask, desk: Desk, calls: list[dict[str, Any]], last: bool) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for call in calls:
        Ask.objects.filter(pk=ask.pk).update(doing=doing(call["name"], call["input"]))
        said, refused = carried_out(desk, call["name"], call["input"])
        out.append({"type": "tool_result", "tool_use_id": call["id"], "content": said, "is_error": refused})
    return [*out, {"type": "text", "text": LAST}] if last else out


# ------------------------------------------------------------------ what stands around the question

PAGES = {"overview": "Overview", "orders": "MO Readiness", "materials": "Material Explorer", "plan": "Material Plan",
         "shortages": "Shortage Analysis", "procurement": "Procurement", "reports": "Reports", "tasks": "Tasks",
         "data": "Data", "settings": "Settings"}  # fmt: skip


def _question(ask: Ask, desk: Desk, *, first: bool) -> str:
    batch: Batch = desk.batch
    around = [f"Today is {desk.today:%A} {desk.today}. The files are of {batch.cutoff}."] if first else []
    if page := PAGES.get(ask.place.get("page", "")):
        around.append(f"The person is on the page {page}.")
    if thing := _thing(desk, ask.place):
        around.append(f"{thing} is open there: “this” means it.")
    return f"{' '.join(around)}\n\n{hidden(ask.question, batch, desk.ledger)}".strip()


def _thing(desk: Desk, place: Mapping[str, Any]) -> str:
    kind, key = place.get("kind"), str(place.get("id") or "")
    if not key:
        return ""
    if kind == "order":
        return desk.ledger.name("O", key)
    if kind == "material":
        code, _, uom = key.rpartition("|")
        return desk.ledger.name("M", code or key, uom=uom if code else "")
    if kind == "supplier":
        of, _, name = key.partition(":")
        letter = {"supplier": "S", "po": "P", "transfer": "T"}.get(of)
        return desk.ledger.name(letter, name) if letter and name else ""
    return ""


def _about(ledger: Ledger, symbol: str) -> dict[str, Any]:
    """Where the figures come from: the panel of an order, or a page with its rows in words and what a link needs."""
    if order := ledger.names.get(symbol):
        return {
            "table": "order",
            "page": PAGES["orders"],
            "shown": order["label"],
            "months": DEFAULT_MONTHS,
            "start": "",
        }
    kept = ledger.sets[symbol]
    query = Query.of({k: v for k, v in kept.items() if k != "revision"})
    table = TABLES[query.table]
    return {
        "table": table.id, "page": table.page, "shown": in_words(query), "months": query.months, "start": query.start,
    }  # fmt: skip
