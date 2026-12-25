"""The answers of the three pages of materials against the book: Material Explorer, Material Plan and Shortage Analysis
(p11, p14 to p18, p20, p41; C24, C32 to C34, C46; A40 to A42)."""

import io
import os
import random
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import openpyxl
import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from engine.model import Inputs
from planning import store
from planning.models import Batch, Event, Need, Order, Receipt, Site, Take
from tests.make import day, fixture, line, order, order_row, receipt, receipt_row, ref, stock, stock_row
from tests.test_answers import written
from tests.test_buying import NOV, clock, keep, use  # noqa: F401
from tests.test_server import fresh, person, post, publish  # noqa: F401
from tests.test_steps import made_up

pytestmark = pytest.mark.django_db
OCT = date(2026, 10, 9)
JAN, FEB = date(2027, 1, 9), date(2027, 2, 9)
FILE = Path(__file__).parents[2] / "frontend/src/made/materials.ts"


@pytest.fixture
def c():
    return person()


def get(c, path, **asked):
    r = c.get(f"/api/{path}", asked)
    assert r.status_code == 200, r.json()
    return r.json()


def row(c, path="materials", code="RM-01", **asked):
    return next(x for x in get(c, path, **asked)["rows"] if x["code"] == code)


def panel(c, code="RM-01", **asked):
    return get(c, f"materials/{row(c, code=code)['n']}", **asked)


def excel(c, report="materials", months=6, shown="", rows=None):
    data = get(c, report, months=months)
    rows = [r["n"] for r in data["rows"]] if rows is None else rows
    r = post(c, f"/api/{report}.xlsx", revision=data["revision"], months=months, rows=rows, shown=shown)
    assert r.status_code == 200, r.content
    book = openpyxl.load_workbook(io.BytesIO(r.content))
    assert book.sheetnames == ["Data", "Report Notes"]
    heads, *lines_ = book["Data"].values
    return heads, [dict(zip(heads, x, strict=True)) for x in lines_], dict(book["Report Notes"].values), r


# ------------------------------------------------------------ the worked examples of the book


def test_p15_the_cable_month_by_month(c):
    asks = [(day(20), "100497.25"), (day(9, 1, 2027), "15135"), (day(9, 2, 2027), "7995.40"),
            (day(9, 3, 2027), "6269.20"), (day(9, 4, 2027), "2944.50"), (day(9, 5, 2027), "3073.90")]  # fmt: skip
    lots = [receipt(71000, date(2026, 11, 26)), receipt("7040.88", day(30)), receipt(50727, day(30, 1, 2027))]
    use([order(f"MO/{i}", s, q) for i, (s, q) in enumerate(asks)], [stock("23616.84")], lots, cutoff=day(16))
    x = row(c)
    assert x["demand"] == [100497.25, 15135, 7995.4, 6269.2, 2944.5, 3073.9]
    assert x["incoming"] == [71000, 7040.88, 50727, 0, 0, 0]
    assert x["gaps"] == [5880.41, 13974.53, 0, 0, 0, 0]
    assert x["balances"] == [-5880.41, -13974.53, 28757.07, 22487.87, 19543.37, 16469.47]
    assert x["fromStock"] == [23616.84, 0, 0, 0, 0, 0] and (x["credit"], x["older"]) == (71000, 0)
    assert x["first"] == "2026-12-20"

    d = panel(c)
    for name, of in (("demand",) * 2, ("incoming",) * 2, ("gap", "gaps"), ("closing", "balances"), ("fromStock",) * 2):
        assert [m[name] for m in d["months"]] == x[of], name
    # What is open of each delivery, and what the orders of these months have of it. B covers the rest of December late.
    assert [(r["qty"], r["used"], r["later"], r["spare"]) for r in d["receipts"]] == [
        (71000, 71000, 0, 0), (7040.88, 7040.88, 0, 0), (50727, 34257.53, 0, 16469.47),
    ]  # fmt: skip
    assert [(o["ref"], o["qty"], o["waits"]) for o in d["receipts"][1]["orders"]] == [
        ("MO/0", 5880.41, True), ("MO/1", 1160.47, False),
    ]  # fmt: skip

    s = row(c, "shortages")
    assert (s["opening"], s["demand"], s["incoming"], s["credit"]) == (23616.84, 135915.25, 128767.88, 71000)
    assert (s["shortage"], s["closing"], s["waiting"], s["first"]) == (19854.94, 16469.47, 2, "2026-12-20")
    assert s["actions"] == [{"kind": "expedite", "qty": 19854.94}, {"kind": "late", "qty": 71000}]


def test_p16_the_bushing_one_delivery_for_three_orders(c, clock):  # noqa: F811
    clock(day(8))
    asks = ((1, 8, 40), (2, 10, 20), (3, 10, 32), (4, 30, 8))
    use([order(f"MO/{i}", day(d), q) for i, d, q in asks], [stock(56)], [receipt(40, day(15))], cutoff=day(8))
    d = panel(c)
    (r,) = d["receipts"]
    assert [(o["ref"], o["start"], o["qty"], o["waits"]) for o in r["orders"]] == [
        ("MO/2", "2026-12-10", 4, True), ("MO/3", "2026-12-10", 32, True), ("MO/4", "2026-12-30", 4, False),
    ]  # fmt: skip
    assert r["serves"] == 3 and r["used"] == 40 == sum(o["qty"] for o in r["orders"]) and r["late"] == 36
    # 40 are missing on the days they are needed, 4 at the end of the month.
    assert sum(n["gapAtStart"] for n in d["needs"]) == 40 and d["months"][0]["gap"] == 4
    s = row(c, "shortages", months=1)
    assert (s["demand"], s["incoming"], s["shortage"], s["closing"]) == (100, 40, 4, -4)
    assert {a["kind"]: a["qty"] for a in s["actions"]} == {"expedite": 36, "purchase": 4}
    assert (s["waiting"], s["first"]) == (3, "2026-12-10")


