"""What an order waits for, and whose answer frees it (R020 to R024, R033).

The state of page 12 says how an order stands. This says what to do next: one step for each order, and every answer it
waits for, its own and those of the orders that make its parts. It reads the plan and changes nothing of it.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from enum import StrEnum

from .model import Need, Order, OrderResult, Plan, Pool, Receipt, Status
from .readiness import Line, counting, differs, disagree, family_of, faults_of, linked, usable_after
from .rules import OLD_START, STILL_COMING


class Step(StrEnum):
    """The first of these that is true (R020)."""

    CHECK = "check"
    BUY = "buy"
    CONFIRM = "confirm"  # date unconfirmed
    LATE = "late"
    WAY = "way"
    READY = "ready"
    NONE = "none"


class Kind(StrEnum):
    CHECK = "check"  # something in the files has to be put right
    START = "start"  # a part starts after the order it is made for
    BUY = "buy"
    CONFIRM = "confirm"  # a late delivery needs a new date
    ADVANCE = "advance"  # a delivery has to come earlier


@dataclass(slots=True, frozen=True)
class Wait:
    """One thing that holds an order. The same one holds every order above it in its family."""

    kind: Kind
    key: str  # who has to answer; two waits with one key are settled by one answer
    via: Order  # the order whose component it is
    need: Need | None = None
    receipt: Receipt | None = None
    qty: Decimal | None = None


def supplier_key(r: Receipt) -> str:
    """One supplier is one call. Without a name it is one for each purchase order, or for each transfer."""
    if r.supplier:
        return f"supplier:{r.supplier}"
    return f"po:{r.po}" if r.po else f"transfer:{r.ref}"


def material_key(pool: Pool) -> str:
    return f"{pool.code}|{pool.uom}"


def waits(plan: Plan) -> dict[int, list[Wait]]:
    """For each order, by its row: what holds it, the parts made for it included (R023)."""
    orders = [r.order for r in plan.orders]
    children = linked(orders)
    families = {o.row: family_of(o, children) for o in orders}
    lines: dict[int, list[Line]] = defaultdict(list)
    for pool in plan.pools.values():
        for need in pool.needs:
            lines[need.order.row].append((pool, need))
    return waits_of(families, families, children, lines, {o.row: faults_of(o) for o in orders})


def waits_of(
    wanted: Iterable[int],
    families: Mapping[int, list[Order]],
    children: Mapping[int, Sequence[Order]],
    lines: Mapping[int, Sequence[Line]],
    faults: Mapping[int, tuple[str, ...]],
) -> dict[int, list[Wait]]:
    """The same for some orders. `families` has to hold every member of a family too."""
    lines = {m.row: counting(lines.get(m.row, ())) for family in families.values() for m in family}
    family_lines = {row: [x for m in family for x in lines.get(m.row, ())] for row, family in families.items()}
    own = {}
    for row, (o, *_) in families.items():
        own[row] = [Wait(Kind.CHECK, f"data:{why}:{o.ref}", o) for why in faults.get(row, ())[:1]]
        own[row] += [w for pool, need in lines.get(row, ()) for w in _line(pool, need)]
        own[row] += _parts(o, children.get(row, ()), family_lines)
    return {row: _once(w for m in families[row] for w in own[m.row]) for row in wanted}


def _once(found: Iterable[Wait]) -> list[Wait]:
    """The same need can be found late for more than one order above it."""
    return list({(w.kind, w.key, id(w.need), id(w.receipt)): w for w in found}.values())


def _parts(order: Order, parts: Sequence[Order], family_lines: Mapping[int, list[Line]]) -> list[Wait]:
    """What holds the order in its parts and not the parts themselves, since they start later."""
    out = []
    for part in parts:
        needs = family_lines[part.row]
        if _clash(order, part, [n for _, n in needs]):
            out.append(_start(part))
        # Late for this order only, on figures that do not agree. What is late for the part too is said there (R033).
        out += [_differ(p, n) for p, n in needs if disagree(p) and usable_after(n, order.start) and not n.late]
    return out


def _differ(pool: Pool, need: Need) -> Wait:
    return Wait(Kind.CHECK, f"data:incoming_differs:{material_key(pool)}", need.order, need)


def _line(pool: Pool, need: Need) -> list[Wait]:
    if need.qty <= 0:
        return []
    if pool.fault:
        return [Wait(Kind.CHECK, f"data:{pool.fault}:{material_key(pool)}", need.order, need)]
    out = [Wait(Kind.CONFIRM, supplier_key(r), need.order, need, r, q) for r, q in need.overdue]
    if differs(pool, need) or (disagree(pool) and (need.late > 0 or need.uncovered > 0)):
        # Neither buy nor bring forward on figures that do not agree (C43). A late delivery is asked about all the same.
        return [_differ(pool, need), *out]
    if need.uncovered > 0:
        out.append(Wait(Kind.BUY, f"buy:{material_key(pool)}", need.order, need, qty=need.uncovered))
    out += [
        Wait(Kind.ADVANCE, supplier_key(r), need.order, need, r, q)
        for r, q in need.dated
        if r.usable and r.usable > need.start
    ]
    return out


def _start(part: Order) -> Wait:
    return Wait(Kind.START, f"data:start:{part.ref}", part)


def _clash(order: Order, part: Order, needs: Iterable[Need]) -> bool:
    """The part starts after its order, and what it is made of is not certain to be there by the Start of the order.

    What a supplier is asked for by the later Start would still come too late here, so no answer of his frees the order.
    """
    if not order.start or not part.start or part.start <= order.start:
        return False
    return any(
        n.qty > 0 and n.start > order.start and (n.uncovered > 0 or n.overdue or n.dated_by(order.start) < n.from_dated)
        for n in needs
    )


def step(result: OrderResult, held: Sequence[Wait]) -> Step:
    kinds = {w.kind for w in held}
    for kind, to in (
        (Kind.CHECK, Step.CHECK),
        (Kind.BUY, Step.BUY),
        (Kind.CONFIRM, Step.CONFIRM),
        (Kind.ADVANCE, Step.LATE),
        (Kind.START, Step.LATE),
    ):
        if kind in kinds:
            return to
    return {Status.READY: Step.READY, Status.COVERED: Step.WAY, Status.NONE: Step.NONE}[result.status]


def alone(held: Sequence[Wait]) -> str:
    """The key of the one answer that everything hangs on, or empty (R024).

    A fault frees nothing: what the order waits for after it is put right is not known.
    """
    keys = {w.key for w in held}
    if len(keys) != 1 or any(w.kind in (Kind.CHECK, Kind.START) for w in held):
        return ""
    return keys.pop()


def still_needed(start: date | None, cutoff: date) -> bool:
    """R028: a Start more than 30 days before the day of the files."""
    return start is not None and (cutoff - start).days > OLD_START


def is_late(r: Receipt) -> bool:
    """Its day has passed, and something of it is still open (C24, p14). Of a line of 0 nothing is, and nobody is asked
    about it. A quantity that nobody knows is not 0."""
    return r.overdue and r.qty != 0


def still_coming(r: Receipt, cutoff: date) -> bool:
    """R029: a delivery more than 60 days late. True is the question, not the answer."""
    return bool(is_late(r) and r.scheduled and (cutoff - r.scheduled).days > STILL_COMING)
