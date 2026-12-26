"""Who gets what. One pool for each code and unit, served once, by Start and then by order number (p9, p10)."""

from __future__ import annotations

from collections.abc import Collection, Iterable
from dataclasses import replace
from datetime import date
from decimal import Decimal

from .model import ZERO, Component, Fault, Finding, Inputs, Need, Off, Order, Plan, Pool, Receipt, Stock
from .pairs import Row, check
from .readiness import Line, judge
from .rules import (
    CLOSED_STATES,
    KNOWN_ROUTE,
    OPEN_STATES,
    OVER_STATUSES,
    READY_STATUS,
    TRANSFER_STATUSES,
    VENDORS,
    is_material,
    rank,
    usable_on,
)


def plan(inputs: Inputs) -> Plan:
    findings = [replace(f) for f in inputs.findings]  # they are marked here, and not in what was read
    stock = {s.code: s for s in inputs.stock if s.code}
    orders = _open_orders(inputs.orders, findings)
    pools = _pools(orders, stock, inputs.excluded, findings)
    _take_off(inputs.deductions, pools)
    _faults(pools, findings)
    _receipts(inputs, pools, stock, findings)
    lines: dict[int, list[Line]] = {}
    for pool in pools.values():
        _serve(pool)
        for need in pool.needs:
            lines.setdefault(need.order.row, []).append((pool, need))
    results = judge(inputs, orders, pools, lines, findings)
    _mark(inputs, pools, findings)
    return Plan(inputs.cutoff, pools, results, inputs.receipts, findings)


def _open_orders(orders: list[Order], findings: list[Finding]) -> list[Order]:
    for o in orders:
        if o.state not in OPEN_STATES and o.state not in CLOSED_STATES:
            findings.append(Finding("state_unknown", "orders", o.row, o.ref, detail=o.state or "blank"))
    return [o for o in orders if o.state in OPEN_STATES]


def _mark(inputs: Inputs, pools: dict[tuple[str, str], Pool], findings: list[Finding]) -> None:
    """What was found about an excluded material, and its deliveries in a unit that nobody asks for. What stands in a
    line has its unit. The rest, such as a row of the stock or the code of a BoM, goes with the code: one that is still
    there in another unit is not marked."""
    if not inputs.excluded:
        return
    asked = {p.code for p in pools.values() if not p.excluded}
    there = {s.code for s in inputs.stock if s.uom and (s.code, s.uom) not in inputs.excluded}
    codes = {code for code, _ in inputs.excluded} - asked - there
    for r in inputs.receipts:
        r.excluded = r.excluded or r.code in codes
    for f in findings:
        of_line = f.role == "orders" and f.uom is not None
        f.excluded = (f.code, f.uom) in inputs.excluded or (not of_line and f.code in codes)
        f.excluded = f.excluded or (f.kind == "bom_other" and f.detail in codes)


def _pools(
    orders: list[Order], stock: dict[str, Stock], excluded: Collection[tuple[str, str]], findings: list[Finding]
) -> dict[tuple[str, str], Pool]:
    pools: dict[tuple[str, str], Pool] = {}
    for order in orders:
        if order.start is None:
            findings.append(Finding("no_start", "orders", order.row, order.ref))
        for c in order.components:
            own = stock.get(c.code)
            uom = c.uom or (own.uom if own else "")
            _compare_bom(order, c, uom, findings)
            if c.category and not is_material(c.category):
                continue
            c.excluded = (c.code, uom) in excluded
            for bad, kind in (
                (not c.category, "no_category"),
                (not c.code, "no_code"),
                (c.qty is None, "no_quantity"),
                (not c.uom, "no_unit"),
            ):
                if bad:
                    findings.append(Finding(kind, "orders", c.row, order.ref, c.code, c.name, uom))
            if not c.code or not (c.category or own):
                continue  # nobody can say which material it is, or that it is one: only its order is marked
            category = c.category or (own.category if own else "")
            pool = pools.setdefault((c.code, uom), Pool(c.code, uom, c.name, category, own, excluded=c.excluded))
            if order.unread(c):
                pool.unread += 1  # what it asks for is not known, so the material says so (A40)
            else:
                c.off = ZERO
                pool.needs.append(Need(order, c))
    return pools


def _take_off(deductions: Collection[Off], pools: dict[tuple[str, str], Pool]) -> None:
    """Before anything is given out, so it is as if the reduced row had asked for less (R046)."""
    if not deductions:
        return
    named = {n for x in deductions for n in (x.keep, x.reduce)}
    asks = {n.component.row: n.component for p in pools.values() for n in p.needs if n.component.row in named}
    check(deductions, {row: Row(row, c.code, c.uom, c.qty or ZERO) for row, c in asks.items()})
    for x in deductions:
        asks[x.reduce].off += x.qty


def _faults(pools: dict[tuple[str, str], Pool], findings: list[Finding]) -> None:
    for pool in pools.values():
        if found := _fault(pool):
            pool.fault = Fault(found.kind)
            found.uom = pool.uom
            findings.append(found)