def test_p41_from_the_files_to_the_shortage_analysis_and_its_excel_file(c):
    publish(c)
    x, d = row(c), panel(c)
    assert (x["onHand"], x["held"], x["opening"], x["demand"][0], x["incoming"][0], x["balances"][0]) == (
        12, 2, 10, 15, 6, 1,
    )  # fmt: skip
    assert (x["fromStock"][0], x["gaps"][0], x["older"], x["credit"], x["first"]) == (10, 0, 0, 0, "2026-12-05")
    assert [(r["ref"], r["po"], r["n"], [(o["ref"], o["sec"], o["qty"]) for o in r["orders"]]) for r in d["receipts"]] == [
        ("TEST/IN/01", "PO-01", 2, [("P/MO/00002", "TEST-01", 4)]),
        ("TEST/IN/01", "PO-01", 3, [("P/MO/00002", "TEST-01", 1)]),
    ]  # fmt: skip
    assert [(n["order"], n["n"], n["gapAtStart"]) for n in d["needs"]] == [("P/PCON/00001", 2, 0), ("P/MO/00002", 3, 5)]
    assert get(c, f"orders/{d['needs'][1]['orderN']}")["order"]["ref"] == "P/MO/00002"
    said = get(c, "shortages")
    assert said["months"][0] == "2026-12-01" and said["asks"] == [{"group": "TX", "sec": "TEST-01"}]
    assert said["rows"] == [
        {
            "n": 1, "code": "RM-01", "uom": "KG", "name": "Test wire", "category": "Raw Material / Wire",
            "conditions": ["wait"], "actions": [{"kind": "expedite", "qty": 5}, {"kind": "hold", "qty": 0}], "fault": "",
            "onHand": 12, "held": 2, "opening": 10, "demand": 15, "older": 0, "incoming": 6, "credit": 0,
            "shortage": 0, "closing": 1, "shortFrom": None, "waiting": 1, "first": "2026-12-05", "asks": [0],
        }
    ]  # fmt: skip
    heads, (of,), notes, r = excel(c, "shortages", shown="All")
    assert heads[:7] == (
        "Material Code", "Material Description", "On Hand", "QC Hold Qty",
        "Dec 2026 Demand + Backlog", "Dec 2026 Incoming", "Dec 2026 Balance",
    )  # fmt: skip
    assert [of[h] for h in heads[:7]] == ["RM-01", "Test wire", 12, 2, 15, 6, 1]
    assert (of["Expedite Delivery"], of["First Affected Start"], of["Purchase Required"]) == (
        5,
        datetime(2026, 12, 5),
        0,
    )
    assert notes["Report"] == "Shortage Analysis" and "Plant-wide" in notes["Quantities"]
    assert "Nexus Shortage Analysis 2026-12-01.xlsx" in r["Content-Disposition"]
    assert Event.objects.get(what="exported").target == "shortages"


def test_t072_the_list_tells_what_has_a_day_and_what_two_totals_say(c):
    """So that the page adds nothing up and never calls it Verify Supply when something cannot be read (p14)."""
    use(
        [order("MO/1", day(5), 5, line(5, "DIFFER"), line(5, "ABSENT"))],
        [stock(0), stock(0, incoming=1, code="DIFFER")],
        [receipt(9, NOV), receipt(4, day(9)), receipt(7, day(9), "DIFFER")],
    )
    x, differ, absent = (row(c, code=code) for code in ("RM-01", "DIFFER", "ABSENT"))
    assert (x["incoming"][0], x["dated"][0], x["credit"], x["disputed"]) == (13, 4, 9, False)
    for of, disputed in ((differ, True), (absent, False)):
        assert ([a["kind"] for a in of["actions"]], of["disputed"]) == (["check"], disputed)


# ------------------------------------------------------------ demand from before, by its own month


def test_a41_1300_in_december_of_them_700_older(c):
    use([order("MO/3", day(1), 600), order("MO/2", date(2026, 11, 9), 400), order("MO/1", OCT, 300)],
        [stock(1000)], cutoff=day(16))  # fmt: skip
    x, d = row(c), panel(c)
    assert (x["demand"][0], x["older"], x["gaps"][0], x["balances"][0]) == (1300, 700, 300, -300)
    assert [(o["month"], o["demand"], o["left"][0]) for o in d["olderDemand"]] == [
        ("2026-10-01", 300, 0), ("2026-11-01", 400, 0),
    ]  # fmt: skip
    assert row(c, "shortages")["older"] == 700


def test_a42_what_is_still_open_of_november_keeps_its_month_in_january(c):
    use(
        [order("MO/1", OCT, 30), order("MO/2", date(2026, 11, 9), 80)],
        [stock(0)],
        [receipt(60, day(10)), receipt(50, JAN)],
    )
    x, d = row(c), panel(c, months=3)
    assert (x["older"], x["demand"][:3]) == (110, [110, 0, 0])  # asked for once
    october, november = d["olderDemand"]
    assert october == {"month": "2026-10-01", "demand": 30, "left": [0, 0, 0]}
    # December covers 30 of October and 30 of November. January the last 50.
    assert november == {"month": "2026-11-01", "demand": 80, "left": [50, 0, 0]}
    assert [(m["incoming"], m["closing"]) for m in d["months"]] == [(60, -50), (50, 0), (0, 0)]
    assert [[(o["ref"], o["qty"]) for o in r["orders"]] for r in d["receipts"]] == [
        [("MO/1", 30), ("MO/2", 30)], [("MO/2", 50)],
    ]  # fmt: skip
    assert sum(o["qty"] for r in d["receipts"] for o in r["orders"]) == 110


def test_c34_what_nothing_covers_stays_open_under_its_month_and_a_late_delivery_covers_it_once(c):
    use([order("MO/1", OCT, 30), order("MO/2", NOV, 80), order("MO/3", NOV, 5)], [stock(10)], [receipt(40, NOV)])
    assert panel(c)["olderDemand"] == [
        {"month": "2026-10-01", "demand": 30, "left": [0] * 6},
        {"month": "2026-11-01", "demand": 85, "left": [65] * 6},
    ]


