"""The reports of page 19 (T089, R048). A report has no figure of its own: its rows are those of its page, asked for
where the page asks, on the same plan and the same months. It only says which of them, in which columns, and how they
can be filtered and grouped. A further report is one more entry of `REPORTS`; the page and its Excel file follow."""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal
from functools import cached_property
from typing import Any, Literal

from django.http import HttpRequest, HttpResponse

from engine.model import Status
from engine.rules import months_from

from .buying import Do, actions, calls
from .excel import TWICE, UNCONFIRMED, UNKNOWN, Column, chosen, known, words_of
from .lists_excel import NO_GROUP, NO_SEC, ORIGIN, SOON, STATE, UNITS, UNKNOWN_IS, WHY, asked, target_of, written
from .models import Batch, Receipt
from .orders import order_rows
from .steps import answers
from .store import Line, lines, number, shortages
from .web import LIST_MOST, Stop, call, months_of, with_steps

type Row = Mapping[str, Any]


class Source:
    """The answers of the pages for one plan and one period, each asked for once and only when a report needs it."""

    def __init__(self, batch: Batch, months: int):
        self.batch, self.months = batch, months

    @cached_property
    def orders(self) -> list[dict[str, Any]]:
        """The rows of MO Readiness."""
        return order_rows(self.batch, self.months)

    @cached_property
    def _actions(self) -> list[dict[str, Any]]:
        """The rows of Procurement, each with what Material Explorer says of its material."""
        found = answers(self.batch, self.months)
        rows = actions(self.batch, self.months, found, calls(self.batch, found))
        of = {x.n: x for x in lines(self.batch.pk, self.months)}
        lots = Receipt.objects.filter(batch=self.batch, n__in={x["row"] for x in rows if x["row"]})
        says = dict(lots.values_list("n", "category"))
        return [x | {"line": of.get(x["n"]), "says": says.get(x["row"], "")} for x in rows]

    def under(self, action: Do) -> list[dict[str, Any]]:
        return [x for x in self._actions if x["action"] == action]

    @cached_property
    def asks(self) -> tuple[list[dict[str, str]], dict[int, list[int]]]:
        """Which product groups and SEC items ask for a material, as Shortage Analysis filters by them: every pair that
        there is, and by the `n` of a material its places in that list."""
        said = shortages(self.batch.pk, self.months)
        return said["asks"], {x["n"]: x["asks"] for x in said["rows"]}


@dataclass(frozen=True, slots=True)
class Under:
    """What a cell says besides, in small letters under it: on the page it needs no width of its own. In the file it is
    a column beside that one, with what it `means` in the notes. Both only where a row has it. `of`: None where there
    is nothing to say. `says`: the words around it on the page."""

    head: str
    of: Callable[[Row], str | Decimal | None]
    means: str
    says: str = "{}"
    sheet: int = 13


@dataclass(frozen=True, slots=True)
class Col:
    """A column, on the page and in the file. `of` gives a text, a quantity or a day; None: the row does not have this;
    `UNKNOWN`: it has, and nobody knows it."""

    id: str
    head: str
    of: Callable[[Row], Any]
    kind: Literal["text", "number", "date"] = "text"
    width: int = 110  # on the page
    sheet: int = 13  # in the file
    means: str = ""
    hidden: bool = False  # until somebody chooses it: the others then stand side by side on a screen of 1440
    under: Under | None = None


@dataclass(frozen=True, slots=True)
class Filter:
    """One choice that leaves rows out and changes no figure in them (I05). By default it goes by the column of its
    name. `asks`: by who asks for the material; the quantities stay those of the whole plant then."""

    id: str
    label: str
    all: str
    asks: bool = False


@dataclass(frozen=True, slots=True)
class Group:
    """The column whose words stand over the rows. `turn`: in which order, when it is not that of the rows."""

    id: str
    label: str
    turn: Callable[[str], Any] | None = None


@dataclass(frozen=True, slots=True)
class Report:
    id: str
    name: str
    one: str  # what a row is
    page: str  # where its figures stand
    noun: tuple[str, str]
    rows: Callable[[Source], Sequence[Row]]
    key: Callable[[Row], int | str]
    opens: Literal["material", "supplier", "order"]  # what a row leads to
    target: Callable[[Row], str]  # the key of that, as the addresses of the pages have it
    columns: tuple[Col, ...]  # the first names what the row is about, and opens it
    filters: tuple[Filter, ...]
    groups: tuple[Group, ...]  # it opens under the first
    notes: tuple[tuple[str, str], ...]


# ------------------------------------------------------------------ the columns that several have

NO_CATEGORY, NO_COUNTRY = "Not known", "Country not named"


def _of(name: str) -> Callable[[Row], Any]:
    return lambda x: x[name]


