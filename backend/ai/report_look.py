"""How a report looks to one person (T152): its set-up read over the rows that Nexus has, on the page and in the file.

The set-up (`team/my_reports.py`) holds no figure. It says which columns stand there, under which heads and in which
order, which rows, what is worked out over the table, and what gets a colour or a bar. Everything of it is worked out
here from the very rows of the report (R048), by `query.py` as in an answer: no second way to count. A set-up is kept
for months, so what the plan in use does not have any more, such as the column of a month, is passed over and said.

    {"name", "line": words,  "heads": {column: words},  "order": [columns],  "hidden": {column: bool},
     "group": column or "-",  "sort": [{"id", "desc"}],  "only": [[column, op, [values]]],
     "figures": [{"id", "title", "how", "column", "where"}],
     "charts": [{"id", "title", "kind", "by", "split", "how", "column", "where", "most"}],
     "rules": [{"id", "tone", "cells": [columns], "where": [one]}],  "bars": [columns]}
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal
from functools import cached_property
from typing import Any

from django.http import HttpRequest

from planning.excel import UNKNOWN, chosen
from planning.models import User
from planning.reports import FLAT, REPORTS, named, source_of
from planning.reports.frame import Col, Report, Source
from planning.web import LIST_MOST, body, call, with_steps
from team import my_reports
from team.my_reports import Look

from .cards import LABELS_MOST
from .ledger import plain
from .looks import OF_WORD
from .query import UNIT, Query, Refused, Without, bare, in_order, in_words, run, test_of
from .tables import Field, Row, Table, as_field
from .tools import drawn
from .unnamed import Unnamed

FIGURES_MOST, CHARTS_MOST, RULES_MOST, BARS_MOST = 4, 4, 6, 4
UNITS_MOST = 3  # of one figure; quantities of different units are never put together
TONES = {"red": "Red", "amber": "Amber", "green": "Green"}
FILES = "files"  # in place of a day: that of the files, whichever plan is in use
FILES_SAID = "the day of the files"
MONTH = "_month"  # behind the name of a column of days: the month of each
COUNTED = ("count", "different", "sum")  # nothing there is 0, and not: not known
NO_NUMBERS = {"row"}  # a number that is a name: neither drawn nor put together
IN_UNITS = "These rows are in several units, so they do not stand in one chart. Filter by one unit."
TOO_MANY = f"More than {LABELS_MOST} names fit, too many for a chart. Filter the report, or ask for the largest ones."
GONE = "This period of the plan has no column for it."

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
        f = as_field(r.id, c)
        fields.append(replace(f, counts="") if c.id in NO_NUMBERS else f)
        if c.kind == "date":
            fields.append(Field(c.id + MONTH, c.head, "month", _month_of(c.of)))
    return Table(r.id, r.one, r.page, r.noun, r.rows or (lambda _: ()), tuple(fields))


@dataclass(slots=True)
class Rule:
    id: str
    tone: str
    cells: tuple[str, ...]  # none: the whole row
    test: Callable[[Row], bool]
    says: str


class Seen:
    """One report as this person has it. With an empty set-up every part of it is the one that Nexus has."""

    def __init__(self, r: Report, source: Source, look: Look):
        self.r, self.source = r, source
        self.look = Unnamed().of(look) if look else {}
        self.first = {c.id: c for c in r.shown(source)}  # by the id, as Nexus has it
        self.name, self.line = self.look.get("name") or r.name, self.look.get("line") or r.one

    @cached_property
    def columns(self) -> list[Col]:
        """The first names the row and opens it, so it stays the first."""
        if not self.look:
            return [*self.first.values()]
        heads, hidden = self.look.get("heads", {}), self.look.get("hidden", {})
        ids = [*self.first]
        order = {x: i for i, x in enumerate(self.look.get("order", ()))}
        # One that came later than the set-up stands behind the one that it follows in the report.
        places, last = {}, 0.0
        for i, x in enumerate(ids):
            last = float(order[x]) if x in order else last + (i + 1) / 10_000
            places[x] = last
        rest = sorted(ids[1:], key=places.__getitem__) if order else ids[1:]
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

    def query(self, where: Iterable[Where] = (), **more: Any) -> Query:
        there = tuple((f, op, tuple(self._day(v) for v in values)) for f, op, values in where)
        return Query(self.r.id, there, **more)

    def _day(self, value: str) -> str:
        return self.source.batch.cutoff.isoformat() if value == FILES else value

    def words(self, where: Iterable[Where]) -> str:
        """Which rows they are. A day is said as a day, and that of the files by its name."""
        return in_words(Query(self.r.id, tuple((f, op, tuple(map(_said_day, v))) for f, op, v in where)), self.table)

    def has(self, where: Iterable[Where], *columns: str) -> bool:
        return {*columns, *(f for f, _, _ in where)} - {""} <= self.table.by_id.keys()

    # ------------------------------------------------------------- the rows

    @cached_property
    def rows(self) -> list[Row]:
        """Those that the set-up leaves, in its order. Of a long report nothing is left out here: it comes in parts."""
        rows = [*self.r.rows(self.source)]
        if only := self.only:
            fits = test_of(self.query(only), self.table)
            rows = [x for x in rows if fits(x)]
        for s in reversed(self.sort):
            rows = in_order(rows, self.table.by_id[s["id"]].of, s["desc"])
        return rows

    @property
    def only(self) -> list[Where]:
        where = self.look.get("only", [])
        return where if self.has(where) else []

    @property
    def sort(self) -> list[dict[str, Any]]:
        return [s for s in self.look.get("sort", ()) if s["id"] in self.first]

    @property
    def group(self) -> str:
        """The column under whose words the rows stand, `FLAT`, or nothing: as Nexus has it."""
        by = self.look.get("group", "")
        return by if by == FLAT or by in [g.id for g in self.r.groups] else ""

    # ------------------------------------------------------------- colours and bars

    @cached_property
    def rules(self) -> list[Rule]:
        out = []
        for x in self.look.get("rules", ()):
            cells = tuple(c for c in x["cells"] if c in self.first)
            if not self.has(x["where"]) or (x["cells"] and not cells):
                continue
            what = f"{TONES[x['tone']]} " + (
                "row" if not cells else " and ".join(f"“{self.table.by_id[c].head}”" for c in cells)
            )
            says = f"{what}: {self.words(x['where'])}"
            out.append(Rule(x["id"], x["tone"], cells, test_of(self.query(x["where"]), self.table), says))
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

    def figures(self, rows: Sequence[Row]) -> list[dict[str, Any]]:
        return [self._each(x, rows, self._figure) for x in self.look.get("figures", ())]

    def charts(self, rows: Sequence[Row]) -> list[dict[str, Any]]:
        return [self._each(x, rows, self._chart) for x in self.look.get("charts", ())]

    def _each(self, x: dict[str, Any], rows: Sequence[Row], of: Callable[..., dict[str, Any]]) -> dict[str, Any]:
        """One that cannot be worked out says why, and leaves the others as they are."""
        about = {"id": x["id"], "title": x["title"], "about": self.words(x["where"]) if self.has(x["where"]) else ""}
        try:
            if not self.has(x["where"], x["column"], x.get("by", ""), x.get("split", "")):
                raise Refused(GONE)
            return about | of(x, rows)
        except Refused as e:
            return about | {"refused": str(e)}

    def _figure(self, x: Mapping[str, Any], rows: Sequence[Row]) -> dict[str, Any]:
        found = run(self.query(x["where"], measures=((x["how"], x["column"]),)), self.source, rows, self.table)
        column = found.columns[-1]
        by_size = sorted(found.rows, key=lambda row: -abs(_float(row[-1])))
        values = [{"value": _said(row[-1]), "unit": row[0] if len(row) > 1 else column.unit} for row in by_size]
        if not values:
            values = [{"value": 0 if x["how"] in COUNTED else None, "unit": ""}]
        without = sum(row[-1].rows for row in found.rows if isinstance(row[-1], Without))
        return {"kind": column.kind, "values": values[:UNITS_MOST], "more": len(values[UNITS_MOST:])} | (
            {"without": without} if without else {}
        )

    def by(self, name: str) -> str:
        """Along a column of days stand its months: a chart of single days is a row of ones."""
        return name + MONTH if name and self.table.by_id[name].kind == "date" else name

    def _chart(self, x: Mapping[str, Any], rows: Sequence[Row]) -> dict[str, Any]:
        by, split, how = self.by(x["by"]), self.by(x["split"]), x["how"]
        measure = "count" if how == "count" else f"{how}_{x['column']}"
        query = self.query(x["where"], by=(by, *([split] if split else [])), measures=((how, x["column"]),))
        words = self.table.by_id[by].kind == "text"
        found = run(query, self.source, rows, self.table)
        if words and not all(row[0] in OF_WORD for row in found.rows):  # states keep the order that they have
            whole = Counter[Any]()
            for row in found.rows:
                whole[row[0]] += _float(row[-1])
            known = {row[0]: bare(row[-1]) for row in found.rows}
            found = replace(
                found, rows=in_order(found.rows, lambda row: whole[row[0]] if split else known[row[0]], True)
            )
        many = len({row[0] for row in found.rows})
        unit = found.at(UNIT)
        if unit is not None and len({row[unit] for row in found.rows}) > 1:
            raise Refused(IN_UNITS)
        if x["most"] and many > x["most"] and words and not split:
            found = replace(found, rows=found.rows[: x["most"]])
        elif many > LABELS_MOST:
            raise Refused(TOO_MANY)
        if not found.rows:
            return {"empty": True}
        given = {"labels": by, "values": [measure], "split": split, "kind": x["kind"], "title": x["title"]}
        chart = drawn(found, given, LABELS_MOST)
        if chart["labelKind"] == "month" and how in COUNTED:
            chart = _every_month(chart)
        cut = len(found.rows) < many and not split
        if cut:
            chart["cut"] = many
        elif how in ("count", "sum") and "without" not in chart:
            chart["parts" if split else "whole"] = True
        return {"chart": {k: v for k, v in chart.items() if k not in ("title", "about")}}


def _said_day(value: str) -> str:
    if value == FILES:
        return FILES_SAID
    try:
        if len(value) == 7:
            return f"{date.fromisoformat(f'{value}-01'):%b %Y}"
        day = date.fromisoformat(value) if len(value) == 10 else None
    except ValueError:
        return value
    return f"{day.day} {day:%b %Y}" if day else value


def _float(value: Any) -> float:
    value = bare(value)
    return float(value) if isinstance(value, (int, float, Decimal)) else 0.0


def _said(value: Any) -> Any:
    """`null`: nothing is there. What is there and nobody knows is said, and is never 0."""
    value = bare(value)
    return {"unknown": True} if value is UNKNOWN else plain(value)


def _every_month(chart: dict[str, Any]) -> dict[str, Any]:
    """A month between two others in which nothing is stands there as 0: without it time would seem to jump."""
    there = {x: i for i, x in enumerate(chart["labels"])}
    days = sorted(date.fromisoformat(x) for x in there if isinstance(x, str) and x[:4].isdigit())
    if len(days) < 2 or len(there) != len(chart["labels"]):
        return chart
    every, at = [], days[0]
    while at <= days[-1]:
        every.append(at.isoformat())
        at = date(at.year + at.month // 12, at.month % 12 + 1, 1)
    first = chart["labels"].index(days[0].isoformat())
    before = [x for x in chart["labels"][:first]]
    after = [x for x in chart["labels"][first:] if x not in every]
    labels = [*before, *every, *after]
    if len(labels) > LABELS_MOST:
        return chart
    series = [x | {"values": [x["values"][there[m]] if m in there else 0 for m in labels]} for x in chart["series"]]
    return chart | {"labels": labels, "series": series}


# ------------------------------------------------------------------ what the page and the file ask


def seen(r: Report, source: Source, user: User) -> Seen:
    return Seen(r, source, my_reports.look_of(user, r.id))


def for_page(of: Seen) -> dict[str, Any]:
    """What the page needs beside the rows: what stands over them comes by an address of its own (`over`)."""
    only, look = of.only, of.look
    return {
        "name": of.r.name,
        "figures": [{k: x[k] for k in ("id", "title")} for x in look.get("figures", ())],
        "charts": [{k: x[k] for k in ("id", "title", "kind")} for x in look.get("charts", ())],
        "rules": [{"id": x.id, "tone": x.tone, "says": x.says} for x in of.rules],
        "bars": of.bars,
        "only": of.words(only) if only else "",
        "sorted": sorted_in_words(of),
        "group": of.group,
        "heads": {x: of.first[x].head for x in look.get("heads", {}) if x in of.first},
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
    their keys as for a file. Without `rows`: all of them."""
    r, data = named(name), body(request)
    site = with_steps(data.get("revision", -1))
    of = seen(r, source_of(site, data), request.user)
    if r.long or not (of.look.get("figures") or of.look.get("charts")):
        return {"figures": [], "charts": []}
    rows = of.rows if data.get("rows") is None else chosen(data, {r.key(x): x for x in of.rows})
    return {"figures": of.figures(rows), "charts": of.charts(rows)}


@call("GET", right="read")
def mine(request: HttpRequest) -> dict[str, Any]:
    """How this person changed their reports, and how many rows those have that show only some."""
    site = with_steps(request.GET.get("revision"))
    source, rows = source_of(site, request.GET), {}
    looks = my_reports.of(request.user)["looks"]
    for r in REPORTS:
        if not r.long and looks.get(r.id, {}).get("only"):
            rows[r.id] = len(Seen(r, source, looks[r.id]).rows)
    return my_reports.own(request.user) | {"rows": rows}
