"""Calendar rules: receipt availability, periods and expedite targets (C19–C22, C47)."""

from __future__ import annotations

import calendar
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

from .rules import DEFERRAL_DAY

Granularity = Literal["month", "half", "week"]


def month_start(d: date) -> date:
    return d.replace(day=1)


def month_end(d: date) -> date:
    return d.replace(day=calendar.monthrange(d.year, d.month)[1])


def add_months(d: date, months: int) -> date:
    """First day of the month `months` after d's month."""
    idx = d.year * 12 + (d.month - 1) + months
    return date(idx // 12, idx % 12 + 1, 1)


def usable_date(scheduled: date) -> date:
    """Effective availability of a receipt scheduled on or after the cutoff."""
    if scheduled.day >= DEFERRAL_DAY:
        return add_months(scheduled, 1)
    return scheduled + timedelta(days=1)


def is_overdue(scheduled: date, snapshot: date) -> bool:
    return scheduled < snapshot


def latest_receipt_date_for(need: date) -> date:
    """Latest scheduled date whose usable date is on or before `need` (reverse of usable_date)."""
    t = need - timedelta(days=1)
    while usable_date(t) > need:
        t -= timedelta(days=1)
    return t


@dataclass(frozen=True)
class Period:
    start: date
    end: date
    label: str
    month: date  # first day of the containing month

    def contains(self, d: date) -> bool:
        return self.start <= d <= self.end


def _sub_periods(month: date, granularity: Granularity) -> list[tuple[date, date, str]]:
    last = month_end(month)
    name = month.strftime("%b %Y")
    if granularity == "month":
        return [(month, last, name)]
    if granularity == "half":
        mid = month.replace(day=15)
        return [(month, mid, f"{name} H1"), (mid + timedelta(days=1), last, f"{name} H2")]
    bounds = [(1, 7), (8, 14), (15, 21), (22, last.day)]
    return [(month.replace(day=a), month.replace(day=b), f"{name} W{i + 1}") for i, (a, b) in enumerate(bounds)]


def build_periods(snapshot: date, months: int, granularity: Granularity = "month") -> list[Period]:
    """Periods starting with the one that contains the snapshot date.

    Demand dated before the first period is backlog and is folded into it once (C33).
    """
    periods: list[Period] = []
    for i in range(months):
        m = add_months(snapshot, i)
        for start, end, label in _sub_periods(m, granularity):
            if end < snapshot:
                continue
            periods.append(Period(start, end, label, m))
    return periods
