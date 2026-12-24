"""The scenarios A1 to A54 of the specification (pages 32 to 39) and its worked examples (15, 16, 41).

A test carries the number of its scenario. What belongs to a later batch is listed in docs/tests.md.
"""

import io
import re
import zipfile
from datetime import date, datetime, timedelta
from decimal import Decimal as D

import pytest
import xlsxwriter

from engine.advice import Action, Condition, advice_of
from engine.allocate import plan
from engine.model import Fault, Status
from engine.months import gap_at_start, ledger
from engine.rules import ask_for, months_from, usable_on
from engine.workbooks import Refused, read_batch
from tests.make import (
    CUTOFF,
    WIRE,
    book,
    day,
    fixture,
    line,
    need,
    order,
    order_row,
    pool,
    receipt,
    receipt_row,
    ref,
    result,
    run,
    stock,
    stock_row,
    uploads,
)  # fmt: skip

DEC = date(2026, 12, 1)


def months(p, code="RM-01", uom="KG", n=6):
    return ledger(pool(p, code, uom), p.cutoff, n)


def advice(p, code="RM-01", uom="KG", n=6):
    return advice_of(pool(p, code, uom), p.cutoff, n)


def missing_at_start(n, cutoff):
    return gap_at_start(n, n.start, cutoff)


def test_a1_a9_original_shortage_stays_after_a_later_receipt():
    p = run([order("MO/1", day(1), 8), order("MO/2", day(2), 7)], [stock(10)], [receipt(5, day(2))])
    first, second = need(p, "MO/1"), need(p, "MO/2")
    assert (first.from_stock, second.from_stock) == (8, 2)
    assert missing_at_start(second, CUTOFF) == 5
    assert second.from_dated == 5 and second.late == 5 and second.uncovered == 0
    assert result(p, "MO/2").late_days == 1
    assert months(p)[0].closing == 0


def test_a2_a20_a23_hold_is_taken_off_once_and_odoo_reservations_do_not_count():
    p = run([order("MO/2", day(2), 4), order("MO/1", day(1), 8)], [stock(12, held=2)])
    assert (need(p, "MO/1").from_stock, need(p, "MO/2").from_stock, need(p, "MO/2").uncovered) == (8, 2, 2)
    assert pool(run([order("MO/1", day(1), 1)], [stock(100, held=40)])).opening == 60
    p = run([order("MO/8", day(8), 30), order("MO/4", day(4), 50)], [stock(100, held=40)])
    assert (need(p, "MO/4").from_stock, need(p, "MO/8").from_stock, need(p, "MO/8").uncovered) == (50, 10, 20)


def test_a3_a16_a17_only_open_orders_ask():
    states = ["Confirmed", "In Progress", "To Close", "Draft", "Done", "Cancelled"]
    p = run([order(f"MO/{i}", day(5), 5, state=s) for i, s in enumerate(states)], [stock(20)])
    assert months(p)[0].demand == 15 and len(p.orders) == 3
    assert pool(p).opening == 20


def test_a4_a33_the_open_remainder_is_used_as_it_is():
    for open_now in (600, 500):
        p = run([order("MO/1", day(20), 1000)], [stock(400)], [receipt(open_now, day(10))])
        assert months(p)[0].dated == open_now


def test_a5_a12_a24_a25_same_day_goes_by_number_not_by_row_hour_or_prefix():
    a = [order("X/MO/002", day(3), 6), order("Z/PCON/001", day(3), 6)]
    for rows in (a, a[::-1]):
        p = run(rows, [stock(7)])
        assert (need(p, "Z/PCON/001").from_stock, need(p, "X/MO/002").from_stock) == (6, 1)
    three = [order(f"MO/00{i}", day(3), q) for i, q in ((3, 60), (1, 60), (2, 30))]
    p = run(three, [stock(100)])
    assert [need(p, f"MO/00{i}").from_stock for i in (1, 2, 3)] == [60, 30, 10]
    assert need(p, "MO/003").uncovered == 50


def test_order_of_numbers_with_a_suffix():
    refs = ["MO/10-010", "MO/10", "MO/9", "MO/10-007", "MO/10-001"]
    p = run([order(r, day(3), 1) for r in refs], [stock(0)])
    assert [n.order.ref for n in pool(p).needs] == ["MO/9", "MO/10", "MO/10-001", "MO/10-007", "MO/10-010"]


def test_two_orders_with_the_same_number_leave_the_material_unresolved():
    p = run([order("A/MO/7", day(3), 1), order("B/MO/7", day(3), 1)], [stock(9)])
    assert pool(p).fault is Fault.SAME_RANK and need(p, "A/MO/7").from_stock == 0
    assert months(p)[0].demand == 2 and months(p)[0].closing is None and months(p)[0].gap is None
    assert result(p, "A/MO/7").status is Status.DATA
    assert not pool(run([order("A/MO/7", day(3), 1), order("B/MO/7", day(4), 1)], [stock(9)])).fault
    assert not pool(run([order("A/MO/7", day(3), 1), order("B/MO/7", day(3), 0)], [stock(9)])).fault
    assert pool(run([order("A/MO/X7", day(3), 1)], [stock(9)])).fault is Fault.NO_RANK


def test_a6_a54_the_day_after_the_schedule():
    p = run([order("MO/1", day(20), 100)], [stock(0)], [receipt(100, day(20))])
    n = need(p, "MO/1")
    assert missing_at_start(n, CUTOFF) == 100 and n.last_usable == day(21) and result(p, "MO/1").late_days == 1
    assert usable_on(day(17)) == day(18) and usable_on(day(30)) == day(1, 1, 2027)


def test_a7_the_order_waits_for_its_last_material():
    lines = [line(5), line(5, "RM-02")]
    p = run([order("MO/1", day(3), *lines)], [stock(5), stock(0, code="RM-02")], [receipt(5, day(4), "RM-02")])
    r = result(p, "MO/1")
    assert (r.status, r.ready, r.late_days) == (Status.LATE, day(5), 2)
    p = run([order("MO/1", day(3), line(5), line(5, code=""))], [stock(5)])
    r = result(p, "MO/1")
    assert r.status is Status.DATA and r.ready is None and "line_unread" in r.reasons
    assert need(p, "MO/1").from_stock == 5


def test_a8_nothing_is_made_up():
    p = run([order("MO/1", day(3), 5)], [])
    assert pool(p).fault is Fault.NO_STOCK and pool(p).opening is None and months(p)[0].closing is None
    p = run([order("MO/1", day(3), 5)], [stock(9, uom="M")])
    assert pool(p).fault is Fault.UNIT and result(p, "MO/1").status is Status.DATA
    p = run([order("MO/1", None, 5), order("MO/2", day(3), 5)], [stock(9)])
    assert result(p, "MO/1").status is Status.DATA and need(p, "MO/2").from_stock == 5
    assert pool(p).unread == 1 and Condition.CHECK in advice(p).conditions
    p = run([order("MO/1", day(3), 5)], [stock(None)])
    assert pool(p).fault is Fault.STOCK_VALUE


def test_a11_a_reservation_is_an_order_like_any_other():
    for a, b in (("P/PCON/1", "P/MO/2"), ("P/MO/1", "P/PCON/2")):
        p = run([order(a, day(2), 8), order(b, day(3), 7)], [stock(10)])
        assert (need(p, a).from_stock, need(p, b).from_stock, need(p, b).uncovered) == (8, 2, 5)


def test_a13_equal_lines_are_two_needs():
    p = run([order("MO/1", day(3), 10), order("MO/2", day(3), 10)], [stock(0)])
    assert months(p)[0].demand == 20
    p = run([order("MO/1", day(3), 10, 10)], [stock(15)])
    assert [n.from_stock for n in pool(p).needs] == [10, 5]