def _compare_bom(order: Order, c: Component, uom: str, findings: list[Finding]) -> None:
    """C44: the BoM columns are only compared. The component's own code and quantity always stand."""
    if not c.bom:
        findings.append(Finding("bom_none", "orders", c.row, order.ref, c.code, c.name, uom))
    elif c.code and c.bom != c.code:
        findings.append(Finding("bom_other", "orders", c.row, order.ref, c.code, c.bom, uom))


def _fault(pool: Pool) -> Finding | None:
    """Why its coverage cannot be worked out, with the file and the row it stands in."""
    s = pool.stock
    if not s:
        return Finding(Fault.NO_STOCK, "stock", None, "", pool.code, pool.uom)
    if s.held is None:
        return Finding(Fault.STOCK_VALUE, "hold", s.hold_row, "", pool.code, pool.uom)
    if not s.uom or s.on_hand is None:
        return Finding(Fault.STOCK_VALUE, "stock", s.row, "", pool.code, pool.uom)
    if s.uom != pool.uom:
        return Finding(Fault.UNIT, "stock", s.row, "", pool.code, f"{pool.uom} in the orders, {s.uom} in the stock")
    return fault_of_turns(pool)


def fault_of_turns(pool: Pool) -> Finding | None:
    """Of those who ask: two with one turn, or one without."""
    seen: dict[tuple, str] = {}
    for need in pool.needs:
        if need.qty <= 0:
            continue
        o, r = need.order, rank(need.order.ref)
        if r is None:
            return Finding(Fault.NO_RANK, "orders", o.row, o.ref, pool.code)
        if (first := seen.setdefault((need.start, r), o.ref)) != o.ref:
            return Finding(Fault.SAME_RANK, "orders", o.row, o.ref, pool.code, f"same number and day as {first}")
    return None


def _receipts(
    inputs: Inputs, pools: dict[tuple[str, str], Pool], stock: dict[str, Stock], findings: list[Finding]
) -> None:
    for r in inputs.receipts:
        r.why_not = _why_not(r, stock)
        r.excluded = (r.code, r.uom) in inputs.excluded
        if r.why_not:
            if r.why_not != "closed" and (r.why_not != "not_ready" or r.status not in TRANSFER_STATUSES):
                # With its quantity: it is the only place where a delivery that nobody counts is still seen (A35).
                detail = ", ".join(
                    x for x in (r.name or r.status, "" if r.qty is None else f"{r.qty:f} {r.uom}".strip()) if x
                )
                findings.append(Finding(f"receipt_{r.why_not}", "receipts", r.row, r.ref, r.code, detail, r.uom))
            continue
        assert r.scheduled and r.qty is not None
        r.counted = True
        r.left = r.qty
        r.overdue = r.scheduled < inputs.cutoff
        r.usable = None if r.overdue else usable_on(r.scheduled)
        if r.destination != KNOWN_ROUTE:
            route = r.destination or "blank"
            findings.append(Finding("receipt_new_route", "receipts", r.row, r.ref, r.code, route, r.uom))
        if pool := pools.get((r.code, r.uom)):
            pool.receipts.append(r)


def _why_not(r: Receipt, stock: dict[str, Stock]) -> str:
    if r.status in OVER_STATUSES:
        return "closed"
    if r.status != READY_STATUS:
        return "not_ready"
    if r.source != VENDORS:
        return "not_vendor"
    if not r.code:
        return "no_code"
    if r.qty is None or not r.uom:
        return "no_quantity"
    if r.scheduled is None:
        return "no_date"
    if (s := stock.get(r.code)) and s.uom and s.uom != r.uom:
        return "unit"
    return ""


def turn(order: Order) -> tuple[date, tuple[int, int], str]:
    """R004: by Start and then by number."""
    return order.start or date.max, rank(order.ref) or (0, 0), order.ref


def in_turn(pool: Pool) -> None:
    """Whoever asks, and the deliveries: the overdue ones by their day, then the others by the day they can be used."""
    pool.needs.sort(key=lambda n: (*turn(n.order), n.component.row))
    pool.receipts.sort(key=lambda r: (not r.overdue, r.scheduled if r.overdue else r.usable, r.row))


def _serve(pool: Pool) -> None:
    in_turn(pool)
    if pool.fault:
        return  # nothing is given out: the coverage is unknown, not zero
    share(pool.needs, pool.opening or ZERO)
    cover(pool)


def share(queue: Iterable[Need], left: Decimal) -> None:
    """The stock, to each in the queue as much as is left of it."""
    for need in queue:
        need.from_stock = min(left, need.qty)
        left -= need.from_stock


def cover(pool: Pool) -> None:
    """The deliveries, to each in turn for what stock does not cover."""
    late = [r for r in pool.receipts if r.overdue]
    dated = [r for r in pool.receipts if not r.overdue]
    for need in pool.needs:
        ask = _take(late, need.qty - need.from_stock, need.overdue)
        need.uncovered = _take(dated, ask, need.dated)


def _take(lots: list[Receipt], ask: Decimal, into: list[tuple[Receipt, Decimal]]) -> Decimal:
    """Takes from the lots in order, and gives back what is still asked for."""
    while ask > 0 and lots:
        lot = lots[0]
        q = min(lot.left, ask)
        if q > 0:
            into.append((lot, q))
            lot.left -= q
            ask -= q
        if lot.left <= 0:
            lots.pop(0)
    return ask