def test_c24_p20_the_excel_file_says_what_is_older_and_which_delivery_has_no_day(c):
    publish(
        c,
        fixture(
            orders=[order_row("P/MO/1", OCT, 30), order_row("P/MO/2", NOV, 80), order_row("P/MO/3", FEB, 2, code="RM-02")],
            stock=[stock_row("RM-01", 0, 71), stock_row("RM-02", 5)],
            hold=[stock_row("RM-02", 1)],
            receipts=[receipt_row("IN/1", date(2026, 11, 26), 30), receipt_row("IN/2", date(2026, 11, 2), 31),
                      receipt_row("IN/3", JAN, 10)],
        ),
    )  # fmt: skip
    _, (x, y), _, r = excel(c)
    assert (x["Overdue Demand in Dec 2026"], x["Dec 2026 Demand + Backlog"], x["Dec 2026 Incoming"]) == (110, 110, 61)
    assert x["First Affected Start"] == datetime(2026, 10, 9) and x["Orders Affected"] == 2
    assert [x[h] for h in ("Overdue Incoming — Delivery Date Unconfirmed", "Oldest Was Due", "Days Overdue", "Late Delivery")] == [
        61, datetime(2026, 11, 2), 29, 61,
    ]  # fmt: skip
    assert (y["Overdue Demand in Dec 2026"], y["First Affected Start"], y["Days Overdue"]) == (0, None, None)
    assert "Nexus Material Explorer 2026-12-01.xlsx" in r["Content-Disposition"]


# ------------------------------------------------------------ zero, unknown, and what nobody asks for


def test_a40_zero_is_zero_and_unknown_is_nothing(c):
    lines_ = [
        line(0, "ZERO"),
        line(0, "ZERO"),
        line(0, "FIVE"),
        line(5, "FIVE"),
        line(4, "ABSENT"),
        line(3, "UNIT", "PC"),
    ]
    use(
        [order("MO/1", day(5), *lines_), order("MO/2", None, line(5, "BLIND"))],
        [stock(9, code=code) for code in ("ZERO", "FIVE", "BLIND", "UNIT")],
        [receipt(2, NOV, "ABSENT"), receipt(2, day(9), "UNIT")],
    )
    zero, five, blind, absent = (row(c, code=code) for code in ("ZERO", "FIVE", "BLIND", "ABSENT"))
    assert (zero["demand"][0], zero["older"], zero["fromStock"][0], zero["balances"][0], zero["first"]) == (
        0,
        0,
        0,
        9,
        None,
    )
    assert (five["demand"][0], five["fromStock"][0], five["balances"][0]) == (5, 5, 4)
    for name in ("demand", "balances", "gaps", "fromStock"):
        assert blind[name] == [None] * 6, name
    assert (blind["older"], blind["waiting"], blind["incoming"][0], blind["onHand"]) == (None, None, 0, 9)
    assert (absent["onHand"], absent["held"], absent["demand"][0], absent["incoming"][0]) == (None, None, 4, 2)
    assert absent["fromStock"] == absent["gaps"] == absent["balances"] == [None] * 6 and absent["first"] == "2026-12-05"
    unit = row(c, code="UNIT")
    assert unit["incoming"] == [None] * 6 and unit["credit"] is None
    of = {x["code"]: x for x in get(c, "shortages")["rows"]}
    assert (of["ZERO"]["demand"], of["ZERO"]["shortage"], of["ZERO"]["asks"]) == (0, 0, [])
    assert [of["BLIND"][k] for k in ("demand", "older", "shortage", "closing", "waiting", "first")] == [None] * 6
    assert (of["ABSENT"]["demand"], of["ABSENT"]["shortage"], of["ABSENT"]["closing"]) == (4, None, None)
    assert of["UNIT"]["incoming"] is None
    d = panel(c, code="ABSENT")
    assert [m["fromStock"] for m in d["months"]] == [None] * 6 and d["receipts"][0]["later"] is None


def test_p17_what_is_in_stock_and_nobody_asks_for_is_found_apart_from_every_total(c):
    use(
        [order("MO/1", day(5), 5)],
        [stock(9), stock(7, 2, code="COP-40%"), stock(0, code="COP-400"), stock(-3, code="BUSH-1")],
    )
    assert (
        [x["code"] for x in get(c, "materials")["rows"]]
        == ["RM-01"]
        == [x["code"] for x in get(c, "shortages")["rows"]]
    )
    every = get(c, "materials/idle")
    assert (every["total"], [x["code"] for x in every["rows"]]) == (3, ["BUSH-1", "COP-40%", "COP-400"])
    assert every["rows"][0] == {
        "code": "BUSH-1",
        "uom": "KG",
        "name": "Name of BUSH-1",
        "onHand": -3,
        "held": 0,
        "excluded": False,
    }
    found = lambda q: [x["code"] for x in get(c, "materials/idle", q=q)["rows"]]  # noqa: E731
    assert found("40%") == ["COP-40%"] and found(" name  cop ") == ["COP-40%", "COP-400"] == found("cop-")
    assert found("RM-01") == [] == found("none")  # somebody asks for it


def test_p17_idle_materials_are_shown_200_at_a_time_and_wait_for_the_steps(c, monkeypatch):
    monkeypatch.setattr(store, "IDLE_SHOWN", 2)
    use([], [stock(1, code=f"A{i}") for i in range(5)])
    said = get(c, "materials/idle", q="a")
    assert (said["total"], len(said["rows"])) == (5, 2)
    Batch.objects.update(rules=0)
    assert c.get("/api/materials/idle").json()["code"] == "steps_pending"


# ------------------------------------------------------------ Material Plan


