"""Central allocation ledger (C3, C16–C18, C23–C28, C35).

One deterministic pass per exact (code, unit) pool:
opening stock -> overdue credit -> dated receipts -> uncovered.
Filters, exclusions and views never re-run this pass (C5).
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

from .dates import is_overdue, month_start, usable_date
from .model import (
    ZERO,
    Allocation,
    ComponentLine,
    DemandAdjustment,
    DemandResult,
    LineIssue,
    Lot,
    MaterialKey,
    Order,
    Pool,
    PoolStatus,
    ReceiptLine,
    SnapshotInput,
    StockRow,
    plain,
)
from .priority import order_rank
from .rules import (
    CATEGORY_SEPARATOR,
    ELIGIBLE_MO_STATES,
    MATERIAL_ROOTS,
    READY_STATUS,
    SUPPLY_TOLERANCE,
    VENDOR_LOCATION,
)


def category_root(category: str | None) -> str | None:
    if not category:
        return None
    return category.split(CATEGORY_SEPARATOR, 1)[0].strip()


def is_material(category: str | None) -> bool:
    return category_root(category) in MATERIAL_ROOTS


def is_eligible_order(order: Order) -> bool:
    return order.state in ELIGIBLE_MO_STATES


@dataclass
class ReceiptIssue:
    receipt: ReceiptLine
    reason: str


@dataclass
class AllocationPlan:
    snapshot_date: date
    pools: dict[MaterialKey, Pool]
    orders: dict[str, Order]
    components_by_order: dict[str, list[ComponentLine]]
    demand_by_id: dict[str, DemandResult]
    line_issues: list[LineIssue] = field(default_factory=list)
    receipt_issues: list[ReceiptIssue] = field(default_factory=list)
    unplanned_receipts: list[ReceiptLine] = field(default_factory=list)
    adjustment_errors: list[str] = field(default_factory=list)

    @property
    def eligible_orders(self) -> list[Order]:
        return [o for o in self.orders.values() if is_eligible_order(o)]


# ------------------------------------------------------------------ helpers


def _adjustments(
    adjustments: list[DemandAdjustment], lines: dict[str, tuple[ComponentLine, MaterialKey]]
) -> tuple[dict[str, Decimal], list[str]]:
    """Validate approved overlap evidence (C7). Returns deduction per reduced line."""
    errors: list[str] = []
    deduction: dict[str, Decimal] = defaultdict(lambda: ZERO)
    retained: dict[str, Decimal] = defaultdict(lambda: ZERO)
    seen: set[tuple[str, str]] = set()
    keep_ids = {a.keep_line_id for a in adjustments}
    reduce_ids = {a.reduce_line_id for a in adjustments}
    for adj in adjustments:
        label = f"{adj.keep_line_id}->{adj.reduce_line_id}"
        keep, red = lines.get(adj.keep_line_id), lines.get(adj.reduce_line_id)
        if keep is None or red is None:
            errors.append(f"{label}: line not found among eligible requirements")
        elif adj.keep_line_id == adj.reduce_line_id:
            errors.append(f"{label}: self-link")
        elif keep[1] != red[1]:
            errors.append(f"{label}: code or unit differ")
        elif adj.qty <= 0:
            errors.append(f"{label}: quantity must be positive")
        elif not adj.evidence.strip():
            errors.append(f"{label}: evidence required")
        elif (adj.keep_line_id, adj.reduce_line_id) in seen:
            errors.append(f"{label}: duplicate link")
        elif adj.reduce_line_id in keep_ids or adj.keep_line_id in reduce_ids:
            errors.append(f"{label}: chained adjustment")
        else:
            seen.add((adj.keep_line_id, adj.reduce_line_id))
            red_qty = red[0].qty or ZERO
            keep_qty = keep[0].qty or ZERO
            # Neither line may stand behind more than its own original quantity, over all its links.
            room = min(red_qty - deduction[adj.reduce_line_id], keep_qty - retained[adj.keep_line_id])
            taken = max(ZERO, min(adj.qty, room))
            deduction[adj.reduce_line_id] += taken
            retained[adj.keep_line_id] += taken
    return dict(deduction), errors


def _stock_index(rows: list[StockRow]) -> dict[str, list[StockRow]]:
    index: dict[str, list[StockRow]] = defaultdict(list)
    for r in rows:
        if r.code:
            index[r.code].append(r)
    return index


def _set_opening(pool: Pool, stock: dict[str, list[StockRow]], holds: dict[str, list[StockRow]]) -> None:
    code, uom = pool.key
    rows = stock.get(code, [])
    match = [r for r in rows if r.uom == uom]
    if not rows:
        pool.status = PoolStatus.UNKNOWN_STOCK
        pool.reasons.append("No inventory row for this code: stock is unknown")
        return
    if not match:
        units = ", ".join(sorted({r.uom or "?" for r in rows}))
        pool.status = PoolStatus.UNKNOWN_STOCK
        pool.reasons.append(f"Inventory unit {units} differs from demand unit {uom}: stock is unknown")
        return
    on_hand = sum((r.on_hand for r in match), ZERO)
    controls = [r.incoming for r in match]
    pool.on_hand = on_hand
    pool.incoming_control = None if any(c is None for c in controls) else sum(controls, ZERO)  # type: ignore[arg-type]
    pool.name = pool.name or match[0].name
    hold_rows = holds.get(code, [])
    same = [h for h in hold_rows if h.uom == uom]
    if hold_rows and not same:
        pool.status = PoolStatus.UNKNOWN_STOCK
        pool.reasons.append("QC hold unit differs from inventory unit: usable stock is unknown")
        return
    pool.hold = sum((h.on_hand for h in same), ZERO)
    net = on_hand - pool.hold
    pool.opening = max(ZERO, net)
    if net < 0:
        pool.reasons.append(f"Signed On Hand less QC hold is {plain(net)}; opening supply set to 0 (C29)")


def stock_position(key: MaterialKey, stock: list[StockRow], holds: list[StockRow]) -> Pool:
    """Opening stock for a material without demand, by the same rules as planned materials."""
    pool = Pool(key=key)
    _set_opening(pool, _stock_index(stock), _stock_index(holds))
    return pool


def _receipt_problem(r: ReceiptLine) -> str | None:
    if (r.status or "") != READY_STATUS:
        return f"Status {r.status or 'blank'} is not Ready"
    if (r.source_location or "") != VENDOR_LOCATION:
        return f"Source {r.source_location or 'blank'} is not a vendor location"
    if not r.code:
        return "Missing material code"
    if not r.uom:
        return "Missing unit"
    if r.qty is None or r.qty <= 0:
        return "Missing or non-positive open quantity"
    if r.scheduled is None:
        return "Missing scheduled date"
    return None


# ------------------------------------------------------------------ main


def allocate(inp: SnapshotInput) -> AllocationPlan:
    snap = inp.snapshot_date
    first_month = month_start(snap)
    orders = {o.ref: o for o in inp.orders}
    by_order: dict[str, list[ComponentLine]] = defaultdict(list)
    for c in inp.components:
        by_order[c.order_ref].append(c)

    pools: dict[MaterialKey, Pool] = {}
    issues: list[LineIssue] = []
    candidates: list[tuple[ComponentLine, Order, MaterialKey]] = []

    for line in inp.components:
        order = orders.get(line.order_ref)
        if order is None or not is_eligible_order(order) or not is_material(line.category):
            continue
        if not line.code:
            if line.qty is None or line.qty != 0:
                issues.append(LineIssue(line, order.ref, "Material line without Internal Reference (D54)"))
            continue
        if not line.uom:
            issues.append(LineIssue(line, order.ref, "Material line without unit of measure"))
            continue
        key = (line.code, line.uom)
        pool = pools.get(key)
        if pool is None:
            pool = pools[key] = Pool(key=key, name=line.name, category=line.category)
        if line.qty is None:
            issues.append(LineIssue(line, order.ref, "Material quantity is unknown"))
            continue
        if line.qty < 0:
            issues.append(LineIssue(line, order.ref, "Negative material quantity"))
            continue
        if line.qty == 0:
            pool.zero_lines.append(line)  # C32: visible, consumes nothing
            continue
        if order.start is None:
            pool.status = PoolStatus.UNRESOLVED_PRIORITY
            pool.reasons.append(f"{order.ref} has no Start date (C1)")
            continue
        candidates.append((line, order, key))

    deduction, adj_errors = _adjustments(
        inp.adjustments, {line.id: (line, key) for line, _, key in candidates}
    )

    demand_by_id: dict[str, DemandResult] = {}
    for line, order, key in candidates:
        assert order.start is not None and line.qty is not None
        backlog = order.start < first_month
        d = DemandResult(
            line=line,
            order=order,
            key=key,
            start=order.start,
            bucket_month=first_month if backlog else month_start(order.start),
            backlog=backlog,
            original_qty=line.qty,
            required=line.qty - deduction.get(line.id, ZERO),
        )
        pools[key].demand.append(d)
        demand_by_id[line.id] = d

    stock = _stock_index(inp.stock)
    holds = _stock_index(inp.holds)
    for pool in pools.values():
        status_before = pool.status
        _set_opening(pool, stock, holds)
        if status_before is PoolStatus.UNRESOLVED_PRIORITY and pool.status is PoolStatus.OK:
            pool.status = status_before

    # Receipts (C23–C27, C43)
    plan_codes: dict[str, set[str]] = defaultdict(set)
    for code, uom in pools:
        plan_codes[code].add(uom)
    receipt_issues: list[ReceiptIssue] = []
    unplanned: list[ReceiptLine] = []
    for r in inp.receipts:
        problem = _receipt_problem(r)
        if problem:
            receipt_issues.append(ReceiptIssue(r, problem))
            continue
        assert r.code and r.uom and r.scheduled and r.qty is not None
        key = (r.code, r.uom)
        pool = pools.get(key)
        if pool is None:
            if r.code in plan_codes:
                for uom in plan_codes[r.code]:
                    other = pools[(r.code, uom)]
                    other.supply_flags.append(f"Receipt {r.transfer_ref} row {r.row} uses unit {r.uom}, not {uom}")
                    other.supply_risk.add("undercount")
                receipt_issues.append(ReceiptIssue(r, "Unit differs from demand unit"))
            else:
                unplanned.append(r)
            continue
        overdue = is_overdue(r.scheduled, snap)
        pool.lots.append(Lot(r, overdue, None if overdue else usable_date(r.scheduled), r.qty))

    for pool in pools.values():
        if pool.on_hand is not None:
            control = pool.incoming_control
            if control is None:
                pool.supply_flags.append("Inventory Incoming control is missing")
                pool.supply_risk |= {"overcount", "undercount"}
            elif abs(pool.transfer_total - control) > SUPPLY_TOLERANCE:
                pool.supply_flags.append(
                    f"Transfer incoming {plain(pool.transfer_total)} differs from inventory Incoming {plain(control)}"
                )
                pool.supply_risk.add("overcount" if pool.transfer_total > control else "undercount")
        _order_demand(pool)
        if pool.status is PoolStatus.OK:
            _allocate_pool(pool)
        else:
            for d in pool.demand:
                d.resolved = False

    return AllocationPlan(
        snapshot_date=snap,
        pools=pools,
        orders=orders,
        components_by_order=dict(by_order),
        demand_by_id=demand_by_id,
        line_issues=issues,
        receipt_issues=receipt_issues,
        unplanned_receipts=unplanned,
        adjustment_errors=adj_errors,
    )


def _order_demand(pool: Pool) -> None:
    """Sort once by Start date, numeric order number and source row (C16–C18)."""
    ranks: dict[str, tuple[int, int] | None] = {}
    for d in pool.demand:
        ranks[d.order.ref] = order_rank(d.order.ref)
    bad = sorted(ref for ref, rank in ranks.items() if rank is None)
    if bad:
        pool.status = PoolStatus.UNRESOLVED_PRIORITY
        pool.reasons.append("Order number cannot be ranked: " + ", ".join(bad[:5]))
    seen: dict[tuple[date, tuple[int, int]], str] = {}
    clashes: set[str] = set()
    for d in pool.demand:
        if d.required <= 0:
            continue
        rank = ranks[d.order.ref]
        if rank is None:
            continue
        slot = (d.start, rank)
        other = seen.setdefault(slot, d.order.ref)
        if other != d.order.ref:
            clashes.add(f"{other} / {d.order.ref} on {d.start.isoformat()}")
    if clashes:
        pool.status = PoolStatus.UNRESOLVED_PRIORITY
        pool.reasons.append("Identical date and order number: " + "; ".join(sorted(clashes)[:5]))
    pool.demand.sort(key=lambda d: (d.start, ranks[d.order.ref] or (0, 0), d.line.row))
    for i, d in enumerate(pool.demand):
        d.fifo_rank = i + 1


def _take(d: DemandResult, lots: list[Lot], need: Decimal, kind: str) -> Decimal:
    taken = ZERO
    for lot in lots:
        if need - taken <= 0:
            break
        if lot.remaining <= 0:
            continue
        q = min(lot.remaining, need - taken)
        alloc = Allocation(d.line.id, kind, q, lot.receipt.id, lot.usable)
        lot.allocated += q
        lot.takes.append(alloc)
        d.takes.append(alloc)
        taken += q
    return taken


def _allocate_pool(pool: Pool) -> None:
    left = pool.opening or ZERO
    for d in pool.demand:
        d.stock = min(left, d.required)
        left -= d.stock
    pool.stock_left = left
    allocate_receipts(pool)


def allocate_receipts(pool: Pool) -> None:
    """Cover what stock leaves open: overdue credit first, then dated receipts, in demand order (C16–C24)."""
    overdue = sorted((l for l in pool.lots if l.overdue), key=lambda l: (l.receipt.scheduled, l.receipt.row))
    dated = sorted((l for l in pool.lots if not l.overdue), key=lambda l: (l.usable, l.receipt.row))
    pool.lots = overdue + dated
    for d in pool.demand:
        q = d.required
        if q <= 0:
            continue
        if d.stock > 0:
            d.takes.append(Allocation(d.line.id, "stock", d.stock))
        r = q - d.stock
        d.overdue = _take(d, overdue, r, "overdue")
        d.dated = _take(d, dated, r - d.overdue, "dated")
        d.uncovered = r - d.overdue - d.dated
        assert d.stock + d.overdue + d.dated + d.uncovered == q, "line identity broken"
