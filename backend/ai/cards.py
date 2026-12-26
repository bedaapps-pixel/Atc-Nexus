"""The figures of a dashboard (T132, `team/dashboards.py`): what each card asks is worked out here when somebody looks,
of the plan in use and with their rights. Nothing of it needs the provider, so a dashboard works with Ask AI closed.

A card holds the name of one of `READY`, or a description of its own, as Ask AI laid it down: a question (`Query`) and
which of its columns are drawn. The months of the page stand in place of those of the question, and the slicers over
all cards leave rows out before anything is counted. A slicer that a card knows nothing of is named with it, so that
nobody takes its figure for a filtered one.
"""

from __future__ import annotations

from bisect import bisect
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date
from functools import cached_property
from operator import itemgetter
from time import monotonic, sleep
from typing import Any

from django.db import connection
from django.http import HttpRequest

from engine.months import View
from engine.rules import By, days_of, months_from
from planning.board import plans_ready
from planning.excel import UNKNOWN
from planning.lists_excel import NO_GROUP, STATE
from planning.models import User
from planning.periods import DEFAULT_MONTHS, firsts_of, range_of, view_of
from planning.reports import one_at_a_time
from planning.reports.frame import Source
from planning.web import UNREADABLE, Stop, body, call, readable, with_steps
from team.dashboards import CARDS_MOST, KINDS, SLICERS, are_slicers

from .ledger import Ledger, plain
from .query import (
    CHOICES_MOST,
    OPS,
    ROWS_MOST,
    SHOWN,
    Found,
    Query,
    Refused,
    Without,
    bare,
    in_words,
    rows_of,
    run,
    sound,
    table_of,
    test_of,
)
from .tables import NAMELESS, TABLES, Row, Table
from .tools import Desk, drawn

WHERE_MOST, COLUMNS_MOST, SAID_MOST = 12, 16, 200
PICKED_MOST = 200  # choices of one slicer
LABELS_MOST = 60  # of a chart on a card, which is wider than one in an answer: every product group of a plant
BRIEF = 4  # rows of a list that is only pictured
# What one look may cost, in looks at one column of one row: a full dashboard of ready cards over a plan of ten thousand
# orders takes a tenth of it. Whoever writes a description that asks for more, or shows it to others, is told so.
WORK_MOST = 12_000_000
READ, SENT = 12, 24  # what a row of a long report costs to read, and a value to send
LONG_MOST = 20_000  # rows of a long report that one card may put together
LOOKING = 113  # the lock of the database for the look of one person
WAITS_MOST, EVERY = 3.0, 0.1  # seconds for the look before it, and between two tries
_ASKED = {"query", "labels", "values", "split"}


@dataclass(frozen=True, slots=True)
class Ready:
    """A card that is there without anybody describing it."""

    query: Query
    labels: str = ""
    values: tuple[str, ...] = ()
    split: str = ""

    @property
    def given(self) -> dict[str, Any]:
        return {"labels": self.labels, "values": [*self.values], "split": self.split}


COUNT = (("count", ""),)
SHORT, READY_NOW = STATE["short"], STATE["ready"]
READY = {
    "ready": Ready(Query("readiness", (("state", "is", (READY_NOW,)),), measures=COUNT), values=("count",)),
    "short": Ready(Query("readiness", (("state", "is", (SHORT,)),), measures=COUNT), values=("count",)),
    "late_lines": Ready(
        Query("late", measures=(*COUNT, ("different", "supplier"))), values=("count", "different_supplier")
    ),
    "starts": Ready(Query("readiness", by=("month", "state"), measures=COUNT), "month", ("count",), "state"),
    "late": Ready(Query("late", by=("supplier",), measures=COUNT, sort="count", limit=8), "supplier", ("count",)),
    "groups": Ready(Query("readiness", by=("group",), measures=COUNT, sort="count"), "group", ("count",)),
    "waits": Ready(
        Query("waits", show=("ref", "state", "code", "name", "supplier", "start", "due"), sort="start", down=False)
    ),
    "buy": Ready(
        Query("buy", show=("code", "name", "qty", "uom", "target", "orders", "supplier"), sort="target", down=False)
    ),
}
# The page draws these itself, from what it has read of the plan anyway (`pages/MyDashboard.tsx`). True: they are made
# of orders, and hear which of them the slicers leave.
DRAWN_THERE = {"flow": True, "answers": True, "todo": False, "below": False, "critical": False}