def test_p18_a_late_delivery_stays_in_sight_when_nothing_else_comes_and_when_nobody_needs_it(c):
    use([order("MO/1", day(20), 5), order("MO/2", day(9, 6, 2027), 3)], [stock(4)], [receipt(9, NOV)])
    d = panel(c)
    first = d["months"][0]
    assert (first["dated"], first["credit"], first["incoming"], first["fromStock"]) == (0, 9, 9, 4)
    (r,) = d["receipts"]
    # 9 are open. 1 of them is credited to an order of these months, 3 go to one that starts later.
    assert (r["overdue"], r["qty"], r["used"], r["later"], r["spare"], r["usable"]) == (True, 9, 1, 3, 5, None)
    assert r["orders"][0]["waits"] is True  # nobody knows the day
    assert (row(c)["credit"], row(c)["actions"]) == (9, [{"kind": "confirm", "qty": 1}])
    use([order("MO/1", day(20), 5)], [stock(5)], [receipt(9, NOV)])
    (r,) = panel(c)["receipts"]
    assert (r["qty"], r["used"], r["orders"]) == (9, 0, []) and row(c)["actions"] == [{"kind": "confirm", "qty": 0}]


def test_t101_p15_p16_the_months_and_deliveries_of_the_page_add_up(c, clock):  # noqa: F811
    """What the page puts side by side, on the two worked examples: nothing is left for the page to work out."""
    asks = [(day(20), "100497.25"), (JAN, "15135"), (FEB, "7995.40")]
    lots = [receipt(71000, date(2026, 11, 26)), receipt("7040.88", day(30)), receipt(50727, day(30, 1, 2027))]
    use([order(f"MO/{i}", s, q) for i, (s, q) in enumerate(asks)], [stock("23616.84")], lots, cutoff=day(16))
    cable = panel(c, months=3)
    assert [(m["fromStock"], m["dated"], m["credit"], m["gap"], m["closing"]) for m in cable["months"]] == [
        (23616.84, 0, 71000, 5880.41, -5880.41), (0, 7040.88, 0, 13974.53, -13974.53), (0, 50727, 0, 0, 28757.07),
    ]  # fmt: skip
    clock(day(8))
    asks = ((1, 8, 40), (2, 10, 20), (3, 10, 32), (4, 30, 8))
    use([order(f"MO/{i}", day(d), q) for i, d, q in asks], [stock(56)], [receipt(40, day(15))], cutoff=day(8))
    bushing = panel(c, months=3)
    assert [(m["fromStock"], m["dated"], m["credit"], m["gap"], m["closing"]) for m in bushing["months"]] == [
        (56, 40, 0, 4, -4), (0, 0, 0, 0, -4), (0, 0, 0, 0, -4),
    ]  # fmt: skip
    for d in (cable, bushing):
        before = d["opening"]
        for m in d["months"]:
            assert m["opening"] == before
            assert before + m["dated"] + m["credit"] - m["demand"] == pytest.approx(m["closing"])
            before = m["closing"]
        assert sum(m["fromStock"] for m in d["months"]) <= d["opening"]
        assert all(r["used"] <= r["qty"] for r in d["receipts"])


def _a_plan(r: random.Random) -> Inputs:
    """Half a year of orders and deliveries, with decimals: more in every month than in the plans of the steps."""
    codes = ["RM-01", "RM-02", "RM-03"]
    qty = lambda most: Decimal(r.randint(0, most * 100)) / 100  # noqa: E731
    first = date(2026, 12, 1)
    orders = [
        order(f"MO/{i}", first + timedelta(days=r.randint(-90, 200)), *(line(qty(60), r.choice(codes)) for _ in range(r.randint(1, 3))))
        for i in range(r.randint(4, 14))
    ]  # fmt: skip
    lots = [
        receipt(qty(70) + 1, first + timedelta(days=r.randint(-100, 190)), r.choice(codes))
        for _ in range(r.randint(0, 9))
    ]
    cutoff = first + timedelta(days=r.randint(0, 30))
    return Inputs(cutoff, orders, [stock(qty(80), r.choice([0, 0, 5]), code=c) for c in codes], lots)


def test_t101_opening_credited_and_allocated_make_the_closing_balance_on_200_plans(c):
    """By the definitions of docs/system.md, added up here from the shares and the deliveries that the plan kept, and
    held against every month of Material Plan. A month's own orders have by its end what they were given from stock,
    from late deliveries, and from those usable by then. What they still miss is the gap (p11). So
    opening + credited - allocated = closing where nothing is missing, and gap less than that where something is."""
    seen = Counter()
    for seed in range(200):
        batch = keep(_a_plan(random.Random(f"T101 {seed}")))
        store.lines.cache_clear()
        starts = dict(Order.objects.filter(batch=batch).values_list("n", "start"))
        lots = {x.n: x for x in Receipt.objects.filter(batch=batch)}
        takes = defaultdict(list)
        for x in Take.objects.filter(batch=batch):
            takes[x.need_n].append((lots[x.receipt_n], x.qty))
        for listed in get(c, "materials", months=6)["rows"]:
            d = get(c, f"materials/{listed['n']}", months=6)
            firsts = [date.fromisoformat(m["first"]) for m in d["months"]]
            ends = [*firsts[1:], date(firsts[-1].year, firsts[-1].month + 1, 1)]
            own = [Decimal(0)] * 6
            stock_of = [Decimal(0)] * 6
            for n in Need.objects.filter(batch=batch, material_n=d["n"]):
                i = next((i for i, end in enumerate(ends) if starts[n.order_n] < end), None)
                if i is None:
                    continue
                stock_of[i] += n.from_stock
                own[i] += n.from_stock + sum(q for lot, q in takes[n.n] if lot.overdue or lot.usable < ends[i])
            before = Decimal(str(d["opening"]))
            for i, m in enumerate(d["months"]):
                at = (seed, d["code"], m["first"])
                come = [x for x in lots.values() if x.material_n == d["n"] and x.counted]
                credited = sum(
                    (x.qty for x in come if (i == 0 if x.overdue else (i == 0 or x.usable >= firsts[i]) and x.usable < ends[i])),
                    Decimal(0),
                )  # fmt: skip
                closing, gap = Decimal(str(m["closing"])), Decimal(str(m["gap"]))
                assert before + credited - own[i] - gap == closing, at
                assert (m["dated"] + m["credit"], m["fromStock"]) == (
                    pytest.approx(float(credited)),
                    float(stock_of[i]),
                ), at
                if not gap:
                    assert before + credited - own[i] == closing, at
                seen["nothing missing" if not gap else "gap"] += 1
                seen["late"] += bool(m["credit"])
                seen["below zero"] += closing < 0
                before = closing
            assert sum(stock_of) <= Decimal(str(d["opening"]))
            for x in d["receipts"]:
                assert x["used"] <= x["qty"], (seed, x)
    assert seen["nothing missing"] > 1500 and all(seen[k] > 100 for k in ("gap", "late", "below zero")), seen


