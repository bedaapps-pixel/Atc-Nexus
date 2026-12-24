"""Is the material there? One state for each line, the most severe of them for the order (p12)."""

from __future__ import annotations

from collections import defaultdict
from datetime import date

from .model import SEVERITY, Finding, Inputs, Need, Order, OrderResult, Pool, Status
from .rules import FINISHED, OPEN_STATES, SEMI_FINISHED, TOLERANCE, is_material, plain, product_code, root


def judge(
    inputs: Inputs,
    orders: list[Order],
    pools: dict[tuple[str, str], Pool],
    needs: dict[int, list[Need]],
    findings: list[Finding],
) -> list[OrderResult]:
    for pool in pools.values():
        if disagree(pool) and pool.stock and pool.control is not None:
            said = f"deliveries {plain(pool.received)}, stock report {plain(pool.control)}"
            findings.append(Finding("incoming_differs", "stock", pool.stock.row, "", pool.code, said))
        for need in pool.needs:
            need.status, need.reason = judge_line(pool, need)
    children = linked(orders)
    families = {o.row: family_of(o, children) for o in orders}
    asked = {row: [n for m in family for n in needs.get(m.row, [])] for row, family in families.items()}
    differing = {id(n) for pool in pools.values() if disagree(pool) for n in pool.needs}
    too_late: dict[int, set[str]] = {}
    for o in orders:
        after = [n for n in asked[o.row] if usable_after(n, o.start)]
        too_late[o.row] = {"incoming_differs" if id(n) in differing else "late" for n in after}
    results = [_order(o, families[o.row], asked[o.row], too_late, inputs.cutoff, findings) for o in orders]
    _identify(inputs, results)
    return results


def usable_after(need: Need, start: date | None) -> bool:
    """R022: a material that can be used only after this Start, also one of a part that starts later itself."""
    return bool(start and need.qty > 0 and need.last_usable and need.last_usable > start)


def judge_line(pool: Pool, need: Need) -> tuple[Status, str]:
    if pool.fault:
        return Status.DATA, pool.fault
    if need.qty <= 0:
        return Status.READY, "zero"
    if differs(pool, need):
        return Status.DATA, "incoming_differs"
    if need.overdue and need.uncovered <= 0:
        return Status.DATA, "date_unconfirmed"  # C45
    if need.uncovered > 0:
        return Status.SHORT, "uncovered"
    if need.late > 0:
        return Status.LATE, "late"
    if need.dated:
        return Status.COVERED, "covered"
    return Status.READY, "stock"


def differs(pool: Pool, need: Need) -> bool:
    """C43, both directions (the owner, 19 December 2026).

    More receipts than the control: whoever counts on a receipt. Fewer: whoever is short, late or waits for an
    overdue one, because the missing part may be theirs.
    """
    gap = pool.gap_to_control
    if gap is None or not disagree(pool):
        return False
    if gap > 0:
        return bool(need.overdue or need.dated)
    return bool(need.uncovered > 0 or need.late > 0 or need.overdue)


def disagree(pool: Pool) -> bool:
    """The deliveries of this material and the Incoming column of the stock report are not the same quantity."""
    gap = pool.gap_to_control
    return gap is not None and abs(gap) > TOLERANCE


def linked(orders: list[Order]) -> dict[int, list[Order]]:
    """The orders that make a part for another one (p13). The sales line alone is no proof."""
    by_ref = {o.ref: o for o in orders}
    children: dict[int, list[Order]] = defaultdict(list)
    for child in orders:
        parent = by_ref.get(child.source)
        if parent is None or parent is child or root(child.category) != SEMI_FINISHED:
            continue
        if not child.so_line or child.so_line != parent.so_line:
            continue
        code = product_code(child.product)
        if code and any(
            c.code == code and root(c.category) == SEMI_FINISHED and (c.qty or 0) > 0 for c in parent.components
        ):
            children[parent.row].append(child)
    return children


