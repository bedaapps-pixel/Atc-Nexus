"""Procurement decisions for a selected month range (C40–C43, PROC-01).

Reads the ledger after full allocation. Global exclusions suppress actions only;
demand, stock use, receipts and balances stay intact (C42).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

from .allocation import AllocationPlan
from .dates import add_months, build_periods, latest_receipt_date_for
from .model import ZERO, DemandResult, MaterialKey, Pool, ReceiptLine
from .projection import project
from .rules import LOCAL_COUNTRY, UNKNOWN_COUNTRY_TOKENS


def supplier_origin(country: str | None) -> str:
    c = (country or "").strip().casefold()
    if c in UNKNOWN_COUNTRY_TOKENS:
        return "Unknown"
    return "Local" if c == LOCAL_COUNTRY else "Import"


ACTIONS = ("purchase", "expedite", "late", "qc_review", "verify", "data_issue")


@dataclass
class ActionLine:
    action: str
    key: MaterialKey
    quantity: Decimal
    receipt: ReceiptLine | None = None
    open_qty: Decimal | None = None
    affected: list[DemandResult] = field(default_factory=list)
    earliest_need: date | None = None
    usable: date | None = None
    target_date: date | None = None
    days: int | None = None
    target_passed: bool = False
    note: str = ""

    @property
    def supplier(self) -> str:
        return (self.receipt.supplier if self.receipt else None) or "Unassigned"

    @property
    def origin(self) -> str:
        return supplier_origin(self.receipt.country) if self.receipt else "Unassigned"

    @property
    def po(self) -> str | None:
        return self.receipt.po if self.receipt else None

    @property
    def affected_orders(self) -> list[str]:
        return sorted({d.order.ref for d in self.affected})


@dataclass
class MaterialActions:
    pool: Pool
    purchase: Decimal = ZERO
    expedite: Decimal = ZERO
    late_credit: Decimal = ZERO
    late_open: Decimal = ZERO
    qc_relief: Decimal = ZERO
    qc_review: bool = False
    verify: bool = False
    data_issue: bool = False
    lines: list[ActionLine] = field(default_factory=list)
    affected: set[str] = field(default_factory=set)
    earliest_need: date | None = None

    @property
    def actions(self) -> list[str]:
        out = []
        if self.purchase > 0:
            out.append("purchase")
        if self.expedite > 0:
            out.append("expedite")
        if self.late_open > 0:
            out.append("late")
        if self.qc_review:
            out.append("qc_review")
        if self.verify:
            out.append("verify")
        if self.data_issue:
            out.append("data_issue")
        return out


def _selected(pool: Pool, first: date, last: date) -> list[DemandResult]:
    return [d for d in pool.demand if first <= d.bucket_month <= last and d.required > 0]


def material_actions(
    plan: AllocationPlan,
    from_offset: int = 0,
    to_offset: int = 5,
    exclusions: frozenset[str] | set[str] = frozenset(),
) -> dict[MaterialKey, MaterialActions]:
    snap = plan.snapshot_date
    first = add_months(snap, from_offset)
    last = add_months(snap, to_offset)
    includes_snapshot_month = from_offset == 0
    out: dict[MaterialKey, MaterialActions] = {}
    for key, pool in plan.pools.items():
        if key[0] in exclusions:
            continue
        sel = _selected(pool, first, last)
        ids = {d.line.id for d in sel}
        ma = MaterialActions(pool)
        if sel:
            ma.earliest_need = min(d.start for d in sel)

        affected_supply = [d for d in sel if pool.supply_flags and d.supply_affected(pool.supply_risk)]
        uncertain = (not pool.resolved) or bool(affected_supply)
        if affected_supply:
            ma.verify = True
            ma.lines.append(
                ActionLine("verify", key, pool.transfer_total, open_qty=pool.incoming_control, note="; ".join(pool.supply_flags), affected=affected_supply)
            )
        if not pool.resolved and sel:
            ma.data_issue = True
            ma.lines.append(ActionLine("data_issue", key, sum((d.required for d in sel), ZERO), note="; ".join(pool.reasons), affected=sel))

        if not uncertain:
            purchase_lines = [d for d in sel if d.uncovered > 0]
            ma.purchase = sum((d.uncovered for d in purchase_lines), ZERO)
            if ma.purchase > 0:
                ma.lines.append(
                    ActionLine(
                        "purchase",
                        key,
                        ma.purchase,
                        affected=purchase_lines,
                        earliest_need=min(d.start for d in purchase_lines),
                    )
                )
            for lot in pool.lots:
                if lot.overdue:
                    continue
                late_takes = [
                    (a, plan.demand_by_id[a.demand_id])
                    for a in lot.takes
                    if a.demand_id in ids and a.usable is not None and a.usable > plan.demand_by_id[a.demand_id].start
                ]
                if not late_takes:
                    continue
                qty = sum((a.qty for a, _ in late_takes), ZERO)
                need = min(d.start for _, d in late_takes)
                target = latest_receipt_date_for(need)
                assert lot.receipt.scheduled is not None
                ma.expedite += qty
                ma.lines.append(
                    ActionLine(
                        "expedite",
                        key,
                        qty,
                        receipt=lot.receipt,
                        open_qty=lot.qty,
                        affected=[d for _, d in late_takes],
                        earliest_need=need,
                        usable=lot.usable,
                        target_date=target,
                        days=(lot.receipt.scheduled - target).days,
                        target_passed=target < snap,
                    )
                )

        for lot in pool.lots:
            if not lot.overdue:
                continue
            credit_takes = [a for a in lot.takes if a.demand_id in ids]
            if not credit_takes and not includes_snapshot_month:
                continue
            credit = sum((a.qty for a in credit_takes), ZERO)
            assert lot.receipt.scheduled is not None
            ma.late_open += lot.qty
            ma.late_credit += credit
            ma.lines.append(
                ActionLine(
                    "late",
                    key,
                    credit,
                    receipt=lot.receipt,
                    open_qty=lot.qty,
                    affected=[plan.demand_by_id[a.demand_id] for a in credit_takes],
                    days=(snap - lot.receipt.scheduled).days,
                    note="Overdue Incoming — Delivery Date Unconfirmed",
                )
            )

        if pool.hold > 0 and pool.opening is not None and (ma.purchase > 0 or ma.late_credit > 0 or ma.expedite > 0):
            rows = project(pool, build_periods(snap, to_offset + 1))
            deficits = [-r.closing for r in rows if r.period.month >= first and r.closing is not None and r.closing < 0]
            worst = max(deficits, default=ZERO)
            relief = min(worst, pool.hold)
            ma.qc_review = True
            ma.qc_relief = relief
            ma.lines.append(
                ActionLine("qc_review", key, relief, open_qty=pool.hold, note=f"Held {pool.hold}; worst month-end deficit {worst}; potential relief {relief}; remaining {worst - relief}")
            )

        for line in ma.lines:
            ma.affected |= set(line.affected_orders)
        if ma.lines:
            out[key] = ma
    return out


__all__ = ["ACTIONS", "ActionLine", "MaterialActions", "material_actions", "supplier_origin"]