def test_two_lines_of_one_order_are_one_order_with_both(c):
    use([order("MO/1", day(20), 5, 2)], [stock(0)], [receipt(9, day(9))])
    (r,) = panel(c)["receipts"]
    assert r["serves"] == 1 and [(o["ref"], o["qty"]) for o in r["orders"]] == [("MO/1", 7)] and r["spare"] == 2


# ------------------------------------------------------------ Shortage Analysis


def test_p18_the_groups_and_sec_items_are_those_of_the_orders_that_ask_in_these_months(c):
    def of(n, start, product, *lines_):
        return order(f"MO/{n}", start, *lines_, product=f"[{product}] It", so=f"S-{n}")

    use(
        [
            of(1, day(5), "A", line(5), line(1, "RM-02")),
            of(2, FEB, "B", 5),
            of(3, day(6), "C", 1),
            of(4, day(6), "A", 0),
        ],
        [stock(1), stock(9, code="RM-02")],
        references=[ref("A", "SEC-1", "TX"), ref("B", "SEC-2", "SUB")],
    )

    def names(code, months):
        said = get(c, "shortages", months=months)
        return [tuple(said["asks"][i].values()) for i in next(x for x in said["rows"] if x["code"] == code)["asks"]]

    assert names("RM-01", 1) == [("", ""), ("TX", "SEC-1")]
    assert names("RM-01", 3) == [("", ""), ("SUB", "SEC-2"), ("TX", "SEC-1")]
    assert names("RM-02", 3) == [("TX", "SEC-1")]
    # Whatever the page filters by, the server knows no filter: the quantities are those of the plant.
    assert get(c, "shortages", group="SUB", sec="SEC-2") == get(c, "shortages")


def test_t102_the_first_day_after_the_period_is_not_in_it(c):
    """An order of 1 January: in December neither its group, nor its Start, nor its quantity is told."""
    use(
        [
            order("MO/1", day(31), 1, product="[A] It", so="S-1"),
            order("MO/2", day(1, 1, 2027), 5, line(5, "NEXT"), product="[B] It", so="S-2"),
        ],
        [stock(0), stock(0, code="NEXT")],
        references=[ref("A", "SEC-1", "TX"), ref("B", "SEC-2", "SUB")],
    )

    def told(months):
        said = get(c, "shortages", months=months)
        return {
            x["code"]: (x["demand"], x["first"], [said["asks"][i]["group"] for i in x["asks"]]) for x in said["rows"]
        }

    assert told(1) == {"RM-01": (1, "2026-12-31", ["TX"]), "NEXT": (0, None, [])}
    assert told(2) == {"RM-01": (6, "2026-12-31", ["SUB", "TX"]), "NEXT": (5, "2027-01-01", ["SUB"])}


def by_material(buying):
    """What the rows of Procurement say of each material together, by action. None: one of them is not known."""
    out = defaultdict(dict)
    for x in buying["actions"]:
        if x["n"] is not None:
            of, qty = out[x["n"]], x["qty"]
            before = of.get(x["action"], 0)
            of[x["action"]] = None if qty is None or before is None else before + qty
    return out


def test_t102_many_made_up_plans_each_quantity_by_action_is_the_one_of_procurement(c, clock):  # noqa: F811
    seen = Counter()
    for seed in range(150):
        keep(made_up(random.Random(seed)))
        for months in range(1, 13) if seed % 10 == 0 else (3, 6, 9, 12):
            store.lines.cache_clear()
            short, buying, at = get(c, "shortages", months=months), get(c, "buying", months=months), (seed, months)
            rows, asked = short["rows"], by_material(buying)
            of = {x["n"]: {a["kind"]: a["qty"] for a in x["actions"] if a["kind"] != "data"} for x in rows}
            assert {n: a for n, a in of.items() if a} == asked, at
            waiting = {x["n"]: (x["waiting"], x["first"]) for x in rows}
            assert all((x["orders"], x["first"]) == waiting.get(x["n"], (0, None)) for x in buying["materials"]), at
            # As many pairs under each action as Procurement counts, and Overview.
            pairs = Counter(kind for a in of.values() for kind in a)
            pairs["late"] += short["lateUnasked"]
            assert {k: n["pairs"] for k, n in buying["counts"].items() if k != "all"} == {
                k: pairs[k] for k in ("purchase", "expedite", "late", "hold", "verify")
            }, at
            if months > 1:  # for one month Overview shows three
                first = get(c, "overview", months=months, critical="all")
                assert first["pairs"].items() <= pairs.items() | {(k, 0) for k in first["pairs"]}, at
                # R035: one number of affected orders, one turn and one list of what to do, on every page.
                affecting = [x for x in rows if x["waiting"]]
                assert first["critical"]["count"] == len(affecting), at
                assert [(x["n"], x["orders"], x["first"], x["actions"]) for x in first["critical"]["rows"]] == [
                    (x["n"], x["waiting"], x["first"], x["actions"]) for x in affecting
                ], at
            for x in rows:
                kinds = [a["kind"] for a in x["actions"]]
                assert "data" in kinds or (x["demand"] is not None and not (x["fault"] and x["demand"])), (at, x)
                assert not {"purchase", "expedite"} & set(kinds) or "verify" not in kinds, at
                seen.update(
                    (a["kind"], "none" if a["qty"] is None else "zero" if a["qty"] == 0 else "some")
                    for a in x["actions"]
                )
    for kind in (("purchase", "some"), ("expedite", "some"), ("late", "some"), ("late", "zero"), ("late", "none"),
                 ("hold", "some"), ("hold", "zero"), ("verify", "none"), ("data", "none")):  # fmt: skip
        assert seen[kind] >= 5, (kind, seen)


