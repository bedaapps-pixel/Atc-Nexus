"""The dashboard a person makes (T132): rows of cards that share the whole width, and slicers over all of them. It is
theirs alone until they show it to somebody, who only looks.

What is kept says what a card asks, never what the answer was: the figures are worked out when somebody looks, of the
plan in use then and with the rights of whoever looks. So showing a dashboard shows nobody more than they may see.

The page sends the whole dashboard with the version it had read. Ask AI changes one thing at a time (`add`,
`take_off`, `change`, `move`, `slicer`), and Undo of both is the page sending what stood before: of its own changes it
knows that, and before those of Ask AI it is kept here (`past`).
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from contextlib import contextmanager
from copy import deepcopy
from typing import Any

from django.db import transaction
from django.http import HttpRequest
from django.utils import timezone

from planning.kept import mine
from planning.models import User
from planning.web import UNREADABLE, Stop, body, call, not_too_often, note, one_address, readable, whole

from . import notices
from .accounts import version_of
from .models import Dashboard, DashboardShown, Notice

WIDE = 12  # what the cards of a row share: a row is always full, so that no hole can be made
NARROWEST = 2
ROWS_MOST, BESIDE_MOST, CARDS_MOST = 12, 4, 24
LOW, HIGH = 120, 760  # of a row, in the page's own measure
TITLE_MOST = 90  # letters
OF_MOST = 40  # letters of the name of a ready card
SHOWN_MOST = 200  # people
PAST_MOST = 5  # changes of Ask AI that can be taken back

# How a card is drawn, and how high its row begins.
KINDS = {"figure": 136, "bars": 300, "stacked": 320, "line": 280, "area": 300, "lying": 320, "ring": 300, "table": 320,
         "list": 340, "flow": 620}  # fmt: skip
ALONE = ("list", "flow")  # they need the whole width
SLICERS = ("supplier", "group", "state", "month")

_ID = re.compile(r"[a-z0-9-]{1,40}")
_READY = re.compile(rf"[a-z][a-z_]{{0,{OF_MOST - 1}}}")

Card = dict[str, Any]
Row = dict[str, Any]


def asks(what: Any) -> bool:
    """Whether what a card asks in a description of its own can be asked."""
    from ai.cards import fits  # it works the cards out and reads their kinds here

    return fits(what)


# ------------------------------------------------------------------ reading


def _names_left() -> Callable[[Any], Any]:
    """An excluded material is nowhere (R042), also where a card of before asks for it or is called after it. The list
    is read once, for everything that is said with it."""
    from ai.unnamed import Unnamed  # what Ask AI said before is read the same way

    return Unnamed().of


def _without_excluded(value: Any) -> Any:
    return _names_left()(value)


def _cards_of(rows: Iterable[Row]) -> list[Card]:
    return [c for r in rows for c in r["cards"]]


def _as_kept(rows: list[Row], known: list[Card], left: Callable[[Any], Any]) -> list[Row]:
    """The page sends back what it was given: a card whose words were changed on the way out (`_without_excluded`) gets
    its own again, for the day on which the material counts again. A card may have asked several things in its time."""

    def own_words(card: Card) -> Card:
        each = [c for c in known if c["id"] == card["id"]]
        own = {k: next((c[k] for c in each if card[k] == left(c[k])), card[k]) for k in ("of", "title")}
        return card | own

    return [r | {"cards": [own_words(c) for c in r["cards"]]} for r in rows]


def _aside(rows: list[Row], known: list[Card], left: Callable[[Any], Any]) -> list[Card]:
    """Of the cards that go, those that the page could not bring back by itself: their words are covered on it, or this
    version cannot ask them any more. The newest first."""
    stay, out = [(c["id"], c["of"], c["title"]) for c in _cards_of(rows)], []
    for c in known:
        if (said := (c["id"], c["of"], c["title"])) in stay:
            continue
        stay.append(said)
        if left([c["of"], c["title"]]) != [c["of"], c["title"]] or not (isinstance(c["of"], str) or asks(c["of"])):
            out.append(c)
    return out[:CARDS_MOST]


def _nothing() -> dict[str, Any]:
    return {"rows": [], "slicers": [], "version": 0}


def of(user: User) -> dict[str, Any]:
    """`version` 0: nothing was kept yet."""
    return Dashboard.objects.filter(user=user).values("rows", "slicers", "version").first() or _nothing()


def own(user: User) -> dict[str, Any]:
    """The dashboard of whoever asks, whom they show it to, and the dashboards that are shown to them."""
    to = DashboardShown.objects.filter(dashboard=user.pk, to__is_active=True)
    shows = User.objects.filter(is_active=True, pk__in=DashboardShown.objects.filter(to=user).values("dashboard"))
    others = [{"id": u.pk, "fullName": u.shown} for u in shows]
    past = _past(user)
    return _without_excluded(of(user) | {"past": [{k: x[k] for k in ("rows", "slicers")} for x in past]}) | {
        "shownTo": sorted(to.values_list("to", flat=True)),
        "others": sorted(others, key=lambda x: (x["fullName"].casefold(), x["id"])),
    }


def shown_by(owner: int, to: User) -> dict[str, Any]:
    """That of somebody who shows it to this person. Whether it is there at all is not said to anybody else."""
    there = DashboardShown.objects.filter(dashboard=owner, to=to, dashboard__user__is_active=True)
    found = there.select_related("dashboard__user").first()
    if found is None:
        raise Stop(404, "gone", "This dashboard is not shown to you, or not any more.")
    x = found.dashboard
    by = {"id": owner, "fullName": x.user.shown}
    return {"rows": _without_excluded(x.rows), "slicers": x.slicers, "version": x.version, "by": by}


# ------------------------------------------------------------------ what a dashboard may be


def _is_card(x: Any, known: Sequence[Any]) -> bool:
    return (
        isinstance(x, dict)
        and x.keys() == {"id", "of", "kind", "title", "span"}
        and isinstance(x["id"], str)
        and bool(_ID.fullmatch(x["id"]))
        and x["kind"] in [*KINDS]
        and isinstance(x["title"], str)
        and len(x["title"]) <= TITLE_MOST
        and readable(x["title"])
        and type(x["span"]) is int
        and NARROWEST <= x["span"] <= WIDE
        and (bool(_READY.fullmatch(x["of"])) if isinstance(x["of"], str) else x["of"] in known or asks(x["of"]))
    )


def _is_row(x: Any, known: Sequence[Any]) -> bool:
    return (
        isinstance(x, dict)
        and x.keys() == {"high", "cards"}
        and type(x["high"]) is int
        and LOW <= x["high"] <= HIGH
        and isinstance(x["cards"], list)
        and 0 < len(x["cards"]) <= BESIDE_MOST
        and all(_is_card(c, known) for c in x["cards"])
        and sum(c["span"] for c in x["cards"]) == WIDE
        and (len(x["cards"]) == 1 or not any(c["kind"] in ALONE for c in x["cards"]))
    )


def are_slicers(x: Any) -> bool:
    return isinstance(x, list) and all(s in SLICERS for s in x if isinstance(s, str)) and _no_two(x)


def _no_two(x: list[Any]) -> bool:
    return all(isinstance(one, str) for one in x) and len(set(x)) == len(x)


def _held(rows: Any, slicers: Any, before: list[Card]) -> None:
    """A dashboard as it may be, or a refusal: whoever sends it, the page or Ask AI. `before`: what stands or stood
    there. A question that this version of Nexus cannot ask any more may stay and come back, or nothing else could be
    changed."""
    known = [c["of"] for c in before if not isinstance(c["of"], str)]
    sound = isinstance(rows, list) and all(_is_row(r, known) for r in rows) and are_slicers(slicers)
    cards = [c["id"] for r in rows for c in r["cards"]] if sound else []
    if not sound or not _no_two(cards):
        raise Stop(400, "bad_request", "This dashboard could not be read, so it was not saved.")
    if len(rows) > ROWS_MOST or len(cards) > CARDS_MOST:
        words = f"A dashboard holds {CARDS_MOST} cards in {ROWS_MOST} rows at most. Take one off first."
        raise Stop(400, "too_many", words)


# ------------------------------------------------------------------ writing


def _same(user: User, version: int) -> dict[str, Any]:
    now = of(user)
    if now["version"] != version:
        words = "Your dashboard was changed in another window, so nothing was saved. You see it as it is now."
        stop = Stop(409, "changed", words)
        stop.body["dashboard"] = own(user)
        raise stop
    return now


def _write(user: User, rows: list[Row], slicers: list[str], version: int, **more: Any) -> None:
    said = {"rows": rows, "slicers": slicers, "version": version + 1, "at": timezone.now()} | more
    Dashboard.objects.update_or_create(user=user, defaults=said)


def keep(user: User, rows: Any, slicers: Any, version: int) -> None:
    """All of it at once. `version`: the one the page had read, so no window writes over another."""
    left, known = _names_left(), _known(user)
    _held(rows, slicers, [*known, *left(known)])  # it sends them with their words covered
    with transaction.atomic():
        mine(user)
        _same(user, version)
        known = _known(user)
        rows = _as_kept(rows, known, left)
        _write(user, rows, slicers, version, past=[], aside=_aside(rows, known, left))


def _known(user: User) -> list[Card]:
    """The cards that stand there, and those that Undo can bring back, the newest first."""
    there = Dashboard.objects.filter(user=user).first()
    if there is None:
        return []
    before = [c for x in reversed(there.past) for c in _cards_of(x["rows"])]
    return [*_cards_of(there.rows), *before, *there.aside]


def _past(user: User) -> list[dict[str, Any]]:
    return Dashboard.objects.filter(user=user).values_list("past", flat=True).first() or []


def show_to(user: User, who: set[int], version: int) -> None:
    """Shown to these and to nobody else. Those who are new to it are told. It counts as a change, so that a window
    that has not heard of it cannot give or take back what it does not see."""
    with transaction.atomic():
        mine(user)
        now = _same(user, version)
        there = {x.to_id: x for x in DashboardShown.objects.filter(dashboard=user.pk).select_related("to")}
        # Whoever had their account closed stays as they are: they are in no list on the page.
        gone = [x.pk for pk, x in there.items() if pk not in who and x.to.is_active]
        new = [*User.objects.filter(is_active=True, pk__in=who - there.keys()).exclude(pk=user.pk)]
        if len(new) != len(who - there.keys()):
            raise Stop(400, "who", "One of these people cannot sign in any more. Look at the list again.")
        if not gone and not new:
            return
        if new:  # to take it back stays open
            not_too_often(user.username, "dashboard_shown")
        if new and not now["rows"]:
            raise Stop(400, "empty", "There is nothing on your dashboard yet to show.")
        _write(user, now["rows"], now["slicers"], version)
        board = Dashboard.objects.get(user=user)
        at = timezone.now()
        DashboardShown.objects.filter(pk__in=gone).delete()
        DashboardShown.objects.bulk_create(DashboardShown(dashboard=board, to=u, at=at) for u in new)
        # Who was shown it before and has not read that yet need not hear it twice.
        unread = Notice.objects.filter(to__in=new, kind=notices.SHOWN, detail__by=user.pk, seen_at=None)
        told = {*unread.values_list("to", flat=True)}
        notices.tell([u for u in new if u.pk not in told], user, notices.SHOWN, at)
        names = sorted((x.to.shown for x in board.shown.select_related("to")), key=str.casefold)
        note(user.username, "dashboard_shown", ref=user.pk, after=", ".join(names) or "nobody")


# ------------------------------------------------------------------ one change at a time, for Ask AI


@contextmanager
def _changing(user: User, step: str) -> Iterator[dict[str, Any]]:
    """The dashboard as it is now, to be changed in place and written at the end. `step`: changes with the same one are
    taken back together; without one each by itself."""
    with transaction.atomic():
        mine(user)
        now = of(user)
        before = deepcopy({"rows": now["rows"], "slicers": now["slicers"]})
        yield now
        rows = [r for r in now["rows"] if r["cards"]]
        _held(rows, now["slicers"], _cards_of(before["rows"]))
        past = _past(user)
        if {"rows": rows, "slicers": now["slicers"]} != before and not (step and past and past[-1]["step"] == step):
            past = [*past, before | {"step": step}][-PAST_MOST:]
        _write(user, rows, now["slicers"], now["version"], past=past)


def _where(rows: list[Row], pk: str) -> tuple[Row, int]:
    for row in rows:
        for i, card in enumerate(row["cards"]):
            if card["id"] == pk:
                return row, i
    raise Stop(404, "gone", "This card is not on your dashboard any more.")


def _shared(row: Row) -> None:
    """The whole width again for the cards of a row, each with the share it had."""
    cards, left = row["cards"], WIDE
    whole_of_them = sum(c["span"] for c in cards)
    for i, card in enumerate(cards):
        after = len(cards) - 1 - i
        # A half goes up, as on the page (`shared` in frontend/src/dashboard.ts): `round` would take the even one.
        share = left if not after else int(card["span"] / whole_of_them * WIDE + 0.5)
        card["span"] = max(NARROWEST, min(share, left - after * NARROWEST))
        left -= card["span"]


def add(user: User, asked: Any, kind: str, title: str, step: str = "") -> str:
    """A new card: beside others of its height where there is room, and under all of them otherwise. The name of the
    card comes back."""
    pk = uuid.uuid4().hex[:12]
    with _changing(user, step) as now:
        card = {"id": pk, "of": asked, "kind": kind, "title": title, "span": WIDE}
        low = kind == "figure"
        room = BESIDE_MOST if low else 2
        fits = (
            r
            for r in reversed(now["rows"])
            if len(r["cards"]) < room
            and all((c["kind"] == "figure") == low and c["kind"] not in ALONE for c in r["cards"])
        )
        row = next(fits, None) if kind not in ALONE else None
        if row:
            row["cards"].append(card)
            for c in row["cards"]:
                c["span"] = WIDE
            _shared(row)
        else:
            now["rows"].append({"high": KINDS.get(kind, LOW), "cards": [card]})
    return pk


def take_off(user: User, pk: str, step: str = "") -> None:
    with _changing(user, step) as now:
        row, i = _where(now["rows"], pk)
        del row["cards"][i]
        if row["cards"]:
            _shared(row)


def change(user: User, pk: str, said: Mapping[str, Any], step: str = "") -> None:
    """Another way to draw it, other words over it, or another question: its place stays."""
    with _changing(user, step) as now:
        row, i = _where(now["rows"], pk)
        row["cards"][i] |= {k: v for k, v in said.items() if k in ("of", "kind", "title")}


def move(user: User, pk: str, top: bool, step: str = "") -> None:
    """In a row of its own, over all others or under them."""
    with _changing(user, step) as now:
        row, i = _where(now["rows"], pk)
        card = row["cards"].pop(i) | {"span": WIDE}
        if row["cards"]:
            _shared(row)
        now["rows"].insert(0 if top else len(now["rows"]), {"high": row["high"], "cards": [card]})


def slicer(user: User, name: str, on: bool, step: str = "") -> None:
    with _changing(user, step) as now:
        now["slicers"] = [x for x in now["slicers"] if x != name] + ([name] if on else [])


def seen_by(user: User) -> int:
    """So many others look at it."""
    return DashboardShown.objects.filter(dashboard=user.pk, to__is_active=True).count()


# ------------------------------------------------------------------ the addresses


@call("GET", right="read")
def _read(request: HttpRequest) -> dict[str, Any]:
    return own(request.user)


@call("POST", right="read")
def _keep(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    keep(request.user, data.get("rows"), data.get("slicers"), version_of(data))
    return own(request.user)


@call("POST", right="read", act="dashboard_shown")
def show(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    version, who = version_of(data), data.get("who")
    if not isinstance(who, list) or len(who) > SHOWN_MOST or not all(type(x) is int for x in who):
        raise Stop(400, "bad_request", UNREADABLE)
    show_to(request.user, {whole(x, "who", 1, 2**31 - 1) for x in who}, version)
    return own(request.user)


@call("GET", right="read")
def of_another(request: HttpRequest, owner: int) -> dict[str, Any]:
    return shown_by(owner, request.user)


either = one_address(_read, _keep)