def test_a18_no_component_lines_is_a_fault_in_the_data():
    p = run([order("MO/1", day(3)), order("MO/2", day(3), state="Draft")], [stock(1)])
    r = result(p, "MO/1")
    assert (r.status, r.reasons, r.ready, r.late_days) == (Status.DATA, ["no_components"], None, None)
    assert [f.ref for f in p.findings if f.kind == "no_components"] == ["MO/1"]


def test_components_that_are_not_materials():
    p = run([order("MO/1", day(3), line(1, "SF", category="Semi-FG / Core"))], [stock(1)])
    assert result(p, "MO/1").status is Status.NONE and not p.pools


def test_a19_all_of_it_held():
    p = run([order(f"MO/{i}", day(3), 1) for i in range(8)], [stock(200, held=200)])
    assert pool(p).opening == 0 and all(n.uncovered == 1 for n in pool(p).needs)


def test_a21_the_category_of_the_component_decides():
    p = run(
        [order("MO/1", day(3), line(1, category="Raw Material / Insulation"), category="Semi-FG / Winding")], [stock(1)]
    )
    assert result(p, "MO/1").status is Status.READY


def test_a26_a27_a28_a29_when_a_receipt_can_be_used():
    assert usable_on(day(21)) == day(22)
    assert [usable_on(day(n)) for n in (22, 24, 25, 31)] == [day(23), day(25), day(1, 1, 2027), day(1, 1, 2027)]
    assert usable_on(day(28, 2, 2027)) == day(1, 3, 2027) and usable_on(day(29, 2, 2028)) == day(1, 3, 2028)
    p = run([order("MO/1", day(1, 3, 2027), 200)], [stock(0)], [receipt(300, day(3, 3, 2027))])
    n = need(p, "MO/1")
    assert n.last_usable == day(4, 3, 2027) and missing_at_start(n, CUTOFF) == 200
    march = months(p)[3]
    assert (march.dated, march.gap, march.closing) == (300, 0, 100)


def test_a30_a31_a32_a52_overdue_counts_once_and_promises_no_day():
    on_time = receipt(40, day(4))
    p = run([order("MO/1", day(5), 100)], [stock(0)], [receipt(60, date(2026, 11, 20)), on_time])
    n, r = need(p, "MO/1"), result(p, "MO/1")
    assert (n.from_overdue, n.from_dated, n.uncovered) == (60, 40, 0)
    assert missing_at_start(n, CUTOFF) == 60
    assert (r.status, r.reasons, r.ready, r.late_days) == (Status.DATA, ["date_unconfirmed"], None, None)
    first, january = months(p)[:2]
    assert (first.credit, first.dated, first.closing, january.credit) == (60, 40, 0, 0)
    assert advice(p).conditions == [Condition.RISK] and advice(p).actions == [(Action.CONFIRM, 60)]
    p = run([order("MO/1", day(5), 100)], [stock(0)], [receipt(60, day(10)), receipt(40, day(4))])
    n = need(p, "MO/1")
    assert (n.from_overdue, n.from_dated, n.late) == (0, 100, 60)
    p = run([order("MO/1", day(5), 12)], [stock(0)], [receipt(12, date(2026, 11, 20))])
    assert months(p)[0].buy == 0 and missing_at_start(need(p, "MO/1"), CUTOFF) == 12


def test_part_of_it_overdue_and_part_of_it_not_ordered_is_a_shortage():
    p = run([order("MO/1", day(5), 100)], [stock(0)], [receipt(60, date(2026, 11, 20))])
    assert result(p, "MO/1").status is Status.SHORT and need(p, "MO/1").uncovered == 40


def test_a34_a35_what_counts_as_incoming():
    lots = [receipt(10, day(4), status=s) for s in ("Ready", "Draft", "Done", "Cancelled")]
    p = run([order("MO/1", day(5), 50)], [stock(0)], lots)
    assert months(p)[0].dated == 10 and not [f for f in p.findings if f.kind == "receipt_not_ready"]
    p = run([order("MO/1", day(5), 50)], [stock(0)], [receipt(10, day(4)), receipt(20, day(4), code="")])
    assert months(p)[0].dated == 10 and [f.kind for f in p.findings if f.role == "receipts"] == ["receipt_no_code"]
    p = run(
        [order("MO/1", day(5), 50)],
        [stock(0)],
        [receipt(10, day(4), source="RM01/Stock"), receipt(5, day(4), status="Odd")],
    )
    assert months(p)[0].dated == 0
    assert {f.kind for f in p.findings if f.role == "receipts"} == {"receipt_not_vendor", "receipt_not_ready"}
    p = run([order("MO/1", day(5), 50)], [stock(0)], [receipt(10, day(4), to="RM02/Input")])
    assert months(p)[0].dated == 10 and [f.kind for f in p.findings if f.role == "receipts"] == ["receipt_new_route"]


def test_a37_stock_below_zero_is_zero_supply():
    p = run([order("MO/1", day(5), 236)], [stock(-2)], [receipt(10, day(10))])
    n = need(p, "MO/1")
    assert pool(p).opening == 0 and missing_at_start(n, CUTOFF) == 236 and n.uncovered == 226


def test_a38_the_parts_order_counts_under_its_parent():
    child = order("MO/2", day(2), line(5, "CU"), category="Semi-FG / Winding", product="[WI-1] Winding", source="MO/1")
    parent = order("MO/1", day(9), line(1, "WI-1", category="Semi-FG / Winding"), line(1))
    p = run([parent, child], [stock(1), stock(0, code="CU")])
    assert months(p, "CU")[0].demand == 5
    assert result(p, "MO/1").status is Status.SHORT and result(p, "MO/2").status is Status.SHORT
    for change in ({"so_line": "S-2"}, {"source": ""}, {"product": "[WI-9] Other"}, {"category": "Finished Good / TX"}):
        for k, v in change.items():
            setattr(child, k, v)
        other = run([parent, child], [stock(1), stock(0, code="CU")])
        assert result(other, "MO/1").status is Status.READY, change
        child.so_line, child.source, child.product, child.category = (
            "S-1",
            "MO/1",
            "[WI-1] Winding",
            "Semi-FG / Winding",
        )
    parent.source, parent.category, parent.product = "MO/2", "Semi-FG / Winding", "[WI-2] Winding"
    child.components.append(line(1, "WI-2", category="Semi-FG / Winding"))
    round_trip = run([parent, child], [stock(1), stock(0, code="CU")])
    assert len(result(round_trip, "MO/1").needs) == 2


def test_a40_zero_and_unknown_are_not_the_same():
    lines = [line(0, "Z"), line(0, "Z"), line(0, "F"), line(5, "F"), line(None, "U"), line(1, "U")]
    p = run([order("MO/1", day(3), *lines)], [stock(9, code=c) for c in "ZFU"])
    assert months(p, "Z")[0].demand == 0 and months(p, "F")[0].demand == 5
    assert pool(p, "U").unread == 1 and Condition.CHECK in advice(p, "U").conditions
    assert advice(p, "Z").conditions == [Condition.ENOUGH]


def test_a41_backlog_is_served_first_and_shown_once():
    orders = [order("MO/3", day(1), 600), order("MO/2", date(2026, 11, 9), 400), order("MO/1", date(2026, 10, 9), 300)]
    p = run(orders, [stock(1000)], cutoff=day(16))
    first = months(p)[0]
    assert (first.demand, first.backlog, first.gap, first.closing) == (1300, 700, 300, -300)
    assert need(p, "MO/3").from_stock == 300 and missing_at_start(need(p, "MO/1"), p.cutoff) is None


