"""Material readiness, linked Semi-FG orders, SEC Item and overlap review (C11, C39, C42, C45).

Runs after allocation with the current Global exclusion set. Never re-allocates.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date

from .allocation import AllocationPlan, category_root
from .model import (
    SEVERITY,
    Classification,
    DemandResult,
    LineIssue,
    Order,
    Pool,
    Readiness,
    plain,
)
from .rules import FINISHED_GOOD_ROOT, PCON_TOKEN, SEMI_FG_ROOT


@dataclass
class LineAssessment:
    demand: DemandResult
    status: Readiness
    reasons: list[str]
    ready_date: date | None
    via_order: str  # order that owns the line (parent or linked child)


@dataclass
class OrderAssessment:
    order: Order
    status: Readiness
    reasons: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    lines: list[LineAssessment] = field(default_factory=list)
    issues: list[LineIssue] = field(default_factory=list)
    excluded_codes: list[str] = field(default_factory=list)
    children: list[str] = field(default_factory=list)
    ready_date: date | None = None
    days_late: int | None = None
    sec_item: str | None = None
    sec_source: str = "Unassigned"
    product_group: str | None = None
    overlap_review: bool = False
    awaiting_confirmation: bool = False

    @property
    def blocking(self) -> list[LineAssessment]:
        return [l for l in self.lines if l.status is not Readiness.READY]


def assess_line(d: DemandResult, pool: Pool, snapshot: date) -> LineAssessment:
    owner = d.order.ref
    if d.required <= 0:  # counted in full on another order by an approved overlap
        return LineAssessment(d, Readiness.READY, [], snapshot, owner)
    if not pool.resolved:
        return LineAssessment(d, Readiness.DATA_ISSUE, list(pool.reasons), None, owner)
    if pool.supply_flags and d.supply_affected(pool.supply_risk):
        return LineAssessment(d, Readiness.DATA_ISSUE, ["Verify supply: " + f for f in pool.supply_flags], None, owner)
    if d.uncovered > 0:
        reasons = [f"{plain(d.uncovered)} {pool.uom} uncovered after all eligible supply"]
        if d.overdue > 0:
            reasons.append("Partial coverage depends on overdue incoming — delivery date unconfirmed")
        return LineAssessment(d, Readiness.UNCOVERED, reasons, None, owner)
    if d.overdue > 0:
        return LineAssessment(
            d,
            Readiness.DATA_ISSUE,
            ["Overdue Incoming — Delivery Date Unconfirmed (C24/C45)"],
            None,
            owner,
        )
    if d.dated > 0:
        last = d.last_usable
        assert last is not None
        if last > d.start:
            return LineAssessment(d, Readiness.LATE, [f"Last receipt usable {last.isoformat()}"], last, owner)
        return LineAssessment(d, Readiness.COVERED, [], last, owner)
    return LineAssessment(d, Readiness.READY, [], snapshot, owner)


def is_pcon(ref: str) -> bool:
    return PCON_TOKEN in ref.split("/")


def roll_up(
    start: date | None, snapshot: date, lines: list[tuple[Readiness, date | None]], unknown: int = 0
) -> tuple[Readiness, date | None, int | None]:
    """Order status, material-ready date and days late from its lines and its requirements that are not known."""
    if not lines and not unknown:
        return Readiness.NO_LINES, None, None
    status = min([s for s, _ in lines] + [Readiness.DATA_ISSUE] * bool(unknown), key=lambda s: SEVERITY[s])
    dates = [d for _, d in lines]
    if unknown or None in dates:
        return status, None, None
    ready = max(dates)  # type: ignore[type-var]
    if start is None or (start < snapshot and ready == snapshot):
        return status, ready, None  # historical delay unknown
    return status, ready, max(0, (ready - start).days)


@dataclass
class Assessment:
    orders: dict[str, OrderAssessment]
    lines: dict[str, LineAssessment]
    children_of: dict[str, list[str]]
    parent_of: dict[str, str]


def _classify(
    plan: AllocationPlan, classification: list[Classification]
) -> tuple[dict[str, tuple[str | None, str]], dict[str, str | None]]:
    ref_map = {c.code: c for c in classification}

    def valid(v: str | None) -> str | None:
        v = (v or "").strip()
        return v if v and v != "-" else None

    direct_sec: dict[str, str | None] = {}
    direct_group: dict[str, str | None] = {}
    for o in plan.orders.values():
        c = ref_map.get(o.product_code or "")
        direct_sec[o.ref] = valid(c.sec_item) if c else None
        direct_group[o.ref] = valid(c.main_product) if c else None
    fg_sec: dict[str, set[str]] = defaultdict(set)
    fg_group: dict[str, set[str]] = defaultdict(set)
    for o in plan.eligible_orders:
        if category_root(o.product_category) == FINISHED_GOOD_ROOT and o.so_line:
            if direct_sec[o.ref]:
                fg_sec[o.so_line].add(direct_sec[o.ref])  # type: ignore[arg-type]
            if direct_group[o.ref]:
                fg_group[o.so_line].add(direct_group[o.ref])  # type: ignore[arg-type]
    sec: dict[str, tuple[str | None, str]] = {}
    group: dict[str, str | None] = {}
    for o in plan.orders.values():
        if direct_sec[o.ref]:
            sec[o.ref] = (direct_sec[o.ref], "Direct")
        elif o.so_line and len(fg_sec[o.so_line]) == 1:
            sec[o.ref] = (next(iter(fg_sec[o.so_line])), "Via FG")
        elif o.so_line and len(fg_sec[o.so_line]) > 1:
            sec[o.ref] = (None, "Ambiguous")
        else:
            sec[o.ref] = (None, "Unassigned")
        if direct_group[o.ref]:
            group[o.ref] = direct_group[o.ref]
        elif o.so_line and len(fg_group[o.so_line]) == 1:
            group[o.ref] = next(iter(fg_group[o.so_line]))
        else:
            group[o.ref] = None
    return sec, group


def _links(plan: AllocationPlan) -> dict[str, list[str]]:
    """Semi-FG child orders linked to a parent (C30, MAT-01)."""
    eligible = {o.ref: o for o in plan.eligible_orders}
    semi_components: dict[str, set[str]] = defaultdict(set)
    for ref in eligible:
        for c in plan.components_by_order.get(ref, []):
            if category_root(c.category) == SEMI_FG_ROOT and c.code and c.qty is not None and c.qty > 0:
                semi_components[ref].add(c.code)
    children: dict[str, list[str]] = defaultdict(list)
    for child in eligible.values():
        if category_root(child.product_category) != SEMI_FG_ROOT:
            continue
        parent = eligible.get(child.source or "")
        if parent is None or parent.ref == child.ref:
            continue
        if not child.so_line or child.so_line != parent.so_line:
            continue
        if child.product_code and child.product_code in semi_components[parent.ref]:
            children[parent.ref].append(child.ref)
    return children


def assess(
    plan: AllocationPlan, exclusions: frozenset[str] | set[str] = frozenset(), classification: list[Classification] | None = None
) -> Assessment:
    snap = plan.snapshot_date
    line_results: dict[str, LineAssessment] = {}
    by_order: dict[str, list[LineAssessment]] = defaultdict(list)
    for pool in plan.pools.values():
        for d in pool.demand:
            la = assess_line(d, pool, snap)
            line_results[d.line.id] = la
            by_order[d.order.ref].append(la)
    issues_by_order: dict[str, list[LineIssue]] = defaultdict(list)
    for issue in plan.line_issues:
        issues_by_order[issue.order_ref].append(issue)

    children = _links(plan)
    parent_of = {c: p for p, cs in children.items() for c in cs}
    sec, group = _classify(plan, classification or [])

    overlap: dict[tuple[str, str], set[str]] = defaultdict(set)
    for o in plan.eligible_orders:
        if o.so_line and o.product_code:
            overlap[(o.so_line, o.product_code)].add(o.ref)
    flagged: set[str] = set()
    for refs in overlap.values():
        pcon = {r for r in refs if is_pcon(r)}
        if pcon and refs - pcon:
            flagged |= refs

    results: dict[str, OrderAssessment] = {}
    for order in plan.eligible_orders:
        oa = OrderAssessment(order, Readiness.NO_LINES)
        oa.sec_item, oa.sec_source = sec.get(order.ref, (None, "Unassigned"))
        oa.product_group = group.get(order.ref)
        oa.overlap_review = order.ref in flagged
        oa.children = list(children.get(order.ref, []))
        results[order.ref] = oa

        stack, seen = [order.ref], set()
        gathered: list[LineAssessment] = []
        gathered_issues: list[LineIssue] = []
        excluded_issues: set[str] = set()
        while stack:
            ref = stack.pop()
            if ref in seen:
                continue  # cycle guard
            seen.add(ref)
            gathered.extend(by_order.get(ref, []))
            for issue in issues_by_order.get(ref, []):
                if issue.line.code in exclusions:
                    excluded_issues.add(issue.line.code or "")
                else:
                    gathered_issues.append(issue)
            stack.extend(children.get(ref, []))
        excluded = sorted({l.demand.key[0] for l in gathered if l.demand.key[0] in exclusions} | excluded_issues)
        unknown_children = sorted(ref for ref in seen if ref != order.ref and plan.orders[ref].component_rows == 0)
        oa.excluded_codes = excluded
        oa.lines = sorted(
            (l for l in gathered if l.demand.key[0] not in exclusions),
            key=lambda l: (SEVERITY[l.status], l.demand.start, l.demand.line.row),
        )
        oa.issues = gathered_issues

        if order.component_rows == 0:
            oa.status = Readiness.DATA_ISSUE
            oa.reasons = ["Eligible order has no component lines: requirements unknown (C11)"]
            continue
        if not oa.lines and not oa.issues and not unknown_children:
            if excluded:
                oa.reasons = [f"All {len(excluded)} material codes are globally excluded"]
            else:
                oa.reasons = ["No positive Raw Material or Consumables requirement"]
            continue
        oa.status, oa.ready_date, oa.days_late = roll_up(
            order.start, snap, [(l.status, l.ready_date) for l in oa.lines], len(oa.issues) + len(unknown_children)
        )
        oa.reasons = sorted({r for l in oa.lines if l.status is oa.status for r in l.reasons})
        oa.reasons += [f"{i.reason} (row {i.line.row})" for i in oa.issues]
        oa.reasons += [f"Linked order {ref} has no component lines: requirements unknown (C11)" for ref in unknown_children]
        oa.warnings = sorted({r for l in oa.lines if l.status is not oa.status for r in l.reasons})
        oa.awaiting_confirmation = any(l.demand.overdue > 0 for l in oa.lines)
        if excluded:
            oa.warnings.append("Excluded from assessment: " + ", ".join(excluded))
    return Assessment(results, line_results, dict(children), parent_of)


__all__ = ["Assessment", "LineAssessment", "OrderAssessment", "assess", "assess_line", "is_pcon", "roll_up"]
