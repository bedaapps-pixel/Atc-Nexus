"""What a question costs, and how much may still be spent: by the month, as the owner set it, and by the day for each
person. Everything is counted here, in our own table, before the provider is asked again."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any, NamedTuple

from django.db.models import F, Sum
from django.utils import timezone

from planning.models import User

from .models import Setting, Spent

MILLION = Decimal(1_000_000)
WARN_AT = Decimal("0.8")  # of the limit of the month
ONE_MOST = Decimal("0.60")  # dollars for one question: then it answers with what it has
ONE_END = Decimal("1.00")  # and here it ends without an answer, when the provider goes on all the same


class Price(NamedTuple):
    """Dollars for a million tokens, as the provider's page had them on 25 December 2026 (docs/ai.md)."""

    read: Decimal
    written: Decimal
    kept: Decimal  # put into its memory for the questions that follow
    again: Decimal  # read out of it


PRICES = {
    "claude-sonnet-5-6": Price(Decimal("2"), Decimal("10"), Decimal("2.50"), Decimal("0.10")),
    # Twice the size of what one question sends is still under the 100,000 tokens where Haiku costs more.
    "claude-haiku-5-5": Price(Decimal("0.10"), Decimal("0.50"), Decimal("0.125"), Decimal("0.01")),
}


class Used(NamedTuple):
    read: int = 0
    written: int = 0
    kept: int = 0
    again: int = 0


def cost(model: str, used: Used) -> Decimal:
    price = PRICES[model]
    return sum((Decimal(n) * p for n, p in zip(used, price, strict=True)), Decimal(0)) / MILLION


def today() -> date:
    return timezone.localdate()


def spent_in_month(day: date | None = None) -> Decimal:
    day = day or today()
    return Spent.objects.filter(day__year=day.year, day__month=day.month).aggregate(x=Sum("cost"))["x"] or Decimal(0)


def add(user: User, *, cost: Decimal = Decimal(0), asks: int = 0) -> None:
    Spent.objects.get_or_create(day=today(), user=user)
    Spent.objects.filter(day=today(), user=user).update(cost=F("cost") + cost, asks=F("asks") + asks)


def asked_today(user: User) -> int:
    return Spent.objects.filter(day=today(), user=user).values_list("asks", flat=True).first() or 0


def closed(user: User, setting: Setting) -> str:
    """Why this person cannot ask now: `month`, `day`; empty: they can."""
    if setting.month_most is not None and spent_in_month() >= setting.month_most:
        return "month"
    if setting.day_most is not None and asked_today(user) >= setting.day_most:
        return "day"
    return ""


def month_of_settings(setting: Setting) -> dict[str, Any]:
    used, most = spent_in_month(), setting.month_most
    return {"spent": float(round(used, 2)), "most": None if most is None else float(most),
            "near": most is not None and used >= most * WARN_AT}  # fmt: skip