def test_a42_an_old_shortage_is_carried_and_not_added_again():
    p = run([order("MO/1", date(2026, 10, 9), 30), order("MO/2", date(2026, 11, 9), 80)], [stock(0)],
            [receipt(60, day(10)), receipt(50, day(9, 1, 2027))])  # fmt: skip
    assert need(p, "MO/1").from_dated == 30
    second = need(p, "MO/2")
    assert [q for _, q in second.dated] == [30, 50] and second.start == date(2026, 11, 9)
    dec, jan = months(p)[:2]
    assert (dec.gap, dec.closing, jan.gap, jan.closing, jan.demand) == (50, -50, 0, 0, 0)


def test_a44_a_longer_view_changes_nothing_before_it():
    starts = [date(2026, 11, 30), day(1), date(2027, 5, 31), date(2027, 6, 1)]
    p = run([order(f"MO/{i}", s, 1) for i, s in enumerate(starts)], [stock(2)])
    six, seven = months(p, n=6), months(p, n=7)
    assert [m.demand for m in six] == [2, 0, 0, 0, 0, 1] and six[0].backlog == 1
    assert [m.closing for m in seven[:6]] == [m.closing for m in six] and seven[6].demand == 1
    assert months_from(day(31), 2) == [DEC, day(1, 1, 2027)]


def test_a45_the_cutoff_is_the_date_that_was_typed():
    p = run([order("MO/1", day(31), 1)], [stock(0)], [receipt(1, day(30))], cutoff=day(31))
    assert pool(p).receipts[0].overdue and months(p)[0].first == DEC


def test_a46_bad_data_stands_first_and_the_shortage_is_kept():
    p = run([order("MO/1", day(3), line(5), line(5, "RM-02"))], [stock(0)])
    r = result(p, "MO/1")
    assert r.status is Status.DATA and r.reasons == ["no_stock", "uncovered"]


@pytest.mark.parametrize(
    ("incoming", "status"),
    [(257.6, Status.DATA), (267.4, Status.COVERED), (267.4005, Status.COVERED), (300, Status.COVERED)],
)
def test_a50_the_control_column_never_adds_supply(incoming, status):
    p = run([order("MO/1", day(20), 2405.1)], [stock(2140.4, incoming=incoming)], [receipt(267.4, day(4))])
    assert months(p)[0].closing == D("2.7")
    assert result(p, "MO/1").status is status


def test_a50_fewer_receipts_than_the_control_touches_only_who_is_short():
    orders = [order("MO/1", day(4), 5), order("MO/2", day(5), 5)]
    p = run(orders, [stock(5, incoming=9)])
    assert result(p, "MO/1").status is Status.READY and result(p, "MO/2").reasons == ["incoming_differs"]
    a = advice(p)
    assert a.actions == [(Action.CHECK, None)] and Condition.SHORT in a.conditions


def test_a51_the_bom_columns_are_only_compared():
    p = run(
        [order("MO/1", day(3), line(200, "X", bom="OTHER"), line(18, "Y", bom=""))],
        [stock(200, code="X"), stock(18, code="Y")],
    )
    assert result(p, "MO/1").status is Status.READY
    assert {f.kind for f in p.findings} == {"bom_other", "bom_none"}


def test_a53_nothing_is_rounded_before_the_end():
    p = run([order("MO/1", day(3), 1.024), order("MO/2", day(3), 1.024)], [stock(2.047)])
    assert months(p)[0].demand == D("2.048") and months(p)[0].closing == D("-0.001")
    assert advice(p).conditions == [Condition.SHORT]


# ------------------------------------------------------------ the worked examples


def test_page_16_one_receipt_serves_orders_at_different_times():
    orders = [
        order("MO/1", day(8), 40),
        order("MO/2", day(10), 20),
        order("MO/3", day(10), 32),
        order("MO/4", day(30), 8),
    ]
    p = run(orders, [stock(56)], [receipt(40, day(15))], cutoff=day(8))
    rows = [(n.from_stock, n.dated_by(n.start), n.late, n.uncovered) for n in pool(p).needs]
    assert rows == [(40, 0, 0, 0), (16, 0, 4, 0), (0, 0, 32, 0), (0, 4, 0, 4)]
    first = months(p)[0]
    assert (first.gap, first.advance, first.buy) == (4, 36, 4)
    assert sum(missing_at_start(n, p.cutoff) for n in pool(p).needs) == 40


def test_page_15_cable_by_month():
    asks = [(day(20), "100497.25"), (day(9, 1, 2027), "15135"), (day(9, 2, 2027), "7995.40"), (day(9, 3, 2027), "6269.20"),
            (day(9, 4, 2027), "2944.50"), (day(9, 5, 2027), "3073.90")]  # fmt: skip
    lots = [receipt(71000, date(2026, 11, 26)), receipt("7040.88", day(30)), receipt(50727, day(30, 1, 2027))]
    p = run([order(f"MO/{i}", s, q) for i, (s, q) in enumerate(asks)], [stock("23616.84")], lots, cutoff=day(16))
    got = [(m.dated + m.credit, m.gap, m.closing) for m in months(p)]
    want = [("71000", "5880.41", "-5880.41"), ("7040.88", "13974.53", "-13974.53"), ("50727", "0", "28757.07"),
            ("0", "0", "22487.87"), ("0", "0", "19543.37"), ("0", "0", "16469.47")]  # fmt: skip
    assert got == [tuple(map(D, w)) for w in want]
    first, second = months(p)[:2]
    assert first.gap + first.credit_used == D("76880.41") and first.advance + second.advance == D("19854.94")
    assert sum(m.buy for m in months(p)) == 0


def test_page_41_from_the_files_to_the_answer():
    p = plan(read_batch(uploads(fixture()), CUTOFF).inputs)
    a, b = need(p, "P/PCON/00001"), need(p, "P/MO/00002")
    assert pool(p).opening == 10 and (a.from_stock, b.from_stock) == (8, 2)
    assert [(r.usable, q) for r, q in b.dated] == [(day(7), 4), (day(7), 1)]
    first = months(p)[0]
    assert missing_at_start(b, CUTOFF) == 5 and (first.gap, first.closing) == (0, 1)
    assert advice(p).actions[:1] == [(Action.ADVANCE, 5)] and first.buy == 0 and first.waiting == 1
    assert ask_for(b.start, CUTOFF) == day(4)
    assert result(p, "P/MO/00002").sec == "TEST-01" and result(p, "P/MO/00002").group == "TX"


def test_every_need_adds_up_and_no_lot_is_used_twice():
    orders = [order(f"MO/{i}", CUTOFF + timedelta(days=i * 7 % 90), i % 5 * 3.7) for i in range(1, 80)]
    lots = [receipt(i * 2.3, CUTOFF + timedelta(days=i * 11 % 80 - 20)) for i in range(1, 15)]
    p = run(orders, [stock(50)], lots)
    used: dict[int, D] = {}
    for n in pool(p).needs:
        assert n.qty == n.from_stock + n.from_overdue + n.from_dated + n.uncovered
        for r, q in [*n.overdue, *n.dated]:
            assert q > 0
            used[r.row] = used.get(r.row, D(0)) + q
    for r in lots:
        assert used.get(r.row, D(0)) + r.left == r.qty


# ------------------------------------------------------------ SEC item (p13)


