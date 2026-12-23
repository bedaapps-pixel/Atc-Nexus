"""The same ledger, month by month (p11). Nothing is given out again here: this only adds up."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

from .model import ZERO, Need, Pool, Status
from .readiness import differs
from .rules import month_end, month_of, months_from

WAITING = (Status.DATA, Status.SHORT, Status.LATE)


@dataclass(slots=True)
class Month:
    first: date
    demand: Decimal = ZERO
    backlog: Decimal = ZERO  # the part of the demand whose Start was before the month of the cutoff
    dated: Decimal = ZERO  # receipts usable in this month, wanted or not
    credit: Decimal = ZERO  # overdue receipts, counted once in the first month, without a date (C24)
    closing: Decimal | None = None  # None: the coverage is unknown
    gap: Decimal | None = None  # what this month's own demand misses at its end
    buy: Decimal = ZERO
    advance: Decimal = ZERO
    credit_used: Decimal = ZERO
    disputed: int = 0  # lines that hang on a difference between the receipts and the control
    waiting: set[int] = field(default_factory=set)  # orders this material holds back
    next_month: Decimal = ZERO  # scheduled in this month, usable only in the next one (day 25)


def ledger(pool: Pool, cutoff: date, count: int) -> list[Month]:
    months = [Month(m) for m in months_from(cutoff, count)]
    index = {m.first: m for m in months}
    first = months[0]
    for need in pool.needs:
        m = index.get(max(month_of(need.start), first.first))
        if m is None:
            continue
        m.demand += need.qty
        if month_of(need.start) < first.first:
            m.backlog += need.qty
        if need.qty > 0 and need.status in WAITING:
            m.waiting.add(need.order.row)
        if pool.fault:
            continue
        m.gap = (m.gap or ZERO) + gap_at_month_end(need, m.first)
        m.buy += need.uncovered
        m.advance += need.late
        m.credit_used += need.from_overdue
        if need.qty > 0 and differs(pool, need):
            m.disputed += 1
    if pool.fault:
        return months
    for r in pool.receipts:
        if r.overdue:
            first.credit += r.qty or ZERO
        elif r.usable and r.scheduled:
            if m := index.get(month_of(r.usable)):
                m.dated += r.qty or ZERO
            if month_of(r.usable) != month_of(r.scheduled) and (m := index.get(month_of(r.scheduled))):
                m.next_month += r.qty or ZERO
    balance = pool.opening or ZERO
    for m in months:
        balance += m.dated + m.credit - m.demand
        m.closing, m.gap = balance, m.gap or ZERO
    return months


def gap_at_month_end(need: Need, first: date) -> Decimal:
    """Q − S − C − D(end of the month): a receipt later in the same month closes it (p11)."""
    return need.qty - need.from_stock - need.from_overdue - need.dated_by(month_end(first))


def gap_at_start(need: Need, cutoff: date) -> Decimal | None:
    """Q − S − D(Start): an overdue receipt has no date, so it never closes this one. Unknown for a past Start."""
    if need.start < cutoff:
        return None
    return need.qty - need.from_stock - need.dated_by(need.start)
