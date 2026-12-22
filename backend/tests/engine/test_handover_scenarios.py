"""Acceptance scenarios of the developer handover that no other test covers by name (Annex B)."""

from dataclasses import replace
from datetime import date

import pytest

from nexus_engine.allocation import allocate, is_material
from nexus_engine.bom import bom_exceptions
from nexus_engine.dates import build_periods
from nexus_engine.model import DemandAdjustment, Readiness
from nexus_engine.procurement import material_actions
from nexus_engine.projection import gap_at_start, monthly_shortage, project
from nexus_engine.readiness import assess

from .builders import D, Fixture

DEC1 = date(2026, 12, 1)


def demand(plan, ref, code="RM-01", uom="KG"):
    return next(d for d in plan.pools[(code, uom)].demand if d.order.ref == ref)


def test_a2_odoo_reservation_gives_no_priority():
    f = Fixture(DEC1).on_hand("RM-01", 12, incoming=0).hold("RM-01", 2)
    f.order("P/MO/1", date(2026, 12, 2), ("RM-01", 8)).order("P/MO/2", date(2026, 12, 3), ("RM-01", 4))
    plan = allocate(f.build())
    assert (demand(plan, "P/MO/1").stock, demand(plan, "P/MO/2").stock, demand(plan, "P/MO/2").uncovered) == (8, 2, 2)


def test_a3_a16_done_quantities_are_not_deducted_again():
    """The open child already reads 6, and stock already reflects what the Done order used."""
    f = Fixture(DEC1).on_hand("RM-01", 20, incoming=0)
    f.order("P/MO/1", date(2026, 12, 2), ("RM-01", 10), state="Done")
    f.order("P/MO/1-001", date(2026, 12, 2), ("RM-01", 6))
    pool = allocate(f.build()).pools[("RM-01", "KG")]
    assert pool.opening == 20 and [d.required for d in pool.demand] == [6]
    assert project(pool, build_periods(DEC1, 1))[0].closing == 14


def test_a4_a33_the_open_quantity_is_used_as_exported():
    def closing(stock, open_quantity):
        f = Fixture(DEC1).on_hand("RM-01", stock, incoming=open_quantity)
        f.order("P/MO/1", date(2026, 12, 20), ("RM-01", 1000)).receipt("RM-01", open_quantity, date(2026, 12, 5))
        pool = allocate(f.build()).pools[("RM-01", "KG")]
        assert pool.transfer_total == open_quantity
        return project(pool, build_periods(DEC1, 1))[0].closing

    assert closing(8, 12) == -980  # ordered 20, received 8: at most 12 more
    assert closing(400, 600) == 0 == closing(500, 500)  # a further 100 received moves from open to stock, once


def test_a6_coverage_one_day_late():
    f = Fixture(DEC1).on_hand("RM-01", 0, incoming=100).order("P/MO/1", date(2026, 12, 20), ("RM-01", 100))
    plan = allocate(f.receipt("RM-01", 100, date(2026, 12, 20)).build())
    d = demand(plan, "P/MO/1")
    assert gap_at_start(d, DEC1) == 100 and d.last_usable == date(2026, 12, 21)
    order = assess(plan).orders["P/MO/1"]
    assert order.status is Readiness.LATE and order.days_late == 1


@pytest.mark.parametrize("second_code", ["RM-02", None])
def test_a7_the_latest_line_sets_the_date_unless_one_is_unidentified(second_code):
    f = Fixture(DEC1).on_hand("RM-01", 5, incoming=0).on_hand("RM-02", 0, incoming=5)
    f.order("P/MO/1", date(2026, 12, 3), ("RM-01", 5), (second_code, 5)).receipt("RM-02", 5, date(2026, 12, 4))
    order = assess(allocate(f.build())).orders["P/MO/1"]
    if second_code:
        assert (order.status, order.ready_date, order.days_late) == (Readiness.LATE, date(2026, 12, 5), 2)
    else:
        assert (order.status, order.ready_date, order.days_late) == (Readiness.DATA_ISSUE, None, None)