def test_sec_item_direct_through_the_sales_line_or_not_at_all():
    fg = order("MO/1", day(3), 1, so="S-1")
    part = order("MO/2", day(3), 1, so="S-1", category="Semi-FG / Core", product="[SF-1] Core")
    lone = order("MO/3", day(3), 1, so="", product="[SF-1] Core", category="Semi-FG / Core")
    p = run([fg, part, lone], [stock(9)], references=[ref(sec="7019/7023"), ref("SF-1", "-", "TX")])
    assert [(r.sec, r.sec_from) for r in p.orders] == [
        ("7019/7023", "direct"),
        ("7019/7023", "sales_line"),
        ("", "unassigned"),
    ]
    p = run(
        [fg, order("MO/4", day(3), 1, product="[FG-Y] B"), part], [stock(9)], references=[ref(), ref("FG-Y", "TEST-02")]
    )
    assert p.orders[2].sec_from == "ambiguous"


# ------------------------------------------------------------ the files (A10, A22, A35, A36, A45, D54)


def read(files, cutoff=CUTOFF):
    return read_batch(uploads(files), cutoff).inputs


def refused(files) -> str:
    with pytest.raises(Refused) as e:
        read(files)
    return " ".join(e.value.problems)


def test_the_files_are_known_by_what_is_in_them():
    files = fixture()
    batch = read_batch([type(u)("same name.xlsx", u.data) for u in uploads(files)][::-1], CUTOFF)
    assert {s.role: s.rows for s in batch.sources} == {
        "orders": 2,
        "stock": 2,
        "hold": 1,
        "receipts": 2,
        "reference": 1,
    }


def test_a22_free_to_use_has_no_effect():
    a = plan(read(fixture()))
    b = plan(read(fixture(stock=[stock_row("RM-01", 12, 6, free=99), stock_row("RM-02", 0, 0)])))
    assert pool(a).opening == pool(b).opening == 10


def test_a36_a_stock_row_without_a_code_is_kept_and_not_used():
    files = fixture(stock=[stock_row("RM-01", 12, 6), stock_row("RM-02", 0), stock_row(None, 99)])
    p = plan(read(files))
    assert pool(p).opening == 10 and "stock_no_code" in {f.kind for f in p.findings}


def test_a45_a_file_that_is_missing_or_wrong_stops_everything():
    files = fixture()
    del files["hold"]
    assert "Stock on hand and Quality hold (HM01): one of the two files is missing" in refused(files)
    assert "is not an Excel file" in refused(fixture() | {"orders": b"not a workbook"})
    assert "there twice" in refused(fixture() | {"again": fixture()["orders"]})


def test_a_missing_start_is_marked_and_wrong_values_are_refused():
    rows = [order_row("P/MO/1", day(3), 3), order_row("P/MO/2", None, 4)]
    p = plan(read(fixture(orders=rows)))
    assert "no_start" in {f.kind for f in p.findings} and need(p, "P/MO/1").from_stock == 3
    assert (result(p, "P/MO/1").status, result(p, "P/MO/2").status) == (Status.READY, Status.DATA)
    assert "is not a number" in refused(fixture(orders=[order_row("P/MO/1", day(3), "many")]))
    assert "is not a date" in refused(fixture(orders=[order_row("P/MO/1", "soon", 3)]))
    assert "is below zero" in refused(fixture(orders=[order_row("P/MO/1", day(3), -3)]))


def test_rows_that_belong_to_no_order_are_refused():
    assert "before the first order" in refused(fixture(orders=[order_row(None, None, 3)]))
    bad = order_row(None, None, 3) | {"State": "Confirmed"}
    assert "without its Reference" in refused(fixture(orders=[order_row("P/MO/1", day(3), 1), bad]))
    assert "there twice" in refused(fixture(orders=[order_row("P/MO/1", day(3), 1), order_row("P/MO/1", day(4), 1)]))


def test_the_hold_must_be_a_part_of_the_stock():
    assert "without a material code" in refused(fixture(hold=[stock_row("RM-01", 2), stock_row(None, 2)]))
    assert "look alike" in refused(fixture(hold=[stock_row("RM-01", 2), stock_row("RM-02", 2)]))
    assert "in the stock file" in refused(fixture(hold=[stock_row("RM-01", 2, uom="M")]))


def test_columns_formulas_and_categories():
    from tests.make import ORDER_COLUMNS, STOCK_COLUMNS, book

    rows = [order_row("P/MO/1", day(3), 1)]
    assert "“Start” is missing" in refused(
        fixture() | {"orders": book([c for c in ORDER_COLUMNS if c != "Start"], rows)}
    )
    assert "“Name” is there twice" in refused(
        fixture() | {"stock": book([*STOCK_COLUMNS, "Name"], [stock_row("RM-01", 1), stock_row("RM-02", 1)])}
    )
    assert "row 2: a formula" in refused(fixture() | {"orders": book(ORDER_COLUMNS, rows, formula="H2")})
    assert "two categories" in refused(
        fixture(orders=[order_row("P/MO/1", day(3), 1), order_row("P/MO/2", day(4), 1, category="Consumables / Tape")])
    )


def test_codes_stay_text_and_hours_do_not_count():
    rows = [
        order_row("P/MO/1", datetime(2026, 12, 3, 23, 59), 1, code="0012.50"),
        order_row("P/MO/2", datetime(2026, 12, 3, 0, 1), 1, code="0012.50"),
    ]
    p = plan(
        read(fixture(orders=rows, stock=[stock_row("0012.50", 1), stock_row("RM-01", 5)], hold=[stock_row("RM-01", 1)]))
    )
    assert need(p, "P/MO/1", "0012.50").from_stock == 1 and need(p, "P/MO/2", "0012.50").uncovered == 1
    p = plan(read(fixture(orders=[order_row("P/MO/1", day(3), 60.00000000000001)])))
    assert need(p, "P/MO/1").qty == 60


def test_a_transfer_row_without_its_header_belongs_to_the_one_before():
    p = plan(
        read(
            fixture(
                receipts=[
                    receipt_row("IN/1", day(6), 4),
                    receipt_row(None, None, 2, code="RM-02"),
                    receipt_row("IN/2", day(7), 1),
                ]
            )
        )
    )
    assert [(r.ref, r.code) for r in p.receipts] == [("IN/1", "RM-01"), ("IN/1", "RM-02"), ("IN/2", "RM-01")]
    assert p.receipts[0].category == WIRE


def test_t013_a_fault_of_the_orders_names_the_orders_file():
    twin = run([order("A/00007", day(3), 5), order("B/00007", day(3), 5)], [stock(6)])
    odd = run([order("P/MO/first", day(3), 5)], [stock(6)])
    for p, kind, name in ((twin, "same_rank", "B/00007"), (odd, "no_rank", "P/MO/first")):
        (f,) = (f for f in p.findings if f.kind == kind)
        assert (f.role, f.ref, f.code) == ("orders", name, "RM-01")
        assert f.row == next(r.order.row for r in p.orders if r.order.ref == name)
    missing = run([order("P/MO/1", day(3), 5)], [stock(6, code="RM-02")])
    assert [(f.role, f.code) for f in missing.findings if f.kind == "no_stock"] == [("stock", "RM-01")]


def test_t024_a_line_without_a_category_is_not_lost():
    p = run([order("MO/1", day(3), 5), order("MO/2", day(4), line(50, category=""))], [stock(10)], [receipt(6, day(2))])
    assert pool(p).unread == 1 and Condition.CHECK in advice(p).conditions
    assert Action.CHECK in dict(advice(p).actions)
    assert result(p, "MO/2").status is Status.DATA and result(p, "MO/1").status is Status.READY