# The ready card whose months can be gone into (A146). The other one, `below`, has its days from `planning.board`.
IN_TIME = "starts"


# ------------------------------------------------------------------ what a card may ask


def fits(asked: Any) -> bool:
    """Whether a description can be asked at all. It comes from a page, so nothing of it is taken as it stands."""
    try:
        query, given = _described(asked)
        columns = {c.id for c in sound(query)}
    except (Refused, KeyError, TypeError, ValueError):
        return False
    return {given["labels"], given["split"], *given["values"]} - {""} <= columns


def _described(asked: Any) -> tuple[Query, dict[str, Any]]:
    if not isinstance(asked, dict) or asked.keys() != _ASKED or not isinstance(asked["query"], dict):
        raise ValueError
    x, blank = asked["query"], Query("").kept()
    texts = (x["table"], x["sort"], x["start"], asked["labels"], asked["split"], *_texts(asked["values"], COLUMNS_MOST))
    where, measures = _list(x["where"], WHERE_MOST), _list(x["measures"], COLUMNS_MOST)
    for f, op, values in where:
        texts += (f, op, *_texts(values, CHOICES_MOST))
    for how, name in measures:
        texts += (how, name)
    texts += (*_texts(x["by"], 3), *_texts(x["show"], COLUMNS_MOST))
    sound_ = all(isinstance(t, str) and len(t) <= SAID_MOST and readable(t) for t in texts)
    numbers = type(x["limit"]) is int and 0 <= x["limit"] <= ROWS_MOST and type(x["months"]) is int
    if x.keys() != blank.keys() or not sound_ or not numbers or type(x["down"]) is not bool:
        raise ValueError
    if any(op not in OPS for _, op, _ in where):
        raise ValueError
    return Query.of(x), {k: asked[k] for k in ("labels", "values", "split")}


def _list(x: Any, most: int) -> list[Any]:
    if not isinstance(x, list) or len(x) > most:
        raise ValueError
    return x


def _texts(x: Any, most: int) -> list[str]:
    if not all(isinstance(t, str) for t in _list(x, most)):
        raise ValueError
    return x


# ------------------------------------------------------------------ the slicers

Test = Callable[[Row], bool]


def _month_of(day: Any) -> str:
    return f"{day:%Y-%m}" if isinstance(day, date) else "none"


def _of_orders(table: Table) -> bool:
    return "ref" in table.by_id and table.by_id["ref"].hides == "O"


def _sliced(table: Table, name: str) -> Callable[[Row], set[str]] | None:
    """What a row says to a slicer. None: these rows know nothing of it. An order says each supplier it waits for."""
    if table.id == "readiness" and name == "supplier":
        waits = table_of(Query("waits")).by_id["supplier"]
        return lambda x: {s for w in x["held"] if (s := waits.of({**x, "wait": w}))}
    if name == "month":
        start = table.by_id.get("start") if _of_orders(table) else None
        return start and (lambda x: {_month_of(start.of(x))})
    if name == "state" and table.id not in ("readiness", "waits"):
        return None  # there it is the state of a material, or of one line
    f = table.by_id.get(name)
    return f and (lambda x: {v} if isinstance(v := f.of(x), str) else set())


def _only(table: Table, picked: Mapping[str, Sequence[str]]) -> tuple[Test | None, list[str]]:
    """The test of all slicers that these rows know, and the names of the others."""
    tests, missed = [], []
    for name, values in picked.items():
        of = _sliced(table, name)
        if of is None:
            missed.append(name)
        else:
            tests.append((of, {*values}))
    return (lambda x: all(of(x) & wanted for of, wanted in tests)) if tests else None, missed


