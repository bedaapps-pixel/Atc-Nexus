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

from planning.lists_excel import NO_SEC, NO_SUPPLIER, NOT_NAMED, WHY
from planning.reports import REPORTS, SHORTAGES
from planning.reports.frame import Ask, Col, Report, Source

type Row = Mapping[str, Any]

# The letter of the symbol that stands for each: a material, an order, a supplier, a purchase order, a transfer, a SEC
# item.
HIDES = {"code": "M", "ref": "O", "supplier": "S", "po": "P", "transfer": "T", "sec": "K"}
NAMELESS = {NO_SUPPLIER, NOT_NAMED, NO_SEC, "Unassigned", *WHY.values()}  # they stand in such a column, and name nobody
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

    @property
    def adds(self) -> bool:
        return self.kind == "number" and self.counts is None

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
    notes: tuple[tuple[str, str], ...] = ()

    @cached_property
    def by_id(self) -> dict[str, Field]:
        return {f.id: f for f in self.fields}


def _field(table: str, c: Col) -> Field:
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


def _sent(c: Col) -> bool:
    """“Deliveries” are a total in one report, and in another a sentence with the numbers of the orders in it."""
    return c.id not in NEVER and (c.id != "deliveries" or c.kind == "number")


def _of_report(r: Report) -> Table:
    rows = (lambda s: r.long(s, Ask()).all()) if r.long else r.rows
    fields = tuple(_field(r.id, c) for c in r.columns if _sent(c))
    return Table(r.id, r.one, r.page, r.noun, rows, fields, r.notes)


def _materials() -> Table:
    """Every material that an open order asks for, with the columns of its Excel file."""
    fields = tuple(_field("materials", c) for c in SHORTAGES.columns if c.id not in NOT_ALWAYS)
    one = "One material in one unit that an open order asks for, whether something is wrong with it or not"
    return Table("materials", one, "Material Explorer", ("material", "materials"),
                 lambda s: s.sheet_of(s.lines)[1], fields, SHORTAGES.notes)  # fmt: skip


TABLES = {t.id: t for t in (_materials(), *map(_of_report, REPORTS))}