def test_t024_a_material_with_no_line_that_can_be_read_is_shown_as_unknown():
    """A40: the third code. The report and the export keep it, and say that it is not known."""
    p = run([order("MO/1", day(3), line(None, code="U-9"))], [stock(10, code="U-9")])
    a = advice(p, "U-9")
    assert pool(p, "U-9").unread == 1 and not pool(p, "U-9").needs
    assert a.conditions == [Condition.CHECK] and a.months[0].demand == 0
    nowhere = run([order("MO/1", day(3), line(5, uom=""))], [stock(10)])  # without a unit: the unit of the stock
    assert pool(nowhere).unread == 1


def test_t024_a_fault_does_not_turn_a_delivery_into_zero():
    p = run([order("A/00007", day(3), 5), order("B/00007", day(3), 5)], [stock(6)], [receipt(100, day(4))])
    first = months(p)[0]
    assert pool(p).fault is Fault.SAME_RANK
    assert (first.incoming, first.closing, first.demand) == (100, None, 10)


def test_t024_a_quantity_in_another_unit_is_not_shown_as_if_it_were_in_this_one():
    p = run([order("MO/1", day(3), 5)], [stock(9, uom="M", incoming=7)], [receipt(4, day(4))])
    x = pool(p)
    assert x.fault is Fault.UNIT and x.opening is None and x.on_hand is None and x.held is None
    assert x.control is None and not [f for f in p.findings if f.kind == "incoming_differs"]


def test_t024_findings_about_the_stock_and_the_hold_name_their_own_file():
    p = run([order("MO/1", day(3), 5)], [stock(9, incoming=7)], [receipt(4, day(4))])
    (f,) = (f for f in p.findings if f.kind == "incoming_differs")
    assert (f.role, f.row, f.detail) == ("stock", pool(p).stock.row, "deliveries 4, stock report 7")
    stocks = [stock_row("RM-01", 12, 6), stock_row("RM-02", 0), stock_row("RM-03", 0)]
    batch = read(fixture(stock=stocks, hold=[stock_row("RM-02", 0), stock_row("RM-01", 2)]))
    next(s for s in batch.stock if s.code == "RM-01").held = None  # a plan from before T100 can still be like this
    assert [(f.role, f.row) for f in plan(batch).findings if f.kind == "stock_value"] == [("hold", 3)]


def test_t025_enough_means_that_no_order_waits():
    late = run([order("MO/1", day(3), 5)], [stock(0)], [receipt(5, day(10))])  # enough at the end of the month
    a = advice(late)
    assert a.waiting == 1 and dict(a.actions) == {Action.ADVANCE: 5} and a.conditions == [Condition.WAIT]
    undated = run([order("MO/1", day(20), 5)], [stock(0)], [receipt(4, day(20, 11)), receipt(9, day(5))])
    a = advice(undated)  # the balance would hold without the overdue one, and the order still counts on it
    assert Action.CONFIRM in dict(a.actions) and a.conditions == [Condition.WAIT]
    assert advice(run([order("MO/1", day(3), 5)], [stock(5)])).conditions == [Condition.ENOUGH]


def test_t026_nobody_is_asked_for_a_day_that_has_passed():
    assert ask_for(day(10), CUTOFF) == day(9)
    assert ask_for(day(2), CUTOFF) == day(1)  # the day itself is still a day
    assert ask_for(day(1), CUTOFF) is None and ask_for(day(20, 11), CUTOFF) is None
    assert ask_for(day(3), CUTOFF) == day(2)


def test_t028_t034_a_hold_offers_what_of_it_would_cover_what_is_missing():
    """The smaller of the two (page 14, “QC hold review”)."""
    for on_hand, held, need_, says in ((50, 20, 90, 20), (50, 20, 35, 5), (5, 20, 9, 5), (50, 20, 30, "nothing")):
        actions = dict(advice(run([order("MO/1", day(3), need_)], [stock(on_hand, held=held)])).actions)
        assert actions.get(Action.HOLD, "nothing") == says, (on_hand, held, need_)
    # Held while an order waits for an overdue delivery: to be looked at, and there is nothing below zero to cover.
    p = run([order("MO/1", day(3), 9)], [stock(8, held=3)], [receipt(9, day(9, 11))])
    assert dict(advice(p).actions)[Action.HOLD] == 0  # known, so 0 and not empty (R014)


def test_r033_r008_an_incoming_below_zero_and_no_delivery_says_check_and_never_buy_p14():
    """“Flag Data Issue and withhold”: nobody hangs on a delivery, since there is none, and the figures differ."""
    a = advice(run([order("MO/1", day(5), 7)], [stock(2, held=1, incoming=-2)]))
    assert a.disputed and a.actions == [(Action.CHECK, None), (Action.HOLD, 1)]
    # What is known stays: how much is missing, since when, and who waits (A46).
    assert a.conditions == [Condition.SHORT, Condition.CHECK] and (a.lowest, a.short_from, a.waiting) == (-6, day(1), 1)
    # Within 0.001 they agree. And a difference that touches nobody holds nothing back.
    assert dict(advice(run([order("MO/1", day(5), 7)], [stock(0, incoming="-0.001")])).actions) == {Action.BUY: 7}
    enough = advice(run([order("MO/1", day(5), 7)], [stock(9, incoming=-2)]))
    assert (enough.disputed, enough.conditions, enough.actions) == (False, [Condition.ENOUGH], [])


def test_t034_a_fault_matters_when_an_order_of_these_months_asks():
    later = run([order("MO/1", day(3, 12, 2027), 5)], [])
    assert pool(later).fault and advice(later).conditions == [Condition.ENOUGH] and not advice(later).actions
    for p in (run([order("MO/1", day(3), 5)], []), run([order("MO/1", day(3), line(None))], [])):
        assert advice(p).conditions == [Condition.CHECK]


def test_t028_a_transfer_that_is_over_is_not_called_unready():
    lots = [receipt(1, day(4), status=s) for s in ("Done", "Cancelled", "Draft", "Waiting", "Odd")]
    p = run([order("MO/1", day(3), 9)], [stock(0)], lots)
    assert [r.why_not for r in lots] == ["closed", "closed", "not_ready", "not_ready", "not_ready"]
    assert [f.detail or f.kind for f in p.findings if f.kind.startswith("receipt")] == ["Name of RM-01, 1 KG"]


def why_not_taken(**change) -> str:
    with pytest.raises(Refused) as e:
        read_batch(uploads(fixture(**change)), DEC)
    return "\n".join(e.value.problems)


def test_t029_nothing_on_quality_hold_is_a_good_hold_file():
    p = plan(read_batch(uploads(fixture(hold=[])), DEC).inputs)
    assert pool(p).opening == 12
    assert "orders.xlsx is empty" in why_not_taken(orders=[])


def test_t029_everything_that_is_wrong_is_said_at_once():
    said = why_not_taken(
        orders=[order_row("P/MO/1", "soon", 5)],
        stock=[stock_row("RM-01", "many", 6), stock_row("RM-02", 0)],
        receipts=[receipt_row("IN/1", "never", 5)],
    )
    for part in ("“soon” in “Start”", "“many” in “Quantity On Hand”", "“never” in “Scheduled Date”"):
        assert part in said, said


def test_t029_a_held_code_that_is_not_in_stock_is_named():
    stocks = [stock_row("RM-01", 12, 6), stock_row("RM-02", 0), stock_row("RM-03", 0)]
    said = why_not_taken(stock=stocks, hold=[stock_row("RM-01", 2), stock_row("RM-77", 1)])
    assert said == "hold.xlsx, row 3: RM-77 is held, and is not in the stock file."


