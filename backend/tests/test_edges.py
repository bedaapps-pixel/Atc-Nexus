"""Rules that could be broken with every other test green (review 1, code 5 and general 3; T047).

Each rule at its limit, on both sides. The limits are written out here, never taken from the program.
"""

import io
from datetime import date
from decimal import Decimal as D

import openpyxl
import pytest

from engine.advice import Action, Condition
from engine.model import Status
from engine.rules import is_material
from planning import store
from planning.models import Site
from tests.make import CUTOFF, fixture, line, need, order, order_row, pool, receipt, receipt_row, result, run, stock
from tests.make import stock_row as in_stock
from tests.test_acceptance import advice, day, months, read, refused
from tests.test_server import one, person, post, publish, send, work

NOVEMBER = day(20, 11)  # before the day of the files: overdue


@pytest.fixture(autouse=True)
def fresh():
    store.lines.cache_clear()


# ------------------------------------------------------------ who asks and who gives


def test_r016_consumables_are_planned_like_raw_material_and_nothing_else_is():
    asks = [line(3, "RAW"), line(4, "TAPE", category="Consumables / Tape"), line(5, "BOX", category="Packing / Box")]
    p = run([order("MO/1", day(3), *asks)], [stock(9, code=c) for c in ("RAW", "TAPE", "BOX")])
    assert {code: x.needs[0].from_stock for (code, _), x in p.pools.items()} == {"RAW": 3, "TAPE": 4}
    assert is_material("Raw Material") and is_material("Consumables")
    assert not any(is_material(c) for c in ("", "Consumable", "Raw Materials / Wire", "Semi-FG / Consumables"))


def test_r004_overdue_deliveries_are_given_out_oldest_first_and_before_those_with_a_day():
    lots = [
        receipt(5, day(2), ref="DATED"),
        receipt(5, day(28, 11), ref="YOUNG"),
        receipt(5, day(2, 11), ref="OLD"),
    ]
    p = run([order("MO/1", day(9), 7), order("MO/2", day(9), 6)], [stock(0)], lots)
    first, second = need(p, "MO/1"), need(p, "MO/2")
    assert [(r.ref, q) for r, q in first.overdue] == [("OLD", 5), ("YOUNG", 2)] and not first.dated
    assert [(r.ref, q) for r, q in second.overdue] == [("YOUNG", 3)]
    assert [(r.ref, q) for r, q in second.dated] == [("DATED", 3)]


def test_page_10_deliveries_usable_on_one_day_go_by_their_row_and_not_by_the_day_they_arrive():
    """The 30th and the 26th are both usable on the 1st of January."""
    lots = [receipt(5, day(30), ref="ROW-1"), receipt(5, day(26), ref="ROW-2"), receipt(5, day(24), ref="ROW-3")]
    p = run([order("MO/1", day(9, 1, 2027), 12)], [stock(0)], lots)
    assert [(r.ref, q) for r, q in need(p, "MO/1").dated] == [("ROW-3", 5), ("ROW-1", 5), ("ROW-2", 2)]


def test_r005_a_delivery_in_another_unit_than_the_stock_does_not_count_and_is_told():
    lots = [receipt(5, day(2), uom="M"), receipt(3, day(2), uom="KG")]
    p = run([order("MO/1", day(9), 9)], [stock(1, incoming=3)], lots)
    assert [(r.why_not, r.counted) for r in lots] == [("unit", False), ("", True)]
    assert need(p, "MO/1").from_dated == 3 and need(p, "MO/1").uncovered == 5
    assert [(f.kind, f.row) for f in p.findings if f.role == "receipts"] == [("receipt_unit", lots[0].row)]


def test_p13_two_orders_without_a_sales_line_are_not_linked():
    def state_of_the_whole(so):
        part = order("MO/2", day(2), line(5, "CU"), category="Semi-FG / W", product="[WI-1] W", source="MO/1", so=so)
        whole = order("MO/1", day(9), line(1, "WI-1", category="Semi-FG / W"), line(1), so=so)
        return result(run([whole, part], [stock(1), stock(0, code="CU")]), "MO/1").status

    assert state_of_the_whole("S-1") is Status.SHORT and state_of_the_whole("") is Status.READY


def test_c18_a_number_without_a_suffix_comes_before_its_suffix_000():
    p = run([order("MO/10-000", day(3), 5), order("MO/10", day(3), 5)], [stock(7)])
    assert not pool(p).fault and (need(p, "MO/10").from_stock, need(p, "MO/10-000").from_stock) == (5, 2)