def _category(x: Row) -> str:
    """As every page has it of what an open order asks for. Of a delivery that no order asks for, as its own file."""
    line: Line | None = x["line"]
    return (line and line.category) or x["says"] or NO_CATEGORY


def _last(none: str) -> Callable[[str], Any]:
    """By the alphabet, and those without one after the others."""
    return lambda said: (said == none, said.casefold())


def _taken_off(x: Row) -> Decimal | None:
    """As Procurement marks it: these orders would need so much more by the files (R046)."""
    return x["line"].off or None


def _no_lines(x: Row) -> str | None:
    """Why an order has no material lines, as MO Readiness says it. What holds any other has columns of its own."""
    if x["status"] != Status.NONE:
        return None
    if x["why"] == "written_twice" and x.get("twiceWith"):
        return f"Written twice with {', '.join(x['twiceWith'])}"
    return WHY[x["why"]]


CATEGORY = Col("category", "Category", _category, width=160, sheet=26)
CODE = Col("code", "Material", _of("code"), width=124, sheet=24)
NAME = Col("name", "Description", _of("name"), width=230, sheet=48)
UNIT = Col("uom", "Unit", _of("uom"), width=64, sheet=8)

BY_CATEGORY = Filter("category", "Category", "All categories")
BY_GROUP = Filter("group", "Product group", "All product groups")
BY_SEC = Filter("sec", "SEC item", "All SEC items")
WHO_ASKS = (replace(BY_GROUP, asks=True), replace(BY_SEC, asks=True))

PLANT_WIDE = ("Quantities", "Of the whole plant. A filter chooses which rows are here and never changes a quantity.")
SAME = "Every figure is the one of the page {}, on the same plan and the same months."


# ------------------------------------------------------------------ the reports

BUY = Report(
    id="buy",
    name="To buy",
    one="One material in one unit that nobody has ordered",
    page="Procurement, Purchase required",
    noun=("material", "materials"),
    rows=lambda s: s.under(Do.PURCHASE),
    key=_of("key"),
    opens="material",
    target=lambda x: f"{x['code']}|{x['uom']}",
    columns=(
        CODE,
        NAME,
        Col("qty", "Buy", _of("qty"), "number", 104, means="What no stock and no open delivery covers",
            under=Under(TWICE, _taken_off, "It stands in an order and in a reservation, and somebody showed that it is "
                        "one need. It counts once, and is not to be bought twice.", "{} taken off")),
        UNIT,
        Col("target", "Arrive by", target_of, "date", 124, 18, "The last day that is in time for the first Start"),
        Col("first", "First start", _of("first"), "date", 104, means="The first Start that is affected"),
        Col("orders", "Orders", _of("orders"), "number", 84, means="The orders that miss it"),
        Col("held", "On quality hold", lambda x: known(x["line"].held), "number", 124,
            means="It never counts until it is released. Ask first"),
        CATEGORY,
        Col("supplier", "Supplier", _of("supplier"), width=116, sheet=16),
    ),
    filters=(BY_CATEGORY, *WHO_ASKS),
    groups=(Group("category", "By category", _last(NO_CATEGORY)),),
    notes=(
        ("Scope", "One row for each material and unit that has to be bought for the orders of the period."),
        PLANT_WIDE,
        ("Buy", "What no stock and no open delivery covers."),
        ("Arrive by", f"The last day that is in time for the first Start. Where it has passed: “{SOON}”."),
        ("On quality hold", "Stock on hold never counts as supply until it is released."),
        ("Supplier", "Nobody has ordered it, so it has none yet."),
        ("Orders", "One order can miss several materials, so they are never added."),
    ),
)  # fmt: skip

