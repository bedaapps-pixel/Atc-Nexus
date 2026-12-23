"""The fixed rules, each in one place. Page and rule numbers are those of the V1 specification of 17 December 2026."""

from __future__ import annotations

import re
from datetime import date, timedelta
from decimal import Decimal

OPEN_STATES = frozenset({"Confirmed", "In Progress", "To Close"})  # C10
CLOSED_STATES = frozenset({"Draft", "Done", "Cancelled"})
MATERIAL_ROOTS = frozenset({"Raw Material", "Consumables"})  # C31
SEMI_FINISHED = "Semi-FG"
FINISHED = "Finished Good"
VENDORS = "Partner Locations/Vendors"  # p8
KNOWN_ROUTE = "RM01/Input"  # p8: any other destination is counted, and the person is told
READY_STATUS = "Ready"  # C26
TRANSFER_STATUSES = frozenset({"Draft", "Waiting", "Waiting Another Operation", "Ready", "Done", "Cancelled"})
TOLERANCE = Decimal("0.001")  # C43, agreed 19 December 2026
DEFERRAL_DAY = 25  # C21
MAX_MONTHS = 12  # agreed 19 December 2026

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


def ask_for(start: date) -> date:
    """The latest schedule that is usable by this Start (p14)."""
    day = start - timedelta(days=1)
    while usable_on(day) > start:
        day -= timedelta(days=1)
    return day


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


def rank(ref: str) -> tuple[int, int] | None:
    """C18: the number after the last "/", then its suffix. 9 < 10 < 10-001 < 10-007 < 10-010."""
    m = _RANK.fullmatch(ref.rsplit("/", 1)[-1].strip())
    return (int(m[1]), int(m[2]) if m[2] else -1) if m else None


def product_code(product: str) -> str:
    """The code in brackets at the start of a product label (p13)."""
    if product.startswith("[") and "]" in product:
        return product[1 : product.index("]")]
    return ""


def origin(country: str) -> str:
    """p14: where the supplier is, not where the goods were made."""
    c = country.strip().casefold()
    if c in ("", "unknown", "n/a", "-"):
        return "unknown"
    return "local" if c == "saudi arabia" else "import"


def plain(q: Decimal) -> str:
    """A quantity as text, without rounding and without a tail of zeros."""
    s = f"{q:f}"
    return s.rstrip("0").rstrip(".") if "." in s else s
