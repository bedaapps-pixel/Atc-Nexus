"""Acceptance scenarios from the handover (A1–A54, worked examples) and MASTER_PROMPT tests 1–8."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from nexus_engine.allocation import allocate
from nexus_engine.dates import build_periods, latest_receipt_date_for, usable_date
from nexus_engine.model import PoolStatus, Readiness
from nexus_engine.procurement import material_actions, supplier_origin
from nexus_engine.projection import gap_at_start, monthly_shortage, project
from nexus_engine.readiness import assess

from .builders import D, Fixture

DEC1 = date(2026, 12, 1)


def line(plan, ref, code="RM-01", uom="KG"):
    return next(d for d in plan.pools[(code, uom)].demand if d.order.ref == ref)


# ---------------------------------------------------------------- dates


@pytest.mark.parametrize(
    "scheduled, usable",
    [
        (date(2026, 12, 24), date(2026, 12, 25)),  # Test 3
        (date(2026, 12, 25), date(2027, 1, 1)),  # Test 3
        (date(2026, 12, 21), date(2026, 12, 22)),  # A27
        (date(2026, 12, 22), date(2026, 12, 23)),  # A28
        (date(2026, 12, 31), date(2027, 1, 1)),  # A28
        (date(2027, 2, 28), date(2027, 3, 1)),  # A29
        (date(2028, 2, 29), date(2028, 3, 1)),  # A29 leap year
        (date(2026, 12, 17), date(2026, 12, 18)),  # A54 Thursday -> Friday
        (date(2026, 12, 30), date(2027, 1, 1)),  # A54
    ],
)
def test_receipt_usable_dates(scheduled, usable):
    assert usable_date(scheduled) == usable


def test_reverse_availability_rule():
    assert latest_receipt_date_for(date(2026, 12, 5)) == date(2026, 12, 4)
    assert latest_receipt_date_for(date(2027, 2, 1)) == date(2027, 1, 31)
    assert latest_receipt_date_for(date(2026, 12, 27)) == date(2026, 12, 24)


def test_periods_week_and_half():
    weeks = build_periods(date(2026, 12, 16), 1, "week")
    assert [p.label for p in weeks] == ["Dec 2026 W3", "Dec 2026 W4"]
    halves = build_periods(date(2027, 2, 1), 1, "half")
    assert [(p.start.day, p.end.day) for p in halves] == [(1, 15), (16, 28)]


# ---------------------------------------------------------------- end-to-end fixture (Annex D / Test 4)


def annex_d():
    f = Fixture(DEC1)
    f.order("P/PCON/00001", date(2026, 12, 3), ("RM-01", 8), so_line="S-A")
    f.order("P/MO/00002", date(2026, 12, 5), ("RM-01", 7), so_line="S-B")
    f.on_hand("RM-01", 12, incoming=6).on_hand("RM-02", 0, incoming=0).hold("RM-01", 2)
    f.receipt("RM-01", 4, date(2026, 12, 6)).receipt("RM-01", 2, date(2026, 12, 6))
    return allocate(f.build())


def test_annex_d_fixture():
    plan = annex_d()
    pool = plan.pools[("RM-01", "KG")]
    assert pool.opening == 10
    pcon, mo = line(plan, "P/PCON/00001"), line(plan, "P/MO/00002")
    assert (pcon.stock, mo.stock, mo.dated, mo.uncovered) == (8, 2, 5, 0)
    assert mo.last_usable == date(2026, 12, 7)
    assert gap_at_start(mo, DEC1) == 5
    assert monthly_shortage(mo) == 0
    rows = project(pool, build_periods(DEC1, 1))
    assert rows[0].closing == 1
    acts = material_actions(plan, 0, 0)[("RM-01", "KG")]
    assert acts.expedite == 5 and acts.purchase == 0
    exp = [a for a in acts.lines if a.action == "expedite"]
    assert len(exp) == 2 and {a.po for a in exp} == {"PO-01"}
    assert {a.target_date for a in exp} == {date(2026, 12, 4)} and {a.days for a in exp} == {2}
    assert acts.affected == {"P/MO/00002"}
    a = assess(plan)
    assert a.orders["P/MO/00002"].status is Readiness.LATE
    assert a.orders["P/MO/00002"].days_late == 2
    assert a.orders["P/PCON/00001"].status is Readiness.READY


# ---------------------------------------------------------------- FIFO and stock


def test_fifo_basic_test1():
    f = Fixture(DEC1).on_hand("RM-01", 100, incoming=0)
    f.order("P/MO/01", date(2026, 12, 2), ("RM-01", 70)).order("P/MO/02", date(2026, 12, 3), ("RM-01", 50))
    plan = allocate(f.build())
    assert (line(plan, "P/MO/01").stock, line(plan, "P/MO/02").stock, line(plan, "P/MO/02").uncovered) == (70, 30, 20)


def test_qc_hold_test2_and_a20():
    f = Fixture(DEC1).on_hand("RM-01", 100, incoming=0).hold("RM-01", 30)
    f.order("P/MO/01", date(2026, 12, 2), ("RM-01", 1))
    assert allocate(f.build()).pools[("RM-01", "KG")].opening == 70


def test_a19_hold_equals_total_deducted_once_across_pool():
    f = Fixture(DEC1).on_hand("RM-01", 200, incoming=0).hold("RM-01", 200)
    for i in range(8):
        f.order(f"P/MO/{i + 1}", date(2026, 12, 2), ("RM-01", 10))
    plan = allocate(f.build())
    assert plan.pools[("RM-01", "KG")].opening == 0
    assert sum(d.uncovered for d in plan.pools[("RM-01", "KG")].demand) == 80


def test_a1_release_one_day_late():
    snap = date(2027, 3, 1)
    f = Fixture(snap).on_hand("RM-01", 10, incoming=5)
    f.order("P/MO/1", date(2027, 3, 1), ("RM-01", 8)).order("P/MO/2", date(2027, 3, 2), ("RM-01", 7))
    f.receipt("RM-01", 5, date(2027, 3, 2))
    plan = allocate(f.build())
    second = line(plan, "P/MO/2")
    assert second.stock == 2 and gap_at_start(second, snap) == 5 and second.uncovered == 0
    oa = assess(plan).orders["P/MO/2"]
    assert oa.status is Readiness.LATE and oa.days_late == 1


@pytest.mark.parametrize("reverse", [False, True])
def test_a5_a25_same_day_numeric_order(reverse):
    f = Fixture(DEC1).on_hand("RM-01", 100, incoming=0)
    specs = [("P/MO/001", 60), ("P/MO/002", 30), ("P/MO/003", 60)]
    for ref, q in reversed(specs) if reverse else specs:
        f.order(ref, date(2026, 12, 5), ("RM-01", q))
    plan = allocate(f.build())
    assert [line(plan, r).stock for r, _ in specs] == [60, 30, 10]
    assert line(plan, "P/MO/003").uncovered == 50


def test_split_suffix_ordering():
    f = Fixture(DEC1).on_hand("RM-01", 3, incoming=0)
    for ref in ["P/MO/11", "P/MO/10-010", "P/MO/10", "P/MO/9", "P/MO/10-007"]:
        f.order(ref, date(2026, 12, 5), ("RM-01", 1))
    plan = allocate(f.build())
    order = [d.order.ref for d in plan.pools[("RM-01", "KG")].demand]
    assert order == ["P/MO/9", "P/MO/10", "P/MO/10-007", "P/MO/10-010", "P/MO/11"]


def test_a11_a12_pcon_has_no_preference():
    f = Fixture(DEC1).on_hand("RM-01", 10, incoming=0)
    f.order("RM01/PCON/8", date(2026, 12, 2), ("RM-01", 8)).order("PF01/MO/7", date(2026, 12, 3), ("RM-01", 7))
    plan = allocate(f.build())
    assert line(plan, "RM01/PCON/8").stock == 8 and line(plan, "PF01/MO/7").uncovered == 5


def test_identical_numeric_rank_makes_pool_unresolved():
    f = Fixture(DEC1).on_hand("RM-01", 10, incoming=0)
    f.order("PF01/MO/5", date(2026, 12, 2), ("RM-01", 8)).order("SF01/MO/5", date(2026, 12, 2), ("RM-01", 7))
    plan = allocate(f.build())
    pool = plan.pools[("RM-01", "KG")]
    assert pool.status is PoolStatus.UNRESOLVED_PRIORITY and "SF01/MO/5" in pool.reasons[0]
    assert all(d.stock == 0 and not d.resolved for d in pool.demand)
    assert assess(plan).orders["PF01/MO/5"].status is Readiness.DATA_ISSUE
    assert project(pool, build_periods(DEC1, 1))[0].closing == -5  # balance does not depend on FIFO


def test_a17_states():
    f = Fixture(DEC1).on_hand("RM-01", 0, incoming=0)
    for i, st in enumerate(["Confirmed", "In Progress", "To Close", "Draft", "Done", "Cancelled"]):
        f.order(f"P/MO/{i + 1}", date(2026, 12, 2), ("RM-01", 5, "PC"), state=st)
    f.on_hand("RM-01", 0, "PC", incoming=0)
    plan = allocate(f.build())
    assert sum(d.required for d in plan.pools[("RM-01", "PC")].demand) == 15


def test_a18_c11_no_component_lines():
    f = Fixture(DEC1)
    f.order("P/MO/1", date(2026, 12, 2)).order("P/MO/2", date(2026, 12, 2), state="Draft")
    a = assess(allocate(f.build()))
    assert a.orders["P/MO/1"].status is Readiness.DATA_ISSUE and a.orders["P/MO/1"].ready_date is None
    assert "P/MO/2" not in a.orders


def test_no_material_lines():
    f = Fixture(DEC1)
    f.order("P/MO/1", date(2026, 12, 2), ("SF-9", 1, "PC", "Semi-FG / Winding"))
    oa = assess(allocate(f.build())).orders["P/MO/1"]
    assert oa.status is Readiness.NO_LINES and oa.reasons


def test_a23_reservations_irrelevant():
    f = Fixture(DEC1).on_hand("RM-01", 100, incoming=0).hold("RM-01", 40)
    f.order("P/MO/1", date(2026, 12, 2), ("RM-01", 50)).order("P/MO/2", date(2026, 12, 3), ("RM-01", 30))
    plan = allocate(f.build())
    assert (line(plan, "P/MO/1").stock, line(plan, "P/MO/2").stock, line(plan, "P/MO/2").uncovered) == (50, 10, 20)


# ---------------------------------------------------------------- unknown vs zero


def test_missing_stock_is_unknown_not_zero():
    f = Fixture(DEC1)
    f.order("P/MO/1", date(2026, 12, 2), ("RM-01", 5))
    plan = allocate(f.build())
    pool = plan.pools[("RM-01", "KG")]
    assert pool.status is PoolStatus.UNKNOWN_STOCK and pool.opening is None
    assert project(pool, build_periods(DEC1, 1))[0].closing is None
    assert assess(plan).orders["P/MO/1"].status is Readiness.DATA_ISSUE


def test_unit_mismatch_is_unknown():
    f = Fixture(DEC1).on_hand("RM-01", 50, "M", incoming=0)
    f.order("P/MO/1", date(2026, 12, 2), ("RM-01", 5))
    assert allocate(f.build()).pools[("RM-01", "KG")].status is PoolStatus.UNKNOWN_STOCK


def test_a36_uncoded_stock_row_ignored():
    f = Fixture(DEC1).on_hand("RM-01", 5, "PC", incoming=0)
    f.stock.append(type(f.stock[0])(None, "PC", "name RM-01", None, D(12), D(0), 99))
    f.order("P/MO/1", date(2026, 12, 2), ("RM-01", 20, "PC"))
    assert allocate(f.build()).pools[("RM-01", "PC")].opening == 5


def test_a37_negative_opening():
    f = Fixture(DEC1).on_hand("RM-01", -2, "PC", incoming=10)
    f.order("P/MO/1", date(2026, 12, 2), ("RM-01", 236, "PC"))
    f.receipt("RM-01", 10, date(2027, 1, 10), "PC")
    plan = allocate(f.build())
    pool = plan.pools[("RM-01", "PC")]
    d = line(plan, "P/MO/1", uom="PC")
    assert pool.opening == 0 and pool.on_hand == -2
    assert gap_at_start(d, DEC1) == 236 and d.uncovered == 226


def test_a40_zero_and_unknown_quantities():
    f = Fixture(DEC1).on_hand("Z", 0, incoming=0).on_hand("Y", 10, incoming=0)
    f.order("P/MO/1", date(2026, 12, 2), ("Z", 0), ("Z", 0), ("Y", 0), ("Y", 5), ("X", None))
    plan = allocate(f.build())
    assert plan.pools[("Z", "KG")].demand == [] and len(plan.pools[("Z", "KG")].zero_lines) == 2
    assert sum(d.required for d in plan.pools[("Y", "KG")].demand) == 5
    assert any("unknown" in i.reason for i in plan.line_issues)
    assert assess(plan).orders["P/MO/1"].status is Readiness.DATA_ISSUE


def test_d54_missing_code_flags_order_and_allocates_rest():
    f = Fixture(DEC1).on_hand("RM-01", 10, incoming=0)
    f.order("P/MO/1", date(2026, 12, 2), ("RM-01", 4), (None, 3))
    plan = allocate(f.build())
    assert line(plan, "P/MO/1").stock == 4
    oa = assess(plan).orders["P/MO/1"]
    assert oa.status is Readiness.DATA_ISSUE and oa.ready_date is None


# ---------------------------------------------------------------- receipts


def test_a30_a52_overdue_credit_is_conditional():
    f = Fixture(DEC1).on_hand("RM-01", 0, "PC", incoming=12)
    f.order("P/MO/1", date(2026, 12, 3), ("RM-01", 12, "PC"))
    f.receipt("RM-01", 12, date(2026, 11, 20), "PC")
    plan = allocate(f.build())
    d = line(plan, "P/MO/1", uom="PC")
    assert gap_at_start(d, DEC1) == 12 and d.uncovered == 0 and d.overdue == 12
    oa = assess(plan).orders["P/MO/1"]
    assert oa.status is Readiness.DATA_ISSUE and oa.ready_date is None and oa.awaiting_confirmation
    acts = material_actions(plan)[("RM-01", "PC")]
    assert acts.purchase == 0 and acts.late_credit == 12


def test_a34_only_ready_vendor_operations():
    f = Fixture(DEC1).on_hand("RM-01", 0, "PC", incoming=10)
    f.order("P/MO/1", date(2026, 12, 20), ("RM-01", 40, "PC"))
    for st in ["Ready", "Draft", "Done", "Cancelled"]:
        f.receipt("RM-01", 10, date(2026, 12, 5), "PC", status=st)
    f.receipt("RM-01", 10, date(2026, 12, 5), "PC", source="WH/Stock")
    plan = allocate(f.build())
    assert plan.pools[("RM-01", "PC")].transfer_total == 10
    assert len(plan.receipt_issues) == 4


def test_a35_uncoded_receipt_line():
    f = Fixture(DEC1).on_hand("RM-01", 0, "PC", incoming=10)
    f.order("P/MO/1", date(2026, 12, 20), ("RM-01", 40, "PC"))
    f.receipt("RM-01", 10, date(2026, 12, 5), "PC")
    f.receipts.append(type(f.receipts[0])("tr:99", 99, "TEST/IN/01", "PO-01", date(2026, 12, 5), "Ready", "Partner Locations/Vendors", "RM01/Input", "V", "Saudi Arabia", None, None, None, "name RM-01", "PC", D(20)))
    plan = allocate(f.build())
    assert plan.pools[("RM-01", "PC")].transfer_total == 10
    assert any(i.receipt.row == 99 for i in plan.receipt_issues)


def test_a41_backlog_folded_once():
    f = Fixture(DEC1).on_hand("RM-01", 1000, "PC", incoming=0)
    f.order("P/MO/1", date(2026, 10, 10), ("RM-01", 300, "PC"))
    f.order("P/MO/2", date(2026, 11, 10), ("RM-01", 400, "PC"))
    f.order("P/MO/3", date(2026, 12, 1), ("RM-01", 600, "PC"))
    plan = allocate(f.build())
    rows = project(plan.pools[("RM-01", "PC")], build_periods(DEC1, 1))
    assert rows[0].backlog == 700 and rows[0].demand == 1300 and rows[0].shortage == 300
    assert line(plan, "P/MO/3", uom="PC").stock == 300
    assert not line(plan, "P/MO/3", uom="PC").backlog


def test_a42_carry_forward():
    f = Fixture(DEC1).on_hand("RM-01", 0, "PC", incoming=110)
    f.order("P/MO/1", date(2026, 10, 10), ("RM-01", 30, "PC"))
    f.order("P/MO/2", date(2026, 11, 10), ("RM-01", 80, "PC"))
    f.receipt("RM-01", 60, date(2026, 12, 5), "PC").receipt("RM-01", 50, date(2027, 1, 5), "PC")
    plan = allocate(f.build())
    nov = line(plan, "P/MO/2", uom="PC")
    assert line(plan, "P/MO/1", uom="PC").dated == 30 and nov.dated == 80
    assert monthly_shortage(nov) == 50 and nov.backlog and nov.bucket_month == DEC1


def test_a26_weekly_keeps_need_date_gap():
    snap = date(2027, 3, 1)
    f = Fixture(snap).on_hand("RM-01", 0, incoming=300)
    f.order("P/MO/1", date(2027, 3, 1), ("RM-01", 200))
    f.receipt("RM-01", 300, date(2027, 3, 3))
    plan = allocate(f.build())
    d = line(plan, "P/MO/1")
    assert gap_at_start(d, snap) == 200
    weeks = project(plan.pools[("RM-01", "KG")], build_periods(snap, 1, "week"))
    assert weeks[0].closing == 100 and weeks[0].shortage == 0


def test_views_reconcile_month_end():
    plan = annex_d()
    pool = plan.pools[("RM-01", "KG")]
    month = project(pool, build_periods(DEC1, 2, "month"))
    half = project(pool, build_periods(DEC1, 2, "half"))
    week = project(pool, build_periods(DEC1, 2, "week"))
    assert month[-1].closing == half[-1].closing == week[-1].closing
    assert sum(r.incoming for r in month) == sum(r.incoming for r in week)


# ---------------------------------------------------------------- worked examples


def test_bushing_example():
    f = Fixture(DEC1).on_hand("BU", 56, "PC", incoming=40)
    f.order("P/MO/1", date(2026, 12, 8), ("BU", 40, "PC"))
    f.order("P/MO/2", date(2026, 12, 10), ("BU", 20, "PC"))
    f.order("P/MO/3", date(2026, 12, 10), ("BU", 32, "PC"))
    f.order("P/MO/4", date(2026, 12, 30), ("BU", 8, "PC"))
    f.receipt("BU", 40, date(2026, 12, 15), "PC")
    plan = allocate(f.build())
    got = [(d.stock, d.dated - d.late_dated, d.late_dated, d.uncovered) for d in plan.pools[("BU", "PC")].demand]
    assert got == [(40, 0, 0, 0), (16, 0, 4, 0), (0, 0, 32, 0), (0, 4, 0, 4)]
    assert sum(gap_at_start(d, DEC1) for d in plan.pools[("BU", "PC")].demand) == 40
    assert project(plan.pools[("BU", "PC")], build_periods(DEC1, 1))[0].shortage == 4
    acts = material_actions(plan, 0, 0)[("BU", "PC")]
    assert (acts.expedite, acts.purchase) == (36, 4)


def cable_plan():
    snap = date(2026, 12, 16)
    f = Fixture(snap).on_hand("CAB", "23616.84", "M", incoming="128767.88")
    f.order("P/MO/1", date(2026, 12, 20), ("CAB", "100497.25", "M"))
    f.order("P/MO/2", date(2027, 1, 10), ("CAB", "15135", "M"))
    f.order("P/MO/3", date(2027, 2, 10), ("CAB", "7995.40", "M"))
    f.order("P/MO/4", date(2027, 3, 10), ("CAB", "6269.20", "M"))
    f.order("P/MO/5", date(2027, 4, 10), ("CAB", "2944.50", "M"))
    f.order("P/MO/6", date(2027, 5, 10), ("CAB", "3073.90", "M"))
    f.receipt("CAB", 71000, date(2026, 11, 26), "M", po="A")
    f.receipt("CAB", "7040.88", date(2026, 12, 30), "M", po="B")
    f.receipt("CAB", 50727, date(2027, 1, 30), "M", po="C")
    return snap, allocate(f.build())


def test_cable_worked_example_test8():
    snap, plan = cable_plan()
    rows = project(plan.pools[("CAB", "M")], build_periods(snap, 6))
    assert [r.closing for r in rows] == [D("-5880.41"), D("-13974.53"), D("28757.07"), D("22487.87"), D("19543.37"), D("16469.47")]
    assert [r.shortage for r in rows] == [D("5880.41"), D("13974.53"), 0, 0, 0, 0]
    assert rows[0].incoming_conditional == 71000 and rows[1].incoming_dated == D("7040.88")
    assert rows[0].deferred_out == D("7040.88")
    acts = material_actions(plan, 0, 1)[("CAB", "M")]
    assert acts.expedite == D("19854.94") and acts.purchase == 0 and acts.late_open == 71000
    assert assess(plan).orders["P/MO/1"].status is Readiness.DATA_ISSUE


def test_test7_incoming_discrepancy():
    snap = DEC1
    f = Fixture(snap).on_hand("W", "2140.4", incoming="257.6")
    f.order("P/MO/1", date(2026, 12, 20), ("W", "2405.1"))
    f.receipt("W", "267.4", date(2026, 12, 10))
    plan = allocate(f.build())
    pool = plan.pools[("W", "KG")]
    assert project(pool, build_periods(snap, 1))[0].closing == D("2.7")
    assert pool.supply_flags and assess(plan).orders["P/MO/1"].status is Readiness.DATA_ISSUE
    acts = material_actions(plan, 0, 0)[("W", "KG")]
    assert acts.verify and acts.purchase == 0 and acts.expedite == 0


def test_a53_precision():
    f = Fixture(DEC1).on_hand("P", 0, incoming=0)
    f.order("P/MO/1", date(2026, 12, 2), ("P", "1.024"), ("P", "1.024"))
    plan = allocate(f.build())
    assert sum(d.required for d in plan.pools[("P", "KG")].demand) == D("2.048")


# ---------------------------------------------------------------- linked orders, exclusions


def test_a38_linked_semi_fg_child():
    f = Fixture(DEC1).on_hand("CU", 0, incoming=0)
    f.order("PF01/MO/1", date(2026, 12, 10), ("SF-1", 1, "PC", "Semi-FG / Winding"), so_line="S-1")
    f.order(
        "SF01/MO/2",
        date(2026, 12, 5),
        ("CU", 30),
        category="Semi-FG / Winding",
        product="[SF-1] Coil",
        so_line="S-1",
        source="PF01/MO/1",
    )
    plan = allocate(f.build())
    a = assess(plan)
    parent = a.orders["PF01/MO/1"]
    assert parent.children == ["SF01/MO/2"] and parent.status is Readiness.UNCOVERED
    assert sum(d.required for d in plan.pools[("CU", "KG")].demand) == 30


def test_a49_exclusions_change_status_not_ledger():
    f = Fixture(DEC1).on_hand("STEEL", 0, incoming=0).on_hand("CU", 50, incoming=0)
    f.order("P/MO/1", date(2026, 12, 5), ("STEEL", 10), ("CU", 20))
    plan = allocate(f.build())
    with_ex = assess(plan, {"STEEL"}).orders["P/MO/1"]
    assert with_ex.status is Readiness.READY and with_ex.excluded_codes == ["STEEL"]
    assert ("STEEL", "KG") not in material_actions(plan, exclusions={"STEEL"})
    assert assess(plan).orders["P/MO/1"].status is Readiness.UNCOVERED
    assert line(plan, "P/MO/1", code="STEEL").uncovered == 10


def test_a46_data_issue_dominates_but_keeps_shortage():
    f = Fixture(DEC1).on_hand("CU", 0, incoming=0)
    f.order("P/MO/1", date(2026, 12, 5), ("CU", 10), ("UNKNOWN", 5))
    oa = assess(allocate(f.build())).orders["P/MO/1"]
    assert oa.status is Readiness.DATA_ISSUE
    assert any(l.status is Readiness.UNCOVERED for l in oa.lines)


def test_supplier_origin():
    assert supplier_origin(" saudi ARABIA ") == "Local"
    assert supplier_origin("China") == "Import"
    assert supplier_origin("N/A") == supplier_origin(None) == supplier_origin("-") == "Unknown"


def test_line_identity_and_lot_caps_hold():
    _, plan = cable_plan()
    for pool in plan.pools.values():
        for d in pool.demand:
            assert d.stock + d.overdue + d.dated + d.uncovered == d.required
        for lot in pool.lots:
            assert Decimal(0) <= lot.allocated <= lot.qty


def test_c43_undercount_only_affects_short_or_late_lines():
    """Inventory Incoming above transfers: hidden supply can only matter where a line is short or late."""
    f = Fixture(DEC1).on_hand("RM-01", 10, incoming=50).on_hand("RM-02", 0, incoming=50)
    f.order("P/MO/1", date(2026, 12, 20), ("RM-01", 8))  # stock covers it
    f.order("P/MO/2", date(2026, 12, 20), ("RM-02", 5))  # receipt on time
    f.order("P/MO/3", date(2026, 12, 21), ("RM-02", 10))  # 5 uncovered
    f.receipt("RM-01", 5, date(2026, 12, 10)).receipt("RM-02", 5, date(2026, 12, 10))
    plan = allocate(f.build())
    a = assess(plan)
    assert a.orders["P/MO/1"].status is Readiness.READY
    assert a.orders["P/MO/2"].status is Readiness.COVERED
    assert a.orders["P/MO/3"].status is Readiness.DATA_ISSUE
    acts = material_actions(plan, 0, 0)
    assert acts[("RM-02", "KG")].verify and acts[("RM-02", "KG")].purchase == 0
