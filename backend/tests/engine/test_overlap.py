"""MO and PCON for the same sale (C7, A13, A14): flagged for review, reduced only by approved evidence."""

from datetime import date
from decimal import Decimal

import pytest

from nexus_engine.allocation import allocate
from nexus_engine.model import DemandAdjustment
from nexus_engine.readiness import assess

from .builders import D, Fixture

SNAPSHOT, START = date(2026, 12, 1), date(2026, 12, 10)


def overlapping(**mo) -> Fixture:
    f = Fixture(SNAPSHOT)
    f.order("PCON/00001", START, ("RM-01", 10), so_line="SO1 - A")
    f.order("P/MO/00001", START, ("RM-01", 8), **{"so_line": "SO1 - A", **mo})
    return f.on_hand("RM-01", 100)


def required(plan) -> dict[str, Decimal]:
    return {line.order.ref: line.required for pool in plan.pools.values() for line in pool.demand}


def flagged(f: Fixture) -> set[str]:
    plan = allocate(f.build())
    return {ref for ref, a in assess(plan).orders.items() if a.overlap_review}


def test_same_sale_line_and_product_are_flagged_but_never_reduced():
    f = overlapping()
    assert flagged(f) == {"PCON/00001", "P/MO/00001"}
    assert required(allocate(f.build())) == {"PCON/00001": D(10), "P/MO/00001": D(8)}


@pytest.mark.parametrize("mo", [{"so_line": "SO1 - B"}, {"product": "[FG-Y] Other"}, {"so_line": None}])
def test_another_sale_line_or_product_is_no_overlap(mo):
    assert flagged(overlapping(**mo)) == set()


def adjusted(*adjustments: tuple):
    snapshot = overlapping().build()
    ids = {c.order_ref: c.id for c in snapshot.components}
    snapshot.adjustments = [DemandAdjustment(ids.get(k, k), ids.get(r, r), D(q), e) for k, r, q, e in adjustments]
    return allocate(snapshot)


def test_approved_evidence_reduces_one_side_up_to_the_smaller_quantity():
    plan = adjusted(("P/MO/00001", "PCON/00001", 5, "Planning note 7"))
    assert required(plan) == {"PCON/00001": D(5), "P/MO/00001": D(8)} and not plan.adjustment_errors
    capped = adjusted(("P/MO/00001", "PCON/00001", 50, "Planning note 7"))
    assert required(capped) == {"PCON/00001": D(2), "P/MO/00001": D(8)}


@pytest.mark.parametrize("bad,message", [
    ([("P/MO/00001", "P/MO/00001", 5, "x")], "self-link"),
    ([("P/MO/00001", "PCON/00001", 5, " ")], "evidence required"),
    ([("P/MO/00001", "PCON/00001", 0, "x")], "must be positive"),
    ([("P/MO/00001", "nowhere", 5, "x")], "line not found"),
    ([("P/MO/00001", "PCON/00001", 5, "x"), ("PCON/00001", "P/MO/00001", 5, "x")], "chained"),
])
def test_invalid_evidence_is_reported_and_changes_nothing(bad, message):
    plan = adjusted(*bad)
    assert any(message in e for e in plan.adjustment_errors)
    assert required(plan) == {"PCON/00001": D(10), "P/MO/00001": D(8)}


def test_the_same_evidence_counts_once():
    plan = adjusted(*[("P/MO/00001", "PCON/00001", 3, "x")] * 2)
    assert required(plan)["PCON/00001"] == D(7) and any("duplicate" in e for e in plan.adjustment_errors)