def family_of(order: Order, children: dict[int, list[Order]]) -> list[Order]:
    """The order, then every order below it, each once even when the links go round."""
    out, seen = [order], {order.row}
    for member in out:
        for child in children.get(member.row, ()):
            if child.row not in seen:
                seen.add(child.row)
                out.append(child)
    return out


def _order(
    o: Order,
    family: list[Order],
    needs: list[Need],
    too_late: dict[int, set[str]],
    cutoff: date,
    findings: list[Finding],
) -> OrderResult:
    """The materials of the order and of the parts that are made for it. Each keeps its own Start."""
    if not o.components:  # C11
        findings.append(Finding("no_components", "orders", o.row, o.ref, detail=o.product))
        return OrderResult(o, Status.DATA, needs, reasons=["no_components"])
    if o.start is None:
        return OrderResult(o, Status.DATA, needs, reasons=["no_start"])
    asked = [n for n in needs if n.qty > 0]
    lost = any((not c.category or is_material(c.category)) and m.unread(c) for m in family for c in m.components)
    parts = [m for m in family if m is not o]
    empty = [
        why
        for why, found in (
            ("no_components", any(not m.components for m in parts)),
            ("no_start", any(m.components and m.start is None for m in parts)),
        )
        if found
    ]  # R021: a part of which nobody knows what it needs, or when
    if not asked and not lost and not empty:
        return OrderResult(o, Status.NONE, needs)
    status = min((n.status for n in asked), key=SEVERITY.__getitem__, default=Status.DATA)
    reasons = sorted({n.reason for n in asked if n.status not in (Status.READY, Status.COVERED)})
    if any(n.overdue for n in asked) and "date_unconfirmed" not in reasons:
        reasons.append("date_unconfirmed")  # said apart from what is short as well (p12)
    if lost:
        status, reasons = Status.DATA, ["line_unread", *reasons]
    if empty:
        status, reasons = Status.DATA, [*empty, *reasons]
    after = set().union(*(too_late[m.row] for m in family))  # R022, and R018 for a part of which that is true
    reasons += sorted(after - set(reasons))
    if "incoming_differs" in after:
        status = Status.DATA  # late on figures that do not agree: to check, whichever Start it is late for (C43, R033)
    elif after and status is Status.COVERED:
        status = Status.LATE
    r = OrderResult(o, status, needs, reasons=reasons)
    # A date is promised only when every line has one (p12, "Readiness dates").
    if status in (Status.READY, Status.COVERED, Status.LATE):
        r.ready = max((n.last_usable or cutoff for n in asked), default=cutoff)
        # A past Start that stock covers today: how late it was is not known.
        past_from_stock = o.start < cutoff and not any(n.dated for n in asked)
        r.late_days = None if past_from_stock else max(0, (r.ready - o.start).days)
    return r


def _identify(inputs: Inputs, results: list[OrderResult]) -> None:
    """SEC item and product group (p13). They name an order and never change a quantity."""
    secs: dict[str, set[str]] = defaultdict(set)
    groups: dict[str, set[str]] = defaultdict(set)
    for ref in inputs.references:
        if ref.sec and ref.sec != "-":
            secs[ref.code].add(ref.sec)
        if ref.group and ref.group != "-":
            groups[ref.code].add(ref.group)
    by_line: dict[str, set[str]] = defaultdict(set)
    groups_by_line: dict[str, set[str]] = defaultdict(set)
    for r in results:
        if r.order.so_line and root(r.order.category) == FINISHED and r.order.state in OPEN_STATES:
            code = product_code(r.order.product)
            by_line[r.order.so_line] |= secs.get(code, set())
            groups_by_line[r.order.so_line] |= groups.get(code, set())
    for r in results:
        code = product_code(r.order.product)
        direct = secs.get(code, set())
        found = direct or by_line.get(r.order.so_line, set())
        if len(found) == 1:
            r.sec, r.sec_from = next(iter(found)), "direct" if direct else "sales_line"
        elif found:
            r.sec_from = "ambiguous"
        group = groups.get(code) or groups_by_line.get(r.order.so_line, set())
        r.group = next(iter(group)) if len(group) == 1 else ""
