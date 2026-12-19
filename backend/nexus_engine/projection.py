"""Period balances and the four shortage measures (C20, C33–C34, C37, C46).

Reads the allocation ledger only. Never re-allocates.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from .dates import Period
from .model import ZERO, DemandResult, Pool


def gap_at_start(d: DemandResult, snapshot: date) -> Decimal | None:
    """Q − S − D(Start). Unknown for unresolved pools and for Starts before the snapshot."""
    if not d.resolved or d.start < snapshot:
        return None
    return d.required - d.stock - d.dated_by(d.start)


def shortage_at(d: DemandResult, day: date) -> Decimal | None:
    """Q − S − C − D(day): unmet need at the end of the line's period."""
    if not d.resolved:
        return None
    return d.required - d.stock - d.overdue - d.dated_by(day)


def monthly_shortage(d: DemandResult) -> Decimal | None:
    from .dates import month_end

    return shortage_at(d, month_end(d.bucket_month))


@dataclass
class PeriodRow:
    period: Period
    opening: Decimal | None
    demand: Decimal
    backlog: Decimal
    incoming_dated: Decimal
    incoming_conditional: Decimal
    closing: Decimal | None
    shortage: Decimal | None
    deferred_out: Decimal  # scheduled in this period but usable next month (day-25 note)

    @property
    def incoming(self) -> Decimal:
        return self.incoming_dated + self.incoming_conditional


def period_of(day: date, periods: list[Period]) -> int | None:
    """Index of the period for a demand date; earlier dates fold into period 0 (backlog)."""
    if not periods:
        return None
    if day < periods[0].start:
        return 0
    for i, p in enumerate(periods):
        if p.contains(day):
            return i
    return None


def project(pool: Pool, periods: list[Period]) -> list[PeriodRow]:
    if not periods:
        return []
    n = len(periods)
    demand = [ZERO] * n
    backlog = [ZERO] * n
    shortage: list[Decimal | None] = [ZERO if pool.resolved else None for _ in range(n)]
    for d in pool.demand:
        i = period_of(d.start, periods)
        if i is None:
            continue
        demand[i] += d.required
        if d.start < periods[0].start:
            backlog[i] += d.required
        s = shortage_at(d, periods[i].end)
        if shortage[i] is not None and s is not None:
            shortage[i] = shortage[i] + max(ZERO, s)  # type: ignore[operator]
    dated = [ZERO] * n
    deferred = [ZERO] * n
    conditional = [ZERO] * n
    for lot in pool.lots:
        if lot.overdue:
            conditional[0] += lot.qty  # credited once, no invented day (C24)
            continue
        assert lot.usable is not None and lot.receipt.scheduled is not None
        j = period_of(lot.usable, periods)
        if j is not None and lot.usable >= periods[0].start:
            dated[j] += lot.qty
        k = period_of(lot.receipt.scheduled, periods)
        if k is not None and lot.receipt.scheduled >= periods[0].start and periods[k].month != lot.usable.replace(day=1):
            deferred[k] += lot.qty
    rows: list[PeriodRow] = []
    balance = pool.opening
    for i, p in enumerate(periods):
        opening = balance
        closing = None if opening is None else opening + dated[i] + conditional[i] - demand[i]
        rows.append(
            PeriodRow(p, opening, demand[i], backlog[i], dated[i], conditional[i], closing, shortage[i], deferred[i])
        )
        balance = closing
    return rows
