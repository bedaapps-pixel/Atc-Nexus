"""The fixed rules, each in one place. Page and rule numbers are those of the V1 specification of 17 December 2026."""

from __future__ import annotations

import re
from datetime import date, timedelta
from decimal import Decimal
from enum import StrEnum

OPEN_STATES = frozenset({"Confirmed", "In Progress", "To Close"})  # C10
CLOSED_STATES = frozenset({"Draft", "Done", "Cancelled"})
MATERIAL_ROOTS = frozenset({"Raw Material", "Consumables"})  # C31
SEMI_FINISHED = "Semi-FG"
FINISHED = "Finished Good"
VENDORS = "Partner Locations/Vendors"  # p8
KNOWN_ROUTE = "RM01/Input"  # p8: any other destination is counted, and the person is told
READY_STATUS = "Ready"  # C26
OVER_STATUSES = frozenset({"Done", "Cancelled"})
TRANSFER_STATUSES = frozenset({"Draft", "Waiting", "Waiting Another Operation", "Ready"}) | OVER_STATUSES
TOLERANCE = Decimal("0.001")  # C43, agreed 19 December 2026
DEFERRAL_DAY = 25  # C21
MAX_MONTHS = 12  # agreed 19 December 2026
DEFAULT_MONTHS = 6
STALE_AFTER = 4  # days: files are loaded twice a week (the owner, 23 December 2026)

OLD_START = 30  # days since a Start: is the order still needed? (R028, the owner, 23 December 2026)
STILL_COMING = 60  # days a delivery is late: is it still coming? (R029, the owner, 23 December 2026)

_RANK = re.compile(r"(\d+)(?:-(\d+))?")


def root(category: str) -> str:
    return category.split(" / ", 1)[0]


def is_material(category: str) -> bool:
    return root(category) in MATERIAL_ROOTS


def usable_on(scheduled: date) -> date:
    """C19, C21, C22: the next day, and from day 25 the first of the next month. Every calendar day counts."""
    if scheduled.day >= DEFERRAL_DAY:
        return next_month(scheduled.replace(day=1))
    return scheduled + timedelta(days=1)


def ask_for(start: date, today: date) -> date | None:
    """The latest schedule that is usable by this Start. None when that day has passed: never ask for it (p14).

    Passed on the day somebody reads it, not on the day of the files: those are up to four days old.
    """
    day = start - timedelta(days=1)
    while usable_on(day) > start:
        day -= timedelta(days=1)
    return day if day >= today else None


def next_month(first: date) -> date:
    return date(first.year + first.month // 12, first.month % 12 + 1, 1)


def month_of(day: date) -> date:
    return day.replace(day=1)


def months_from(cutoff: date, count: int) -> list[date]:
    out = [month_of(cutoff)]
    while len(out) < count:
        out.append(next_month(out[-1]))
    return out


def month_end(first: date) -> date:
    return next_month(first) - timedelta(days=1)


class By(StrEnum):
    """How the months of a view are cut."""

    MONTH = "month"
    HALF = "half"
    WEEK = "week"
    DAY = "day"


# The days on which a period begins (R040). In every month the same, so the last week has seven to ten days. By day each
# does.
_BEGINS = {By.MONTH: (1,), By.HALF: (1, 16), By.WEEK: (1, 8, 15, 22)}


def days_of(month: date, by: By) -> list[tuple[date, date]]:
    """The periods of a month: the first and the last day of each."""
    begins = range(1, month_end(month).day + 1) if by == By.DAY else _BEGINS[by]
    firsts = [month.replace(day=n) for n in begins]
    return list(zip(firsts, [d - timedelta(days=1) for d in firsts[1:]] + [month_end(month)], strict=True))


def rank(ref: str) -> tuple[int, int] | None:
    """C18: the number after the last "/", then its suffix. 9 < 10 < 10-001 < 10-007 < 10-010."""
    m = _RANK.fullmatch(ref.rsplit("/", 1)[-1].strip())
    return (int(m[1]), int(m[2]) if m[2] else -1) if m else None


def product_code(product: str) -> str:
    """The code in brackets at the start of a product label (p13)."""
    if product.startswith("[") and "]" in product:
        return product[1 : product.index("]")]
    return ""


def plain(q: Decimal) -> str:
    """A quantity as text, without rounding and without a tail of zeros."""
    s = f"{q:f}"
    return s.rstrip("0").rstrip(".") if "." in s else s
