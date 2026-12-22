"""Advisory comparison of one stock transfer between two orders (C35, A43).

Works on a copy: allocation, readiness and stored results never change.
"""

from __future__ import annotations

from dataclasses import replace
from decimal import Decimal

from .allocation import allocate_receipts
from .model import ZERO, DemandResult, Pool, plain


class TransferError(ValueError):
    pass


def move_stock(pool: Pool, donor_id: str, recipient_id: str, qty: Decimal) -> Pool:
    """The pool as it would look if an earlier line gave `qty` of its stock to a later one.

    Receipts are allocated again in the original demand order, so the donor may take over later supply.
    """
    lines = {d.line.id: d for d in pool.demand}
    donor, recipient = lines.get(donor_id), lines.get(recipient_id)
    if donor is None or recipient is None:
        raise TransferError("Choose two lines of the same material and unit.")
    if not pool.resolved:
        raise TransferError("The stock or priority of this material is not known, so a transfer cannot be compared.")
    if donor.order.ref == recipient.order.ref or donor.fifo_rank >= recipient.fifo_rank:
        raise TransferError("Stock can only be compared from an earlier order to a later one.")
    if qty <= 0:
        raise TransferError("Enter a quantity above zero.")
    if qty > donor.stock:
        raise TransferError(f"{donor.order.ref} holds only {plain(donor.stock)} {pool.uom} from stock.")
    need = recipient.required - recipient.stock
    if qty > need:
        raise TransferError(f"{recipient.order.ref} is short of only {plain(need)} {pool.uom} from stock.")

    moved = {donor_id: -qty, recipient_id: qty}

    def fresh(d: DemandResult) -> DemandResult:
        return replace(d, stock=d.stock + moved.get(d.line.id, ZERO), overdue=ZERO, dated=ZERO, uncovered=ZERO, takes=[])

    after = replace(pool, demand=[fresh(d) for d in pool.demand],
                    lots=[replace(lot, allocated=ZERO, takes=[]) for lot in pool.lots])
    allocate_receipts(after)
    return after