# ------------------------------------------------------------------ one card


class NotNow(Refused):
    """The same can be asked again in a moment."""


class Look:
    """One look at a dashboard: the rows of a table are worked out once for all its cards. `brief`: of a list only what
    a small picture of it shows. `materials`: so many months the rows count that are no orders; as on the first page
    they are three where one month was asked for (p17). `near`: the months of `IN_TIME` that are looked at from near, in
    the finer cut."""

    def __init__(
        self,
        desk: Desk,
        months: int,
        start: str,
        picked: Mapping[str, Sequence[str]],
        brief: bool,
        materials: int,
        near: View | None = None,
    ):
        self.desk, self.months, self.start, self.picked, self.brief = desk, months, start, picked, brief
        self.materials, self.near = materials, near
        self._left: dict[str, tuple[list[Row], list[str]]] = {}
        self._answers: dict[Query, tuple[Found, int]] = {}
        self._work = 0

    def of(self, query: Query) -> Query:
        """In the months of the page, whatever its own were."""
        months = self.months if _of_orders(table_of(query)) else self.materials
        return replace(query, months=months, start=self.start)

    def source(self, table: str) -> Source:
        return self.desk.source(self.of(Query(table)))

    def left(self, table: Table) -> tuple[list[Row], list[str]]:
        """The rows that the slicers leave, and the slicers that these rows know nothing of."""
        if table.id not in self._left:
            only, missed = _only(table, self.picked)
            rows = rows_of(table, self.source(table.id))
            self._left[table.id] = [x for x in rows if only is None or only(x)], missed
        return self._left[table.id]

    def choices(self, name: str) -> list[str]:
        """What a slicer can say in these months: the suppliers are those of whom something is late, too late or not
        ordered."""
        orders = self.source("readiness").orders
        if name == "supplier":
            waits = table_of(Query("waits"))
            found = {s for x in waits.rows(self.source("waits")) if isinstance(s := waits.by_id["supplier"].of(x), str)}
            found |= {x["supplier"] for x in self.source("meeting").actions if x["supplier"]}
            return sorted(found, key=lambda s: (s in NAMELESS, s.casefold()))
        if name == "group":
            return sorted({x["group"] or NO_GROUP for x in orders}, key=lambda g: (g == NO_GROUP, g.casefold()))
        if name == "state":
            here = {x["status"] for x in orders}
            return [said for s, said in STATE.items() if s in here]
        return sorted({_month_of(x["start"]) for x in orders}, key=lambda m: (m == "none", m))

    def spend(self, work: int) -> None:
        """What is worked out before it is asked for: the cards that no longer fit are refused, and the others stand."""
        if self._work + work > WORK_MOST:
            raise Refused("This dashboard asks for more than Nexus works out at once. Take a card off, or ask less.")
        self._work += work

    def ask(self, query: Query) -> tuple[Found, int]:
        """The answer, and how many rows there are without the filters of the card. The same is worked out once, also
        when Ask AI has it from the question before."""
        if query not in self._answers:
            table = table_of(query)
            known = None if self.picked else self.desk.answers.get(query)
            if known and table.many and known.fits <= LONG_MOST:
                self._answers[query] = known, table.many(self.desk.source(query))
                return self._answers[query]
            if table.many:
                rows, every = self._few(query, table)
            else:
                rows = self.left(table)[0]
                every = len(rows)
            self.spend(len(rows) * _work_of(query))
            self._answers[query] = run(query, self.desk.source(query), rows), every
        return self._answers[query]

    def _few(self, query: Query, table: Table) -> tuple[list[Row], int]:
        """Of a long report the rows that are asked for: all of them are read one after the other, never kept, and by
        one person at a time."""
        source = self.desk.source(query)
        there, only = table.many(source), _only(table, self.picked)[0]
        too_many = Refused(f"More than {LONG_MOST:,} {table.noun[1]} fit. Ask this card for fewer.")
        if there > LONG_MOST and not only and not query.where:
            raise too_many  # without reading one of them
        self.spend(there * (READ + _work_of(query)))
        self._turn()
        fits, few, every = test_of(query), [], 0
        for x in table.rows(source):
            if only and not only(x):
                continue
            every += 1
            if fits(x):
                few.append(x)
                if len(few) > LONG_MOST:
                    raise too_many
        return few, every

    def _turn(self) -> None:
        """The database gives it once for the whole answer."""
        try:
            one_at_a_time()
        except Stop as e:
            raise NotNow(e.body["message"]) from None

    def card(self, asked: Any, kind: str) -> dict[str, Any]:
        """What stands in it; or in plain words why nothing does. One card that cannot be worked out leaves the others
        as they are."""
        try:
            if isinstance(asked, str):
                if asked in DRAWN_THERE:
                    return {"orders": self.orders} if DRAWN_THERE[asked] else {"notBy": [*self.picked]}
                if asked not in READY:
                    raise Refused("This card is not in this version of Nexus.")
                query, given = READY[asked].query, READY[asked].given
            else:
                query, given = _described(asked)
            query = self.of(query)
            found, every = self.ask(query)
            if not {given["labels"], given["split"], *given["values"]} - {""} <= {c.id for c in found.columns}:
                raise ValueError
            said = {"notBy": _only(found.table, self.picked)[1], "table": query.table, "noun": [*found.table.noun]}
            if kind == "list":
                return said | self._list(found)
            if not found.rows:
                return said | {"empty": True}
            if kind == "figure":
                return said | self._figure(found, given["values"], every, asked == "ready")
            chart = self._chart(found, given, kind)
            if self.near and asked == IN_TIME:
                chart = self._from_near(chart, found, self.near)
            return said | {"chart": chart}
        except (Refused, KeyError, TypeError, ValueError) as e:
            why = str(e) if isinstance(e, Refused) else "Nexus cannot read what this card asks."
            return {"refused": why} | ({"again": True} if isinstance(e, NotNow) else {})

    @cached_property
    def orders(self) -> list[int] | None:
        """The `n` of those that the slicers leave. None: all of them."""
        return [x["n"] for x in self.left(table_of(Query("readiness")))[0]] if self.picked else None

    def _list(self, found: Found) -> dict[str, Any]:
        if not self.brief:
            self.spend(len(found.rows) * len(found.columns) * SENT)
        return {
            "columns": [
                {"id": c.id, "head": c.head, "kind": c.kind, "names": c.field.hides if c.field else "", "unit": c.unit}
                for c in found.columns
            ],
            "rows": [[said_of(v) for v in row] for row in (found.rows[:BRIEF] if self.brief else found.rows)],
            "total": found.total,
            "about": in_words(found.query),
        }

    def _figure(self, found: Found, values: Sequence[str], every: int, in_plans: bool) -> dict[str, Any]:
        """The first of its values is the large one, and the next stands beside it. `of`: how many rows there are
        without the filters of the card, so that 86 is read as 86 of 240.
        `in_plans`: with the same figure of each plan that is kept."""
        at = {c.id: i for i, c in enumerate(found.columns)}
        if not values or not set(values) <= at.keys() or found.query.by or len(found.rows) != 1:
            raise Refused("A figure is one number. Show this as a table or a chart.")
        row, first = found.rows[0], found.columns[at[values[0]]]
        said = lambda v: {"value": said_of(row[at[v]]), "kind": found.columns[at[v]].kind}  # noqa: E731
        out = {
            **said(values[0]),
            "unit": first.unit or next((row[i] for c, i in at.items() if c == "uom"), ""),
            "beside": [{"head": found.columns[at[v]].head, **said(v)} for v in values[1:]],
            "about": in_words(found.query),
        }
        if isinstance(whole := row[at[values[0]]], Without):
            out["without"] = whole.rows
        if first.how == "count" and found.query.where:
            out["of"] = every
        if in_plans and not self.start and not self.picked:
            plans = plans_ready(self.desk.site.active, self.months)
            out["trend"] = [{"cutoff": p["cutoff"], "value": sum(p["ready"].values())} for p in plans]
        return {"figure": out}

    def _chart(self, found: Found, given: Mapping[str, Any], kind: str) -> dict[str, Any]:
        """`parts`: its colours are parts of each label. `whole`: its labels are parts of one whole, so each row counts
        once and none is left out. `cut`: a limit left some out, and so many there are; 0: more than are drawn."""
        chart = drawn(found, {**given, "kind": kind, "title": ""}, LABELS_MOST)
        hows = {c.id: c.how for c in found.columns if c.id in given["values"]}
        cut = found.total > len(found.rows)
        out = chart if cut else self._every_month(chart, [*hows.values()], found)
        if cut:
            out["cut"] = 0 if given["split"] else found.total
        elif {*hows.values()} <= {"count", "sum"} and "without" not in chart:
            if given["split"]:
                out["parts"] = True
            elif len(hows) == 1:
                out["whole"] = True
        return out

    def _from_near(self, chart: dict[str, Any], found: Found, near: View) -> dict[str, Any]:
        """Its orders once more, by the half month, week or day of their Start (R040) in place of the month, and in the
        same states. The parts of a month add up to it, for they are the same rows. `ends`: the last day of each."""
        spans = [days for first in months_from(near.first, near.count) for days in days_of(first, near.by)]
        fields, rows = found.table.by_id, self.left(found.table)[0]
        self.spend(len(rows) * 2)
        many = Counter[tuple[int, Any]]()
        for x in rows:
            start = fields["start"].of(x)
            if isinstance(start, date) and spans[0][0] <= start <= spans[-1][1]:
                many[bisect(spans, start, key=itemgetter(0)) - 1, fields["state"].of(x)] += 1
        return chart | {
            "labels": [first.isoformat() for first, _ in spans],
            "ends": [last.isoformat() for _, last in spans],
            "labelKind": "date",
            "series": [x | {"values": [many[i, x["name"]] for i in range(len(spans))]} for x in chart["series"]],
        }

    def _every_month(self, chart: dict[str, Any], hows: Sequence[str], found: Found) -> dict[str, Any]:
        """A month in which nothing is stands there as 0, where things are counted or added up: a gap in time would
        read as if the next month followed. `where`: a card that asks for some days or months alone says nothing of the
        others, so there only what lies between is filled; where single ones were named, or left out, nothing is. So it
        is under a slicer that chose some months."""
        if chart["labelKind"] != "month" or not {*hows} <= {"count", "different", "sum"}:
            return chart
        if "month" in self.picked and "month" not in _only(found.table, self.picked)[1]:
            return chart
        some = {
            op for f, op, _ in found.query.where if op != "known" and found.table.by_id[f].kind in ("date", "month")
        }
        if some & {"is", "is_not", "not_known"}:
            return chart
        there = chart["labels"]
        cutoff = self.desk.site.active.cutoff
        every = [m.isoformat() for m in firsts_of(cutoff, *range_of(_period(found.query.months, self.start), cutoff))]
        if some:
            at = [i for i, m in enumerate(every) if m in there]
            every = every[at[0] : at[-1] + 1] if at else []
        return with_months(chart, every, [x for x in there if str(x).startswith("Before") and x not in every])


