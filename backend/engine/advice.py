"""What one material needs, over the months a person looks at. The screen and the Excel file both read this (p14)."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from enum import StrEnum
from typing import NamedTuple

from .model import ZERO, Pool
from .months import Month, ledger
from .readiness import disagree


class Condition(StrEnum):
    SHORT = "short"  # a balance falls below zero
    RISK = "risk"  # it holds only if an overdue delivery without a date still comes
    WAIT = "wait"  # enough in all, and an order waits for a delivery that is overdue or comes after its Start
    CHECK = "check"  # the figures cannot be trusted before something is put right
    ENOUGH = "enough"
    EXCLUDED = "excluded"  # by a person, for everybody: nothing is said of it but its figures (R042)


class Action(StrEnum):
    """In the order they are done."""

    CHECK = "check"
    CONFIRM = "confirm"
    ADVANCE = "advance"
    BUY = "buy"
    HOLD = "hold"


@dataclass(slots=True)
class Advice:
    conditions: list[Condition]
    # 0: nothing of it is needed, and it is worth a question all the same. None, only to check: there is no quantity.
    actions: list[tuple[Action, Decimal | None]]
    short_from: date | None
    lowest: Decimal | None
    waiting: int
    disputed: bool  # the receipts and the stock report differ, and it matters to an order of these months (C43)
    months: Sequence[Month]


def freed(on_hand: Decimal | None, opening: Decimal | None) -> Decimal | None:
    """What the release of the quality hold would add. More can be on hold than there is."""
    return None if on_hand is None or opening is None else max(ZERO, on_hand) - opening


class Release(NamedTuple):
    """What the release of a quality hold would do for one month end (C36, R052). It is a view: what is on hold is
    supply nowhere."""

    short: Decimal  # what is missing then
    relief: Decimal
    rest: Decimal


def release(closing: Decimal, freed: Decimal) -> Release:
    """`closing`: the balance of that month end. `freed`: what the release would add."""
    short = max(ZERO, -closing)
    relief = min(short, freed)
    return Release(short, relief, short - relief)


def advise(
    months: Sequence[Month], *, fault: str, unread: int, freed: Decimal | None, differ: bool, excluded: bool = False
) -> Advice:
    """`differ`: the deliveries of the material and its stock report say different totals."""
    if excluded:
        lowest = min((m.closing for m in months if m.closing is not None), default=None)
        return Advice([Condition.EXCLUDED], [], None, lowest, 0, False, months)
    waiting = sum(m.waiting for m in months)
    if fault and not unread and not any(m.demand for m in months):
        return Advice([Condition.ENOUGH], [], None, None, waiting, False, months)  # nobody asks for it here
    if fault:
        return Advice([Condition.CHECK], [(Action.CHECK, None)], None, None, waiting, False, months)
    closing = [m.closing for m in months if m.closing is not None]
    short_from = next((m.first for m in months if m.closing is not None and m.closing < 0), None)
    lowest = min(closing)
    unconfirmed = months[-1].unconfirmed or ZERO  # carried along, so also of deliveries due before the first of them
    conditions = []
    if short_from:
        conditions.append(Condition.SHORT)
    elif any(m.closing - m.unconfirmed < 0 for m in months if m.closing is not None and m.unconfirmed):
        conditions.append(Condition.RISK)

    def total(name: str) -> Decimal:
        return sum((getattr(m, name) for m in months), ZERO)

    buy, advance, used = total("buy"), total("advance"), total("credit_used")
    # R033: whoever is late or not covered is to check too. With an Incoming below zero and no delivery at all nobody
    # hangs on one, and there is a shortage all the same.
    disputed = any(m.disputed for m in months) or (differ and (buy > 0 or advance > 0))
    if not conditions and (used > 0 or advance > 0):
        conditions.append(Condition.WAIT)
    if disputed or unread:
        conditions.append(Condition.CHECK)
    actions: list[tuple[Action, Decimal | None]] = []
    if disputed or unread:
        actions.append((Action.CHECK, None))
    if unconfirmed > 0:  # every overdue delivery is asked about, also one that no order needs yet (page 14)
        actions.append((Action.CONFIRM, used))
    if not disputed:  # no order to buy or to hurry on figures that do not agree (C43)
        if advance > 0:
            actions.append((Action.ADVANCE, advance))
        if buy > 0:
            actions.append((Action.BUY, buy))
    if freed and (buy > 0 or advance > 0 or used > 0):
        # What of it would cover the lowest month (page 14). It is worth a look also when nothing is below zero.
        actions.append((Action.HOLD, release(lowest, freed).relief))
    return Advice(conditions or [Condition.ENOUGH], actions, short_from, lowest, waiting, disputed, months)


def advice_of(pool: Pool, cutoff: date, months: int) -> Advice:
    return advise(
        ledger(pool, cutoff, months),
        fault=pool.fault or "",
        unread=pool.unread,
        freed=freed(pool.on_hand, pool.opening),
        differ=disagree(pool),
        excluded=pool.excluded,
    )