def test_a21_a39_scope_follows_the_component_path():
    assert is_material("Raw Material / Insulation") and is_material("Consumables / Tape / Paper")
    assert not is_material("Semi-FG / Winding") and not is_material("Winding / Raw Material")
    f = Fixture(DEC1).on_hand("INS", 0, incoming=0)
    f.order("SF01/MO/1", date(2026, 12, 5), ("INS", 3, "KG", "Raw Material / Insulation"),
            ("COIL", 1, "PC", "Semi-FG / Winding"), category="Semi-FG / Winding", product="[W-1] Winding")
    plan = allocate(f.build())
    assert set(plan.pools) == {("INS", "KG")}
    assert [c.code for c in plan.components_by_order["SF01/MO/1"]] == ["INS", "COIL"]  # the source stays complete


def test_a31_a32_overdue_until_a_new_date_arrives():
    def plan_for(scheduled):
        f = Fixture(DEC1).on_hand("RM-01", 40, incoming=60).order("P/MO/1", date(2026, 12, 10), ("RM-01", 100))
        return allocate(f.receipt("RM-01", 60, scheduled).build())

    before = plan_for(date(2026, 11, 20))
    d, pool = demand(before, "P/MO/1"), before.pools[("RM-01", "KG")]
    assert (d.stock, d.overdue, d.dated, d.uncovered) == (40, 60, 0, 0) and gap_at_start(d, DEC1) == 60
    assert pool.lots[0].receipt.scheduled == date(2026, 11, 20)
    assert [r.incoming_conditional for r in project(pool, build_periods(DEC1, 2))] == [60, 0]
    assert assess(before).orders["P/MO/1"].ready_date is None

    after = plan_for(date(2026, 12, 28))
    d, pool = demand(after, "P/MO/1"), after.pools[("RM-01", "KG")]
    assert (d.overdue, d.dated, len(pool.lots)) == (0, 60, 1) and d.last_usable == date(2027, 1, 1)
    assert [r.incoming for r in project(pool, build_periods(DEC1, 2))] == [0, 60]


def test_a44_a_longer_horizon_changes_nothing_already_planned():
    f = Fixture(DEC1).on_hand("RM-01", 25, incoming=0)
    for i, start in enumerate([date(2026, 11, 30), DEC1, date(2027, 5, 31), date(2027, 6, 1)]):
        f.order(f"P/MO/{i + 1}", start, ("RM-01", 10))
    plan = allocate(f.build())
    pool = plan.pools[("RM-01", "KG")]
    six, seven = project(pool, build_periods(DEC1, 6)), project(pool, build_periods(DEC1, 7))
    assert (six[0].demand, six[0].backlog, six[-1].demand) == (20, 10, 10)
    assert seven[:6] == six and seven[6].demand == 10
    assert not demand(plan, "P/MO/2").backlog and demand(plan, "P/MO/3").uncovered == 5


def test_a47_an_exclusion_silences_only_the_chosen_code():
    f = Fixture(DEC1)
    for code in ("STEEL", "CU", "CORE-OSP"):
        f.on_hand(code, 0, incoming=0)
    plan = allocate(f.order("P/MO/1", date(2026, 12, 5), ("STEEL", 1), ("CU", 1), ("CORE-OSP", 1)).build())
    assert {k[0] for k in material_actions(plan, exclusions={"STEEL"})} == {"CU", "CORE-OSP"}


def test_a51_bill_of_material_is_evidence_only():
    f = Fixture(DEC1).on_hand("X", 0, "PC", incoming=0).on_hand("Y", 0, incoming=0).on_hand("Z", 0, incoming=0)
    f.order("P/MO/1", date(2026, 12, 5), ("X", 200, "PC"), ("Y", 18), ("Z", 1), ("Z", 2), ("COIL", 1, "PC", "Semi-FG / Winding"))
    f.order("P/MO/2", date(2026, 12, 5), ("Z", 1), state="Draft")
    snap = f.build()
    snap.components[0] = replace(snap.components[0], bom_line="line", bom_component="[X-OLD] Former part")
    snap.components[2] = replace(snap.components[2], bom_line="line", bom_component="[Z] Same part")
    snap.components[3] = replace(snap.components[3], bom_component="Same part without a code")
    plan = allocate(snap)
    assert demand(plan, "P/MO/1", "X", "PC").required == 200 and demand(plan, "P/MO/1", "Y").required == 18
    assert ("X-OLD", "PC") not in plan.pools
    found = bom_exceptions(plan)
    assert [(e.line.code, e.kind) for e in found] == [("X", "bom_mismatch"), ("Y", "bom_missing"), ("Z", "bom_missing")]
    assert "X-OLD" in found[0].reason


