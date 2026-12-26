"""The same ledger, month by month, by half month or by week (p11). Nothing is given out again here: this only adds
up."""

from __future__ import annotations

from bisect import bisect_right
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import NamedTuple

from .model import ZERO, Fault, Need, Pool, Receipt, Status
from .readiness import differs
from .rules import DEFAULT_MONTHS, By, days_of, month_end, month_of, months_from

WAITING = (Status.DATA, Status.SHORT, Status.LATE)


class View(NamedTuple):
    """The periods a person looks at: which month they begin with, how many months they go on, and how these are cut."""

    first: date
    count: int = DEFAULT_MONTHS
    by: By = By.MONTH

    def skips(self, cutoff: date) -> int:
        """How many months lie between that of the files and the first one in sight."""
        return (self.first.year - cutoff.year) * 12 + self.first.month - cutoff.month


class Missed(NamedTuple):
    """What is missing on a day on which something starts, as a balance below zero: of a period the lowest one,
    whatever it ends with (A26)."""

    day: date
    qty: Decimal


@dataclass(slots=True)
class Month:
    """One month, or one period of it."""

    first: date
    demand: Decimal | None = ZERO  # None: no line that asks for it can be read
    backlog: Decimal = ZERO  # the part of the demand whose Start was before the month of the cutoff
    dated: Decimal | None = ZERO  # receipts usable in this month, wanted or not
    # Overdue receipts, counted once, without a date (C24): in the first month, or in a period of their own after the
    # last half month or week of it (R040).
    credit: Decimal | None = ZERO
    closing: Decimal | None = None  # None: the coverage is unknown
    gap: Decimal | None = None  # what this month's own demand misses at its end
    buy: Decimal = ZERO
    advance: Decimal = ZERO
    credit_used: Decimal = ZERO
    disputed: int = 0  # lines that hang on a difference between the receipts and the control
    waiting: int = 0  # orders this material holds back
    next_month: Decimal | None = ZERO  # scheduled in this month, usable only in the next one (day 25)
    # What stands from here on is not stored with a plan (`store.UNSTORED`).
    last: date | None = None  # None: no day belongs to it, only what is overdue
    unconfirmed: Decimal | None = ZERO  # the part of the balance that is overdue receipts: carried like the balance
    missed: Missed | None = None

    @property
    def incoming(self) -> Decimal | None:
        return None if self.dated is None or self.credit is None else self.dated + self.credit

    @property
    def before(self) -> Decimal | None:
        """The balance that is carried in, also below zero (R041)."""
        if self.closing is None or self.demand is None or self.incoming is None:
            return None
        return self.closing - self.incoming + self.demand

    @property
    def hangs(self) -> bool:
        """Not below zero, but only if an overdue delivery without a new date still comes."""
        return self.closing is not None and self.unconfirmed is not None and 0 <= self.closing < self.unconfirmed


@dataclass(slots=True)
class Overdue:
    """The demand of one month before the files, under its own month for as long as it is open (C34)."""

    month: date
    demand: Decimal
    left: list[Decimal]  # at the end of each month of the period: what no supply covers yet


def counted_in(start: date, first: date) -> date:
    """The month a need counts in: that of its Start, and for one from before the files the first of them (C33)."""
    return max(month_of(start), first)


class Cut:
    """The periods of a view, and of what comes before it from the month of the files on: that is added up too, and
    carried in. One for all materials, since a plan has more than 100,000 needs and each has to find its period."""

    def __init__(self, cutoff: date, view: View):
        self.cutoff, self.view = cutoff, view
        whole = view.by == By.MONTH
        spans: list[tuple[date, date | None]] = []
        for month in months_from(cutoff, view.skips(cutoff) + view.count):
            # What lies before the view is only carried in, so it is added up by whole months.
            spans += days_of(month, view.by if month >= view.first else By.MONTH)
            if not whole and month == spans[0][0]:
                spans.append((month, None))  # for what is overdue, after the last half month or week (R040)
        self.spans = spans
        self.undated = 0 if whole else next(i for i, (_, last) in enumerate(spans) if last is None)
        self._dated = [i for i, (_, last) in enumerate(spans) if last]
        self._firsts = [spans[i][0] for i in self._dated]
        self._end = month_end(spans[-1][0])
        self._known: dict[date, int | None] = {}

    def empty(self) -> list[Month]:
        return [Month(first, last=last) for first, last in self.spans]

    @property
    def shown(self) -> list[Month]:
        return self.in_sight(self.empty())

    def of(self, day: date) -> int | None:
        """Which period a day is in. None: after the last one. What is from before the first one counts in it (C33)."""
        if day not in self._known:
            at = self._dated[max(0, bisect_right(self._firsts, day) - 1)]
            self._known[day] = at if day <= self._end else None
        return self._known[day]

    def in_sight[T](self, every: Sequence[T]) -> list[T]:
        return [m for m, (first, _) in zip(every, self.spans, strict=True) if first >= self.view.first]


