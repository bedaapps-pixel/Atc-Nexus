"""Advisory transfer comparison (C35, A43): one move of stock, on a copy."""

from datetime import date

import pytest

from nexus_engine.advisory import TransferError, move_stock
from nexus_engine.allocation import allocate
from nexus_engine.readiness import assess, roll_up

from .builders import D, Fixture

SNAPSHOT = date(2026, 12, 1)


def a43() -> Fixture:
    f = Fixture(SNAPSHOT)
    f.order("P/MO/001", date(2026, 12, 5), ("COPPER", 100), ("STEEL", 50))
    f.order("P/MO/002", date(2026, 12, 9), ("COPPER", 100))
    return f.on_hand("COPPER", 100).on_hand("STEEL", 0)


def copper(plan):
    pool = plan.pools[("COPPER", "KG")]
    return pool, *(d.line.id for d in pool.demand)


def test_a43_moves_the_copper_and_leaves_the_plan_alone():
    pool, first, second = copper(allocate(a43().build()))
    after = move_stock(pool, first, second, D(100))
    assert [(d.stock, d.uncovered) for d in after.demand] == [(0, 100), (100, 0)]
    assert sum(d.stock for d in after.demand) == sum(d.stock for d in pool.demand) == 100
    assert [(d.stock, d.uncovered) for d in pool.demand] == [(100, 0), (0, 100)]


def test_donor_takes_over_the_receipt_the_later_order_no_longer_needs():
    f = a43().receipt("COPPER", 100, date(2026, 12, 7))
    pool, first, second = copper(allocate(f.build()))
    after = move_stock(pool, first, second, D(40))
    donor, recipient = after.demand
    assert (donor.stock, donor.dated, recipient.stock, recipient.dated) == (60, 40, 40, 60)
    assert after.lots[0].allocated == pool.lots[0].allocated == 100 and len(pool.lots[0].takes) == 1


@pytest.mark.parametrize("swap,qty,message", [
    (True, 10, "earlier order to a later"), (False, 0, "above zero"), (False, 101, "holds only 100 KG"),
])
def test_impossible_transfers_are_refused(swap, qty, message):
    pool, a, b = copper(allocate(a43().build()))
    with pytest.raises(TransferError, match=message):
        move_stock(pool, *((b, a) if swap else (a, b)), D(qty))


def test_no_more_than_the_later_order_lacks():
    f = Fixture(SNAPSHOT).order("P/MO/001", date(2026, 12, 5), ("COPPER", 100))
    f.order("P/MO/002", date(2026, 12, 9), ("COPPER", 30)).on_hand("COPPER", 110)
    pool, a, b = copper(allocate(f.build()))
    with pytest.raises(TransferError, match="short of only 20 KG"):
        move_stock(pool, a, b, D(21))


def test_unknown_stock_cannot_be_compared():
    f = Fixture(SNAPSHOT).order("P/MO/001", date(2026, 12, 5), ("COPPER", 1)).order("P/MO/002", date(2026, 12, 9),
                                                                                  ("COPPER", 1))
    pool, a, b = copper(allocate(f.build()))
    with pytest.raises(TransferError, match="not known"):
        move_stock(pool, a, b, D(1))


def test_roll_up_agrees_with_the_plan():
    plan = allocate(a43().receipt("STEEL", 50, date(2026, 12, 7)).build())
    for oa in assess(plan).orders.values():
        assert roll_up(oa.order.start, SNAPSHOT, [(x.status, x.ready_date) for x in oa.lines]) == (
            oa.status, oa.ready_date, oa.days_late)
