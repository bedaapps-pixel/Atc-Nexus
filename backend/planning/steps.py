"""What each order waits for, as it is kept with its plan: written once for an upload, filled in for a plan that was
published before there was any, and counted in one way for every page (R020 to R024, R027)."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from django.db.models import Exists, OuterRef, Q, QuerySet

from engine.model import OrderResult, Plan, Stock
from engine.readiness import linked
from engine.rules import months_from, next_month
from engine.steps import Kind, alone, step, supplier_key, waits
from engine.steps import Wait as Held

from . import bulk
from .models import KEPT_WITH_PLAN, STEP_TABLES, Batch, Excluded, Idle, Order, Part, Receipt, Site, Wait

# The version of the calculation. One more whenever `engine` gives other steps than before: the worker then works out
# those of the published plans again, and `Event` and the notes of every Excel file say so (p23). Compare `Take` in
# `store.add_steps` too then: which delivery serves whom may have changed with it. A plan whose figures would change
# needs more than that (docs/system.md, D014).
RULES = 1
CANNOT = -1  # it cannot be done from the files kept with the plan. A version that can says so: 0 again, in a migration

Material = tuple[str, str]  # a whole code with its unit

Waits = dict[int, list[Held]]

# The components that affect an order: some is missing, comes after the Start, or hangs on a late delivery (p14).
AFFECTED = Q(uncovered__gt=0) | Q(late__gt=0) | Q(from_overdue__gt=0)
# The delivery lines that are late: `engine.steps.is_late` of the stored ones that count.
LATE = Q(overdue=True, counted=True) & ~Q(qty=0)


# ------------------------------------------------------------------ writing


class Found:
    """What the orders of a plan wait for, ready to be written."""

    def __init__(
        self,
        plan: Plan,
        stock: Iterable[Stock],
        places: dict[Material, int],
        excluded: frozenset[Material] = frozenset(),
    ):
        self.plan, self.stock, self.places = plan, stock, places
        self.codes = {code for code, _ in places}
        self.waits: Waits = waits(plan)
        self.excluded: frozenset[Material] = excluded

    def of(self, r: OrderResult) -> tuple[str, str, int]:
        """`step`, `alone` and `held` of an order."""
        held = self.waits[r.order.row]
        return step(r, held).value, alone(held), len({w.key for w in held})

    def write(self, batch: Batch) -> None:
        """In the place of what is there: the version before may have written the plan again and left these rows."""
        for table in STEP_TABLES:
            table.objects.filter(batch=batch).delete()
        orders = [r.order for r in self.plan.orders]
        parts = ((parent, child.row) for parent, children in linked(orders).items() for child in children)
        bulk.copy(Part, ((batch.pk, n, *pair) for n, pair in enumerate(parts, start=1)))
        held = ((o.row, w) for o in orders for w in self.waits[o.row])
        bulk.copy(Wait, ((batch.pk, n, *self._wait(row, w)) for n, (row, w) in enumerate(held, start=1)))
        bulk.copy(
            Idle,
            (
                (batch.pk, n, s.code, s.uom, s.name, s.on_hand, s.held, (s.code, s.uom) in self.excluded)
                for n, s in enumerate((s for s in self.stock if not self._asked(s)), start=1)
            ),
        )

    def _wait(self, row: int, w: Held) -> tuple[Any, ...]:
        c = w.need and w.need.component
        return (
            row,
            w.via.row,
            c and c.row,
            w.kind.value,
            w.key,
            c and self.places[c.code, c.uom],
            w.receipt and w.receipt.row,
            w.receipt.supplier if w.receipt else "",
            w.qty,
        )

    def _asked(self, s: Stock) -> bool:
        """In this unit. A stock without a unit cannot be told from what the orders ask for."""
        return (s.code, s.uom) in self.places if s.uom else s.code in self.codes


# ------------------------------------------------------------------ the list of excluded materials


def excluded() -> tuple[int, frozenset[Material]]:
    """The list as it is now, with its state (R044). The state is read first: whoever changes the list in between is
    found by it afterwards."""
    state = Site.objects.values_list("exclusions", flat=True).get(pk=1)
    return state, frozenset(Excluded.objects.values_list("code", "uom"))


def judging(batch: Batch, exclusions: int) -> str:
    """Whether the plan was judged with the list of now: `ready`; `pending`, the worker is at it; `never`, it could not
    be done, so it stands as it was."""
    if batch.judged == exclusions and not _unjudged(exclusions).filter(pk=batch.pk).exists():
        return "ready"
    return "never" if CANNOT in (batch.rules, batch.judged) else "pending"


def _unjudged(exclusions: int) -> QuerySet[Batch]:
    """Plans that were judged with another list than this one. Also those that the version before wrote again after
    that: it knows no list, and leaves `left_out` empty. Before the first exclusion there is nothing to judge."""
    if not exclusions:
        return Batch.objects.none()
    blank = Order.objects.filter(batch=OuterRef("pk"), left_out=None)
    return Batch.objects.exclude(judged=CANNOT).filter(~Q(judged=exclusions) | Exists(blank))


# ------------------------------------------------------------------ are they there?


def behind() -> QuerySet[Batch]:
    """Published plans whose steps have to be worked out: from an older calculation, or written by the version before
    this one, which knows no steps; those that were judged with another list of excluded materials than the one of now
    (D018); and those whose deductions were changed (D019). Never those that cannot be."""
    lacking = Order.objects.filter(batch=OuterRef("pk"), step="")
    published = Batch.objects.filter(state=Batch.State.PUBLISHED).exclude(rules=CANNOT)
    unjudged = _unjudged(Site.objects.values_list("exclusions", flat=True).get(pk=1))
    return published.filter(Q(rules__lt=RULES) | Q(due=True) | Exists(lacking) | Q(pk__in=unjudged.values("pk")))


def standing(batch: Batch) -> str:
    """What a page says of the steps of this plan: `ready`; `pending`, the worker is at it; `never`, only a new upload
    helps."""
    if batch.rules == CANNOT:
        return "never"
    lacking = batch.rules < RULES or Order.objects.filter(batch=batch, step="").exists()
    return "pending" if lacking else "ready"


def sweep() -> None:
    """Rows whose plan is gone: the version before deleted it and did not know them, or it went while they were
    written."""
    for table in (*STEP_TABLES, *KEPT_WITH_PLAN):
        table.objects.exclude(batch_id__in=Batch.objects.values("pk")).delete()


# ------------------------------------------------------------------ counting


@dataclass(slots=True)
class Answer:
    """One who has to answer, and what hangs on it. The rows are named by their `n`, so that a page counts them or
    shows them."""

    key: str
    kinds: set[str] = field(default_factory=set)  # what is asked: check, start, buy, confirm, advance
    supplier: str = ""  # empty: the file does not name one, or it is no supplier who answers
    material_n: int | None = None  # what has to be bought or checked
    orders: dict[int, date | None] = field(default_factory=dict)  # who waits for it, and the Start of each
    own: set[int] = field(default_factory=set)  # those of them that wait with a component of their own, not of a part
    unsure: set[int] = field(default_factory=set)  # those that count on a late delivery without a confirmed date (C24)
    frees: set[int] = field(default_factory=set)  # those of them that nothing else holds (R024)
    deliveries: set[int] = field(default_factory=set)  # to ask about: every late one, and those to bring forward (R027)
    waited: set[int] = field(default_factory=set)  # those of them that orders wait for


def in_period(batch: Batch, months: int, skip: int = 0) -> QuerySet[Order]:
    """The orders of these months: those that start before their end, and those without a start, which are in every
    period.

    `skip`: so many months lie between that of the files and the first of these (p17). An order that starts before the
    first one is not among them then."""
    firsts = months_from(batch.cutoff, skip + months)
    dated = Q(start__lt=next_month(firsts[-1]))
    if skip:
        dated &= Q(start__gte=firsts[skip])
    return Order.objects.filter(batch=batch).filter(Q(start=None) | dated)


def answers(batch: Batch, months: int, skip: int = 0) -> dict[str, Answer]:
    """By key, for the orders of these months (`in_period`).

    A late delivery has no day, so it is in every period, also when nobody waits for it; one of an excluded material is
    in none (R042). A fault in the files is among
    the answers and frees nothing: a page that does not want it leaves out the kinds `check` and `start`.
    """
    orders = in_period(batch, months, skip).exclude(held=0)
    shown = {n: (start, alone) for n, start, alone in orders.values_list("n", "start", "alone")}
    out: dict[str, Answer] = {}
    late = Receipt.objects.filter(LATE, batch=batch, excluded=False)
    for r in late.only("n", "supplier", "po", "ref"):
        a = out.setdefault(key := supplier_key(r), Answer(key, supplier=r.supplier))
        a.kinds.add(Kind.CONFIRM.value)
        a.deliveries.add(r.n)
    rows = Wait.objects.filter(batch=batch).order_by("n")
    for order, via, kind, key, supplier, material, receipt in rows.values_list(
        "order_n", "via_n", "kind", "key", "supplier", "material_n", "receipt_n"
    ):
        if order not in shown:
            continue
        a = out.setdefault(key, Answer(key, supplier=supplier))
        a.kinds.add(kind)
        start, only = shown[order]
        a.orders[order] = start
        if via == order:
            a.own.add(order)
        if kind == Kind.CONFIRM:
            a.unsure.add(order)
        if only == key:
            a.frees.add(order)
        if receipt is None:
            a.material_n = material
        else:
            a.deliveries.add(receipt)
            a.waited.add(receipt)
    return out