def add_up(
    cut: Cut,
    needed: Iterable[tuple[date, Decimal]],
    dated: Iterable[tuple[date, Decimal]],
    overdue: Decimal,
    opening: Decimal | None,
    fault: Fault | None = None,
) -> list[Month]:
    """The balance of one material through every period of the cut: what is needed by the day of its Start, what comes
    by the day it can be used."""
    every = cut.empty()
    first = every[0].first
    starts: dict[date, Decimal] = {}
    comes: dict[date, Decimal] = {}
    for start, qty in needed:
        if (i := cut.of(start)) is not None:
            m = every[i]
            m.demand += qty
            if start < first:
                m.backlog += qty
            if qty > 0:
                starts[start] = starts[start] + qty if start in starts else qty
    for usable, qty in dated:
        if (i := cut.of(usable)) is not None:
            every[i].dated += qty
            comes[usable] = comes[usable] + qty if usable in comes else qty
    every[cut.undated].credit = overdue
    for m in every[cut.undated :]:
        m.unconfirmed = overdue
    if fault is Fault.UNIT:  # its deliveries are in the unit of the stock, not in the one of the orders
        for m in every:
            m.dated = m.credit = m.next_month = m.unconfirmed = None
    if fault:
        return every
    balance = on_day = opening or ZERO
    days, turn = sorted(starts.keys() | comes.keys()), 0
    for m in every:
        balance += m.dated + m.credit - m.demand
        m.closing = balance
        on_day += m.credit
        while m.last and turn < len(days) and days[turn] <= m.last:
            day, turn = days[turn], turn + 1
            if day in comes:
                on_day += comes[day]
            if day in starts:
                on_day -= starts[day]
                # What was there on a day before the files is not known.
                if on_day < 0 and day >= cut.cutoff and (m.missed is None or on_day < m.missed.qty):
                    m.missed = Missed(day, on_day)
    return every


def missing(cut: Cut, every: Sequence[Month], needs: Iterable[Need]) -> None:
    """What the needs of each period miss at its end (p11)."""
    for m in every:
        m.gap = ZERO
    for need in needs:
        if (i := cut.of(need.start)) is not None:
            # What is overdue has no day, so it closes nothing before it is counted.
            every[i].gap += gap_at(need, every[i].last, credited=i >= cut.undated)


def put_off(cut: Cut, every: Sequence[Month], receipts: Iterable[Receipt]) -> None:
    """What is scheduled in a month and usable only in the next one (day 25)."""
    for r in receipts:
        if month_of(r.usable) != month_of(r.scheduled) and (i := cut.of(r.scheduled)) is not None:
            every[i].next_month += r.qty or ZERO


def ledger(pool: Pool, cutoff: date, count: int, first: date | None = None, by: By = By.MONTH) -> list[Month]:
    """`count` months from `first` on, or from the month of the files on, cut as `by` says."""
    cut = Cut(cutoff, View(first or month_of(cutoff), count, by))
    dated = [r for r in pool.receipts if not r.overdue and r.usable and r.scheduled]
    every = add_up(
        cut,
        ((n.start, n.qty) for n in pool.needs),
        ((r.usable, r.qty or ZERO) for r in dated),
        sum((r.qty or ZERO for r in pool.receipts if r.overdue), ZERO),
        pool.opening,
        pool.fault,
    )
    if pool.fault is not Fault.UNIT:
        put_off(cut, every, dated)
    waiting: dict[int, set[int]] = defaultdict(set)
    for need in pool.needs:
        if (i := cut.of(need.start)) is None:
            continue
        if need.qty > 0 and need.status in WAITING:
            waiting[i].add(need.order.row)
        if pool.fault:
            continue
        every[i].buy += need.uncovered
        every[i].advance += need.late
        every[i].credit_used += need.from_overdue
        if need.qty > 0 and differs(pool, need):
            every[i].disputed += 1
    for i, orders in waiting.items():
        every[i].waiting = len(orders)
    if not pool.fault:
        missing(cut, every, pool.needs)
    return cut.in_sight(every)


def overdue_demand(needs: Iterable[Need], months: Sequence[date]) -> list[Overdue]:
    """What was asked for before the first of these months, the oldest first."""
    old: dict[date, list[Need]] = defaultdict(list)
    for need in needs:
        if need.qty > 0 and month_of(need.start) < months[0]:
            old[month_of(need.start)].append(need)
    return [
        Overdue(
            month,
            sum((n.qty for n in of), ZERO),
            [sum((gap_at_month_end(n, first) for n in of), ZERO) for first in months],
        )
        for month, of in sorted(old.items())
    ]


def gap_at_start(need, start: date, cutoff: date) -> Decimal | None:
    """Q − S − D(Start), of a need of the calculation or a stored one: what is missing on the day of the Start (p11).

    An overdue receipt has no date, so it never closes this one, and a receipt that comes later does not either.
    None for a Start that was before the files: what was there on that day is not known.
    """
    return None if start < cutoff else need.qty - need.from_stock - (need.from_dated - need.late)


def gap_at_month_end(need: Need, first: date) -> Decimal:
    """Q − S − C − D(end of the month): a receipt later in the same month closes it (p11)."""
    return gap_at(need, month_end(first), credited=True)


def gap_at(need: Need, day: date, *, credited: bool) -> Decimal:
    """What a need misses at the end of a day. `credited`: what is overdue is counted by then."""
    return need.qty - need.from_stock - (need.from_overdue if credited else ZERO) - need.dated_by(day)