LATE = Report(
    id="late",
    name="Late from suppliers",
    one="One delivery line whose day has passed",
    page="Procurement, Late delivery",
    noun=("delivery line", "delivery lines"),
    rows=lambda s: s.under(Do.LATE),
    key=_of("key"),
    opens="supplier",
    target=_of("supplierKey"),
    columns=(
        Col("supplier", "Supplier", _of("supplier"), width=160, sheet=30),
        Col("origin", "Local or import", lambda x: ORIGIN[x["origin"]], width=88, sheet=11),
        Col("country", "Country", lambda x: x["country"] or NO_COUNTRY, width=130, sheet=16, hidden=True),
        Col("po", "PO", lambda x: x["po"] or UNKNOWN, width=90, sheet=14),
        Col("transfer", "Transfer", lambda x: x["transfer"] or UNKNOWN, width=130, sheet=16),
        Col("row", "Row", _of("row"), "number", 64, 9, "Its row in the file of the transfers"),
        CODE,
        NAME,
        Col("open", "Open", _of("open"), "number", 84, means="The whole line of the delivery that has not arrived"),
        Col("qty", "Counted for orders", lambda x: known(x["qty"]), "number", 116,
            means="The part of it that the orders of these months count on"),
        UNIT,
        Col("due", "Was due", _of("due"), "date", 104),
        Col("days", "Days late", _of("days"), "number", 72, means="On the day of the files"),
        replace(CATEGORY, hidden=True),
    ),
    filters=(
        Filter("supplier", "Supplier", "All suppliers"),
        Filter("origin", "Local or import", "Local and import"),
        Filter("country", "Country", "All countries"),
        BY_CATEGORY,
        *WHO_ASKS,
    ),
    groups=(
        Group("supplier", "By supplier"),
        Group("origin", "By local or import", list(ORIGIN.values()).index),
        Group("category", "By category", _last(NO_CATEGORY)),
    ),
    notes=(
        ("Scope", "Every delivery line whose day has passed, also one that no order asks for. Those of an excluded "
         "material are not here: nobody is asked about them."),
        PLANT_WIDE,
        ("Open", "The whole line of the delivery that has not arrived."),
        ("Counted for orders", "The part of it that the orders of the period count on. 0: no order needs it now."),
        ("Was due", f"{UNCONFIRMED}: nobody knows the new day."),
        ("Days late", "On the day of the files."),
    ),
)  # fmt: skip


def _held_first(x: Row) -> str | None:
    if not x["held"]:
        return None
    first = x["held"][0]
    return first["material"] or WHY.get(first["cause"])


def _unless_none(name: str) -> Callable[[Row], Any]:
    """An order that asks for no material has no such day; for every other one it is there, or nobody knows it."""
    return lambda x: None if x["status"] == Status.NONE else known(x[name])


READINESS = Report(
    id="readiness",
    name="Readiness of orders",
    one="One open order",
    page="MO Readiness",
    noun=("order", "orders"),
    rows=lambda s: s.orders,
    key=_of("n"),
    opens="order",
    target=_of("ref"),
    columns=(
        Col("sec", "SEC item", lambda x: x["sec"] or NO_SEC, width=104, sheet=18),
        Col("ref", "Order", _of("ref"), width=124, sheet=18),
        Col("state", "State", lambda x: STATE[x["status"]], width=144, sheet=22,
            under=Under("Why No Material Lines", _no_lines, "Why nothing has to be there for the order.", sheet=32)),
        Col("product", "Product", _of("product"), width=180, sheet=44),
        Col("soLine", "Sales line", _of("soLine"), width=92, sheet=16),
        Col("group", "Product group", lambda x: x["group"] or NO_GROUP, width=104, sheet=20),
        Col("start", "Start", lambda x: known(x["start"]), "date", 100),
        Col("ready", "Can start", _unless_none("ready"), "date", 100,
            means="The day the last of its material can be used"),
        Col("late", "Days late", _unless_none("lateDays"), "number", 66, means="From the Start to that day"),
        Col("held", "Held by", lambda x: len(x["held"]), "number", 60, means="How many things hold it"),
        Col("first", "First of them", _held_first, width=124, sheet=24, means="What holds it most"),
        Col("leftOut", "Excluded materials", _of("leftOut"), "number", 78, means="Its materials that are excluded"),
        Col("row", "Row", _of("n"), "number", 70, 9, "Its row in the file of the orders"),
    ),
    filters=(Filter("state", "State", "All states"), BY_GROUP, BY_SEC),
    groups=(
        Group("state", "By state", list(STATE.values()).index),
        Group("group", "By product group", _last(NO_GROUP)),
        Group("sec", "By SEC item", _last(NO_SEC)),
    ),
    notes=(
        ("Scope", "Every open order whose Start is in the period or before it, and those without a Start."),
        ("State", "Whether the material is there. It says nothing about machines, people or finished parts."),
        ("Can start", "The day the last of its material can be used. No day is promised where something is missing, "
         "unclear or late without a new date."),
        ("Days late", "From the Start to that day. Not known where the Start has passed and stock covers the order."),
        ("Held by", "How many things hold the order; “First of them” is the one that gives it its state."),
        ("Excluded materials", "How many of its materials are excluded: they hold no order."),
    ),
)  # fmt: skip

REPORTS = (BUY, LATE, READINESS)
_BY_ID = {r.id: r for r in REPORTS}


# ------------------------------------------------------------------ the answers


@call("GET")
def listed(request: HttpRequest) -> dict[str, Any]:
    """Every report with the number of its rows in these months."""
    site, months = with_steps(request.GET.get("revision")), months_of(request)
    source = Source(site.active, months)
    return {
        "revision": site.revision,
        "months": months_from(site.active.cutoff, months),
        "reports": [
            {"id": r.id, "name": r.name, "one": r.one, "page": r.page, "rows": len(r.rows(source))} for r in REPORTS
        ],
    }


