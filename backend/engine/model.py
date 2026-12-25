"""What the calculation reads and what it gives back. Quantities are always Decimal, as Odoo exported them."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from enum import StrEnum
from typing import NamedTuple

ZERO = Decimal(0)


class Status(StrEnum):
    """The state of a line or an order, the most severe first (p12)."""

    DATA = "data"
    SHORT = "short"
    LATE = "late"
    COVERED = "covered"
    READY = "ready"
    NONE = "none"  # the order has components, but none that is a raw material or a consumable


SEVERITY = {s: i for i, s in enumerate(Status)}


class Fault(StrEnum):
    """Why the coverage of one material cannot be worked out."""

    NO_STOCK = "no_stock"
    UNIT = "unit"
    STOCK_VALUE = "stock_value"
    SAME_RANK = "same_rank"
    NO_RANK = "no_rank"


@dataclass(slots=True)
class Finding:
    """Something in the files a person should know. `row` is the row in the workbook."""

    kind: str
    role: str
    row: int | None = None
    ref: str = ""
    code: str = ""
    detail: str = ""
    uom: str | None = None  # the unit that the code counts in there. None: what was read has the code alone
    excluded: bool = False  # it is about an excluded material: it stands there, and nobody has to do anything (R042)


@dataclass(slots=True)
class Component:
    row: int
    code: str
    name: str
    category: str
    uom: str
    qty: Decimal | None
    bom: str = ""  # the code in the BoM columns: compared, never used
    # Worked out by the calculation: what of `qty` was proven to be written twice (R046). `qty` stays that of the file.
    off: Decimal = ZERO
    excluded: bool = False  # worked out by the calculation: its material raises no alert (R042)


@dataclass(slots=True)
class Order:
    row: int
    ref: str
    category: str
    product: str
    start: date | None
    state: str
    qty: Decimal | None
    uom: str
    so_line: str
    source: str
    components: list[Component] = field(default_factory=list)

    def unread(self, c: Component) -> bool:
        """This line of the order cannot be given supply: the file does not say how much, of what or when."""
        return c.qty is None or not c.code or not c.uom or not c.category or self.start is None


@dataclass(slots=True)
class Stock:
    row: int
    code: str
    name: str
    category: str
    uom: str
    on_hand: Decimal | None
    incoming: Decimal | None
    held: Decimal | None = ZERO  # None: the hold file names the code without a quantity
    hold_row: int | None = None  # its row in the hold file


@dataclass(slots=True)
class Receipt:
    row: int
    ref: str
    source: str
    destination: str
    po: str
    scheduled: date | None
    status: str
    supplier: str
    country: str
    category: str
    code: str
    name: str
    qty: Decimal | None
    uom: str
    # Worked out by the calculation
    usable: date | None = None
    overdue: bool = False
    counted: bool = False
    why_not: str = ""
    left: Decimal = ZERO
    excluded: bool = False  # of an excluded material: it is given out as before, and nobody is asked about it (R042)


@dataclass(slots=True)
class Reference:
    code: str
    sec: str
    group: str


class Off(NamedTuple):
    """What a person took off with proof: so much of the row `reduce` is the need that the row `keep` has too (R046).
    Both are named by their row in the workbook."""

    keep: int
    reduce: int
    qty: Decimal


@dataclass(slots=True)
class Inputs:
    cutoff: date
    orders: list[Order]
    stock: list[Stock]
    receipts: list[Receipt]
    references: list[Reference] = field(default_factory=list)
    findings: list[Finding] = field(default_factory=list)
    excluded: frozenset[tuple[str, str]] = frozenset()  # the excluded materials, each a whole code with its unit (R044)
    deductions: tuple[Off, ...] = ()  # approved for these files and no others (R046)


@dataclass(slots=True)
class Need:
    """One component line of one open order, after the supply was given out."""

    order: Order
    component: Component
    from_stock: Decimal = ZERO
    overdue: list[tuple[Receipt, Decimal]] = field(default_factory=list)
    dated: list[tuple[Receipt, Decimal]] = field(default_factory=list)
    uncovered: Decimal = ZERO
    status: Status = Status.DATA
    reason: str = ""

    @property
    def qty(self) -> Decimal:
        """What is asked for: the quantity of the file, less what was taken off it."""
        c = self.component
        return (c.qty or ZERO) - c.off if c.off else c.qty or ZERO

    @property
    def start(self) -> date:
        assert self.order.start
        return self.order.start

    @property
    def from_overdue(self) -> Decimal:
        return sum((q for _, q in self.overdue), ZERO)

    @property
    def from_dated(self) -> Decimal:
        return sum((q for _, q in self.dated), ZERO)

    @property
    def last_usable(self) -> date | None:
        return max((r.usable for r, _ in self.dated if r.usable), default=None)

    def dated_by(self, day: date) -> Decimal:
        return sum((q for r, q in self.dated if r.usable and r.usable <= day), ZERO)

    @property
    def late(self) -> Decimal:
        """The part that has a date, and the date is after the Start: what is to be brought forward (p14)."""
        return self.from_dated - self.dated_by(self.start)


@dataclass(slots=True)
class Pool:
    """One material in one unit: its stock, its receipts and everyone who asks for it, in the order they are served."""

    code: str
    uom: str
    name: str = ""
    category: str = ""
    stock: Stock | None = None
    fault: Fault | None = None
    needs: list[Need] = field(default_factory=list)
    receipts: list[Receipt] = field(default_factory=list)
    unread: int = 0  # lines of this code whose quantity, unit or Start is missing
    excluded: bool = False  # given out like every other one; only who judges an order or a purchase passes it by (R042)

    @property
    def _own(self) -> Stock | None:
        """The stock, when it is counted in the unit of this pool. A quantity in another unit says nothing here."""
        return self.stock if self.stock and self.stock.uom in ("", self.uom) else None

    @property
    def on_hand(self) -> Decimal | None:
        return self._own.on_hand if self._own else None

    @property
    def held(self) -> Decimal | None:
        return self._own.held if self._own else None

    @property
    def control(self) -> Decimal | None:
        """The Incoming column of the stock report: a check only, never supply (C43)."""
        return self._own.incoming if self._own else None

    @property
    def opening(self) -> Decimal | None:
        """Usable stock at the cutoff: on hand less held, never below zero (C14, C29)."""
        if self.on_hand is None or self.held is None:
            return None
        return max(ZERO, self.on_hand - self.held)

    @property
    def received(self) -> Decimal:
        return sum((r.qty or ZERO for r in self.receipts), ZERO)


@dataclass(slots=True)
class OrderResult:
    order: Order
    status: Status
    needs: list[Need]
    ready: date | None = None
    late_days: int | None = None
    reasons: list[str] = field(default_factory=list)
    sec: str = ""
    sec_from: str = "unassigned"  # direct, sales_line, ambiguous, unassigned
    group: str = ""
    left_out: int = 0  # how many different materials of the order and its parts are excluded (R043)


@dataclass(slots=True)
class Plan:
    cutoff: date
    pools: dict[tuple[str, str], Pool]
    orders: list[OrderResult]
    receipts: list[Receipt]
    findings: list[Finding]