@pytest.mark.parametrize("reverse", [False, True])
def test_i01_source_order_matters_only_between_equal_receipts(reverse):
    f = Fixture(DEC1).on_hand("RM-01", 3, incoming=8)
    f.order("P/MO/1", date(2026, 12, 9), ("RM-01", 5)).order("P/MO/2", date(2026, 12, 9), ("RM-01", 5))
    f.receipt("RM-01", 4, date(2026, 12, 4), po="PO-A").receipt("RM-01", 4, date(2026, 12, 4), po="PO-B")
    snap = f.build()
    if reverse:
        for rows in (snap.orders, snap.components, snap.stock, snap.receipts):
            rows.reverse()
    plan = allocate(snap)
    assert [(d.stock, d.dated, d.uncovered) for d in plan.pools[("RM-01", "KG")].demand] == [(3, 2, 0), (0, 5, 0)]
    assert [lot.receipt.po for lot in plan.pools[("RM-01", "KG")].lots] == ["PO-A", "PO-B"]  # by row number


def test_a14_one_line_cannot_vouch_for_more_than_its_own_quantity():
    f = Fixture(DEC1).on_hand("RM-01", 100, incoming=0)
    for i, qty in enumerate([10, 8, 8]):
        f.order(f"P/MO/{i + 1}", date(2026, 12, 5), ("RM-01", qty))
    snap = f.build()
    keep, a, b = (c.id for c in snap.components)
    snap.adjustments = [DemandAdjustment(keep, a, D(8), "Note 1"), DemandAdjustment(keep, b, D(8), "Note 2")]
    assert [d.required for d in allocate(snap).pools[("RM-01", "KG")].demand] == [10, 0, 6]


def test_monthly_shortage_keeps_the_original_miss():
    f = Fixture(DEC1).on_hand("RM-01", 0, incoming=5).order("P/MO/1", date(2026, 12, 5), ("RM-01", 5))
    d = demand(allocate(f.receipt("RM-01", 5, date(2026, 12, 10)).build()), "P/MO/1")
    assert gap_at_start(d, DEC1) == 5 and monthly_shortage(d) == 0


def test_a_parent_is_never_ready_over_a_child_without_components():
    f = Fixture(DEC1).on_hand("CU", 50, incoming=0)
    f.order("PF01/MO/1", date(2026, 12, 10), ("CU", 5), ("SF-1", 1, "PC", "Semi-FG / Winding"), so_line="S-1")
    f.order("SF01/MO/2", date(2026, 12, 5), category="Semi-FG / Winding", product="[SF-1] Coil", so_line="S-1", source="PF01/MO/1")
    parent = assess(allocate(f.build())).orders["PF01/MO/1"]
    assert parent.status is Readiness.DATA_ISSUE and parent.ready_date is None
    assert any("SF01/MO/2" in r for r in parent.reasons)


def test_an_excluded_material_does_not_block_through_a_faulty_quantity():
    f = Fixture(DEC1).on_hand("CU", 50, incoming=0).on_hand("STEEL", 5, incoming=0)
    plan = allocate(f.order("P/MO/1", date(2026, 12, 10), ("CU", 5), ("STEEL", -1)).build())
    assert assess(plan).orders["P/MO/1"].status is Readiness.DATA_ISSUE
    order = assess(plan, {"STEEL"}).orders["P/MO/1"]
    assert order.status is Readiness.READY and order.excluded_codes == ["STEEL"] and not order.issues