def with_months(chart: dict[str, Any], every: Sequence[str], before: Sequence[str]) -> dict[str, Any]:
    """These months along the axis, 0 where nothing is. What is no month of them stays `before` them, or else behind."""
    there = {x: i for i, x in enumerate(chart["labels"])}
    if len(there) != len(chart["labels"]):  # one stands twice
        return chart
    labels = [*before, *every, *(x for x in there if x not in every and x not in before)]
    series = [x | {"values": [x["values"][there[m]] if m in there else 0 for m in labels]} for x in chart["series"]]
    return chart | {"labels": labels, "series": series}


def _work_of(query: Query) -> int:
    """How often a row is looked at for it."""
    asked = sum(len(values) if op == "contains" else 1 for _, op, values in query.where)
    return 1 + asked + len(query.by) + len(query.measures or query.show or range(SHOWN))


def said_of(value: Any) -> Any:
    """`null`: nothing is there. What is there and nobody knows is said, and is never 0."""
    value = bare(value)
    return {"unknown": True} if value is UNKNOWN else plain(value)


# ------------------------------------------------------------------ the address


@call("POST", right="read", reads=True)
def look(request: HttpRequest) -> dict[str, Any]:
    """The cards of a dashboard, in the order in which they are sent, each with what stands in it. `over`: the slicers
    whose choices are asked for; they are the same whatever is chosen. `near`: some of the months in a finer cut."""
    data = body(request)
    site = with_steps(request.GET.get("revision"))
    cards, picked, start = data.get("cards"), data.get("slicers", {}), data.get("from") or ""
    over, brief = data.get("over", []), data.get("brief", False)
    if (
        not isinstance(cards, list)
        or len(cards) > CARDS_MOST
        or not all(isinstance(x, dict) and x.keys() == {"of", "kind"} and x["kind"] in [*KINDS] for x in cards)
        or not all(isinstance(x["of"], (str, dict)) for x in cards)
        or not isinstance(picked, dict)
        or not all(k in SLICERS and _are_picked(v) for k, v in picked.items())
        or not isinstance(start, str)
        or not are_slicers(over)
        or type(brief) is not bool
    ):
        raise Stop(400, "bad_request", UNREADABLE)
    months, skip = range_of(_period(data.get("months", DEFAULT_MONTHS), start), site.active.cutoff)
    materials, _ = range_of(_period(data.get("materials", months), start), site.active.cutoff)
    desk = Desk(request.user, site, Ledger())
    near = _near(data["near"], site.active.cutoff, months, skip) if "near" in data else None
    this = Look(desk, months, start, {k: v for k, v in picked.items() if v}, brief, materials, near)
    one_look_at_a_time(request.user)
    # The long reports last: whoever reads one keeps everybody else from theirs until this answer is done.
    said = {
        i: this.card(cards[i]["of"], cards[i]["kind"]) for i in sorted(range(len(cards)), key=lambda i: _long(cards[i]))
    }
    return {
        "cards": [said[i] for i in range(len(cards))],
        "choices": {name: this.choices(name) for name in over},
    }