# ------------------------------------------------------------ R008: deliveries and the stock report


@pytest.mark.parametrize(("gap", "differs"), [("0.001", False), ("0.0011", True)])
def test_r008_the_figures_may_differ_by_a_thousandth_and_not_by_more(gap, differs):
    """More are delivered than the report says: whoever has a delivery hangs on it. Fewer: whoever is late."""
    for start, control, otherwise in ((day(9), 5 - D(gap), "covered"), (day(2), 5 + D(gap), "late")):
        p = run([order("MO/1", start, 5)], [stock(0, incoming=control)], [receipt(5, day(3))])
        assert need(p, "MO/1").reason == ("incoming_differs" if differs else otherwise), control
        assert advice(p).disputed is differs
        assert ("incoming_differs" in {f.kind for f in p.findings}) is differs


@pytest.mark.parametrize("control", [3, 9])
def test_r008_who_waits_for_an_overdue_delivery_is_to_check_in_both_directions(control):
    """5 are delivered. The stock report knows of fewer or of more; whoever has it from stock is left alone."""
    p = run([order("MO/1", day(3), 2), order("MO/2", day(4), 5)], [stock(2, incoming=control)], [receipt(5, NOVEMBER)])
    assert need(p, "MO/1").status is Status.READY and need(p, "MO/2").reason == "incoming_differs"
    assert months(p)[0].disputed == 1 and advice(p).disputed and Condition.CHECK in advice(p).conditions
    same = run([order("MO/2", day(4), 5)], [stock(0, incoming=5)], [receipt(5, NOVEMBER)])
    assert need(same, "MO/2").reason == "date_unconfirmed" and not advice(same).disputed


# ------------------------------------------------------------ who waits, and what the hold could cover


def test_r019_a_line_of_zero_does_not_wait_also_when_its_material_has_a_fault():
    p = run([order("MO/1", day(3), 5), order("MO/2", day(3), 0)], [])
    assert pool(p).fault and months(p)[0].waiting == advice(p).waiting == 1


def test_r019_a_stock_below_zero_has_no_hold_to_offer():
    for on_hand, held in ((-2, 0), (-2, 5), (0, 5)):
        p = run([order("MO/1", day(3), 9)], [stock(on_hand, held=held)])
        assert dict(advice(p).actions) == {Action.BUY: 9}, (on_hand, held)
    p = run([order("MO/1", day(3), 9)], [stock(1, held=5)])
    assert dict(advice(p).actions) == {Action.BUY: 9, Action.HOLD: 1}


def test_a_hold_is_told_when_it_is_more_than_the_stock_and_not_when_it_is_all_of_it():
    held = {"RM-01": (12, 12), "RM-02": (12, 12.001), "RM-03": (-1, 0), "RM-04": (-1, 1)}
    stocks = [in_stock(code, there) for code, (there, _) in held.items()] + [in_stock("RM-05", 1)]
    found = read(fixture(stock=stocks, hold=[in_stock(code, q) for code, (_, q) in held.items()])).findings
    assert [f.code for f in found if f.kind == "hold_above_stock"] == ["RM-02", "RM-04"]


# ------------------------------------------------------------ the limits of what is read


def test_a_quantity_of_a_million_million_is_read_and_one_more_is_refused():
    most = 1_000_000_000_000
    good = [order_row("P/MO/1", day(3), most)]
    assert read(fixture(orders=good)).orders[0].components[0].qty == most
    assert read(fixture(stock=[in_stock("RM-01", -most), in_stock("RM-02", 0)])).stock[0].on_hand == -most
    assert "row 2: “1000000000001" in refused(fixture(orders=[order_row("P/MO/1", day(3), most + 1)]))
    assert "row 2: “-1000000000001" in refused(fixture(stock=[in_stock("RM-01", -most - 1), in_stock("RM-02", 0)]))


def test_a_day_is_read_from_2000_to_2099_and_refused_on_both_sides():
    ends = [date(2000, 1, 1), date(2099, 12, 31)]
    assert [o.start for o in read(fixture(orders=[order_row(f"P/MO/{d.year}", d, 1) for d in ends])).orders] == ends
    for bad in (date(1999, 12, 31), date(2100, 1, 1)):
        assert "row 2" in (said := refused(fixture(orders=[order_row("P/MO/1", bad, 1)])))
        assert f"“{bad}" in said and "is not a date that can be used" in said


