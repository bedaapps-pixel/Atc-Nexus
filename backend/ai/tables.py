"""What the assistant can ask Nexus for: the reports and Material Explorer, each with the columns it may use. A table
has no figure of its own: its rows are those of the page it belongs to (`planning/reports/frame.py`).

Which columns are hidden is said here too. What names a thing of the company, such as a code, a reference or a supplier,
leaves Nexus only as a symbol (`ledger.py`); a sales line never leaves it at all.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from functools import cached_property
from typing import Any

from engine.steps import Kind
from planning.buying import UNASSIGNED
from planning.excel import UNKNOWN
from planning.lists_excel import NO_SEC, NO_SUPPLIER, NOT_NAMED, WHY, because
from planning.models import Wait
from planning.reports import REPORTS, SHORTAGES
from planning.reports.frame import Ask, Col, Report, Source, pair_of

from . import changes

type Row = Mapping[str, Any]

# The letter of the symbol that stands for each: a material, an order, a supplier, a purchase order, a transfer, a SEC
# item.
HIDES = {"code": "M", "ref": "O", "supplier": "S", "po": "P", "transfer": "T", "sec": "K"}
NAMELESS = {NO_SUPPLIER, NOT_NAMED, NO_SEC, "Unassigned", *WHY.values()}  # they stand in such a column, and name nobody
# The other columns of words. One that stands in no list here, such as one that a report gets later, may name somebody,
# so it stays in Nexus until somebody has looked at it (`is_sent`).
OPEN = {"action", "category", "country", "ends", "exceptions", "group", "name", "origin", "product", "state", "uom"}
NEVER = {"soLine", "row", "lines"}  # the last one holds references inside a sentence
COUNTS = {"orders": "orders", "days": "days", "leftOut": "materials"}  # no quantities: never added up
IN_BRACKETS = re.compile(r"\[[^\]]*\]\s*")
# Columns of a table that are not what the same name is elsewhere.
HIDES_IN = {"readiness": {"first": "M"}}
COUNTS_IN = {"readiness": {"late": "days", "held": ""}}
# What can only be added up while another column stands still: a stock is the same in every month of a material, and a
# delivery can stand under several actions.
STILL = {
    "projection": dict.fromkeys(("onHand", "held", "opening", "closing"), "month"),
    "meeting": dict.fromkeys(("open", "qty"), "action"),
}
# What tells a row from every other one, so that an alert knows which it has told of. A date is none: it moves.
_LINE = ("po", "transfer", "code", "uom")
TELLS = {
    "readiness": ("ref",), "requirements": ("ref", "code", "uom"), "projection": ("code", "uom", "month"),
    "meeting": (*_LINE, "action"), "late": _LINE, "expedite": _LINE, "changed_orders": ("ref",),
    "suppliers": ("supplier", "country"),
}  # fmt: skip
NOT_ALWAYS = {"carried", "older", "off"}  # columns of Shortage Analysis that only some periods have


@dataclass(frozen=True)
class Field:
    id: str
    head: str
    kind: str  # text, number, date or month, as `frame.Col` has it
    of: Callable[[Row], Any]
    means: str = ""
    hides: str = ""  # the letter of its symbol
    counts: str | None = None  # of a number that is no quantity: what it counts, which can be nothing (“”)
    still: str = ""  # the column that has to stand still for this one to be added up
    trims: bool = False  # it begins with a code of the company, which is not sent
    # In a report that puts rows together (`report_new.py`): a number of rows can be added up again although it has no
    # unit, and an average cannot although it has one. None: as `adds` has it.
    sums: bool | None = None
    partly: Callable[[Row], Any] | None = None  # of such a total: whether some rows are not in it

    @property
    def adds(self) -> bool:
        return self.kind == "number" and self.counts is None

    @property
    def totals(self) -> bool:
        return self.adds if self.sums is None else self.sums

    def sent(self, value: str) -> str:
        return IN_BRACKETS.sub("", value).strip() or "a product" if self.trims else value


@dataclass(frozen=True)
class Table:
    id: str
    one: str  # what a row is
    page: str
    noun: tuple[str, str]
    rows: Callable[[Source], Iterable[Row]]
    fields: tuple[Field, ...]
    # Of a long one, how many rows it has: they are read one after the other, and never kept together.
    many: Callable[[Source], int] | None = None
    # What a row leads to when it stands in a report of its own (`report_new.py`), and the key of that.
    opens: str = ""
    target: Callable[[Row], str | None] = lambda _: None

    @property
    def tells(self) -> tuple[str, ...]:
        """The columns that tell its rows apart."""
        return TELLS.get(self.id, ("code", "uom"))

    @property
    def compares(self) -> bool:
        """Its rows are those of one change of the plan, and the next plan has others, also under the same name."""
        return self.id.startswith("changed_")

    @cached_property
    def by_id(self) -> dict[str, Field]:
        return {f.id: f for f in self.fields}


def as_field(table: str, c: Col) -> Field:
    return Field(
        c.id,
        c.head,
        c.kind,
        c.of,
        c.means,
        hides=HIDES_IN.get(table, {}).get(c.id) or HIDES.get(c.id, ""),
        counts=COUNTS_IN.get(table, {}).get(c.id, COUNTS.get(c.id)) if c.kind == "number" else None,
        still=STILL.get(table, {}).get(c.id, ""),
        trims=c.id == "product",
    )


def is_sent(table: str, c: Col) -> bool:
    """“Deliveries” are a total in one report, and in another a sentence with the numbers of the orders in it."""
    known = c.kind != "text" or c.id in OPEN or c.id in HIDES or c.id in HIDES_IN.get(table, {})
    return known and c.id not in NEVER


def _of_report(r: Report) -> Table:
    rows = (lambda s: r.long(s, Ask()).all()) if r.long else r.rows
    fields = tuple(as_field(r.id, c) for c in r.columns if is_sent(r.id, c))
    if r.id == "readiness":
        rows, fields = _by_month(r.rows), (*fields, MONTH, ONE_ANSWER, NEW_DATE, TO_BUY)
    many = (lambda s: r.long(s, Ask()).every) if r.long else None
    return Table(r.id, r.one, r.page, r.noun, rows, fields, many, r.opens, r.target)


MONTH = Field("month", "Month of Start", "month", lambda x: x["startMonth"],
              "The month of the Start; those before the first month of the period stand together")  # fmt: skip

ONE_ANSWER = Field("alone", "One answer frees it", "text", lambda x: "Yes" if x["alone"] else "No",
                   "Yes: all that it waits for is one supplier's answer, or one purchase")  # fmt: skip
NEW_DATE = Field("undated", "Waits for a new date", "text", lambda x: "Yes" if x["unconfirmed"] else "No",
                 "Yes: a delivery that it needs is past its day and has no new one")  # fmt: skip
TO_BUY = Field("unbought", "Waits for a purchase", "text", lambda x: "Yes" if x["unbought"] else "No",
               "Yes: nobody has ordered enough of something that it needs, whatever its state is")  # fmt: skip


def _by_month(rows: Callable[[Source], Iterable[Row]]) -> Callable[[Source], Iterable[Row]]:
    """How many orders start in each month is the first thing that is drawn, and no page has it as a column."""

    def of(s: Source) -> Iterable[Row]:
        first = s.firsts[0]
        buys = {*Wait.objects.filter(batch=s.batch, kind=Kind.BUY).values_list("order_n", flat=True)}
        for x in rows(s):
            start = x["start"]
            month = f"Before {first:%b %Y}" if start and start < first else start and start.replace(day=1)
            yield {**x, "startMonth": month or UNKNOWN, "unbought": x["n"] in buys}

    return of


def _sheet(s: Source) -> list[Row]:
    return s.sheet_of(s.lines)[1]


def _materials() -> Table:
    """Every material that an open order asks for, with the columns of its Excel file."""
    has = (c for c in SHORTAGES.columns if c.id not in NOT_ALWAYS and is_sent("materials", c))
    fields = tuple(as_field("materials", c) for c in has)
    one = "One material in one unit that an open order asks for, whether something is wrong with it or not"
    return Table("materials", one, "Material Explorer", ("material", "materials"),
                 _sheet, fields, opens="material", target=pair_of)  # fmt: skip


def _changed_orders() -> Table:
    of = lambda name: lambda x: x[name]  # noqa: E731
    return Table(
        "changed_orders", "One open order that stands otherwise than in the plan before", "MO Readiness",
        ("order", "orders"), changes.orders,
        (
            Field("ref", "Order", "text", of("ref"), hides="O"),
            Field("what", "Change", "text", of("what"), "Better, Worse, New, Gone (not in this plan any more) or "
                  "Another day (the same state with another Start or day of all material)"),
            Field("before", "State before", "text", of("before")),
            Field("now", "State now", "text", of("now")),
            Field("start_before", "Start before", "date", of("start_before")),
            Field("start", "Start now", "date", of("start")),
            Field("ready_before", "All material before", "date", of("ready_before")),
            Field("ready", "All material now", "date", of("ready")),
            Field("product", "Product", "text", of("product"), trims=True),
            Field("sec", "SEC item", "text", of("sec"), hides="K"),
        ),
        opens="order", target=of("ref"),
    )  # fmt: skip


def _changed_materials() -> Table:
    of = lambda name: lambda x: x[name]  # noqa: E731
    return Table(
        "changed_materials", "One material whose state or shortage is another one than in the plan before",
        "Material Explorer", ("material", "materials"), lambda s: changes.materials(s, _sheet),
        (
            Field("code", "Material Code", "text", of("code"), hides="M"),
            Field("name", "Material Description", "text", of("name")),
            Field("what", "Change", "text", of("what"), "Better or Worse (another state), More missing or Less missing "
                  "(in the same state), New (no order asked for it before), Gone (no order asks for it now) or "
                  "Another day. One that orders begin to ask for and that is short is Worse"),
            Field("before", "State before", "text", of("before")),
            Field("now", "State now", "text", of("now")),
            Field("short_before", "Shortage before", "number", of("short_before"),
                  "Shortage of the Period in the plan before, over as many months from its own first"),
            Field("short", "Shortage now", "number", of("short")),
            Field("more", "Shorter by", "number", of("more"), "Shortage now less shortage before; below zero: less is "
                  "missing"),
            Field("uom", "UoM", "text", of("uom")),
            Field("category", "Category", "text", of("category")),
        ),
        opens="material", target=pair_of,
    )  # fmt: skip


def _suppliers() -> Table:
    of = lambda name: lambda x: x[name]  # noqa: E731
    return Table(
        "suppliers", "One supplier with a delivery that is late, or that has to come earlier", "Procurement",
        ("supplier", "suppliers"), lambda s: s.suppliers,
        (
            Field("supplier", "Supplier", "text", of("supplier"), hides="S"),
            Field("country", "Country", "text", of("country")),
            Field("late", "Late deliveries", "number", of("dates"), counts="deliveries"),
            Field("days", "Days late", "number", of("oldest"), "Of the oldest of them", counts="days"),
            Field("earlier", "To bring forward", "number", of("earlier"), "Deliveries that come after the start of "
                  "their order", counts="deliveries"),
            Field("orders", "Orders", "number", of("orders"), "Orders that wait for them. One can wait for several "
                  "suppliers", counts="orders"),
            Field("frees", "Held by it alone", "number", of("frees"), "Orders that nothing else holds: its answer is "
                  "the last thing that they wait for", counts="orders"),
            Field("first", "First start", "date", of("first")),
        ),
        opens="supplier", target=of("key"),
    )  # fmt: skip


def _waits() -> Table:
    """What holds an order stands in MO Readiness as one line; here each thing has a row of its own."""
    of_wait = lambda name: lambda x: x["wait"][name]  # noqa: E731
    of_order = {f.id: f for f in _of_report(next(r for r in REPORTS if r.id == "readiness")).fields}
    return Table(
        "waits", "One thing that an open order waits for: a delivery, a material to buy, or a fault in the files",
        "MO Readiness", ("line", "lines"), _each_wait,
        (
            *(of_order[name] for name in ("ref", "state", "product", "group", "start", "sec")),
            Field("why", "Why it waits", "text", lambda x: because(x["wait"])),
            Field("code", "Material", "text", lambda x: x["wait"]["material"] or None, hides="M"),
            Field("name", "Description", "text", lambda x: x["wait"]["name"] or None),
            Field("supplier", "Supplier", "text", _who_answers, hides="S"),
            Field("qty", "Quantity", "number", of_wait("qty"), "What the order waits for of it"),
            Field("uom", "Unit", "text", lambda x: x["wait"]["uom"] or None),
            Field("due", "Delivery due", "date", of_wait("due"), "The scheduled day of the delivery"),
        ),
        opens="order", target=lambda x: x["ref"],
    )  # fmt: skip


def _each_wait(s: Source) -> Iterable[Row]:
    return ({**x, "wait": wait} for x in s.orders for wait in x["held"])


def _who_answers(x: Row) -> str | None:
    wait = x["wait"]
    if wait["kind"] in (Kind.CHECK, Kind.START):
        return None
    return wait["supplier"] or (UNASSIGNED if wait["kind"] == Kind.BUY else NOT_NAMED)


_OWN = (_materials(), *map(_of_report, REPORTS), _waits(), _changed_orders(), _changed_materials(), _suppliers())
TABLES = {t.id: t for t in _OWN}