def test_t029_a_damaged_file_and_a_file_with_formulas_are_named_and_not_called_missing():
    files = fixture()
    data = bytearray(files["orders"])
    middle = data.index(b"xl/worksheets/sheet1.xml") + 60
    data[middle : middle + 40] = bytes(40)
    with pytest.raises(Refused) as e:
        read_batch(uploads(files | {"orders": bytes(data)}), DEC)
    assert e.value.problems == ["orders.xlsx is not an Excel file (.xlsx) that can be opened."]
    with pytest.raises(Refused) as e:
        read_batch(
            uploads(files | {"orders": book(["Reference", "Components/Real Quantity"], [{}, {}], formula="A3")}), DEC
        )
    assert [p for p in e.value.problems if "file is missing" in p] == []


def test_t029_numbers_and_days_that_cannot_be_are_refused_with_their_row():
    assert "orders.xlsx, row 2" in why_not_taken(orders=[order_row("P/MO/1", day(3), 1e20)])
    assert "receipts.xlsx, row 2" in why_not_taken(receipts=[receipt_row("IN/1", date(9999, 12, 28), 5)])
    assert "orders.xlsx, row 2: “#N/A”" in why_not_taken(orders=[order_row("P/MO/1", day(3), "#N/A")])


def test_t029_an_orders_file_without_its_quantity_column_is_known_as_the_orders_file():
    from tests.make import ORDER_COLUMNS

    files = fixture()
    files["orders"] = book(
        [c for c in ORDER_COLUMNS if c != "Components/Real Quantity"], [order_row("P/MO/1", day(3), 5)]
    )
    with pytest.raises(Refused) as e:
        read_batch(uploads(files), DEC)
    assert e.value.problems == ["orders.xlsx: the column “Components/Real Quantity” is missing."]


# ------------------------------------------------------------ the scenarios as the specification has them (T033)


def told(p) -> list:
    """What everyone got, whatever the row numbers are."""
    return sorted(
        (n.order.ref, code, str(n.qty), str(n.from_stock), str(n.dated), str(n.uncovered))
        for (code, _), x in p.pools.items()
        for n in x.needs
    )


def test_a2_a_reservation_of_odoo_gives_no_place_in_the_queue():
    """Opening 12 with 2 held, and 4 that Odoo keeps for the later order: 6 are free to use, and nobody asks."""
    orders = [order_row("P/MO/3", day(2), 4), order_row("P/MO/9", day(1), 8)]
    p = plan(read(fixture(orders=orders, stock=[stock_row("RM-01", 12, 6, free=6), stock_row("RM-02", 0)])))
    a, b = need(p, "P/MO/9"), need(p, "P/MO/3")
    assert (a.from_stock, b.from_stock, b.qty - b.from_stock) == (8, 2, 2)


def test_a15_what_was_consumed_already_does_not_lower_the_need_of_an_order_to_close():
    row = order_row("P/MO/1", day(3), 10, state="To Close") | {
        "Components/Quantity To Consume": 10,
        "Components/Quantity": 10,
        "Quantity Produced": 10,
    }
    p = plan(read(fixture(orders=[row], receipts=[receipt_row("IN/1", day(4), 0.5)])))
    assert need(p, "P/MO/1").qty == 10 and months(p)[0].demand == 10


def test_a22_the_ignored_field_absent_empty_or_different_in_either_file_changes_nothing():
    from tests.make import STOCK_COLUMNS, book

    without = [c for c in STOCK_COLUMNS if c != "Free To Use Quantity"]
    rows = {"stock": [stock_row("RM-01", 100, 6), stock_row("RM-02", 0)], "hold": [stock_row("RM-01", 40)]}
    first = plan(read(fixture(**rows)))
    assert pool(first).opening == 60
    for role in rows:
        for value in (None, 7, -3, "n/a"):
            changed = rows | {role: [r | {"Free To Use Quantity": value} for r in rows[role]]}
            assert told(plan(read(fixture(**changed)))) == told(first), (role, value)
        files = fixture(**rows) | {role: book(without, rows[role])}
        assert told(plan(read(files))) == told(first), role


def test_a23_neither_the_order_of_the_rows_nor_a_reservation_moves_what_is_given():
    orders = [order_row("P/MO/4", day(4), 50), order_row("P/MO/8", day(8), 30)]
    hold = [stock_row("RM-01", 40)]
    for rows in (orders, orders[::-1]):
        for free in (0, 30, 60):
            stocks = [stock_row("RM-01", 100, 6, free=free), stock_row("RM-02", 0)]
            p = plan(read(fixture(orders=rows, stock=stocks, hold=hold)))
            early, late = need(p, "P/MO/4"), need(p, "P/MO/8")
            assert (early.from_stock, late.from_stock, late.qty - late.from_stock) == (50, 10, 20)


def test_a35_a_line_without_a_code_never_takes_the_code_of_the_one_beside_it_also_when_overdue():
    for scheduled in (day(4), day(20, 11)):
        lots = [receipt_row("IN/1", scheduled, 10), receipt_row(None, None, 20, code=None)]
        p = plan(read(fixture(orders=[order_row("P/MO/1", day(5), 50)], receipts=lots)))
        assert sum(r.qty for r in pool(p).receipts if r.counted) == 10
        [f] = [f for f in p.findings if f.kind == "receipt_no_code"]
        assert f.row == 3 and f.detail == "Test wire, 20 KG"


def test_a39_the_parts_of_a_semi_finished_order_are_materials_like_any_other():
    rows = [
        order_row("P/MO/SF", day(3), 4, kind="Semi-FG / Core"),
        order_row(None, None, 1, code="SF-9", category="Semi-FG / Core"),
    ]
    p = plan(read(fixture(orders=rows)))
    assert need(p, "P/MO/SF").qty == 4 and {code for code, _ in p.pools} == {"RM-01"}


def test_i01_the_order_of_the_rows_changes_no_order_and_equal_days_follow_the_file():
    orders = [order(f"MO/{n}", day(n), 7, line(3, "RM-02")) for n in range(2, 9)]
    stocks = [stock(20), stock(5, code="RM-02")]
    lots = [receipt(9, day(3)), receipt(9, day(3)), receipt(6, day(6), code="RM-02")]
    assert told(run(orders, stocks, lots)) == told(run(orders[::-1], stocks[::-1], lots[::-1]))
    one, two = receipt(9, day(3), ref="IN/B"), receipt(9, day(3), ref="IN/A")
    p = run([order("MO/1", day(5), 12)], [stock(0)], [two, one])
    assert [(r.ref, q) for r, q in need(p, "MO/1").dated] == [("IN/B", 9), ("IN/A", 3)]


def test_i04_a_line_that_cannot_be_read_leaves_the_others_and_clears_when_it_is_put_right():
    rows = [order_row("P/MO/1", day(3), 8), order_row(None, None, 5, code=None)]
    p = plan(read(fixture(orders=rows)))
    assert need(p, "P/MO/1").from_stock == 8 and result(p, "P/MO/1").status is Status.DATA
    assert "no_code" in {f.kind for f in p.findings}
    rows[1] = order_row(None, None, 5, code="RM-02")
    stocks = [stock_row("RM-01", 12, 6), stock_row("RM-02", 9)]
    p = plan(read(fixture(orders=rows, stock=stocks)))
    assert result(p, "P/MO/1").status is Status.READY and "no_code" not in {f.kind for f in p.findings}


# ------------------------------------------------------------ the edges: each of these faults was put in, and nobody saw it


def test_edge_a_delivery_of_the_day_of_the_files_is_not_late_yet():
    p = run([order("MO/1", day(3), 5)], [stock(0)], [receipt(5, CUTOFF)])
    [r] = pool(p).receipts
    assert not r.overdue and r.usable == day(2) and result(p, "MO/1").status is Status.COVERED


