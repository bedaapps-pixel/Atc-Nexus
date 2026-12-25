"""If material changed hands: two answers that are only looked at (R025, R026).

`let_go`: which orders could start if this one gave its stock back. `move`: what happens to both orders and to every
other when one gives a quantity to the other. `take_off`: the same look at a deduction before it is approved (R046).
`gather`: all that others could hand to one order without losing by it (the owner, 25 December 2026). `come_on`: who
could start when if a supplier kept what they promise. `without`: at materials before they are excluded (R042). All work
on copies of the materials they touch: the plan stays as it is, and nobody else is told. What an order may take, its
state and its step come from `allocate`, `readiness` and `steps`.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal
from enum import StrEnum

from .allocate import cover, fault_of_turns, in_turn, share, turn
from .model import SEVERITY, ZERO, Fault, Need, Off, Order, Plan, Pool, Status
from .readiness import Line, family_of, faults_of, judge_line, judge_orders, linked, usable_after
from .rules import usable_on
from .steps import Kind, Step, Wait, step, waits_of

type Key = tuple[str, str]  # the code and the unit of a material


@dataclass(slots=True, frozen=True)
class Sheet:
    """What is read of a plan. `sheet` gives it for a plan just worked out, a page makes it from the kept rows.

    The last two are asked while the answer is worked out, so that only what is touched has to be read.
    """

    cutoff: date
    orders: Mapping[int, Order]  # every open order by its row; its components are not looked at
    children: Mapping[int, Sequence[Order]]  # by row: the orders that make a part for it
    faults: Mapping[int, tuple[str, ...]]  # by row: `faults_of` the order itself, where there are any
    pools: Callable[[Collection[Key]], Iterable[Pool]]  # whole: everyone who asks, and every delivery that counts
    # By row of the order: its needs, each with its material. Of that material the fault, the stock and the deliveries
    # that count have to be there; who else asks for it does not.
    lines: Callable[[Collection[int]], Mapping[int, Sequence[Line]]]


@dataclass(slots=True, frozen=True)
class Stand:
    """How an order stands."""

    step: Step
    status: Status
    ready: date | None
    late_days: int | None
    waits: list[Wait]


@dataclass(slots=True, frozen=True)
class Change:
    order: Order
    before: Stand
    after: Stand

    @property
    def told(self) -> bool:
        """Its step or the day it can start is another one."""
        return (self.before.step, self.before.ready) != (self.after.step, self.after.ready)

    @property
    def held_otherwise(self) -> bool:
        """It waits for another thing or another quantity, or its state of page 12 is another one."""
        return (self.before.status, _said(self.before.waits)) != (self.after.status, _said(self.after.waits))


@dataclass(slots=True, frozen=True)
class LetGo:
    order: Change
    holds: dict[Key, Decimal]  # what the order and its parts orders have from stock
    starts: list[Change]  # held before, ready now
    others: list[Change]  # every other order whose step or day changes, its parts orders too
    same_step: list[Change]  # step and day stay, what holds it does not
    pools: list[Pool]  # the touched materials as they would be given out


@dataclass(slots=True, frozen=True)
class Move:
    giver: Change
    receiver: Change
    others: list[Change]
    same_step: list[Change]
    pools: list[Pool]


@dataclass(slots=True, frozen=True)
class TakenOff:
    changes: list[Change]  # the orders that were asked about, and every other one that stands otherwise, in their turn
    before: list[Pool]
    after: list[Pool]  # the touched materials as they would be given out, in the same order


@dataclass(slots=True, frozen=True)
class Handed:
    """One material that another order could hand over."""

    giver: Order
    receiver: Order  # the order that was asked about, or one that makes a part for it
    material: Key
    qty: Decimal


@dataclass(slots=True, frozen=True)
class Gathered:
    order: Change  # `after`: as it would stand with all that is handed over
    moves: list[Handed]
    givers: dict[int, Change]  # by row
    pools: dict[Key, Pool]  # the touched materials as they would be given out


@dataclass(slots=True, frozen=True)
class Giver:
    order: Order
    holds: Decimal
    could_give: Decimal  # as much of it as the other order has not from stock


class Why(StrEnum):
    """Why a move is refused, the first that is true."""

    SAME_ORDER = "same_order"
    QUANTITY = "quantity"  # not above zero
    UNIT = "unit"  # one of the two asks for this material in another unit
    NOT_ASKED = "not_asked"  # the receiver does not ask for it
    FAULT = "fault"  # nothing of this material is given out
    HOLDS = "holds"  # more than the giver has from stock
    LACKS = "lacks"  # more than the receiver still needs


class Refused(Exception):
    def __init__(self, why: Why, most: Decimal | None = None):
        super().__init__(why.value)
        self.why, self.most = why, most  # `most`: what could be moved


def sheet(plan: Plan) -> Sheet:
    orders = {r.order.row: r.order for r in plan.orders}
    lines: dict[int, list[Line]] = defaultdict(list)
    for pool in plan.pools.values():
        for need in pool.needs:
            lines[need.order.row].append((pool, need))
    return Sheet(
        plan.cutoff,
        orders,
        linked(list(orders.values())),
        {row: found for row, o in orders.items() if (found := faults_of(o))},
        lambda keys: [plan.pools[key] for key in keys],
        lambda rows: {row: lines[row] for row in rows if row in lines},
    )


def let_go(of: Sheet, row: int) -> LetGo:
    """The order and its parts orders stand last for the stock they hold. For the deliveries they keep their turn."""
    family = {m.row for m in family_of(of.orders[row], of.children)}
    holds: dict[Key, Decimal] = defaultdict(lambda: ZERO)
    for lines in of.lines(family).values():
        for pool, need in lines:
            if need.from_stock > 0:
                holds[pool.code, pool.uom] += need.from_stock
    before = list(of.pools(holds))
    after = [_copy(pool) for pool in before]
    for pool in after:
        share(sorted(pool.needs, key=lambda n: n.order.row in family), pool.opening or ZERO)
        cover(pool)
    changes = _changes(of, before, after, [row])
    starts = [c for c in changes.values() if c.before.waits and c.after.step is Step.READY]
    first = {row, *(c.order.row for c in starts)}
    return LetGo(changes[row], dict(holds), starts, *_rest(changes, first), after)


def move(of: Sheet, giver: int, receiver: int, material: Key, qty: Decimal) -> Move:
    """The quantity goes from the stock share of one order to that of the other. Every other stock share stays, and
    the deliveries are given out again, to each in turn (R004)."""
    if giver == receiver:
        raise Refused(Why.SAME_ORDER)
    if not (qty.is_finite() and qty > 0):
        raise Refused(Why.QUANTITY)
    lines = of.lines([giver, receiver])
    gives, gets = (_own(lines.get(row, ()), material) for row in (giver, receiver))
    if gives is None or gets is None:
        raise Refused(Why.UNIT)
    if not gets:
        raise Refused(Why.NOT_ASKED)
    before = list(of.pools([material]))
    if before[0].fault:
        raise Refused(Why.FAULT)
    holds, lacks = sum((n.from_stock for n in gives), ZERO), _lacks(gets)
    if qty > holds:
        raise Refused(Why.HOLDS, min(holds, lacks))
    if qty > lacks:
        raise Refused(Why.LACKS, lacks)
    after = _handed(before[0], giver, receiver, qty)
    assert after  # that it has so much was asked above
    changes = _changes(of, before, [after], [giver, receiver])
    return Move(changes[giver], changes[receiver], *_rest(changes, {giver, receiver}), [after])


def take_off(of: Sheet, offs: Collection[Off], materials: Collection[Key], asked: Collection[int]) -> TakenOff:
    """What becomes of everyone when these quantities are taken off, by the way the calculation would go
    (`allocate.plan`): the reduced rows ask for less, and what they touch is given out from the start. The caller has
    held them against the rows (`pairs.check`)."""
    less: dict[int, Decimal] = defaultdict(lambda: ZERO)
    for x in offs:
        less[x.reduce] += x.qty
    before = list(of.pools(materials))
    after = [_copy(pool) for pool in before]
    for pool in after:
        for n in pool.needs:
            if n.component.row in less:
                n.component = replace(n.component, off=n.component.off + less[n.component.row])
            n.from_stock = n.uncovered = ZERO
        if pool.fault in (Fault.SAME_RANK, Fault.NO_RANK):  # the others do not come from who asks
            found = fault_of_turns(pool)
            pool.fault = Fault(found.kind) if found else None
        if not pool.fault:
            share(pool.needs, pool.opening or ZERO)
            cover(pool)
    changes = _changes(of, before, after, asked)
    told = [c for row, c in changes.items() if row in asked or c.told or c.held_otherwise]
    return TakenOff(told, before, after)


def givers(of: Sheet, receiver: int, material: Key) -> list[Giver]:
    """Who has this material from stock and waits for something else. Whoever has all of what is missing stands first,
    and among those whoever starts last.

    They all come before the receiver: as long as it lacks something, nobody after it has any from stock (R004). The
    orders that make its parts are none of them: it waits for these too, so it would gain nothing (R023).
    """
    lacks = _lacks(_own(of.lines([receiver]).get(receiver, ()), material) or [])
    if lacks <= 0:
        return []
    holds: dict[int, Decimal] = defaultdict(lambda: ZERO)
    for pool in of.pools([material]):
        for need in pool.needs:
            if need.from_stock > 0 and need.order.row != receiver:
                holds[need.order.row] += need.from_stock
    for row in _families(of, [receiver])[receiver]:
        holds.pop(row.row, None)
    families = _families(of, holds)
    waits = waits_of(holds, families, of.children, of.lines(families), of.faults)
    found = [
        Giver(of.orders[row], held, min(held, lacks))
        for row, held in holds.items()
        if any(w.need is None or (w.need.component.code, w.need.component.uom) != material for w in waits[row])
    ]
    return sorted(found, key=lambda g: (g.could_give >= lacks, turn(g.order)), reverse=True)


ASKED_FOR = (Kind.BUY, Kind.CONFIRM, Kind.ADVANCE)
GIVERS_TRIED = 8  # for one material: each is worked out by itself


def gather(of: Sheet, row: int) -> Gathered:
    """What holds the order and could come from another one: of somebody who has all that is missing from stock, waits
    for something else anyway, and stands no worse and no later without it. Of several whoever starts last. Nobody else
    may lose by it either, and not the order itself. Of a material whose figures do not agree nothing is proposed."""
    held = _changes(of, [], [], [row])[row].before.waits
    doubted = {w.need.component.row for w in held if w.need and w.kind is Kind.CHECK}
    asked = dict.fromkeys(
        (w.via.row, (w.need.component.code, w.need.component.uom))
        for w in held
        if w.need and w.kind in ASKED_FOR and w.need.component.row not in doubted
    )
    was = {(pool.code, pool.uom): pool for pool in of.pools(list(dict.fromkeys(key for _, key in asked)))}
    # All that is asked below is read here in one go: whoever has some of it, with their parts orders.
    have = {n.order.row for pool in was.values() for n in pool.needs if n.from_stock > 0}
    of.lines({m.row for row in have for m in family_of(of.orders[row], of.children)})
    own = {m.row for m in family_of(of.orders[row], of.children)}  # they work for the same day, so nothing is won
    now: dict[Key, Pool] = {}
    moves: list[Handed] = []
    for via, key in asked:
        lacks = _lacks(n for n in now.get(key, was[key]).needs if n.order.row == via)
        if lacks <= 0:
            continue
        whole = [g for g in givers(of, via, key) if g.holds >= lacks and g.order.row not in own]
        for g in whole[:GIVERS_TRIED]:
            after = _handed(now.get(key, was[key]), g.order.row, via, lacks)
            if after and not any(map(_loses, _changes(of, [was[key]], [after], [row]).values())):
                now[key] = after
                moves.append(Handed(g.order, of.orders[via], key, lacks))
                break
    rows = [row, *(m.giver.row for m in moves)]
    changes = _changes(of, [was[key] for key in now], now.values(), rows)
    return Gathered(changes[row], moves, {m.giver.row: changes[m.giver.row] for m in moves}, now)


def _handed(pool: Pool, giver: int, receiver: int, qty: Decimal) -> Pool | None:
    """The material after so much of its stock went from one order to the other. None: it has not that much any more."""
    after = _copy(pool)
    for row, more in ((giver, -qty), (receiver, qty)):  # an order with two lines of it: in their turn, as always
        own = [n for n in after.needs if n.order.row == row]
        has = sum((n.from_stock for n in own), more)
        if has < 0:
            return None
        share(own, has)
    cover(after)
    return after


def _loses(c: Change) -> bool:
    """It would stand worse, or start later or on a day that nobody knows any more."""
    ready, then = c.before.ready, c.after.ready
    worse = SEVERITY[c.after.status] < SEVERITY[c.before.status]
    return worse or (ready is not None and (then is None or then > ready))


@dataclass(slots=True, frozen=True)
class Promised:
    """So much of these lines of the deliveries comes on another day than the files say."""

    material: Key
    receipts: tuple[int, ...]  # by row: the lines it is about, one purchase order and one material
    qty: Decimal
    day: date


def come_on(of: Sheet, promised: Sequence[Promised]) -> list[Change]:
    """Everyone who would stand otherwise with these days, in their turn. What is not promised keeps its day. Of a
    material whose figures do not agree nothing is given out, so nothing is said."""
    by_material: dict[Key, list[Promised]] = defaultdict(list)
    for p in promised:
        by_material[p.material].append(p)
    before = [pool for pool in of.pools(list(by_material)) if not pool.fault]
    after = [_on_other_days(pool, by_material[pool.code, pool.uom]) for pool in before]
    changes = _changes(of, before, after, []).values()
    return [c for c in changes if c.told or c.held_otherwise]


def _on_other_days(of: Pool, promised: Iterable[Promised]) -> Pool:
    pool, new = _copy(of), -1  # a part of a line is a delivery of its own, with a row that no file has
    for p in sorted(promised, key=lambda p: p.day):
        left = p.qty
        for r in [r for r in pool.receipts if r.row in p.receipts]:
            part = min(left, r.left)
            if part <= 0:
                continue
            more = replace(r, row=new, qty=part, left=part, scheduled=p.day, usable=usable_on(p.day), overdue=False)
            pool.receipts.append(more)
            r.left, left, new = r.left - part, left - part, new - 1
    in_turn(pool)
    cover(pool)
    return pool


def makes_late(pool: Pool, late: Promised, above: Mapping[int, Collection[Order]]) -> list[Order]:
    """Who has all of this material in time as it stands, and not when this comes on that day, in their turn. `above`:
    by row an order and those that it makes a part for."""

    def waits(p: Pool) -> dict[int, Order]:
        return {o.row: o for n in p.needs for o in above[n.order.row] if usable_after(n, o.start)}

    before, after = waits(pool), waits(_on_other_days(pool, [late]))
    return sorted((o for row, o in after.items() if row not in before), key=turn)


def without(
    of: Sheet, rows: Collection[int], excluded: Collection[Key], readable: Collection[int]
) -> list[tuple[Order, Stand]]:
    """How each of these orders stands when these materials are excluded as well (R042), in their turn. `readable`: the
    orders of which every line that cannot be read is of one of them."""
    families = _families(of, rows)
    lines = of.lines(families)
    then = {row: [x for x in own if (x[0].code, x[0].uom) not in excluded] for row, own in lines.items()}
    faults = {
        row: tuple(why for why in own if why != "line_unread" or row not in readable) for row, own in of.faults.items()
    }
    stands = _stands(replace(of, faults=faults), rows, families, then)
    return [(of.orders[row], stands[row]) for row in sorted(rows, key=lambda row: turn(of.orders[row]))]


def _own(lines: Iterable[Line], material: Key) -> list[Need] | None:
    """What an order asks of this material. None when it asks for it in another unit only."""
    own = [n for pool, n in lines if (pool.code, pool.uom) == material]
    return None if not own and any(pool.code == material[0] for pool, _ in lines) else own


def _lacks(needs: Iterable[Need]) -> Decimal:
    return sum((n.qty - n.from_stock for n in needs), ZERO)


def _copy(pool: Pool) -> Pool:
    """The material with every delivery whole again. The stock shares are still those of the plan."""
    out = replace(
        pool,
        needs=[replace(n, overdue=[], dated=[]) for n in pool.needs],
        receipts=[replace(r, left=r.qty or ZERO) for r in pool.receipts],
    )
    in_turn(out)
    return out


def _families(of: Sheet, rows: Iterable[int]) -> dict[int, list[Order]]:
    """The families of these orders and of everyone in them, by row."""
    members = {m.row: m for row in rows for m in family_of(of.orders[row], of.children)}
    return {row: family_of(m, of.children) for row, m in members.items()}


def _changes(of: Sheet, before: Iterable[Pool], after: Iterable[Pool], asked: Iterable[int]) -> dict[int, Change]:
    """The orders that were asked about, whoever gets other shares, and every order above them: before and after."""
    was = {n.component.row: (pool.fault, *_shares(n)) for pool in before for n in pool.needs}
    new: dict[int, Need] = {}
    for pool in after:
        for need in pool.needs:
            if (pool.fault, *_shares(need)) != was[need.component.row]:
                need.status, need.reason = judge_line(pool, need)
                new[need.component.row] = need
    above = defaultdict(list)
    for parent, parts in of.children.items():
        for part in parts:
            above[part.row].append(parent)
    rows = dict.fromkeys([*asked, *(n.order.row for n in new.values())])
    queue = list(rows)
    for row in queue:
        for parent in above.get(row, ()):
            if parent not in rows:
                rows[parent] = None
                queue.append(parent)
    families = _families(of, rows)
    lines = of.lines(families)
    now_of = {(pool.code, pool.uom): pool for pool in after}
    then = {
        row: [(now_of.get((pool.code, pool.uom), pool), new.get(n.component.row, n)) for pool, n in own]
        for row, own in lines.items()
    }
    old, now = _stands(of, rows, families, lines), _stands(of, rows, families, then)
    ordered = sorted(rows, key=lambda row: turn(of.orders[row]))
    return {row: Change(of.orders[row], old[row], now[row]) for row in ordered}


def _shares(n: Need) -> tuple:
    return n.qty, n.from_stock, [(r.row, q) for r, q in n.overdue], [(r.row, q) for r, q in n.dated]


def _stands(
    of: Sheet, rows: Collection[int], families: Mapping[int, list[Order]], lines: Mapping[int, Sequence[Line]]
) -> dict[int, Stand]:
    waits = waits_of(rows, families, of.children, lines, of.faults)
    results = judge_orders(rows, families, lines, of.faults, of.cutoff, [])
    return {
        row: Stand(step(r, waits[row]), r.status, r.ready, r.late_days, waits[row])
        for row, r in zip(rows, results, strict=True)
    }


def _said(waits: Iterable[Wait]) -> set[tuple]:
    return {
        (w.kind, w.key, w.via.row, w.need and w.need.component.row, w.receipt and w.receipt.row, w.qty) for w in waits
    }


def _rest(changes: Mapping[int, Change], named: Collection[int]) -> tuple[list[Change], list[Change]]:
    rest = [c for row, c in changes.items() if row not in named]
    return [c for c in rest if c.told], [c for c in rest if not c.told and c.held_otherwise]