def test_r035_the_rows_stand_by_affected_orders_then_by_the_earliest_need(c):
    asks = [("A", [5]), ("B", [9, 10, 11]), ("C", [3, 20]), ("D", [4, 20]), ("E", [])]
    orders = [order(f"MO/{code}{i}", day(d), line(1, code)) for code, days in asks for i, d in enumerate(days, 1)]
    orders = [
        *orders,
        order("MO/99", day(1), line(1, "E"), line(1, "A-ENOUGH")),
        order("MO/98", None, line(1, "BLIND")),
    ]
    stocks = [stock(0, code=code) for code, _ in asks[:4]] + [stock(9, code=x) for x in ("E", "A-ENOUGH", "BLIND")]
    use(orders, stocks, [receipt(1, NOV, "E")])
    # What nobody waits for stands last, by its code; also what nobody can know it of.
    assert [x["code"] for x in get(c, "shortages")["rows"]] == ["B", "C", "D", "A", "A-ENOUGH", "BLIND", "E"]
    assert row(c, "shortages", code="E")["actions"] == [{"kind": "late", "qty": 0}]
    assert row(c, "shortages", code="BLIND")["actions"] == [{"kind": "data", "qty": None}]


def test_p20_the_file_of_the_shortage_analysis_holds_the_rows_of_the_page_not_rounded(c, clock):  # noqa: F811
    clock(day(16))
    use(
        [
            order("MO/1", NOV, line("1.024", "007"), line("2.5", "007", "M"), line("3", "=1+1")),
            order("MO/2", day(20), line("1.0245", "007"), line("10.123456", "HELD"), line(4, "DIFFER")),
            order("MO/3", JAN, line("6.0005", "007"), line(2, "ABSENT"), line(1, "ZERO"), line(5, "HELD")),
        ],
        [stock("0.5", code="007"), stock("8.75", "5.5", code="HELD"), stock(0, incoming=9, code="DIFFER"),
         stock(3, code="ZERO"), stock(1, code="=1+1")],
        [receipt("0.333", date(2026, 11, 30), "007"), receipt("0.001", date(2026, 12, 2), "007"),
         receipt("2.2222", day(26), "007"), receipt(7, NOV, "ABSENT"), receipt(2, NOV, "ZERO"),
         receipt(4, day(17), "DIFFER"), receipt(1, NOV, "GONE")],
        cutoff=day(16),
    )  # fmt: skip
    names = {
        "purchase": "Purchase Required",
        "expedite": "Expedite Delivery",
        "late": "Late Delivery",
        "hold": "QC Hold Review",
    }
    columns = {"opening": "Usable Opening", "demand": "Demand of the Period", "incoming": "Incoming of the Period",
               "shortage": "Shortage of the Period", "closing": "Closing Balance", "waiting": "Orders Affected",
               "onHand": "On Hand", "held": "QC Hold Qty"}  # fmt: skip
    seen = Counter()
    for months in (1, 3, 6, 9, 12):
        said = get(c, "shortages", months=months)
        assert said["lateUnasked"] == 1
        rows = said["rows"][::-1]  # as somebody sorted them
        shown = "SEC item TEST-01, Purchase required, “007”"
        heads, lines_, notes, r = excel(c, "shortages", months, shown, [x["n"] for x in rows])
        assert heads[:4] == ("Material Code", "Material Description", "On Hand", "QC Hold Qty")
        each = [f"{first:%b %Y}" for first in map(date.fromisoformat, said["months"])]
        assert heads[4 : 4 + 3 * months] == tuple(
            f"{m} {name}{' + Backlog' if m == each[0] and name == 'Demand' else ''}" for m in each for name in ("Demand", "Incoming", "Balance")
        )  # fmt: skip
        assert len(lines_) == len(rows)
        for of, x in zip(lines_, rows, strict=True):
            assert (of["Material Code"], of["UoM"], of["Category"]) == (x["code"], x["uom"], x["category"])
            for k, name in columns.items():
                assert of[name] == ("unknown" if x[k] is None else x[k]), (months, x["code"], name)
            done = {a["kind"]: a["qty"] for a in x["actions"]}
            for k, name in names.items():
                # What is not to be done is 0. Not known: with a fault, or, to buy and to expedite, two totals that differ.
                unsure = x["fault"] or ("verify" in done and k in ("purchase", "expedite"))
                qty = done.get(k, None if unsure else 0)
                assert of[name] == ("unknown" if qty is None else qty), (x["code"], k)
                seen[k, done.get(k, "-") is None] += k in done
            assert of["Exceptions"] == (
                "Verify Supply" if "verify" in done else "Data Issue" if "data" in done else None
            )
            assert of["First Affected Start"] == (x["first"] and datetime.fromisoformat(x["first"]))
        # The months are those of Material Explorer, and their demand adds up to that of the page.
        listed = {x["n"]: x for x in get(c, "materials", months=months)["rows"]}
        for of, x in zip(lines_, rows, strict=True):
            y = listed[x["n"]]
            for i, m in enumerate(each):
                got = [of[f"{m} Demand{' + Backlog' if i == 0 else ''}"], of[f"{m} Incoming"], of[f"{m} Balance"]]
                want = [y["demand"][i], y["incoming"][i], y["balances"][i]]
                assert got == ["unknown" if q is None else q for q in want], (x["code"], m)
        assert notes["Shown"] == shown and notes["Rows"] == str(len(rows)) and notes["Report"] == "Shortage Analysis"
        assert notes["Snapshot date"] == "16 Dec 2026" and notes["Period"] == f"{each[0]} to {each[-1]}"
        assert notes["Plan revision"] == str(said["revision"]) and "counted twice" in notes["Shortage of the Period"]
        assert notes["Incoming"].startswith("Deliveries usable") and "nobody knows the day" in notes["Incoming"]
        sheet = openpyxl.load_workbook(io.BytesIO(r.content))["Data"]
        assert (
            sheet.freeze_panes == "C2"
            and sheet.auto_filter.ref == f"A1:{sheet.cell(1, len(heads)).column_letter}{len(rows) + 1}"
        )
        assert {cell.data_type for cell in sheet["A"]} == {"s"}  # “007” and “=1+1” are texts
    assert seen["late", True] and all(seen[k, False] for k in names), seen
    exact = row(c, "shortages", code="007", months=6)
    assert (exact["uom"], exact["demand"], exact["shortage"]) == ("KG", 8.049, 6.2073)
    assert [(a["kind"], a["qty"]) for a in exact["actions"]] == [
        ("purchase", 4.9928), ("expedite", 1.2145), ("late", 0.334),
    ]  # fmt: skip