def test_edge_deliveries_of_the_last_day_of_a_month_are_named_there_and_counted_in_the_next():
    lots = [receipt(4, day(31)), receipt(6, day(31)), receipt(5, day(10))]
    p = run([order("MO/1", day(20, 1, 2027), 12)], [stock(0)], lots)
    dec, jan = months(p)[:2]
    assert (dec.dated, dec.next_month, jan.dated, jan.next_month) == (5, 10, 10, 0)
    lots = [receipt(4, day(20, 11)), receipt(6, day(21, 11))]
    assert months(run([order("MO/1", day(3), 12)], [stock(0)], lots))[0].credit == 10


def test_edge_the_lowest_balance_is_the_lowest_of_the_months():
    needs = [order("MO/1", day(3), 8), order("MO/2", day(3, 1, 2027), 5)]
    p = run(needs, [stock(5)], [receipt(1, day(20))])
    assert [m.closing for m in months(p)][:3] == [-2, -7, -7] and advice(p).lowest == -7
    p = run([order("MO/1", day(3), 8)], [stock(5)], [receipt(9, day(5, 1, 2027))])
    assert [m.closing for m in months(p)][:2] == [-3, 6] and advice(p).lowest == -3


def test_edge_an_overdue_delivery_is_a_risk_only_when_it_is_needed():
    late = [receipt(5, day(20, 11))]
    assert advice(run([order("MO/1", day(3), 6)], [stock(5)], late)).conditions[0].value == "risk"
    assert advice(run([order("MO/1", day(3), 5)], [stock(5)], late)).conditions[0].value == "enough"


def test_edge_the_hold_is_named_only_when_something_waits():
    held = stock(20, held=15)

    def hold(p):
        return dict(advice(p).actions).get(Action.HOLD, "nothing")

    assert hold(run([order("MO/1", day(3), 5)], [held])) == "nothing"
    assert hold(run([order("MO/1", day(3), 6)], [stock(20, held=15)])) == 1  # to buy
    assert hold(run([order("MO/1", day(3), 6)], [stock(20, held=15)], [receipt(9, day(9))])) == 0  # to bring forward
    assert hold(run([order("MO/1", day(3), 6)], [stock(20, held=15)], [receipt(9, day(9, 11))])) == 0  # to confirm


def test_edge_a_difference_as_small_as_the_tolerance_is_none():
    from engine.rules import TOLERANCE

    def status(gap):
        p = run([order("MO/1", day(9), 5)], [stock(0, incoming=5 - gap)], [receipt(5, day(3))])
        return result(p, "MO/1").status, [f.kind for f in p.findings if f.kind == "incoming_differs"]

    assert status(TOLERANCE) == (Status.COVERED, [])
    assert status(TOLERANCE * 2) == (Status.DATA, ["incoming_differs"])


def test_edge_fewer_receipts_than_the_control_leave_alone_who_is_served_in_time():
    lots = [receipt(5, day(3))]
    p = run([order("MO/1", day(9), 5), order("MO/2", day(9), 1)], [stock(0, incoming=9)], lots)
    assert result(p, "MO/1").status is Status.COVERED and result(p, "MO/2").status is Status.DATA
    p = run([order("MO/1", day(2), 5)], [stock(0, incoming=9)], lots)  # only late
    assert result(p, "MO/1").status is Status.DATA


def test_edge_how_late_an_order_was_is_said_only_when_a_delivery_tells_it():
    past = run([order("MO/1", day(20, 11), 5)], [stock(5)])
    assert result(past, "MO/1").late_days is None and result(past, "MO/1").ready == CUTOFF
    today = run([order("MO/1", CUTOFF, 5)], [stock(5)])
    assert result(today, "MO/1").late_days == 0
    told_by = run([order("MO/1", day(20, 11), 5)], [stock(0)], [receipt(5, day(3))])
    assert result(told_by, "MO/1").late_days == (day(4) - day(20, 11)).days


def test_edge_a_line_without_a_category_or_a_unit_takes_what_the_stock_says():
    p = run([order("MO/1", day(3), line(5, category="", uom=""))], [stock(9)])
    assert {f.kind for f in p.findings if f.role == "orders"} == {"no_category", "no_unit"}
    p = run([order("MO/1", day(3), line(5, "RM-X", category=""), 2)], [stock(9)])
    assert ("RM-X", "KG") not in p.pools and result(p, "MO/1").status is Status.DATA


def test_edge_what_is_blank_in_the_file_is_called_blank():
    p = run([order("MO/1", day(3), 5), order("MO/2", day(3), 5, state="")], [stock(9)], [receipt(1, day(3), to="")])
    assert {f.kind: f.detail for f in p.findings if f.kind in ("state_unknown", "receipt_new_route")} == {
        "state_unknown": "blank",
        "receipt_new_route": "blank",
    }
    p = run([order("MO/1", day(3), 5)], [stock(9)], [receipt(1, day(3), uom=""), receipt(None, day(3))])
    assert [r.why_not for r in p.receipts] == ["no_quantity"] * 2


def test_edge_a_line_that_asks_for_nothing_holds_nobody_back():
    p = run([order("MO/1", day(3), line(0), line(5, "RM-02"))], [stock(0, incoming=9), stock(5, code="RM-02")])
    assert result(p, "MO/1").status is Status.READY
    assert advice(p).conditions[0].value == "enough" and not months(p)[0].waiting and not months(p)[0].disputed


def test_edge_a_reference_of_another_line_names_nobody():
    orders = [
        order("MO/1", day(3), 1, product="[FG-X] A", so=""),
        order("MO/2", day(3), 1, product="[FG-Y] B", so=""),
        order("MO/3", day(3), 1, product="[FG-Z] C", so="S-9"),
    ]
    p = run(orders, [stock(9)], references=[ref("FG-X", "SEC-1", "TX"), ref("FG-Z", "-", "-")])
    assert [(r.sec, r.group) for r in p.orders] == [("SEC-1", "TX"), ("", ""), ("", "")]


def test_edge_an_order_that_asks_for_nothing_has_no_state_of_its_own():
    p = run([order("MO/1", day(3), 0)], [stock(0)])
    assert result(p, "MO/1").status is Status.NONE
    p = run([order("MO/1", day(3), line(5, category=""))], [stock(9)])
    assert pool(p).category == WIRE
    part = order("MO/2", day(2), 5, category="Semi-FG / Winding", product="[WI-1] Winding", source="MO/1")
    whole = order("MO/1", day(9), line(0, "WI-1", category="Semi-FG / Winding"), line(1, "RM-02"))
    p = run([whole, part], [stock(0), stock(1, code="RM-02")])
    assert result(p, "MO/1").status is Status.READY and result(p, "MO/2").status is Status.SHORT


# ------------------------------------------------------------ T036


def test_t036_a_closed_order_or_a_part_made_here_does_not_stop_an_upload():
    """Page 8 speaks of what is counted together, and neither of them is counted."""
    other = "Consumables / Tape"
    closed = [order_row("P/MO/1", day(3), 1), order_row("P/MO/2", day(3), 1, category=other, state="Done")]
    assert read(fixture(orders=closed))
    parts = [
        order_row("P/MO/1", day(3), 1, code="SF-1", category="Semi-FG / A"),
        order_row("P/MO/2", day(3), 1, code="SF-1", category="Semi-FG / B"),
    ]
    assert read(fixture(orders=parts))
    mixed = [order_row("P/MO/1", day(3), 1), order_row("P/MO/2", day(3), 1, category="Semi-FG / B")]
    assert "two categories" in refused(fixture(orders=mixed))


# ------------------------------------------------------------ T100: a quantity or a unit that is missing (p8)


def _late():
    return receipt_row("TEST/IN/01", day(6), 4)


