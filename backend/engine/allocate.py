"""Who gets what. One pool for each code and unit, served once, by Start and then by order number (p9, p10)."""

from __future__ import annotations

from collections import Counter
from decimal import Decimal

from .model import ZERO, Component, Fault, Finding, Inputs, Need, Order, Plan, Pool, Receipt, Stock
from .readiness import judge
from .rules import (
    CLOSED_STATES,
    KNOWN_ROUTE,
    OPEN_STATES,
    READY_STATUS,
    TRANSFER_STATUSES,
    VENDORS,
    is_material,
    rank,
    usable_on,
)


def plan(inputs: Inputs) -> Plan:
    findings = list(inputs.findings)
    stock = {s.code: s for s in inputs.stock if s.code}
    orders = _open_orders(inputs.orders, findings)
    pools = _pools(orders, stock, findings)
    _receipts(inputs, pools, stock, findings)
    needs: dict[int, list[Need]] = {}
    for pool in pools.values():
        _serve(pool)
        for need in pool.needs:
            needs.setdefault(need.order.row, []).append(need)
    results = judge(inputs, orders, pools, needs, findings)
    return Plan(inputs.cutoff, pools, results, inputs.receipts, findings)


def _open_orders(orders: list[Order], findings: list[Finding]) -> list[Order]:
    for o in orders:
        if o.state not in OPEN_STATES and o.state not in CLOSED_STATES:
            findings.append(Finding("state_unknown", "orders", o.row, o.ref, detail=o.state or "blank"))
    return [o for o in orders if o.state in OPEN_STATES]


def unread(order: Order, c: Component) -> bool:
    """A material line that cannot be given supply, because the file does not say how much, of what or when."""
    return c.qty is None or not c.code or not c.uom or order.start is None


def _pools(orders: list[Order], stock: dict[str, Stock], findings: list[Finding]) -> dict[tuple[str, str], Pool]:
    pools: dict[tuple[str, str], Pool] = {}
    missing: Counter[str] = Counter()
    for order in orders:
        if order.start is None:
            findings.append(Finding("no_start", "orders", order.row, order.ref))
        for c in order.components:
            _compare_bom(order, c, findings)
            if not is_material(c.category):
                if not c.category:
                    findings.append(Finding("no_category", "orders", c.row, order.ref, c.code, c.name))
                continue
            if unread(order, c):
                missing[c.code] += 1
                for bad, kind in ((not c.code, "no_code"), (c.qty is None, "no_quantity"), (not c.uom, "no_unit")):
                    if bad:
                        findings.append(Finding(kind, "orders", c.row, order.ref, c.code, c.name))
                continue
            pool = pools.setdefault((c.code, c.uom), Pool(c.code, c.uom, c.name, c.category, stock.get(c.code)))
            pool.needs.append(Need(order, c))
    for (code, _), pool in pools.items():
        pool.unread = missing.get(code, 0)
        pool.fault, order = _fault(pool)
        if order:
            findings.append(Finding(pool.fault or "", "orders", order.row, order.ref, code, pool.uom))
        elif pool.fault:
            findings.append(Finding(pool.fault, "stock", pool.stock.row if pool.stock else None, "", code, pool.uom))
    return pools


def _compare_bom(order: Order, c: Component, findings: list[Finding]) -> None:
    """C44: the BoM columns are only compared. The component's own code and quantity always stand."""
    if not c.bom:
        findings.append(Finding("bom_none", "orders", c.row, order.ref, c.code, c.name))
    elif c.code and c.bom != c.code:
        findings.append(Finding("bom_other", "orders", c.row, order.ref, c.code, c.bom))


def _fault(pool: Pool) -> tuple[Fault | None, Order | None]:
    """What is wrong, and in which order when it is not the stock."""
    if not pool.stock:
        return Fault.NO_STOCK, None
    if not pool.stock.uom or pool.stock.on_hand is None or pool.stock.held is None:
        return Fault.STOCK_VALUE, None
    if pool.stock.uom != pool.uom:
        return Fault.UNIT, None
    seen: dict[tuple, str] = {}
    for need in pool.needs:
        if need.qty <= 0:
            continue
        r = rank(need.order.ref)
        if r is None:
            return Fault.NO_RANK, need.order
        if seen.setdefault((need.start, r), need.order.ref) != need.order.ref:
            return Fault.SAME_RANK, need.order
    return None, None


def _receipts(
    inputs: Inputs, pools: dict[tuple[str, str], Pool], stock: dict[str, Stock], findings: list[Finding]
) -> None:
    for r in inputs.receipts:
        r.why_not = _why_not(r, stock)
        if r.why_not:
            if r.why_not != "not_ready" or r.status not in TRANSFER_STATUSES:
                findings.append(Finding(f"receipt_{r.why_not}", "receipts", r.row, r.ref, r.code, r.name or r.status))
            continue
        assert r.scheduled and r.qty is not None
        r.counted = True
        r.left = r.qty
        r.overdue = r.scheduled < inputs.cutoff
        r.usable = None if r.overdue else usable_on(r.scheduled)
        if r.destination != KNOWN_ROUTE:
            findings.append(Finding("receipt_new_route", "receipts", r.row, r.ref, r.code, r.destination or "blank"))
        if pool := pools.get((r.code, r.uom)):
            pool.receipts.append(r)
    for pool in pools.values():
        pool.receipts.sort(key=lambda r: (not r.overdue, r.scheduled if r.overdue else r.usable, r.row))


def _why_not(r: Receipt, stock: dict[str, Stock]) -> str:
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


def _serve(pool: Pool) -> None:
    pool.needs.sort(key=lambda n: (n.start, rank(n.order.ref) or (0, 0), n.order.ref, n.component.row))
    if pool.fault:
        return  # nothing is given out: the coverage is unknown, not zero
    left = pool.opening or ZERO
    late = [r for r in pool.receipts if r.overdue]
    dated = [r for r in pool.receipts if not r.overdue]
    for need in pool.needs:
        ask = need.qty
        need.from_stock = min(left, ask)
        left -= need.from_stock
        ask -= need.from_stock
        ask = _take(late, ask, need.overdue)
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