def _near(asked: Any, cutoff: date, months: int, skip: int) -> View:
    """Which of the months of the page, and how they are cut: `from`, `months` and `by`, as Material Explorer asks."""
    if not isinstance(asked, dict) or asked.keys() != {"from", "months", "by"} or not isinstance(asked["by"], str):
        raise Stop(400, "bad_request", UNREADABLE)
    view = view_of(asked, cutoff, days=True)
    if not view or view.by == By.MONTH or not skip <= view.skips(cutoff) <= skip + months - view.count:
        raise Stop(400, "bad_request", "“near” is some of the months that are asked for, in a finer cut.")
    return view


def _long(card: Mapping[str, Any]) -> bool:
    query = card["of"].get("query") if isinstance(card["of"], dict) else None
    table = TABLES.get(query.get("table")) if isinstance(query, dict) and isinstance(query.get("table"), str) else None
    return bool(table and table.many)


def one_look_at_a_time(user: User, waits: float = WAITS_MOST) -> None:
    """One look of a person at a time, for each takes a processor for a moment. One that the page has given up goes on
    here, so the next one waits for it, and not for long."""
    until = monotonic() + waits
    with connection.cursor() as c:
        while True:
            c.execute("select pg_try_advisory_xact_lock(%s, %s)", [LOOKING, user.pk])
            if c.fetchone()[0]:
                return
            if monotonic() > until:
                raise Stop(429, "wait", "Nexus is still working out what you asked before. Try again in a moment.")
            sleep(EVERY)


def _period(months: Any, start: str) -> dict[str, Any]:
    return {"months": months, "from": start or None}


def _are_picked(x: Any) -> bool:
    return (
        isinstance(x, list)
        and len(x) <= PICKED_MOST
        and all(isinstance(v, str) and len(v) <= SAID_MOST and readable(v) for v in x)
    )