@pytest.mark.parametrize(
    ("change", "says"),
    [
        ({"orders": [order_row("P/MO/1", day(3), None)]}, "orders.xlsx, row 2: “Components/Real Quantity” is empty for RM-01 in the order P/MO/1."),
        ({"orders": [order_row("P/MO/1", day(3), 8), order_row(None, None, 3, uom="")]}, "orders.xlsx, row 3: “Components/UoM” is empty for RM-01 in the order P/MO/1."),
        ({"orders": [order_row("P/MO/1", day(3), 8), order_row("P/MO/2", day(3), None, state="Done")]}, "orders.xlsx, row 3: “Components/Real Quantity” is empty for RM-01 in the order P/MO/2."),
        ({"stock": [stock_row("RM-01", None), stock_row("RM-02", 0)]}, "stock.xlsx, row 2: “Quantity On Hand” is empty for RM-01."),
        ({"stock": [stock_row("RM-01", 9), stock_row("RM-02", 0, uom="")]}, "stock.xlsx, row 3: “Unit of Measure” is empty for RM-02."),
        ({"stock": [stock_row("RM-01", 9, None), stock_row("RM-02", 0)]}, "stock.xlsx, row 2: “Incoming” is empty for RM-01."),
        ({"hold": [stock_row("RM-01", None)]}, "hold.xlsx, row 2: “Quantity On Hand” is empty for RM-01."),
        ({"hold": [stock_row("RM-01", 2, uom="")]}, "hold.xlsx, row 2: “Unit of Measure” is empty for RM-01."),
        ({"receipts": [_late(), receipt_row(None, None, None)]}, "receipts.xlsx, row 3: “Operations/Quantity” is empty for RM-01 in the transfer TEST/IN/01."),
        ({"receipts": [receipt_row("TEST/IN/01", day(6), 4, uom="")]}, "receipts.xlsx, row 2: “Operations/Unit of Measure” is empty for RM-01 in the transfer TEST/IN/01."),
    ],
)  # fmt: skip
def test_t100_a_missing_quantity_or_unit_stops_the_file_and_names_its_row(change, says):
    assert refused(fixture(**change)) == f"{says} Fill it in in Odoo and export the file again."


def test_t100_every_missing_one_is_told_at_once_and_zero_is_none_of_them():
    rows = [order_row("P/MO/1", day(3), None, uom=""), order_row(None, None, 0)]
    said = refused(fixture(orders=rows, receipts=[receipt_row("TEST/IN/01", day(6), None)]))
    assert said.count("is empty for") == 3 and "row 3" not in said


def test_t100_a_row_without_a_code_is_left_out_whole_and_an_order_without_a_start_is_marked():
    files = fixture(
        orders=[
            order_row("P/MO/1", None, 8),
            order_row("P/MO/2", day(5), 7),
            order_row("P/MO/3", day(6), 1),
            {"Components/Product/Name": "Freight"},
        ],
        stock=[stock_row("RM-01", 9), stock_row("RM-02", 0), stock_row(None, None, None, uom="")],
        receipts=[_late(), receipt_row(None, None, None, code=None, uom="")],
    )
    p = plan(read(files))
    assert (result(p, "P/MO/1").status, result(p, "P/MO/1").reasons) == (Status.DATA, ["no_start"])
    assert (result(p, "P/MO/2").status, result(p, "P/MO/3").status) == (Status.READY, Status.DATA)
    assert {"stock_no_code", "receipt_no_code", "no_start"} <= {f.kind for f in p.findings}


def test_t036_an_order_that_is_short_and_waits_for_an_overdue_one_says_both():
    p = run([order("MO/1", day(5), 10)], [stock(0)], [receipt(4, day(20, 11))])
    assert result(p, "MO/1").status is Status.SHORT
    assert result(p, "MO/1").reasons == ["uncovered", "date_unconfirmed"]


def test_t036_every_overdue_delivery_is_asked_about_also_when_nobody_needs_it_yet():
    """Page 14, “Late delivery”: open lots may have no allocation in the period."""
    p = run([order("MO/1", day(5), 10)], [stock(10)], [receipt(4, day(20, 11))])
    assert advice(p).conditions == [Condition.ENOUGH] and advice(p).actions == [(Action.CONFIRM, 0)]


# ------------------------------------------------------------ T037


def test_t037_files_that_are_refused_each_with_its_reason(monkeypatch):
    from tests.make import ORDER_COLUMNS, RECEIPT_COLUMNS, book

    two = io.BytesIO()
    w = xlsxwriter.Workbook(two)
    w.add_worksheet().write(0, 0, "Reference")
    w.add_worksheet()
    w.close()
    error = io.BytesIO()
    w = xlsxwriter.Workbook(error)
    s = w.add_worksheet()
    s.write_row(0, 0, ORDER_COLUMNS)
    s.write_formula(1, 0, "=NA()", None, "#N/A")
    w.close()
    with zipfile.ZipFile(io.BytesIO(error.getvalue())) as z:  # the value alone, as Odoo's own export would have it
        parts = {i.filename: z.read(i) for i in z.infolist()}
    parts = {k: re.sub(rb"<f>.*?</f>", b"", v) for k, v in parts.items()}
    with zipfile.ZipFile(error := io.BytesIO(), "w") as z:
        for k, v in parts.items():
            z.writestr(k, v)
    good = fixture()
    assert "has 2 sheets" in refused(good | {"orders": two.getvalue()})
    assert "row 2: a cell with an error" in refused(good | {"orders": error.getvalue()})
    twice = [stock_row("RM-01", 12, 6), stock_row("RM-01", 3), stock_row("RM-02", 0)]
    assert "stock.xlsx, row 3: the material RM-01 is there twice" in refused(fixture(stock=twice))
    held = [stock_row("RM-01", 1), stock_row("RM-01", 1)]
    more = [stock_row("RM-01", 12, 6), stock_row("RM-02", 0), stock_row("RM-03", 0)]
    assert "hold.xlsx, row 3: the material RM-01 is there twice" in refused(fixture(stock=more, hold=held))
    again = [receipt_row("IN/01", day(6), 4), receipt_row("IN/02", day(6), 1), receipt_row("IN/01", day(7), 2)]
    assert "row 4: the transfer IN/01 is there twice" in refused(fixture(receipts=again))
    headless = book(RECEIPT_COLUMNS, [receipt_row(None, None, 4)])
    assert "row 2: a material before the first transfer" in refused(good | {"receipts": headless})
    lost = book(RECEIPT_COLUMNS, [receipt_row("IN/1", day(6), 4), receipt_row(None, None, 4) | {"Status": "Ready"}])
    assert "row 3: details of a transfer without its Reference" in refused(good | {"receipts": lost})
    monkeypatch.setattr("engine.workbooks.MAX_FILE", len(good["orders"]) - 1)
    assert "orders.xlsx is larger than 32 MB" in refused(good)
    monkeypatch.setattr("engine.workbooks.MAX_FILE", 32 * 1024 * 1024)
    with zipfile.ZipFile(io.BytesIO(good["orders"])) as z:
        opened = sum(i.file_size for i in z.infolist())
    monkeypatch.setattr("engine.workbooks.MAX_OPENED", opened)
    assert "orders.xlsx is too large when opened" in refused(good)


def test_t037_the_limits_themselves():
    from engine import workbooks

    assert (workbooks.MAX_FILE, workbooks.MAX_OPENED) == (32 * 1024 * 1024, 300 * 1024 * 1024)


def test_t037_a_group_that_is_not_certain_stays_empty():
    two = [ref(group="TX"), ref(group="LV")]
    p = run([order("MO/1", day(5), 1)], [stock(1)], references=two)
    assert result(p, "MO/1").group == "" and result(p, "MO/1").sec == "TEST-01"
