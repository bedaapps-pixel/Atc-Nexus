"""How a report looks to one person (T152): its set-up read over the rows that Nexus has, on the page and in the file.

The set-up (`team/my_reports.py`) holds no figure. It says which columns stand there, under which heads and in which
order, which rows, what is worked out over the table, and what gets a colour or a bar. Everything of it is worked out
here from the very rows of the report (R048), by `query.py` as in an answer: no second way to count. A set-up is kept
for months, so what the plan in use does not have any more, such as the column of a month, is passed over and said.
In a report whose months stand side by side a column is kept by its month (`d@2026-12`) and not by its place.

Over a report that somebody built (`report_new.py`, whose question stands in `base`) a figure or a chart can count the
rows of another table (`table`).

    {"name", "line": words,  "heads": {column: words},  "order": [columns],  "hidden": {column: bool},
     "group": column or "-",  "sort": [{"id", "desc"}],  "only": [[column, op, [values]]],
     "figures": [{"id", "title", "how", "column", "where"}],
     "charts": [{"id", "title", "kind", "by", "split", "how", "column", "where", "most"}],
     "rules": [{"id", "tone", "cells": [columns], "where": [one]}],  "bars": [columns]}
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Callable, Iterable, Mapping, Sequence
from contextlib import suppress
from dataclasses import dataclass, field, replace
from datetime import date
from decimal import Decimal
from functools import cache, cached_property
from itertools import pairwise
from typing import Any

from django.http import HttpRequest

from engine.rules import next_month
from planning.excel import chosen
from planning.models import User
from planning.reports import FLAT, REPORTS, _ask, named, one_at_a_time, source_of
from planning.reports.frame import Col, Long, Report, Source
from planning.web import CHOSEN_MOST, LIST_MOST, UNREADABLE, Stop, body, call, several, with_steps
from team import my_reports
from team.my_reports import Look, is_own

from .cards import LABELS_MOST, one_look_at_a_time, said_of, with_months
from .looks import OF_WORD, rank
from .papers import shown
from .query import ROWS_MOST, SAYS, UNIT, Found, Query, Refused, Without, bare, in_order, in_words, run, test_of
from .report_new import (
    FILES,
    FILES_SAID,
    LONG_MOST,
    NOTHING,
    Built,
    asked_on,
    built,
    field_of,
    fitting,
    in_time,
    query_of,
)
from .tables import TABLES, Field, Row, Table
from .tools import SERIES_MOST, drawn
from .unnamed import Unnamed

FIGURES_MOST, CHARTS_MOST, RULES_MOST, BARS_MOST = 4, 4, 6, 4
UNITS_MOST = 3  # of one figure; quantities of different units are never put together
TONES = {"red": "Red", "amber": "Amber", "green": "Green"}
LONG = {name for name, table in TABLES.items() if table.many}
MONTH = "_month"  # behind the name of a column of days: the month of each
COUNTED = ("count", "different", "sum")  # nothing there is 0, and not: not known
# The columns that say the same in whichever table they stand.
SAME_IN_ALL = {"code", "name", "uom", "category", "sec", "ref", "product", "group", "supplier", "origin", "country",
               "po", "transfer"}  # fmt: skip
NO_NUMBERS = {"row"}  # a number that is a name: neither drawn nor put together
IN_UNITS = "These rows are in several units, so they do not stand in one chart. Filter by one unit."
TOO_MANY = f"More than {LABELS_MOST} names fit, too many for a chart. Filter the report, or ask for the largest ones."
MANY_PARTS = f"There are more than {SERIES_MOST} names to divide it by, too many for a chart. Filter the report."
GONE = "This period of the plan has no column for it."
CUT = (
    f"Only the first {ROWS_MOST:,} rows are on this page, so the others would be missing here. Have Ask AI show fewer."
)
TOO_LONG = f"More than {LONG_MOST:,} rows are left, too many to count at once. Filter the report."
THE_SEARCH = "the search"
NOBODYS = "This report is not there. Whoever had it built has it for themselves alone, or it was taken back."
SAYS_DAY = SAYS | {"above": "after", "at_least": "from", "below": "before", "at_most": "up to"}
_OF_MONTH = re.compile(r"([a-z])(\d+)")  # a column of a month, by its place in the period

Where = Sequence[Any]  # a column, how it is compared, and with what


# ------------------------------------------------------------------ the report as a table that can be asked


def _month_of(of: Callable[[Row], Any]) -> Callable[[Row], Any]:
    def month(x: Row) -> Any:
        day = of(x)
        return day.replace(day=1) if isinstance(day, date) else day

    return month


def table_of(r: Report, columns: Iterable[Col]) -> Table:
    """All the columns of the page, and the month of each that holds days."""
    fields: list[Field] = []
    for c in columns:
        f = field_of(r, c)
        fields.append(replace(f, counts="") if c.id in NO_NUMBERS else f)
    return Table(r.id, r.one, r.page, r.noun, r.rows or (lambda _: ()), _with_months(fields))


def _with_months(fields: Iterable[Field]) -> tuple[Field, ...]:
    return tuple(
        x
        for f in fields
        for x in (f, *([Field(f.id + MONTH, f.head, "month", _month_of(f.of))] if f.kind == "date" else []))
    )


@cache
def other_table(name: str) -> Table:
    """One that a figure or a chart asks in place of the report it stands over."""
    if name not in TABLES:
        raise Refused(f"There is no table “{name}”.")
    return replace(TABLES[name], fields=_with_months(TABLES[name].fields))


def called(table: str) -> str:
    """What stands under a chart that counts other rows than those of its report."""
    return next((r.name for r in REPORTS if r.id == table), TABLES[table].page if table in TABLES else "")


@dataclass(frozen=True, slots=True)
class Picked:
    """What is chosen over the table on the page, for what counts the rows of another one."""

    text: str = ""
    chosen: Mapping[str, Sequence[str]] = field(default_factory=dict)  # by the filter: one of these

    @classmethod
    def of(cls, r: Report, data: Mapping[str, Any]) -> Picked:
        text, given = data.get("q", ""), data.get("chosen", {})
        if not isinstance(text, str) or not isinstance(given, dict) or not given.keys() <= {f.id for f in r.filters}:
            raise Stop(400, "bad_request", UNREADABLE)
        if not all(isinstance(x, str) and len(x) <= CHOSEN_MOST for x in (text, *given.values())):
            raise Stop(400, "bad_request", UNREADABLE)
        return cls(text.strip(), {k: values for k, v in given.items() if (values := several(v))})


@dataclass(slots=True)
class Rule:
    id: str
    tone: str
    cells: tuple[str, ...]  # none: the whole row
    test: Callable[[Row], bool]
    says: str


class Seen:
    """One report as this person has it. With an empty set-up every part of it is the one that Nexus has."""

    def __init__(self, r: Report, source: Source, look: Look, unnamed: Unnamed | None = None):
        self.r, self.source = r, source
        self.first = {c.id: c for c in r.shown(source)}  # by the id, as Nexus has it
        self.picked = Picked()
        own = {c.id for c in r.columns}
        self.lasting = {c: _by_month(source, c) for c in self.first if c not in own}
        self.look = self._read(look, (unnamed or Unnamed()).of) if look else {}
        self.name, self.line = self.look.get("name") or r.name, self.look.get("line") or r.one

    def lasts(self, column: str) -> str:
        """The name under which a set-up keeps the column, so that it is the same one in another period."""
        return self.lasting.get(column, column)

    def _read(self, look: Look, unnamed: Callable[[Any], Any]) -> Look:
        """With the columns of the months as this period has them, and without the names of an excluded material
        (R042). A limit stays: a code can be a number as well."""
        there = {kept: c for c, kept in self.lasting.items()} | {c: c for c in self.first}

        def where(some: Iterable[Where], table: str = "") -> list[Where]:
            kinds = {f.id: f.kind for f in TABLES[table].fields} if table in TABLES else {}
            kinds = kinds or {c.id: c.kind for c in self.first.values()}
            return [[f, op, unnamed([*v]) if kinds.get(f) == "text" else v] for f, op, v in some]

        out = look | {k: unnamed(look[k]) for k in ("name", "line") if k in look}
        if "heads" in look:
            out["heads"] = {c: unnamed(head) for c, head in look["heads"].items()}
        if "order" in look:
            out["order"] = [there[c] for c in look["order"] if c in there]
        if "hidden" in look:
            out["hidden"] = {there[c]: x for c, x in look["hidden"].items() if c in there}
        if "only" in look:
            out["only"] = where(look["only"])
        if "base" in look:
            base = look["base"]
            out["base"] = base | {"where": where(base.get("where", ()), base["table"])}
        for key in ("figures", "charts", "rules"):
            if key in look:
                out[key] = [
                    x
                    | {"where": where(x["where"], x.get("table", ""))}
                    | ({"title": unnamed(x["title"])} if "title" in x else {})
                    for x in look[key]
                ]
        return out

    @cached_property
    def columns(self) -> list[Col]:
        """The first names the row and opens it, so it stays the first."""
        if not self.look:
            return [*self.first.values()]
        heads, hidden = self.look.get("heads", {}), self.look.get("hidden", {})
        ids = [*self.first]
        rest = in_turn([x for x in self.look.get("order", ids) if x != ids[0]], ids)
        return [
            replace(
                c,
                head=heads.get(c.id) or c.head,
                hidden=c.id != ids[0] and hidden.get(c.id, c.hidden),
                means=(f"“{c.head}” in Nexus. {c.means}".strip() if heads.get(c.id) else c.means),
            )
            for c in (self.first[x] for x in (*ids[:1], *rest))
        ]

    @cached_property
    def table(self) -> Table:
        return table_of(self.r, self.columns)

    def table_for(self, x: Mapping[str, Any]) -> Table:
        """Whose rows a figure or a chart counts: those of the report, or those of another table of Nexus."""
        return other_table(x["table"]) if x.get("table") else self.table

    def query(self, where: Iterable[Where] = (), table: Table | None = None, **more: Any) -> Query:
        table = table or self.table
        there = tuple((f, op, tuple(values)) for f, op, values in where)
        return asked_on(Query(table.id, there, **more), self.source.batch.cutoff, table)

    def words(self, where: Iterable[Where], table: Table | None = None) -> str:
        """Which rows they are. A day is said as a day, and that of the files by its name."""
        table, said = table or self.table, []
        for f, op, values in where:
            says, values = (SAYS_DAY, map(_said_day, values)) if in_time(table, f) else (SAYS, values)
            said.append(f"{table.by_id[f].head} {says[op]} {' or '.join(values)}".strip())
        return ", ".join(said)

    def has(self, where: Iterable[Where], *columns: str, table: Table | None = None) -> bool:
        return {*columns, *(f for f, _, _ in where)} - {""} <= (table or self.table).by_id.keys()

    def test(self, where: Sequence[Where]) -> Callable[[Row], bool] | None:
        """Whether a row fits. None: this plan cannot be asked it, and a report opens all the same."""
        try:
            return test_of(self.query(where), self.table) if self.has(where) else None
        except Refused:
            return None

    def heads(self, columns: Iterable[str]) -> str:
        said = [f"“{self.table.by_id[c].head}”" for c in columns]
        return " and ".join([*([", ".join(said[:-1])] if said[1:] else []), said[-1]])

    # ------------------------------------------------------------- the rows

    @cached_property
    def rows(self) -> list[Row]:
        """Those that the set-up leaves, in its order. Of a long report nothing is left out here: it comes in parts."""
        rows = [*self.r.rows(self.source)]
        if fits := self.only and self.test(self.only):
            rows = [x for x in rows if fits(x)]
        for s in reversed(self.sort):
            rows = in_order(rows, self.table.by_id[s["id"]].of, s["desc"])
        return rows

    @property
    def many(self) -> int:
        """How many those are, without putting them in order."""
        fits = self.only and self.test(self.only)
        return sum(1 for x in self.r.rows(self.source) if not fits or fits(x))

    @property
    def cut(self) -> int:
        """How many rows one has that was built with more than a page takes. 0: they are all there."""
        return n if isinstance(self.r, Built) and (n := len(self.rows)) > ROWS_MOST else 0

    @property
    def shown(self) -> Sequence[Row]:
        """Those that the page is given."""
        return self.rows[:ROWS_MOST] if self.cut else self.rows

    def counted(self, rows: Sequence[Row]) -> Sequence[Row] | None:
        """What the figures and charts over these rows count. Where the page has the first ones alone, all of the
        report, or nothing: of a choice among them nobody could say what of the others it would leave."""
        if not self.cut:
            return rows
        chosen = self.picked.text or self.picked.chosen or len(rows) < ROWS_MOST
        return None if chosen else self.rows

    @cached_property
    def asks(self) -> str:
        """Which rows of its table one that was built holds, in words: whoever sees it has to know what is not there."""
        if not isinstance(self.r, Built):
            return ""
        query = query_of(self.look["base"])
        first = in_words(replace(query, where=()))
        return ", ".join(x for x in (self.words(query.where, TABLES[query.table]), first) if x)

    @property
    def only(self) -> list[Where]:
        where = self.look.get("only", [])
        return where if where and self.test(where) else []

    @property
    def sort(self) -> list[dict[str, Any]]:
        return [s for s in self.look.get("sort", ()) if s["id"] in self.first]

    @property
    def group(self) -> str:
        """The column under whose words the rows stand, `FLAT`, or nothing: as Nexus has it."""
        by = self.look.get("group", "")
        return by if by == FLAT or by in [g.id for g in self.r.groups] else ""

    def chosen(self, data: Mapping[str, Any], user: User) -> list[Row]:
        """The rows on the screen (`excel.chosen`). In a window that has not heard that the report shows only some of
        them there are others: it is told how things stand."""
        self.picked = Picked.of(self.r, data)
        key = self.r.key
        rows = chosen(data, {key(x): x for x in self.r.rows(self.source)})
        there = {key(x) for x in self.rows} if self.only else None
        if there is not None and any(key(x) not in there for x in rows):
            raise my_reports.meanwhile(user)
        return rows

    # ------------------------------------------------------------- colours and bars

    @cached_property
    def rules(self) -> list[Rule]:
        out = []
        for x in self.look.get("rules", ()):
            cells = tuple(c for c in x["cells"] if c in self.first)
            test = self.test(x["where"])
            if test is None or (x["cells"] and not cells):
                continue
            says = f"{TONES[x['tone']]} {self.heads(cells) if cells else 'row'}: {self.words(x['where'])}"
            out.append(Rule(x["id"], x["tone"], cells, test, says))
        return out

    def tones(self, x: Row) -> dict[str, str]:
        """By the column its colour, and that of the whole row under an empty name. Of two rules the first counts."""
        out: dict[str, str] = {}
        for rule in self.rules:
            if any(c not in out for c in rule.cells or ("",)) and rule.test(x):
                for c in rule.cells or ("",):
                    out.setdefault(c, rule.tone)
        return out

    @cached_property
    def bars(self) -> dict[str, dict[str, float]]:
        """By the column and the unit the largest there is in the report: a full bar. What is counted has no unit."""
        out: dict[str, dict[str, float]] = {}
        for name in self.look.get("bars", ()):
            f = self.table.by_id.get(name)
            if f is None or f.kind != "number" or self.r.long:
                continue
            most = out[name] = {}
            for x in self.rows:
                value = f.of(x)
                if isinstance(value, (int, float, Decimal)) and value > most.get(unit := self.unit(f, x), 0):
                    most[unit] = float(value)
        return out

    def unit(self, f: Field, x: Row) -> str:
        unit = self.table.by_id.get(UNIT)
        return str(unit.of(x)) if unit and f.adds else ""

    # ------------------------------------------------------------- over the table

    @property
    def tops(self) -> bool:
        return bool(self.look.get("figures") or self.look.get("charts"))

    def figures(self, rows: Sequence[Row] | None) -> list[dict[str, Any]]:
        return [self.item("figures", x, rows) for x in self.look.get("figures", ())]

    def charts(self, rows: Sequence[Row] | None) -> list[dict[str, Any]]:
        return [self.item("charts", x, rows) for x in self.look.get("charts", ())]

    def head(self, key: str, x: Mapping[str, Any]) -> dict[str, Any]:
        """What is said of a figure or a chart before it is worked out. `from`: whose rows it counts instead of those
        of the report, and `apart`: what is chosen on the page and says nothing of those."""
        out = {"id": x["id"], "title": x["title"], "about": ""} | ({"kind": x["kind"]} if key == "charts" else {})
        if x.get("table"):
            out |= {"table": x["table"], "from": called(x["table"])}
        try:
            table = self.table_for(x)
        except Refused:
            return out
        if self.has(x["where"], table=table):
            out["about"] = self.words(x["where"], table)
        if x.get("table") and (apart := self._there(table)[1]):
            out["apart"] = apart
        return out

    def item(self, key: str, x: Mapping[str, Any], rows: Sequence[Row] | None) -> dict[str, Any]:
        """One that cannot be worked out says why, and leaves the others as they are. `rows`: those of the report that
        are left; None: too many of them."""
        about = self.head(key, x)
        try:
            table = self.table_for(x)
            if not self.has(x["where"], x["column"], x.get("by", ""), x.get("split", ""), table=table):
                raise Refused(GONE)
            if x.get("table"):
                test = self._there(table)[0]
                rows = [row for row in self._others(x, table) if test(row)]
            if rows is None:
                raise Refused(TOO_LONG if self.r.long else CUT)
            return about | (self._figure if key == "figures" else self._chart)(x, rows, table)
        except Refused as e:
            return about | {"refused": str(e)}
        except Stop as e:  # another large list is being read just now
            return about | {"refused": e.body["message"], "waits": True}

    def _others(self, x: Mapping[str, Any], table: Table) -> Sequence[Row]:
        """The rows of another table, read once for all that asks it. Of a long one those alone that are counted."""
        query = self.query(x["where"] if table.many else (), table)
        return self.source.once(("table", query), lambda: fitting(query, self.source, table))

    def _there(self, table: Table) -> tuple[Callable[[Row], bool], list[str]]:
        """Which rows of another table the choices on the page leave: those of a column that says the same in both. And
        the names of the other choices: the state of an order and that of a material are two things."""
        tests, apart = [], []
        for name, values in self.picked.chosen.items():
            f, mine = table.by_id.get(name), self.table.by_id.get(name)
            same = isinstance(self.r, Built) and self.r.table == table.id
            if f is None or mine is None or f.kind != mine.kind or not (same or name in SAME_IN_ALL):
                apart.append(f"“{mine.head if mine else name}”")
                continue
            tests.append(_one_of(f, {*values}))
        if self.picked.text:
            apart.append(THE_SEARCH)
        return lambda x: all(test(x) for test in tests), apart

    def _figure(self, x: Mapping[str, Any], rows: Sequence[Row], table: Table) -> dict[str, Any]:
        found = run(self.query(x["where"], table, measures=((x["how"], x["column"]),)), self.source, rows, table)
        column = found.columns[-1]
        by_size = sorted(found.rows, key=lambda row: -abs(_float(row[-1])))
        values = [{"value": said_of(row[-1]), "unit": row[0] if len(row) > 1 else column.unit} for row in by_size]
        if not values:
            values = [{"value": 0 if x["how"] in COUNTED else None, "unit": ""}]
        without = sum(row[-1].rows for row in found.rows if isinstance(row[-1], Without))
        return {"kind": column.kind, "values": values[:UNITS_MOST], "more": len(values[UNITS_MOST:])} | (
            {"without": without} if without else {}
        )

    def _chart(self, x: Mapping[str, Any], rows: Sequence[Row], table: Table) -> dict[str, Any]:
        by, split, how = _along(table, x["by"]), _along(table, x["split"]), x["how"]
        measure = "count" if how == "count" else f"{how}_{x['column']}"
        query = self.query(x["where"], table, by=(by, *([split] if split else [])), measures=((how, x["column"]),))
        words = table.by_id[by].kind == "text"
        found = run(query, self.source, rows, table, len(rows) + 1)  # the largest are chosen among all
        many = len({row[0] for row in found.rows})
        unit = found.at(UNIT)  # a number of rows has none, also where each unit has a bar
        if unit is not None and found.columns[-1].quantity and len({row[unit] for row in found.rows}) > 1:
            raise Refused(IN_UNITS)
        if words:
            found = _by_size(found, x["most"])
        there = len({row[0] for row in found.rows})
        if there > LABELS_MOST:
            raise Refused(TOO_MANY)
        if not found.rows:
            return {"empty": True}
        if split and len({row[1] for row in found.rows}) > SERIES_MOST:
            raise Refused(MANY_PARTS)
        given = {"labels": by, "values": [measure], "split": split, "kind": x["kind"], "title": x["title"]}
        chart = drawn(found, given, LABELS_MOST)
        if chart["labelKind"] == "month" and how in COUNTED:
            chart = _every_month(chart)
        if there < many:
            chart["cut"] = many
        elif how in ("count", "sum") and "without" not in chart:
            chart["parts" if split else "whole"] = True
        return {"chart": {k: v for k, v in chart.items() if k not in ("title", "about")}}


def _one_of(f: Field, values: set[str]) -> Callable[[Row], bool]:
    """As the page has it: a word as it stands, and a month by its first day."""
    return lambda x: (v.isoformat() if isinstance(v := f.of(x), date) else v or NOTHING) in values


def _along(table: Table, name: str) -> str:
    """Along a column of days stand its months: a chart of single days is a row of ones."""
    return name + MONTH if name and table.by_id[name].kind == "date" else name


def _by_month(source: Source, column: str) -> str:
    """“d0” is the demand of the first month that is shown, and that is another one in the next plan. The place behind
    the last month is that of what has no day."""
    if not (m := _OF_MONTH.fullmatch(column)):
        return column
    at = int(m[2])
    return f"{m[1]}@{source.firsts[at]:%Y-%m}" if at < len(source.firsts) else f"{m[1]}@later"


def in_turn(order: Iterable[str], every: Sequence[str]) -> list[str]:
    """These columns as they were put, and one that came later behind the one that it follows in the report."""
    out = [x for x in order if x in every]
    for after, x in pairwise(every):
        if x not in out:
            out.insert(out.index(after) + 1 if after in out else 0, x)
    return out


def _by_size(found: Found, most: int) -> Found:
    """Names stand from the largest to the smallest, and states in the order that they have everywhere. `most`: only so
    many of the largest, whatever they are."""
    whole, known = Counter[Any](), set()  # known: at least one part of it is a number
    for row in found.rows:
        whole[row[0]] += _float(row[-1])
        if isinstance(bare(row[-1]), (int, float, Decimal)):
            known.add(row[0])
    names = in_order(whole, lambda name: whole[name], True)
    names = [*(x for x in names if x in known), *(x for x in names if x not in known)][: most or None]
    if all(name in OF_WORD for name in whole):
        names.sort(key=rank)
    place = {name: i for i, name in enumerate(names)}
    rows = sorted((row for row in found.rows if row[0] in place), key=lambda row: place[row[0]])
    return replace(found, rows=rows)


def _said_day(value: str) -> str:
    if value == FILES:
        return FILES_SAID
    whole = len(value) == 7
    if not whole and len(value) != 10:
        return value
    try:
        return shown(date.fromisoformat(f"{value}-01" if whole else value), "month" if whole else "date")
    except ValueError:
        return value


def _float(value: Any) -> float:
    value = bare(value)
    return float(value) if isinstance(value, (int, float, Decimal)) else 0.0


def _every_month(chart: dict[str, Any]) -> dict[str, Any]:
    """A month between two others in which nothing is stands there as 0: without it time would seem to jump."""
    labels = chart["labels"]
    days = sorted(date.fromisoformat(x) for x in labels if isinstance(x, str) and x[:4].isdigit())
    if len(days) < 2:
        return chart
    every, at = [], days[0]
    while at <= days[-1]:
        every.append(at.isoformat())
        at = next_month(at)
    out = with_months(chart, every, labels[: labels.index(every[0])])
    return out if len(out["labels"]) <= LABELS_MOST else chart


# ------------------------------------------------------------------ what the page and the file ask


def seen(name: str, source: Source, user: User) -> Seen:
    """The report of this id as this person has it."""
    if not is_own(name):
        named(name)  # whatever an address holds never comes to the database
    return as_set_up(name, source, my_reports.look_of(user, name))


def as_set_up(name: str, source: Source, look: Look, unnamed: Unnamed | None = None) -> Seen:
    """`look`: how they have it. A report that somebody else had built is not there for them."""
    if not is_own(name):
        return Seen(named(name), source, look, unnamed)
    if not look:
        raise Stop(404, "gone", NOBODYS)
    try:
        return Seen(built(name, look, unnamed), source, look, unnamed)
    except Refused as e:  # Nexus was changed since then
        raise Stop(409, "not_there", str(e)) from None


def for_page(of: Seen) -> dict[str, Any]:
    """What the page needs beside the rows. `over`: the figures and charts of all of them; of those that a search or a
    filter leaves the page asks for them by an address of its own."""
    only, long = of.only, of.r.long is not None
    return {
        "name": of.r.name,
        "rules": [{"id": x.id, "tone": x.tone, "says": x.says} for x in of.rules],
        "bars": of.bars,
        "only": of.words(only) if only else "",
        "asks": of.asks,
        "sorted": sorted_in_words(of),
        "sort": of.sort,
        "over": {"figures": [], "charts": []} if long else _over(of, of.rows),
        "group": of.group,
        # Of a long report they are worked out after its table is there (`over`). Until then the page knows of them.
        **({"later": {k: [of.head(k, x) for x in of.look.get(k, ())] for k in OVER}} if long and of.tops else {}),
        # Of one that was built with more rows than a browser takes: how many there are.
        **({"first": of.cut} if of.cut else {}),
    }


def sorted_in_words(of: Seen) -> str:
    turns = {
        "text": ("from A to Z", "from Z to A"),
        "number": ("smallest first", "largest first"),
        "date": ("earliest first", "latest first"),
        "month": ("earliest first", "latest first"),
    }
    heads = of.table.by_id
    return ", then ".join(f"{heads[s['id']].head}, {turns[heads[s['id']].kind][s['desc']]}" for s in of.sort)


@call("POST", right="read", reads=True, most=LIST_MOST)
def over(request: HttpRequest, name: str) -> dict[str, Any]:
    """The figures and charts over the table, of the rows that its search and its filters leave: the page names them by
    their keys as for a file. Of a long report it says how it asks for them (`ask`)."""
    data = body(request)
    site = with_steps(data.get("revision", -1))
    of = seen(name, source_of(site, data), request.user)
    one_look_at_a_time(request.user)
    if of.r.long:
        given = data.get("ask")
        if not isinstance(given, dict):
            raise Stop(400, "bad_request", UNREADABLE)
        return _over(of, long_rows(of, of.r.long(of.source, _ask(of.r, given, of))))
    return _over(of, of.counted(of.chosen(data, request.user)))


OVER = ("figures", "charts")


def _over(of: Seen, rows: Sequence[Row] | None) -> dict[str, Any]:
    return {"figures": of.figures(rows), "charts": of.charts(rows)}


def long_rows(of: Seen, long: Long) -> list[Row] | None:
    """Those of a long report that are asked for. None: too many to be held at once, and nothing was read."""
    if not of.tops:
        return []
    if long.count > LONG_MOST:
        return None
    one_at_a_time()
    return long.part(0, LONG_MOST)  # with what comes for these rows, and not for every one of the plan


@call("GET", right="read")
def mine(request: HttpRequest) -> dict[str, Any]:
    """How this person changed their reports. With `months`: and how many rows those have in them that show only some.
    With `built`, which the list of all reports says: and those that were built. Without `months` it needs no plan, so
    it is there also while one is still being worked out. The rows are left out while something else is counted for this
    person: the page asks again for them, and has the rest at once."""
    if "months" not in request.GET:
        return my_reports.own(request.user)
    source = source_of(with_steps(request.GET.get("revision")), request.GET)
    now, unnamed = my_reports.of(request.user), Unnamed()
    looks = now.all
    # One that puts the rows of a long table together would hold the list up. What it has is there once it is opened.
    some = [r.id for r in REPORTS if not r.long and looks.get(r.id, {}).get("only")]
    if "built" in request.GET:
        some += [k for k, look in now.built.items() if not now.off(k) and look["base"]["table"] not in LONG]
    if some:
        try:
            one_look_at_a_time(request.user, waits=0)
        except Stop:
            return my_reports.own(request.user, now)
    rows = {}
    for name in some:
        with suppress(Stop):  # what it asks is not there in this plan: it says so when it is opened
            rows[name] = as_set_up(name, source, looks[name], unnamed).many
    return my_reports.own(request.user, now) | {"rows": rows}