def _cell(value: Any) -> str | float | None:
    """For the page: null is not known, an empty text is nothing."""
    if value is UNKNOWN:
        return None
    if value is None:
        return ""
    if isinstance(value, date):
        return value.isoformat()
    return value if isinstance(value, (str, int, float)) else number(value)


@call("GET")
def report(request: HttpRequest, name: str) -> dict[str, Any]:
    """All the rows of a report, in the order of their page. The page filters, sorts and groups them, as every list."""
    r = _named(name)
    site, months = with_steps(request.GET.get("revision")), months_of(request)
    source = Source(site.active, months)
    rows = r.rows(source)
    pairs, asks = source.asks if any(f.asks for f in r.filters) else ([], {})
    return {
        "revision": site.revision,
        "months": months_from(site.active.cutoff, months),
        "id": r.id,
        "name": r.name,
        "one": r.one,
        "page": r.page,
        "noun": dict(zip(("one", "other"), r.noun, strict=True)),
        "opens": r.opens,
        "columns": [
            {"id": c.id, "head": c.head, "kind": c.kind, "width": c.width, "means": c.means, "hidden": c.hidden}
            | ({"under": {"says": c.under.says, "means": c.under.means}} if c.under else {})
            for c in r.columns
        ],
        "filters": [{"id": f.id, "label": f.label, "all": f.all, "asks": f.asks} for f in r.filters],
        "groups": [{"id": g.id, "label": g.label, "turn": _turn(r, g, rows)} for g in r.groups],
        "asks": pairs,
        "rows": [
            {
                "key": r.key(x),
                "opens": r.target(x),
                "cells": [_cell(c.of(x)) for c in r.columns],
                "asks": asks.get(x["n"], []) if asks else [],
            }
            | ({"under": under} if (under := _under(r, x)) else {})
            for x in rows
        ],
    }


def _under(r: Report, x: Row) -> dict[str, str | float | None]:
    """By the column, what stands in small letters under it."""
    return {c.id: _cell(value) for c in r.columns if c.under and (value := c.under.of(x)) is not None}


def _named(name: str) -> Report:
    if name not in _BY_ID:
        raise Stop(404, "gone", "There is no such report.")
    return _BY_ID[name]


def _turn(r: Report, g: Group, rows: Iterable[Row]) -> list[str]:
    """The names of the groups in the order in which they follow each other."""
    of = _column(r, g.id).of
    names = dict.fromkeys(of(x) for x in rows)
    return sorted(names, key=g.turn) if g.turn else list(names)


def _column(r: Report, name: Any) -> Col:
    found = next((c for c in r.columns if c.id == name), None)
    if found is None:
        raise Stop(400, "bad_request", "The columns could not be read.")
    return found


@call("POST", reads=True, most=LIST_MOST)
def excel(request: HttpRequest, name: str) -> HttpResponse:
    """What stands on the page: its rows in their order, its columns in theirs, and how they are grouped."""
    r = _named(name)
    data, site, months = asked(request)
    rows = chosen(data, {r.key(x): x for x in r.rows(Source(site.active, months))})
    columns = data.get("columns")
    if not isinstance(columns, list) or not columns or not all(isinstance(c, str) for c in columns):
        raise Stop(400, "bad_request", "The columns could not be read.")
    if len(set(columns)) != len(columns):
        raise Stop(400, "bad_request", "A column can be in the file once.")
    shown = [_column(r, c) for c in columns]
    group = data.get("group") or None
    figures = ("Figures", SAME.format(f"“{r.page}”"))
    told = [figures, ("One row", f"{r.one}."), *r.notes, ("Adding up", UNITS), UNKNOWN_IS]
    if group is not None:
        if group not in [g.id for g in r.groups]:
            raise Stop(400, "bad_request", "There is no such group.")
        by = _column(r, group)
        under: dict[str, list[Row]] = {}
        for x in rows:
            under.setdefault(by.of(x), []).append(x)
        rows = [x for some in under.values() for x in some]
        count = [(f"{by.head}: {said}", f"{len(some)} {r.noun[len(some) != 1]}") for said, some in under.items()]
        told = [("Grouped by", f"{by.head}. The rows of a group stand together; how many each has:"), *count, *told]
    else:
        told = [("Grouped by", "Nothing"), *told]
    cells = []
    for c in shown:
        cells.append((Column(c.head, c.sheet), c.of))
        if c.under and any(c.under.of(x) is not None for x in rows):
            cells.append((Column(c.under.head, c.under.sheet), c.under.of))
            told.append((f"Column “{c.under.head}”", c.under.means))
    said = words_of(data) or "All rows"
    return written(request, site, months, r.name, f"report-{r.id}", said, cells, rows, told)
