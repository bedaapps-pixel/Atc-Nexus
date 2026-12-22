"""Normalized inputs and structured engine results.

Quantities are Decimal end to end (C46). `None` always means *unknown*, never zero (C4).
Identifiers are stable across revisions: role + source row (never a transient index).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from enum import Enum

ZERO = Decimal("0")

MaterialKey = tuple[str, str]  # (exact internal reference, exact unit)

_PRODUCT_CODE = re.compile(r"^\s*\[([^\]]+)\]")


def product_code(product: str | None) -> str | None:
    """The code in brackets at the start of an Odoo product name."""
    if not product:
        return None
    m = _PRODUCT_CODE.match(product)
    return m.group(1) if m else None


def plain(q: Decimal) -> str:
    """Exact quantity for messages, the same whether it came from a workbook or from the database (7, not 7.0000)."""
    return f"{q.normalize():f}"


# ---------------------------------------------------------------- inputs


@dataclass(frozen=True)
class Order:
    ref: str
    row: int
    product: str
    product_code: str | None
    product_category: str
    start: date | None
    end: date | None
    state: str
    qty_to_produce: Decimal | None
    product_uom: str | None
    so_line: str | None
    so_line_manual: str | None
    source: str | None
    bom: str | None = None
    lot: str | None = None
    component_rows: int = 0  # detail rows carried by this order (C11)


@dataclass(frozen=True)
class ComponentLine:
    id: str  # "mo:<row>"
    order_ref: str
    row: int
    category: str | None
    code: str | None
    name: str | None
    uom: str | None
    qty: Decimal | None
    bom_line: str | None = None
    bom_component: str | None = None


@dataclass(frozen=True)
class StockRow:
    code: str | None
    uom: str | None
    name: str | None
    category: str | None
    on_hand: Decimal
    incoming: Decimal | None
    row: int


@dataclass(frozen=True)
class ReceiptLine:
    id: str  # "tr:<row>"
    row: int
    transfer_ref: str
    po: str | None
    scheduled: date | None
    status: str | None
    source_location: str | None
    dest_location: str | None
    supplier: str | None
    country: str | None
    city: str | None
    category: str | None
    code: str | None
    name: str | None
    uom: str | None
    qty: Decimal | None


@dataclass(frozen=True)
class Classification:
    code: str
    odoo_category: str | None
    description: str | None
    main_product: str | None
    product_type: str | None  # source spelling "Porduct Type"
    product_category: str | None
    kva: str | None
    sec_item: str | None
    single_dual: str | None
    kv: str | None


@dataclass(frozen=True)
class DemandAdjustment:
    """Approved overlap evidence (C7, A14). Reduces one line by a documented quantity."""

    keep_line_id: str
    reduce_line_id: str
    qty: Decimal
    evidence: str


@dataclass
class SnapshotInput:
    snapshot_date: date
    orders: list[Order]
    components: list[ComponentLine]
    stock: list[StockRow]
    holds: list[StockRow]
    receipts: list[ReceiptLine]
    classification: list[Classification] = field(default_factory=list)
    adjustments: list[DemandAdjustment] = field(default_factory=list)


# ---------------------------------------------------------------- results


class Readiness(str, Enum):
    DATA_ISSUE = "data_issue"
    UNCOVERED = "uncovered_shortage"
    LATE = "late_material"
    COVERED = "covered_by_incoming"
    READY = "ready_now"
    NO_LINES = "no_material_lines"


SEVERITY: dict[Readiness, int] = {
    Readiness.DATA_ISSUE: 1,
    Readiness.UNCOVERED: 2,
    Readiness.LATE: 3,
    Readiness.COVERED: 4,
    Readiness.READY: 5,
}


class PoolStatus(str, Enum):
    OK = "ok"
    UNKNOWN_STOCK = "unknown_stock"
    UNRESOLVED_PRIORITY = "unresolved_priority"


@dataclass
class Allocation:
    demand_id: str
    kind: str  # "stock" | "overdue" | "dated"
    qty: Decimal
    receipt_id: str | None = None
    usable: date | None = None


@dataclass
class Lot:
    receipt: ReceiptLine
    overdue: bool
    usable: date | None  # None for overdue credit (no confirmed date, C24)
    qty: Decimal
    allocated: Decimal = ZERO
    takes: list[Allocation] = field(default_factory=list)

    @property
    def remaining(self) -> Decimal:
        return self.qty - self.allocated


@dataclass
class DemandResult:
    line: ComponentLine
    order: Order
    key: MaterialKey
    start: date
    bucket_month: date  # need month; backlog folds into the snapshot month
    backlog: bool
    original_qty: Decimal
    required: Decimal  # after approved adjustments
    fifo_rank: int = 0
    resolved: bool = True
    stock: Decimal = ZERO
    overdue: Decimal = ZERO
    dated: Decimal = ZERO
    uncovered: Decimal = ZERO
    takes: list[Allocation] = field(default_factory=list)

    @property
    def dated_takes(self) -> list[Allocation]:
        return [a for a in self.takes if a.kind == "dated"]

    def dated_by(self, day: date) -> Decimal:
        return sum((a.qty for a in self.dated_takes if a.usable is not None and a.usable <= day), ZERO)

    @property
    def late_dated(self) -> Decimal:
        """Dated supply usable after the original Start (expedite quantity)."""
        return sum((a.qty for a in self.dated_takes if a.usable is not None and a.usable > self.start), ZERO)

    def supply_affected(self, risk: set[str]) -> bool:
        """Does an unresolved supply discrepancy change this line's coverage? (C43, owner decision Q5)"""
        if "overcount" in risk and (self.overdue > 0 or self.dated > 0):
            return True
        if "undercount" in risk and (self.uncovered > 0 or self.late_dated > 0 or self.overdue > 0):
            return True
        return False

    @property
    def last_usable(self) -> date | None:
        dates = [a.usable for a in self.dated_takes if a.usable is not None]
        return max(dates) if dates else None


@dataclass
class Pool:
    key: MaterialKey
    name: str | None = None
    category: str | None = None
    on_hand: Decimal | None = None
    hold: Decimal = ZERO
    opening: Decimal | None = None
    incoming_control: Decimal | None = None
    status: PoolStatus = PoolStatus.OK
    reasons: list[str] = field(default_factory=list)
    supply_flags: list[str] = field(default_factory=list)
    # "overcount": eligible transfers may overstate supply; "undercount": real supply may be missing (C43)
    supply_risk: set[str] = field(default_factory=set)
    demand: list[DemandResult] = field(default_factory=list)
    zero_lines: list[ComponentLine] = field(default_factory=list)
    lots: list[Lot] = field(default_factory=list)
    stock_left: Decimal = ZERO

    @property
    def code(self) -> str:
        return self.key[0]

    @property
    def uom(self) -> str:
        return self.key[1]

    @property
    def resolved(self) -> bool:
        return self.status is PoolStatus.OK

    @property
    def transfer_total(self) -> Decimal:
        return sum((lot.qty for lot in self.lots), ZERO)

    @property
    def overdue_total(self) -> Decimal:
        return sum((lot.qty for lot in self.lots if lot.overdue), ZERO)


@dataclass
class LineIssue:
    """A demand line that cannot be allocated (missing code, unit or quantity)."""

    line: ComponentLine
    order_ref: str
    reason: str
