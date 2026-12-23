"""The same ledger, month by month (p11). Nothing is given out again here: this only adds up."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from .model import ZERO, Fault, Need, Pool, Status
from .readiness import differs
from .rules import month_end, month_of, months_from

WAITING = (Status.DATA, Status.SHORT, Status.LATE)


@dataclass(slots=True)
class Month:
    first: date
    demand: Decimal | None = ZERO  # None: no line that asks for it can be read
    backlog: Decimal = ZERO  # the part of the demand whose Start was before the month of the cutoff
    dated: Decimal | None = ZERO  # receipts usable in this month, wanted or not
    credit: Decimal | None = ZERO  # overdue receipts, counted once in the first month, without a date (C24)
    closing: Decimal | None = None  # None: the coverage is unknown
    gap: Decimal | None = None  # what this month's own demand misses at its end
    buy: Decimal = ZERO
    advance: Decimal = ZERO
    credit_used: Decimal = ZERO
    disputed: int = 0  # lines that hang on a difference between the receipts and the control
    waiting: int = 0  # orders this material holds back
    next_month: Decimal | None = ZERO  # scheduled in this month, usable only in the next one (day 25)

    @property
    def incoming(self) -> Decimal | None:
        return None if self.dated is None or self.credit is None else self.dated + self.credit


def ledger(pool: Pool, cutoff: date, count: int) -> list[Month]:
    months = [Month(m) for m in months_from(cutoff, count)]
    index = {m.first: m for m in months}
    first = months[0]
    waiting: dict[date, set[int]] = {m.first: set() for m in months}
    for need in pool.needs:
        m = index.get(max(month_of(need.start), first.first))
        if m is None:
            continue
        m.demand += need.qty
        if month_of(need.start) < first.first:
            m.backlog += need.qty
        if need.qty > 0 and need.status in WAITING:
            waiting[m.first].add(need.order.row)
        if pool.fault:
            continue
        m.gap = (m.gap or ZERO) + gap_at_month_end(need, m.first)
        m.buy += need.uncovered
        m.advance += need.late
        m.credit_used += need.from_overdue
        if need.qty > 0 and differs(pool, need):
            m.disputed += 1
    for m in months:
        m.waiting = len(waiting[m.first])
    if pool.fault is Fault.UNIT:  # its deliveries are in the unit of the stock, not in the one of the orders
        for m in months:
            m.dated = m.credit = m.next_month = None
        return months
    for r in pool.receipts:
        if r.overdue:
            first.credit = (first.credit or ZERO) + (r.qty or ZERO)
        elif r.usable and r.scheduled:
            if m := index.get(month_of(r.usable)):
                m.dated = (m.dated or ZERO) + (r.qty or ZERO)
            if month_of(r.usable) != month_of(r.scheduled) and (m := index.get(month_of(r.scheduled))):
                m.next_month = (m.next_month or ZERO) + (r.qty or ZERO)
    if pool.fault:
        return months
    balance = pool.opening or ZERO
    for m in months:
        balance += (m.incoming or ZERO) - m.demand
        m.closing, m.gap = balance, m.gap or ZERO
    return months


def gap_at_start(need, start: date, cutoff: date) -> Decimal | None:
    """Q − S − D(Start), of a need of the calculation or a stored one: what is missing on the day of the Start (p11).

    An overdue receipt has no date, so it never closes this one, and a receipt that comes later does not either.
    None for a Start that was before the files: what was there on that day is not known.
    """
    return None if start < cutoff else need.qty - need.from_stock - (need.from_dated - need.late)


def gap_at_month_end(need: Need, first: date) -> Decimal:
    """Q − S − C − D(end of the month): a receipt later in the same month closes it (p11)."""
    return need.qty - need.from_stock - need.from_overdue - need.dated_by(month_end(first))