def test_c5_many_made_up_plans_every_page_says_the_figures_of_the_ledger(c):
    seen = Counter()
    for seed in range(150):
        batch = keep(made_up(random.Random(seed)))
        for months in (1, 6, 12) if seed % 5 == 0 else (6,):
            store.lines.cache_clear()
            listed, short = get(c, "materials", months=months), get(c, "shortages", months=months)
            by_n = {s["n"]: s for s in short["rows"]}
            assert by_n.keys() == {x["n"] for x in listed["rows"]}
            for x in listed["rows"]:
                s = by_n[x["n"]]
                d = get(c, f"materials/{x['n']}", months=months)
                at = (seed, months, x["code"])
                assert x["disputed"] == d["disputed"], at
                for name, of in (
                    ("demand",) * 2,
                    ("incoming",) * 2,
                    ("dated",) * 2,
                    ("closing", "balances"),
                    ("gap", "gaps"),
                    ("fromStock",) * 2,
                ):
                    assert [m[name] for m in d["months"]] == x[of], (at, name)
                both = x.keys() & s.keys() & d.keys() - {"demand", "incoming"}
                assert all(x[k] == s[k] == d[k] for k in both - {"credit", "actions"}), at
                for name, of in (("demand",) * 2, ("incoming",) * 2, ("shortage", "gaps")):
                    assert s[name] == (None if None in x[of] else sum(x[of])), (at, name)
                assert s["closing"] == x["balances"][-1] and s["credit"] == x["credit"], at
                # The first who is affected, and how many: those of the rows of the ledger.
                hit = [n for n in d["needs"] if n["status"] in ("data", "short", "late") and n["qty"] > 0]
                if x["waiting"] is not None:
                    assert x["waiting"] == len({n["order"] for n in hit}), at
                assert x["first"] == min((n["start"] for n in hit), default=None), at
                asks = {
                    (o.group, o.sec)
                    for o in Order.objects.filter(batch=batch, ref__in=[n["order"] for n in d["needs"]])
                }
                assert {tuple(short["asks"][i].values()) for i in s["asks"]} == asks, at
                if x["older"] is not None:
                    assert x["older"] == sum(o["demand"] for o in d["olderDemand"]), at
                each = defaultdict(int)
                for n in d["needs"]:
                    if n["start"] < "2026-12-01":
                        each[n["start"][:7]] += n["qty"]
                    if n["fromStock"] is not None:
                        assert n["qty"] == n["fromStock"] + n["fromOverdue"] + n["fromDated"] + n["uncovered"], at
                assert {o["month"][:7]: o["demand"] for o in d["olderDemand"]} == each, at
                for r in d["receipts"]:
                    assert r["used"] == sum(o["qty"] for o in r["orders"]) and r["serves"] == len(r["orders"]), at
                    if r["counted"] and not d["fault"]:
                        assert r["qty"] == r["used"] + r["later"] + r["spare"], at
                        assert r["overdue"] or r["late"] == sum(o["qty"] for o in r["orders"] if o["waits"]), at
                    seen["later"] += bool(r["later"])
                if not d["fault"]:
                    # A month of its own misses what its orders miss at its end, the older ones with the first.
                    assert (
                        d["months"][0]["gap"] is None
                        or sum(o["left"][0] for o in d["olderDemand"]) <= d["months"][0]["gap"]
                    )
                    got = sum(n["fromStock"] for n in d["needs"])
                    assert x["fromStock"] == [None] * months or sum(x["fromStock"]) == got <= x["opening"], at
                    seen["still open"] += any(o["left"][0] > o["left"][-1] for o in d["olderDemand"])
                seen["fault" if d["fault"] else "good"] += 1
    assert all(seen[k] >= 5 for k in ("later", "still open", "fault", "good")), seen


def test_the_number_of_questions_to_the_database_does_not_grow(c):
    def asked(n):
        orders = [order(f"MO/{i}", day(5), line(5, f"A{i}"), line(5)) for i in range(n)]
        lots = [receipt(3, d, f"A{i}") for i in range(n) for d in (NOV, day(9))] + [
            receipt(3, day(9)) for _ in range(n)
        ]
        use(orders, [stock(0), *(stock(0, code=f"A{i}") for i in range(n))], lots)
        counts = []
        for path in ("materials", f"materials/{row(c)['n']}", "shortages", "materials/idle"):
            store.lines.cache_clear()
            with CaptureQueriesContext(connection) as q:
                get(c, path)
            counts.append(len(q))
        return counts

    few, many = asked(3), asked(40)
    assert few == many and max(many) <= 14, (few, many)