# ------------------------------------------------------------ the page and the Excel file


@pytest.mark.django_db
def test_r012_a_delivery_usable_on_the_start_itself_is_not_late_and_nobody_is_asked(monkeypatch):
    monkeypatch.setattr("planning.views.timezone.localdate", lambda: CUTOFF)
    files = fixture(
        orders=[order_row("P/MO/1", day(5), 5), order_row("P/MO/2", day(6), 4)],
        stock=[in_stock("RM-01", 0, 9), in_stock("RM-02", 0)],
        hold=[in_stock("RM-02", 0)],
        receipts=[receipt_row("IN/1", day(4), 5), receipt_row("IN/2", day(6), 4)],
    )
    _, d = one(person(), files)
    assert [(r["usable"], r["used"], r["late"], r["lateFor"], r["askFor"]) for r in d["receipts"]] == [
        ("2026-12-05", 5, 0, None, None),
        ("2026-12-07", 4, 4, "2026-12-06", "2026-12-05"),
    ]


@pytest.mark.django_db
def test_p3_newly_short_and_no_longer_short_count_what_changed_and_not_what_stayed():
    codes = ["RM-01", "RM-02", "RM-03", "RM-04"]

    def files(short):
        return fixture(
            orders=[order_row(f"P/MO/{i}", day(3), 9 if c in short else 1, code=c) for i, c in enumerate(codes)],
            stock=[in_stock(c, 5) for c in codes],
            hold=[in_stock("RM-01", 0)],
            receipts=[receipt_row("IN/1", day(2), 0, code="RM-01")],
        )

    c = person()
    publish(c, files({"RM-01", "RM-02", "RM-03"}))
    send(c, files({"RM-03", "RM-04"}))
    s = work().summary
    assert (s["against"]["newlyShort"], s["against"]["noLongerShort"]) == (1, 2)
    assert (s["against"]["conditions"]["short"], s["conditions"]["short"]) == (3, 2)
    assert s["against"]["upTo"] is None


@pytest.mark.django_db
def test_a_new_month_alone_makes_nothing_newly_short_on_data_either(monkeypatch):
    """The files of January see June too, and there a shortage that the files of December had all along (A068)."""
    after = date(2027, 1, 4)
    monkeypatch.setattr("planning.views.timezone.localdate", lambda: after)

    def files(cutoff):
        return fixture(
            orders=[order_row("P/MO/1", date(2027, 6, 15), 9), order_row("P/MO/2", date(2027, 2, 1), 9, code="RM-02")],
            stock=[in_stock("RM-01", 0), in_stock("RM-02", 9 if cutoff == CUTOFF else 0)],
        )

    c = person()
    publish(c, files(CUTOFF))
    send(c, files(after), cutoff=after)
    b = work()
    against = b.summary["against"]
    assert (against["conditions"]["short"], b.summary["conditions"]["short"]) == (0, 2)
    assert (against["newlyShort"], against["noLongerShort"], against["upTo"]) == (1, 0, "2027-06-01")
    # What the morning says of the same two plans, once the new one is in use.
    revision = Site.objects.get().revision
    assert post(c, f"/api/uploads/{b.pk}/publish", revision=revision).status_code == 200
    assert c.get("/api/morning").json()["before"]["newlyShort"] == against["newlyShort"]


@pytest.mark.django_db
def test_r015_the_excel_file_shows_two_decimals_and_a_whole_number_without_them():
    c = person()
    files = fixture(
        orders=[order_row("P/MO/1", day(3), 1.024), order_row("P/MO/2", day(3), 1.024)],
        stock=[in_stock("RM-01", 3), in_stock("RM-02", 0)],
        hold=[in_stock("RM-02", 0)],
        receipts=[receipt_row("IN/1", day(2), 0)],
    )
    row, _ = one(c, files, months=1)
    r = post(c, "/api/materials.xlsx", revision=1, months=1, rows=[row["n"]], shown="")
    cells = openpyxl.load_workbook(io.BytesIO(r.content))["Data"][2]
    on_hand, demand, balance = cells[2], cells[4], cells[6]
    assert (on_hand.value, on_hand.number_format) == (3, "#,##0;[Red]-#,##0")
    assert (demand.value, demand.number_format) == (2.048, "#,##0.00;[Red]-#,##0.00")
    assert (balance.value, balance.number_format) == (0.952, "#,##0.00;[Red]-#,##0.00")
