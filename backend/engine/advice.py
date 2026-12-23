"""What one material needs, over the months a person looks at. The screen and the Excel file both read this (p14)."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from enum import StrEnum

from .model import ZERO


class Condition(StrEnum):
    SHORT = "short"  # a balance falls below zero
    RISK = "risk"  # it holds only if an overdue delivery without a date still comes
    CHECK = "check"  # the figures cannot be trusted before something is put right
    ENOUGH = "enough"


class Action(StrEnum):
    """In the order they are done."""

    CHECK = "check"
    CONFIRM = "confirm"
    ADVANCE = "advance"
    BUY = "buy"
    HOLD = "hold"


@dataclass(slots=True)
class Totals:
    """One month of one material, as it is kept."""

    first: date
    demand: Decimal
    backlog: Decimal
    dated: Decimal
    credit: Decimal
    closing: Decimal | None
    gap: Decimal | None
    buy: Decimal
    advance: Decimal
    credit_used: Decimal
    disputed: int
    waiting: int
    next_month: Decimal


@dataclass(slots=True)
class Advice:
    conditions: list[Condition]
    actions: list[tuple[Action, Decimal | None]]
    short_from: date | None
    lowest: Decimal | None
    waiting: int
    disputed: bool  # the receipts and the stock report differ, and an order of these months hangs on it (C43)
    months: Sequence[Totals] = field(default_factory=list)


def advise(months: Sequence[Totals], *, fault: str, unread: int, held: Decimal | None) -> Advice:
    waiting = sum(m.waiting for m in months)
    if fault:
        return Advice([Condition.CHECK], [(Action.CHECK, None)], None, None, waiting, False, months)
    closing = [m.closing for m in months if m.closing is not None]
    short_from = next((m.first for m in months if m.closing is not None and m.closing < 0), None)
    lowest = min(closing)
    disputed = any(m.disputed for m in months)
    credit = months[0].credit
    conditions = []
    if short_from:
        conditions.append(Condition.SHORT)
    elif credit > 0 and lowest - credit < 0:
        conditions.append(Condition.RISK)
    if disputed or unread:
        conditions.append(Condition.CHECK)

    def total(name: str) -> Decimal:
        return sum((getattr(m, name) for m in months), ZERO)

    buy, advance, used = total("buy"), total("advance"), total("credit_used")
    actions: list[tuple[Action, Decimal | None]] = []
    if disputed or unread:
        actions.append((Action.CHECK, None))
    if used > 0:
        actions.append((Action.CONFIRM, used))
    if not disputed:  # no order to buy or to hurry on figures that do not agree (C43)
        if advance > 0:
            actions.append((Action.ADVANCE, advance))
        if buy > 0:
            actions.append((Action.BUY, buy))
    if held and held > 0 and (buy > 0 or advance > 0 or used > 0):
        actions.append((Action.HOLD, min(held, max(ZERO, -lowest))))
    return Advice(conditions or [Condition.ENOUGH], actions, short_from, lowest, waiting, disputed, months)


def totals(months: Sequence) -> list[Totals]:
    return [
        Totals(
            m.first, m.demand, m.backlog, m.dated, m.credit, m.closing, m.gap, m.buy, m.advance,
            m.credit_used, m.disputed, len(m.waiting), m.next_month,
        )
        for m in months
    ]  # fmt: skip