@pytest.mark.parametrize("path", ["materials/idle", "shortages"])
def test_who_may_ask_and_what_is_refused(c, client, path):
    use([order("MO/1", day(5), 5)], [stock(9)])
    assert client.get(f"/api/{path}", headers={"host": "localhost"}).status_code == 401
    revision = Site.objects.get().revision
    assert c.get(f"/api/{path}?revision={revision}").json()["revision"] == revision
    assert c.get(f"/api/{path}?revision={revision - 1}").json()["code"] == "stale"
    assert c.get(f"/api/{path}?q=%00").status_code == 400
    assert c.get("/api/shortages?months=13").status_code == 400
    assert post(c, "/api/shortages.xlsx", revision=revision, months=6, rows=[7]).status_code == 400
    assert person("reader", publish=False).get(f"/api/{path}").status_code == 200


# ------------------------------------------------------------ what the pages are built on

HEAD = """/**
 * What the server really answers about materials, of one small made-up plan. Written by backend/tests/test_material_book.py
 * and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_material_book.py -k answers
 */
import type { MaterialAnswers } from "./shape";

export const materialAnswers = """


def test_the_answers_the_pages_are_built_on_are_those_of_the_server(c):
    """A material of each kind: older demand that is carried on, one that differs from the stock report, one with a
    fault, one that is enough, one of which nothing can be read, and two that nobody asks for."""

    def asks(n, start, *lines_, product="[A] Transformer"):
        return order(f"P/MO/{n:05}", start, *lines_, product=product, so=f"S-{n}")

    def sent(name, qty, when, code="RM-01", **more):
        r = receipt(qty, when, code, ref=name, **more)
        r.po, r.supplier = ("", "") if name == "IN/3" else (f"PO-{name[-1]}", "Hexley Gauges")
        return r

    use(
        [
            asks(1, OCT, 30),
            asks(2, NOV, 80),
            asks(3, day(8), 12.5, line(4, "HELD"), line(3, "ABSENT"), line(6, "DIFFER"), product="[Z] Repair"),
            asks(8, day(5), line(5, "LATE"), line(3, "UNIT", "PC")),
            asks(4, day(20), 20, line(0, "ZERO"), product="[B] Substation"),
            asks(5, FEB, 40, line(2, "HELD")),
            asks(6, date(2027, 8, 2), 5),
            asks(7, None, line(5, "BLIND")),
        ],
        [stock(12, 2, 114), stock(5, 3, code="HELD"), stock(0, incoming=2, code="DIFFER"), stock(7, code="ZERO"),
         stock(8, code="BLIND"), stock(3, 1, code="LATE"), stock(4, code="UNIT"), stock(3, 1, code="IDLE-1"), stock(-2, code="IDLE-2")],
        [sent("IN/1", 40, NOV), sent("IN/2", 50, day(10)), sent("IN/3", 18, day(27)), sent("IN/4", 6, FEB),
         sent("IN/5", 9, day(9), uom="M"), sent("IN/6", 6, day(9), "DIFFER"),
         sent("IN/7", 9, day(9), "LATE"), sent("IN/8", 3, NOV, "ZERO"), sent("IN/9", 2, day(9), "UNIT", uom="PC")],
        references=[ref("A", "TEST-01", "TX"), ref("B", "TEST-02", "SUB")],
    )  # fmt: skip
    listed = get(c, "materials", months=6)
    said = {
        "list": listed,
        "detail": [get(c, f"materials/{x['n']}", months=6) for x in listed["rows"]],
        "idle": get(c, "materials/idle"),
        "shortages": get(c, "shortages", months=6),
        "cut": {},
    }
    # Other periods (T081): by week from the month of the files on, and the other two from January on.
    for by, start in (("week", "2026-12"), ("half", "2027-01"), ("month", "2027-01")):
        asked = {"by": by, "from": start, "months": 3}
        cut = get(c, "materials", **asked)
        some = [x["n"] for x in cut["rows"] if x["code"] in ("RM-01", "DIFFER", "BLIND")]
        said["cut"][by] = {"list": cut, "detail": [get(c, f"materials/{n}", **asked) for n in some]}
    # The way of a chart into a month (A090), as an address names each step.
    n = next(x["n"] for x in listed["rows"] if x["code"] == "RM-01")
    steps = [("2026-12", 4, "half"), ("2027-01", 4, "half"), ("2026-12", 2, "week"), ("2027-02", 2, "week"),
             ("2026-12", 1, "day"), ("2027-01", 1, "day"), ("2027-02", 1, "day"), ("2027-02", 1, "week")]  # fmt: skip
    said["near"] = {
        f"{start}.{months}.{by}": get(c, f"materials/{n}/near", by=by, months=months, **{"from": start})
        for start, months, by in steps
    }

    # The rows of the made-up files are counted over all tests of a run, so they are counted anew here.
    first = {r.n: i for i, r in enumerate(Receipt.objects.order_by("n"), start=2)}
    needs = {n: i for i, n in enumerate(Need.objects.order_by("n").values_list("n", flat=True), start=2)}
    orders = {n: i for i, n in enumerate(Order.objects.order_by("n").values_list("n", flat=True), start=2)}
    for d in [*said["detail"], *(d for cut in said["cut"].values() for d in cut["detail"])]:
        for r in d["receipts"]:
            r["n"] = first[r["n"]]
            for o in r["orders"]:
                o["n"] = orders[o["n"]]
        for n in d["needs"]:
            n["n"], n["orderN"] = needs[n["n"]], orders[n["orderN"]]
    now = f"{HEAD}{written(said)} satisfies MaterialAnswers;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    kept = FILE.read_text(encoding="utf-8") if FILE.exists() else ""
    differ = [x for x in now.splitlines() if x not in set(kept.splitlines())]
    assert now == kept, f"The answers changed. Write {FILE.name} again (see its top). First: {differ[:3]}"
