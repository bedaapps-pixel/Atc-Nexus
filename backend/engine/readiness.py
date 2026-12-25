"""Is the material there? One state for each line, the most severe of them for the order (p12)."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from datetime import date

from .model import SEVERITY, Finding, Inputs, Need, Order, OrderResult, Pool, Status
from .rules import FINISHED, OPEN_STATES, SEMI_FINISHED, TOLERANCE, is_material, plain, product_code, root

type Line = tuple[Pool, Need]  # what one component line asks for, with the material it asks of


def judge(
    inputs: Inputs,
    orders: list[Order],
    pools: dict[tuple[str, str], Pool],
    lines: Mapping[int, Sequence[Line]],
    findings: list[Finding],
) -> list[OrderResult]:
    for pool in pools.values():
        if disagree(pool) and pool.stock and pool.control is not None:
            said = f"deliveries {plain(pool.received)}, stock report {plain(pool.control)}"
            findings.append(Finding("incoming_differs", "stock", pool.stock.row, "", pool.code, said, pool.excluded))
        for need in pool.needs:
            need.status, need.reason = judge_line(pool, need)
    children = linked(orders)
    families = {o.row: family_of(o, children) for o in orders}
    faults = {o.row: faults_of(o) for o in orders}
    results = judge_orders(families, families, lines, faults, inputs.cutoff, findings)
    _identify(inputs, results)
    return results


def judge_orders(
    wanted: Iterable[int],
    families: Mapping[int, list[Order]],
    lines: Mapping[int, Sequence[Line]],
    faults: Mapping[int, tuple[str, ...]],
    cutoff: date,
    findings: list[Finding],
) -> list[OrderResult]:
    """The state of the wanted orders, all by their row. `families` has to hold every member of a family too."""
    asked = {row: [x for m in family for x in counting(lines.get(m.row, ()))] for row, family in families.items()}
    too_late: dict[int, set[str]] = {}
    for row, family in families.items():
        after = [pool for pool, n in asked[row] if usable_after(n, family[0].start)]
        too_late[row] = {"incoming_differs" if disagree(pool) else "late" for pool in after}
    return [_order(families[row], [n for _, n in asked[row]], too_late, faults, cutoff, findings) for row in wanted]


def counting(lines: Iterable[Line]) -> list[Line]:
    """The lines that can hold an order: those of an excluded material do not (R042)."""
    return [x for x in lines if not x[0].excluded]


def faults_of(o: Order) -> tuple[str, ...]:
    """Why nobody knows what the order itself needs, or when. The first is to be put right first. A line that cannot be
    read is none when its code is excluded; nobody can exclude what has no code (R042)."""
    if not o.components:  # C11
        return ("no_components",)
    unread = any((not c.category or is_material(c.category)) and o.unread(c) and not c.excluded for c in o.components)
    return tuple(why for why, found in (("no_start", o.start is None), ("line_unread", unread)) if found)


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
    if not disagree(pool):
        return False
    if pool.received > pool.control:
        return bool(need.overdue or need.dated)
    return bool(need.uncovered > 0 or need.late > 0 or need.overdue)


def disagree(material) -> bool:
    """The deliveries of a material and the Incoming column of the stock report are not the same quantity: of one of
    the calculation, or of a stored one."""
    return material.control is not None and abs(material.received - material.control) > TOLERANCE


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


def family_of(order: Order, children: Mapping[int, Sequence[Order]]) -> list[Order]:
    """The order, then every order below it, each once even when the links go round."""
    out, seen = [order], {order.row}
    for member in out:
        for child in children.get(member.row, ()):
            if child.row not in seen:
                seen.add(child.row)
                out.append(child)
    return out


def _order(
    family: list[Order],
    needs: list[Need],
    too_late: Mapping[int, set[str]],
    faults: Mapping[int, tuple[str, ...]],
    cutoff: date,
    findings: list[Finding],
) -> OrderResult:
    """The materials of the order and of the parts that are made for it. Each keeps its own Start."""
    o, *parts = family
    own = faults.get(o.row, ())
    left_out = len({c.code for m in family for c in m.components if c.excluded and (c.qty is None or c.qty > c.off)})
    if "no_components" in own:
        findings.append(Finding("no_components", "orders", o.row, o.ref, detail=o.product))
        return OrderResult(o, Status.DATA, needs, reasons=["no_components"], left_out=left_out)
    if "no_start" in own:
        return OrderResult(o, Status.DATA, needs, reasons=["no_start"], left_out=left_out)
    asked = [n for n in needs if n.qty > 0]
    lost = any("line_unread" in faults.get(m.row, ()) for m in family)
    beneath = {why for m in parts for why in faults.get(m.row, ())}
    # R021: a part of which nobody knows what it needs, or when
    empty = [why for why in ("no_components", "no_start") if why in beneath]
    if not asked and not lost and not empty:
        return OrderResult(o, Status.NONE, needs, reasons=_written_twice(family), left_out=left_out)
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
    r = OrderResult(o, status, needs, reasons=reasons, left_out=left_out)
    # A date is promised only when every line has one (p12, "Readiness dates").
    if status in (Status.READY, Status.COVERED, Status.LATE):
        r.ready = max((n.last_usable or cutoff for n in asked), default=cutoff)
        # A past Start that stock covers today: how late it was is not known.
        past_from_stock = o.start < cutoff and not any(n.dated for n in asked)
        r.late_days = None if past_from_stock else max(0, (r.ready - o.start).days)
    return r


def _written_twice(family: list[Order]) -> list[str]:
    """Of an order for which nothing has to be there: what taking off has to do with it (R046). `written_twice`: all it
    asks for was taken off. `twice_left_out`: some of its materials were, and what is left is excluded. Nothing where
    every one of them is excluded: that alone is why, whatever was taken off besides (R043)."""
    asks = [c for m in family for c in m.components if c.excluded or c.off > 0]
    if not any(c.off > 0 for c in asks):
        return []
    if all(c.off == c.qty for c in asks):
        return ["written_twice"]
    return [] if all(c.excluded for c in asks) else ["twice_left_out"]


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
