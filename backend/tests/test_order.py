"""One order (T054), one test for each line of its “Done when”, and the scenarios of the specification on this answer: C1,
C4, C7, C8, C30, C33, C44, A7, A8, A13, A38, A40, A46, p10 to p14 with the figures of pages 15, 16 and 41, p18."""

import random
from collections import Counter, defaultdict
from datetime import date

import pytest
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from engine.allocate import plan
from engine.model import Fault
from engine.readiness import family_of, linked
from engine.steps import Kind, waits
from planning import steps
from planning.models import Batch, Order, Part
from planning.order import NEXT
from tests.make import CUTOFF, day, fixture, order_row, receipt_row, stock_row
from tests.test_notes import give, said
from tests.test_orders import ASKS_FOR_PART, PART, VENDOR, keep, listed, of, panel, publish_before, stocks
from tests.test_server import fresh, more, person, post, publish  # noqa: F401
from tests.test_steps import made_up

pytestmark = pytest.mark.django_db
SHARES = ("need", "stock", "overdue", "dated", "late", "missing")


@pytest.fixture(autouse=True)
def today(monkeypatch):
    """The day on which it is read: the day of the files, unless a test sets another."""

    def is_(now):
        monkeypatch.setattr("planning.order.timezone.localdate", lambda: now)

    is_(CUTOFF)
    return is_


def look(c, ref, status=200):
    n = Order.objects.filter(ref=ref).order_by("-batch").values_list("n", flat=True)[0]
    r = c.get(f"/api/orders/{n}")
    assert r.status_code == status, r.content[:300]
    return r.json()


def one(files, ref="P/MO/1", put=publish):
    """The files published, and the order opened."""
    c = person()
    put(c, fixture(**files))
    return look(c, ref)


def shares(d):
    return [of(line, "code", *SHARES) for line in d["lines"]]


def kinds(d):
    return [t["kind"] for t in d["todo"]]


# ------------------------------------------------------------ the answer as a whole


def test_p41_p14_the_example_of_page_41():
    """5 KG to bring forward to 4 December, on two lines of one purchase order. Nothing to buy."""
    c = person()
    batch = publish(c)
    d = look(c, "P/MO/00002")
    n = Order.objects.get(batch=batch, ref="P/MO/00002").n
    assert set(d) == {"revision", "order", "todo", "lines", "noStart", "parts", "partOf", "note"}
    # What the list says of it is what the panel says of it.
    row = listed(c)["P/MO/00002"]
    assert d["order"] == {k: v for k, v in row.items() if k not in ("parentN", "held", "note")} and row["n"] == n
    assert (d["noStart"], d["parts"], d["partOf"], d["note"], d["revision"]) == ([], [], None, None, 1)
    assert d["lines"] == [
        {
            "row": n, "code": "RM-01", "name": "Test wire", "uom": "KG", "via": "", "need": 7, "stock": 2, "overdue": 0,
            "dated": 5, "late": 5, "missing": 0, "last": "2026-12-07", "noDay": False,
            "holds": True, "status": "late", "check": None,
        }
    ]  # fmt: skip
    assert d["todo"] == [
        {
            "key": VENDOR, "kind": "advance", "material": "RM-01", "name": "Test wire", "qty": qty, "uom": "KG",
            "held": 2, "by": "2026-12-04", "come": False, "supplier": "Test Vendor",
            "delivery": {
                "transfer": "TEST/IN/01", "po": "PO-01", "row": row_, "due": "2026-12-06", "usable": "2026-12-07",
            },
            "days": None, "still": False, "check": None,
        }
        for qty, row_ in ((4, 2), (1, 3))
    ]  # fmt: skip
    ready = look(c, "P/PCON/00001")
    assert (ready["order"]["status"], ready["todo"], ready["order"]["ready"]) == ("ready", [], "2026-12-01")


def test_t054_every_component_adds_up_page_16(today):
    """56 in stock, 40 on the 15th: 40, 16 and 4 late, 32 late, 4 in time and 4 that nobody has ordered."""
    today(day(8))
    files = dict(
        orders=[
            order_row("P/MO/1", day(8), 40),
            order_row("P/MO/2", day(10), 20),
            order_row("P/MO/3", day(10), 32),
            order_row("P/MO/4", day(30), 8),
        ],
        receipts=[receipt_row("IN/1", day(15), 40)],
        **stocks(RM_01=(56, 40)),
    )
    c = person()
    publish(c, fixture(**files), cutoff="2026-12-08")
    got = {i: shares(look(c, f"P/MO/{i}"))[0][1:] for i in (1, 2, 3, 4)}
    assert got == {1: (40, 40, 0, 0, 0, 0), 2: (20, 16, 0, 4, 4, 0), 3: (32, 0, 0, 32, 32, 0), 4: (8, 0, 0, 4, 0, 4)}
    assert all(need == a + b + c_ + e for need, a, b, c_, _, e in got.values())
    # The day to arrive by (R012, p10): the 9th for the 10th. For the 30th the 24th, as from the 25th on it is January.
    asked = [of(t, "kind", "qty", "by") for i in (2, 3, 4) for t in look(c, f"P/MO/{i}")["todo"]]
    assert asked == [("advance", 4, "2026-12-09"), ("advance", 32, "2026-12-09"), ("buy", 4, "2026-12-24")]
    assert look(c, "P/MO/2")["lines"][0]["last"] == "2026-12-16"


def test_c8_c33_the_cable_of_page_15_to_the_digit(today):
    today(day(16))
    lots = [receipt_row("IN/1", date(2026, 11, 26), 71000), receipt_row("IN/2", day(30), 7040.88)]
    files = dict(
        orders=[order_row("P/MO/1", day(20), 100497.25), order_row("P/MO/2", day(9, 1, 2027), 15135)],
        receipts=lots,
        **stocks(RM_01=(23616.84, 78040.88)),
    )
    c = person()
    publish(c, fixture(**files), cutoff="2026-12-16")
    a = look(c, "P/MO/1")
    assert shares(a) == [("RM-01", 100497.25, 23616.84, 71000, 5880.41, 5880.41, 0)]
    assert [of(t, "kind", "qty") for t in a["todo"]] == [("confirm", 71000), ("advance", 5880.41)]
    assert of(a["order"], "status", "unconfirmed", "why", "ready") == ("data", True, "date_unconfirmed", None)
    b = look(c, "P/MO/2")
    assert shares(b) == [("RM-01", 15135, 0, 0, 1160.47, 0, 13974.53)]


# ------------------------------------------------------------ what is not known


def test_a8_c4_nothing_is_made_up_and_each_fault_says_cause_file_row_and_what_to_do():
    """An order of 5 each: a code that is not in the stock, one in another unit, one without a quantity, no start."""
    files = dict(
        orders=[
            order_row("P/MO/1", day(3), 5, code="GONE"),
            order_row("P/MO/2", day(3), 5, code="METRE"),
            order_row("P/MO/3", day(3), 5, code="BLANK"),
            order_row("P/MO/4", None, 5),
            order_row("P/MO/5", day(3), 5, code="KEPT"),
        ],
        stock=[
            stock_row("METRE", 9, uom="M"),
            stock_row("BLANK", None),
            stock_row("RM-01", 9, 6),
            stock_row("KEPT", 9),
            stock_row("ELSE", 9),
        ],
        hold=[stock_row("KEPT", None)],
    )
    c = person()
    publish_before(c, fixture(**files))
    rows = {1: ("no_stock", "stock", None), 2: ("unit", "stock", 2), 3: ("stock_value", "stock", 3)}
    for i, (why, file, row) in (rows | {5: ("stock_value", "hold", 2)}).items():
        d = look(c, f"P/MO/{i}")
        [line], [todo] = d["lines"], d["todo"]
        # What it asks for is known; the shares are not, and are not 0.
        assert of(line, *SHARES, "last", "noDay") == (5, *[None] * 6, True)
        assert of(line["check"], "cause", "file", "row", "deliveries", "stockReport") == (why, file, row, None, None)
        assert todo["check"] == line["check"] and of(todo, "kind", "qty", "by", "held") == ("check", None, None, None)
        assert of(d["order"], "status", "why", "ready", "lateDays") == ("data", why, None, None)
        assert line["check"]["next"].endswith("then upload the files again.")
    assert "in KG" in look(c, "P/MO/2")["lines"][0]["check"]["next"]
    d = look(c, "P/MO/4")
    [todo] = d["todo"]
    assert of(todo["check"], "cause", "file", "row", "ref") == ("no_start", "orders", 5, "P/MO/4")
    assert (d["order"]["start"], d["order"]["ready"], d["lines"]) == (None, None, [])


def test_a40_zero_is_zero_five_is_five_and_what_is_not_known_is_empty():
    lines = [
        order_row("P/MO/1", day(5), 0, code="Z"),
        order_row(None, None, 0, code="F"),
        order_row(None, None, 5, code="F"),
        order_row(None, None, None, code="U"),
        order_row(None, None, 1, code="U"),
    ]
    d = one(dict(orders=lines, **stocks(Z=9, F=9, U=9)), put=publish_before)
    assert shares(d) == [
        ("U", None, None, None, None, None, None),  # it holds the order
        ("Z", 0, 0, 0, 0, 0, 0),
        ("F", 0, 0, 0, 0, 0, 0),
        ("F", 5, 5, 0, 0, 0, 0),
        ("U", 1, 1, 0, 0, 0, 0),
    ]
    assert [of(line, "noDay", "holds") for line in d["lines"]] == [(True, True)] + [(False, False)] * 4
    [todo] = d["todo"]
    assert of(todo, "kind", "material", "name", "qty") == ("check", "U", "Test wire", None)
    assert of(todo["check"], "cause", "file", "row", "ref") == ("no_quantity", "orders", 5, "P/MO/1")
    assert d["lines"][0]["check"] == todo["check"] and "lacks its quantity." in todo["check"]["next"]


def test_t054_every_component_that_cannot_be_read_is_named_with_all_it_lacks():
    lines = [
        order_row("P/MO/1", day(5), None, code="A", uom=None),
        order_row(None, None, 5, code="B", category=None),
        order_row(None, None, 5, code=None),
    ]
    d = one(dict(orders=lines, **stocks(A=9, B=9)), put=publish_before)
    assert [of(t["check"], "cause", "row") for t in d["todo"]] == [
        ("no_quantity", 2),
        ("no_category", 3),
        ("no_code", 4),
    ]
    assert len({t["key"] for t in d["todo"]}) == 1  # they are one thing that holds it
    assert "lacks its quantity and its unit." in d["todo"][0]["check"]["next"]
    assert [of(line, "code", "need") for line in d["lines"]] == [("A", None), ("B", None), ("", None)]


def test_t054_two_orders_with_one_turn_and_a_number_that_cannot_be_read():
    twin = [order_row("A/00007", day(3), 5), order_row("B/00007", day(3), 5)]
    c = person()
    publish(c, fixture(orders=twin))
    check = look(c, "A/00007")["lines"][0]["check"]
    assert of(check, "cause", "file", "row", "ref") == ("same_rank", "orders", 3, "B/00007")
    assert check["next"].startswith("B/00007 has the same number and day as A/00007.")
    publish(c, fixture(orders=[order_row("P/MO/first", day(3), 5)]))
    check = look(c, "P/MO/first")["lines"][0]["check"]
    assert of(check, "cause", "file", "row", "ref") == ("no_rank", "orders", 2, "P/MO/first")


def test_t054_every_fault_has_its_next_step():
    assert set(NEXT) == {*Fault, "incoming_differs", "no_components", "no_start", "start"}


def test_a011_p14_a_difference_shows_both_quantities_and_what_is_missing_stays_in_sight():
    """10 on the way, the stock report says 8 (R033)."""
    lots = [receipt_row("IN/1", day(4), 10)]
    lines = [order_row("P/MO/1", day(6), 10), order_row("P/MO/2", day(7), 5)]
    c = person()
    publish(c, fixture(orders=lines, receipts=lots, **stocks(RM_01=(0, 8))))
    for ref, share in (("P/MO/1", (10, 0, 0, 10, 0, 0)), ("P/MO/2", (5, 0, 0, 0, 0, 5))):
        d = look(c, ref)
        [line], [todo] = d["lines"], d["todo"]
        assert of(line, *SHARES) == share and line["noDay"]
        assert of(line["check"], "cause", "file", "row", "deliveries", "stockReport") == (
            "incoming_differs", "stock", 2, 10, 8,
        )  # fmt: skip
        assert (todo["kind"], todo["check"], d["order"]["ready"]) == ("check", line["check"], None)


def test_c43_a_late_delivery_is_asked_about_beside_the_difference():
    d = one(
        dict(
            orders=[order_row("P/MO/1", day(5), 10)],
            receipts=[receipt_row("IN/1", day(20, 11), 10)],
            **stocks(RM_01=(0, 8)),
        )
    )
    assert kinds(d) == ["check", "confirm"] and d["todo"][1]["qty"] == 10


def test_a46_a_shortage_that_is_known_stays_in_sight_under_a_fault():
    lines = [order_row("P/MO/1", day(3), 5), order_row(None, None, 5, code="RM-02")]
    d = one(dict(orders=lines, receipts=[receipt_row("IN/1", day(9), 1, code="ELSE")], stock=[
        stock_row("RM-01", 0), stock_row("ELSE", 1, 1)], hold=[stock_row("ELSE", 0)]))  # fmt: skip
    assert of(d["order"], "status", "why") == ("data", "no_stock")
    assert shares(d) == [("RM-02", 5, None, None, None, None, None), ("RM-01", 5, 0, 0, 0, 0, 5)]
    assert all(line["holds"] for line in d["lines"])
    assert [of(t, "kind", "material", "qty") for t in d["todo"]] == [("check", "RM-02", None), ("buy", "RM-01", 5)]


def test_r021_an_order_without_a_start_says_so_and_shows_no_half_of_its_components():
    """Its lines without a category or a code are known from what was found in the files, the others are not kept: the
    first alone would look like all it asks for. The same in the panel of the order it is a part of."""
    own = [order_row(None, None, 5, code="OWN", category=None), order_row(None, None, 2, code=None)]
    lines = [
        order_row("P/MO/1", day(9), 1, **ASKS_FOR_PART),
        order_row(None, None, 1),
        order_row("P/MO/2", None, 4, code="CU", source="P/MO/1", **PART),
        *own,
        order_row("P/MO/3", None, 4, code="CU"),
        *own,
    ]
    c = person()
    publish(c, fixture(orders=lines, **stocks(RM_01=1, CU=0, OWN=9)))
    for ref in ("P/MO/2", "P/MO/3"):
        d = look(c, ref)
        assert (d["lines"], d["noStart"]) == ([], [ref])
        assert of(d["order"], "status", "why", "start", "ready") == ("data", "no_start", None, None)
        assert [t["check"]["cause"] for t in d["todo"]] == ["no_start"]
    top = look(c, "P/MO/1")
    assert [of(line, "code", "via", "holds") for line in top["lines"]] == [("RM-01", "", False)]
    assert (top["noStart"], top["order"]["why"]) == (["P/MO/2"], "no_start")
    assert [of(t["check"], "cause", "ref") for t in top["todo"]] == [("no_start", "P/MO/2")]


# ------------------------------------------------------------ the components


def test_a13_c7_two_equal_lines_are_two_lines_and_one_thing_to_do():
    lines = [order_row("P/MO/1", day(3), 10), order_row(None, None, 10)]
    lots = [receipt_row("IN/1", day(9), 1, code="ELSE")]
    d = one(dict(orders=lines, receipts=lots, **stocks(RM_01=5)))
    assert shares(d) == [("RM-01", 10, 5, 0, 0, 0, 5), ("RM-01", 10, 0, 0, 0, 0, 10)]
    assert [of(t, "kind", "qty") for t in d["todo"]] == [("buy", 15)]


def test_c44_c8_the_components_own_code_and_quantity_stand_and_not_those_of_the_bom():
    line = order_row("P/MO/1", day(3), 200, code="X") | {
        "Components/BoM Line/Component": "[OTHER] Another", "Components/BoM Line": "OTHER",
        "Components/Quantity To Consume": 7, "Components/Quantity": 9,
    }  # fmt: skip
    d = one(dict(orders=[line], **stocks(X=200)))
    assert shares(d) == [("X", 200, 200, 0, 0, 0, 0)] and d["order"]["status"] == "ready"


def test_a7_p12_the_day_it_can_start_is_the_one_of_its_last_material():
    lines = [order_row("P/MO/1", day(3), 5), order_row(None, None, 5, code="RM-02")]
    lots = [receipt_row("IN/1", day(4), 5, code="RM-02")]
    d = one(dict(orders=lines, receipts=lots, **stocks(RM_01=5, RM_02=(0, 5))))
    assert of(d["order"], "ready", "lateDays", "why") == ("2026-12-05", 2, "")
    assert [of(line, "code", "last", "noDay", "holds") for line in d["lines"]] == [
        ("RM-02", "2026-12-05", False, True),
        ("RM-01", None, False, False),
    ]


def test_p12_without_a_day_it_says_which_component_has_none():
    lines = [
        order_row("P/MO/1", day(3), 5),
        order_row(None, None, 5, code="LATE"),
        order_row(None, None, 5, code="BUY"),
        order_row(None, None, 5, code="WAY"),
        order_row(None, None, 0, code="GONE"),  # asks for nothing, so it holds nothing
    ]
    lots = [receipt_row("IN/1", day(20, 11), 5, code="LATE"), receipt_row("IN/2", day(9), 5, code="WAY")]
    d = one(dict(orders=lines, receipts=lots, **stocks(RM_01=5, LATE=(0, 5), BUY=0, WAY=(0, 5))))
    assert of(d["order"], "ready", "lateDays") == (None, None)
    assert [line["code"] for line in d["lines"] if line["noDay"]] == ["LATE", "BUY"]


def test_c1_the_start_decides_and_not_the_end():
    """An order whose Start has passed is asked for as soon as possible: never for a day that is over (p14)."""
    lines = [order_row("P/MO/1", day(20, 11), 5) | {"End": day(20)}, order_row("P/MO/2", day(5), 5)]
    c = person()
    publish(c, fixture(orders=lines, **stocks(RM_01=0), receipts=[receipt_row("IN/1", day(9), 1, code="ELSE")]))
    old, new = look(c, "P/MO/1"), look(c, "P/MO/2")
    assert (old["todo"][0]["by"], old["order"]["passed"], old["order"]["old"]) == (None, 11, False)
    assert new["todo"][0]["by"] == "2026-12-04"


def test_r012_the_day_to_arrive_by_is_measured_from_the_day_it_is_read(today):
    c = person()
    publish(c)
    for now, by in ((day(4), "2026-12-04"), (day(5), None)):
        today(now)
        assert {t["by"] for t in look(c, "P/MO/00002")["todo"]} == {by}


def test_p14_a_delivery_whose_day_has_come_since_the_files_is_not_to_be_brought_forward(today):
    """Files of the 1st, a delivery of the 3rd for a Start of the 2nd and one of the 9th for the same. Read on the 2nd
    both are to come as soon as possible. From the 3rd on the first was due: has it left, and when does it arrive?"""
    lines = [order_row("P/MO/1", day(2), 5, code="SOON"), order_row(None, None, 5, code="LATER")]
    lots = [receipt_row("IN/1", day(3), 5, code="SOON"), receipt_row("IN/2", day(9), 5, code="LATER")]
    c = person()
    publish(c, fixture(orders=lines, receipts=lots, **stocks(SOON=(0, 5), LATER=(0, 5))))
    for now, came in ((day(2), False), (day(3), True), (day(5), True)):
        today(now)
        assert [of(t, "kind", "material", "by", "come", "days") for t in look(c, "P/MO/1")["todo"]] == [
            ("advance", "SOON", None, came, None),
            ("advance", "LATER", None, False, None),
        ]


# ------------------------------------------------------------ the parts


def test_a38_c30_p13_the_copper_of_a_part_stands_under_the_order_above_and_names_the_part():
    lines = [
        order_row("P/MO/1", day(9), 1, **ASKS_FOR_PART),
        order_row(None, None, 1),
        order_row("P/MO/2", day(2), 5, code="CU", source="P/MO/1", **PART),
    ]
    c = person()
    lots = [receipt_row("IN/1", day(9), 1, code="ELSE")]
    publish(c, fixture(orders=lines, receipts=lots, **stocks(RM_01=1, CU=0)))
    top, part = look(c, "P/MO/1"), look(c, "P/MO/2")
    # The frame itself is no material: only the wire and the copper are there, each once.
    assert [of(line, "code", "via", "need", "missing") for line in top["lines"]] == [
        ("CU", "P/MO/2", 5, 5),  # what holds it stands first, wherever it is
        ("RM-01", "", 1, 0),
    ]
    assert [of(line, "code", "via") for line in part["lines"]] == [("CU", "")]
    n = {o: d["order"]["n"] for o, d in (("P/MO/1", top), ("P/MO/2", part))}
    assert (
        top["parts"] == [{"n": n["P/MO/2"], "ref": "P/MO/2", "sec": "TEST-01", "status": "short", "unconfirmed": False}]
        and top["partOf"] is None
    )
    assert (
        part["partOf"] == {"n": n["P/MO/1"], "ref": "P/MO/1", "sec": "TEST-01", "status": "short", "unconfirmed": False}
        and part["parts"] == []
    )
    # By the Start of the part: that is when the copper is needed.
    assert [of(t, "kind", "qty", "by") for t in top["todo"]] == [("buy", 5, "2026-12-01")]


def test_c4_p18_every_component_says_its_row_in_the_file_and_every_part_its_sec_item():
    """Also one of a part, and one that cannot be read. The first row of the file holds its heads."""
    lines = [
        order_row("P/MO/1", day(9), 1, **ASKS_FOR_PART),  # row 2
        order_row(None, None, 1),
        order_row(None, None, 3, code="CU", uom=None),  # row 4: no unit
        order_row("P/MO/2", day(2), 5, code="CU", source="P/MO/1", **PART),  # row 5
    ]
    lots = [receipt_row("IN/1", day(9), 1, code="ELSE")]
    d = one(dict(orders=lines, receipts=lots, **stocks(RM_01=1, CU=0)), put=publish_before)
    assert d["order"]["n"] == 2
    assert {(line["row"], line["code"], line["via"]) for line in d["lines"]} == {
        (3, "RM-01", ""), (4, "CU", ""), (5, "CU", "P/MO/2"),
    }  # fmt: skip
    assert [(x["ref"], x["sec"]) for x in d["parts"]] == [("P/MO/2", "TEST-01")]


def test_r023_what_an_order_and_its_part_both_lack_is_one_thing_by_the_earlier_start():
    lines = [
        order_row("P/MO/1", day(9), 1, **ASKS_FOR_PART),
        order_row(None, None, 4),
        order_row("P/MO/2", day(4), 6, source="P/MO/1", **PART),
    ]
    d = one(dict(orders=lines, receipts=[receipt_row("IN/1", day(9), 1, code="ELSE")], **stocks(RM_01=0)))
    assert [of(t, "kind", "qty", "by") for t in d["todo"]] == [("buy", 10, "2026-12-03")]
    assert [of(line, "code", "via", "missing") for line in d["lines"]] == [("RM-01", "", 4), ("RM-01", "P/MO/2", 6)]


def test_r022_a_component_that_cannot_be_read_stands_at_its_own_order():
    lines = [
        order_row("P/MO/1", day(9), 1, **ASKS_FOR_PART),
        order_row(None, None, 5, code="OWN", category=None),
        order_row("P/MO/2", day(4), 5, code="BELOW", category=None, source="P/MO/1", **PART),
    ]
    c = person()
    publish(c, fixture(orders=lines, **stocks(OWN=9, BELOW=9)))
    top, part = look(c, "P/MO/1"), look(c, "P/MO/2")
    assert [of(line, "code", "via") for line in top["lines"]] == [("OWN", ""), ("BELOW", "P/MO/2")]
    assert [of(line, "code", "via") for line in part["lines"]] == [("BELOW", "")]
    asked = [(t["material"], t["check"]["ref"]) for t in top["todo"]]
    assert asked == [("OWN", "P/MO/1"), ("BELOW", "P/MO/2")]


def test_t054_parts_that_go_round_are_each_named_once():
    c = person()
    batch = publish(c, fixture(**panel()))
    n = dict(Order.objects.filter(batch=batch).values_list("ref", "n"))
    Part.objects.create(batch=batch, n=99, parent_n=n["P/MO/3"], child_n=n["P/MO/1"])
    assert [p["ref"] for p in look(c, "P/MO/1")["parts"]] == ["P/MO/2", "P/MO/3"]


def test_t054_an_order_without_a_material_says_whether_it_asks_for_zero():
    files = dict(orders=[order_row("P/MO/1", day(5), 0), order_row("P/MO/2", day(5), 1, **ASKS_FOR_PART)])
    c = person()
    publish(c, fixture(**files, **stocks(RM_01=9)))
    rows = listed(c)
    for ref in ("P/MO/1", "P/MO/2"):
        d = look(c, ref)
        assert (d["order"]["status"], d["todo"], d["order"]["why"]) == ("none", [], rows[ref]["why"])
    assert rows["P/MO/1"]["why"] != rows["P/MO/2"]["why"]


def test_p13_every_part_below_is_named_and_what_holds_one_of_them():
    c = person()
    publish(c, fixture(**panel()))
    top = look(c, "P/MO/1")
    assert [p["ref"] for p in top["parts"]] == ["P/MO/2", "P/MO/3"]
    assert [of(line, "code", "via", "overdue") for line in top["lines"]] == [("STEEL", "P/MO/3", 5)]
    middle = look(c, "P/MO/2")
    assert ([p["ref"] for p in middle["parts"]], middle["partOf"]["ref"]) == (["P/MO/3"], "P/MO/1")


def test_r021_r022_a_fault_of_a_part_names_that_part():
    lines = [
        order_row("P/MO/1", day(5), 1, **ASKS_FOR_PART),
        order_row("P/MO/2", day(4), code=None, source="P/MO/1", **PART),
        order_row("P/MO/3", day(5), 1, so="S-3", **ASKS_FOR_PART),
        order_row("P/MO/4", day(10), 5, so="S-3", source="P/MO/3", **PART),
    ]
    c = person()
    publish(c, fixture(orders=lines, receipts=[receipt_row("IN/1", day(8), 5)], **stocks(RM_01=(0, 5))))
    [todo] = look(c, "P/MO/1")["todo"]
    assert of(todo["check"], "cause", "file", "row", "ref") == ("no_components", "orders", 3, "P/MO/2")
    d = look(c, "P/MO/3")
    assert of(d["order"], "status", "ready", "lateDays") == ("late", "2026-12-09", 4)
    [todo] = d["todo"]
    assert todo["kind"] == "start" and of(todo["check"], "cause", "row", "ref") == ("start", 5, "P/MO/4")
    assert todo["check"]["next"].startswith("P/MO/4 starts after P/MO/3, the order it is made for.")
    assert look(c, "P/MO/4")["todo"] == []  # for itself it is in time


# ------------------------------------------------------------ what to do


def test_t054_stock_on_quality_hold_is_named_with_what_is_to_be_bought():
    lines = [order_row("P/MO/1", day(5), 90, code="HELD"), order_row(None, None, 9, code="MORE")]
    lots = [receipt_row("IN/1", day(9), 1, code="ELSE")]
    stock = [stock_row("HELD", 50), stock_row("MORE", 5), stock_row("ELSE", 0, 1)]
    hold = [stock_row("HELD", 20), stock_row("MORE", 20)]
    d = one(dict(orders=lines, receipts=lots, stock=stock, hold=hold))
    # Of 20 on hold with 5 on hand only 5 can be let go.
    assert [of(t, "kind", "material", "qty", "held") for t in d["todo"]] == [
        ("buy", "HELD", 60, 20),
        ("buy", "MORE", 9, 5),
    ]
    assert list(d["todo"][0]).index("held") < list(d["todo"][0]).index("by")


@pytest.mark.parametrize(("days", "still"), [(60, False), (61, True)])
def test_r029_more_than_60_days_late_asks_whether_it_is_still_coming(days, still):
    due = date.fromordinal(CUTOFF.toordinal() - days)
    lots = [receipt_row("IN/1", due, 5)]
    d = one(dict(orders=[order_row("P/MO/1", day(5), 5)], receipts=lots, **stocks(RM_01=(0, 5))))
    [todo] = d["todo"]
    assert of(todo, "kind", "days", "still", "by") == ("confirm", days, still, "2026-12-04")
    assert todo["come"] is False  # late by the files already: its days say so
    assert todo["delivery"] == {
        "transfer": "IN/1", "po": "PO-01", "row": 2, "due": due.isoformat(), "usable": None,
    }  # fmt: skip


def test_t054_what_one_answer_settles_stands_together():
    def lot(n, when, code, who):
        return receipt_row(f"IN/{n}", when, 5, code=code) | {"Contact": who}

    late, soon = day(20, 11), day(9)
    lines = [order_row("P/MO/1", day(5), 5, code=x) if x == "A" else order_row(None, None, 5, code=x) for x in "ABCDE"]
    lots = [lot(1, soon, "A", "North"), lot(2, late, "B", "South"), lot(3, late, "C", "North")]
    lots.append(lot(4, day(9, 11), "D", "North"))
    d = one(dict(orders=lines, receipts=lots, **stocks(A=(0, 5), B=(0, 5), C=(0, 5), D=(0, 5), E=0)))
    assert [of(t, "supplier", "kind", "material") for t in d["todo"]] == [
        ("South", "confirm", "B"),
        ("North", "confirm", "D"),  # the one that is late for longer first
        ("North", "confirm", "C"),
        ("North", "advance", "A"),
        ("", "buy", "E"),  # an uncovered line is less severe than a delivery without a day (p12)
    ]
    assert [(line["code"], line["holds"]) for line in d["lines"]] == [(x, True) for x in "BCDEA"]


def test_p12_a_line_stands_by_the_most_severe_thing_that_holds_it():
    """The first hangs on a late delivery and has another that comes too late, the second on a late one alone."""
    lines = [order_row("P/MO/1", day(5), 5, code="TWO"), order_row(None, None, 5, code="ONE")]
    lots = [
        receipt_row("IN/1", day(20, 11), 2, code="TWO"),
        receipt_row("IN/2", day(9), 3, code="TWO"),
        receipt_row("IN/3", day(20, 11), 5, code="ONE"),
    ]
    d = one(dict(orders=lines, receipts=lots, **stocks(TWO=(0, 5), ONE=(0, 5))))
    assert [of(line, "code", "overdue", "late") for line in d["lines"]] == [("TWO", 2, 3), ("ONE", 5, 0)]


def test_p18_the_panel_says_all_that_stands_in_the_row_and_the_reason():
    c, reader = person(), person("reader", publish=False)
    publish(c)
    give(c, "P/MO/00002", choice="postponed", words="To January")
    d, row = look(reader, "P/MO/00002"), listed(reader)["P/MO/00002"]
    assert d["note"] == row["note"] and d["note"]["words"] == "To January"
    assert {t["key"] for t in d["todo"]} == {w["key"] for w in row["held"]}


# ------------------------------------------------------------ against the calculation


def with_holes(r):
    """A made-up plan in which some lines lack their quantity, unit or code."""
    inputs = made_up(r)
    for o in inputs.orders:
        for c in o.components:
            if c.category.startswith("Raw") and r.random() < 0.05:
                setattr(c, *r.choice((("qty", None), ("uom", ""), ("code", ""))))
    return inputs


def test_t054_c4_every_order_of_sixty_made_up_plans_is_what_the_calculation_says():
    c = person()
    seen = Counter()
    for seed in range(60):
        inputs = with_holes(random.Random(seed))
        p = plan(inputs)
        keep(p, inputs.stock)
        orders, held = [r.order for r in p.orders], waits(p)
        children, by_order = linked(orders), defaultdict(list)
        for m in p.pools.values():
            for need in m.needs:
                by_order[need.order.row].append((m, need))
        rows = listed(c, "months=12")
        for r in p.orders:
            d = c.get(f"/api/orders/{r.order.row}").json()
            family = family_of(r.order, children)
            assert [x["ref"] for x in d["parts"]] == [x.ref for x in family[1:]]
            assert (d["partOf"] or {"n": None})["n"] == rows[r.order.ref]["parentN"]
            want = []
            for o in family:
                for m, x in sorted(by_order[o.row], key=lambda pair: pair[1].component.row):
                    parts = (x.from_stock, x.from_overdue, x.from_dated, x.late, x.uncovered)
                    want.append((m.code, "" if o is r.order else o.ref, x.qty, *(parts if not m.fault else [None] * 5)))
            read = [line for line in d["lines"] if line["need"] is not None]
            assert Counter(of(line, "code", "via", *SHARES) for line in read) == Counter(want), seed
            # What holds it stands first, and the rest as in the file, those of its parts after its own.
            holds = [line["holds"] for line in d["lines"]]
            assert holds == sorted(holds, reverse=True)
            rest = [of(line, "code", "via", *SHARES) for line in d["lines"] if not line["holds"]]
            left = iter(want)
            assert all(line in left for line in rest), seed
            about = {id(w.need.component) for w in held[r.order.row] if w.need}
            unread = sum(line["need"] is None for line in d["lines"])
            assert sum(holds) == len(about) + unread
            head = rows[r.order.ref]
            assert d["order"] == {k: v for k, v in head.items() if k not in ("parentN", "held", "note")}, seed
            assert [t["key"] for t in d["todo"]][:1] == [w["key"] for w in head["held"]][:1]
            for line in read:
                if line["stock"] is not None:
                    assert line["need"] == line["stock"] + line["overdue"] + line["dated"] + line["missing"]
            # Everything that holds it is said, with the same quantity, and nothing else.
            asked, told = Counter(), Counter()
            for w in held[r.order.row]:
                asked[w.key, w.kind] += w.qty or 0
            for t in d["todo"]:
                told[t["key"], t["kind"]] += t["qty"] or 0
                assert (t["check"] is not None) == (t["kind"] in (Kind.CHECK, Kind.START))
                seen[t["check"]["cause"] if t["check"] else t["kind"]] += 1
            assert (told, set(told)) == (asked, set(asked)), seed
            # A day, or a component without one, or a fault of an order in it; an order without a material has neither.
            why = any(line["noDay"] for line in d["lines"]) or any(
                t["check"] and t["check"]["cause"] in ("no_start", "no_components") for t in d["todo"]
            )
            assert (d["order"]["ready"] is None) == (why or d["order"]["status"] == "none"), (seed, r.order.ref)
            # Of an order without a Start nothing is said but that, here and where it is a part (R021).
            unknown = [o for o in family if o.components and not o.start]
            assert d["noStart"] == [o.ref for o in unknown]
            assert not {o.ref for o in unknown} & {line["via"] or r.order.ref for line in d["lines"]}, seed
            seen[f"state {d['order']['status']}"] += 1
            seen["no start"] += bool(unknown)
    causes = {"no_start", "no_components", "no_quantity", "no_unit", "no_code", "start", "no_stock", "incoming_differs"}
    assert seen["no start"]
    assert {x for x in seen if x[:5] != "state"} == causes | {"buy", "confirm", "advance", "no start"}, seen
    assert len([x for x in seen if x[:5] == "state"]) == 6


# ------------------------------------------------------------ what is refused


def test_t054_an_order_that_is_not_in_the_plan_is_gone():
    c = person()
    assert said(c.get("/api/orders/2"))[:2] == (404, "no_plan")
    publish(c)
    kept = Order.objects.order_by("-n").first().n
    publish(c, fixture(orders=[order_row("P/MO/1", day(3), 5)]))
    for n in (kept, 999, 0, 10**30):  # the first is in the plan before
        assert said(c.get(f"/api/orders/{n}")) == (404, "gone", "This order is not in the plan.")
    assert c.get("/api/orders/-1").status_code == c.get("/api/orders/x").status_code == 404


def test_t054_the_same_refusals_as_the_list():
    c = person()
    batch = publish(c)
    n = Order.objects.filter(batch=batch).first().n
    assert said(c.get(f"/api/orders/{n}?revision=0"))[:2] == (409, "stale")
    assert said(Client(headers={"host": "localhost"}).get(f"/api/orders/{n}"))[:2] == (401, "sign_in")
    assert post(c, f"/api/orders/{n}").status_code == 405
    for rules, code in ((0, "steps_pending"), (steps.CANNOT, "steps_never")):
        Batch.objects.filter(pk=batch.pk).update(rules=rules)
        assert said(c.get(f"/api/orders/{n}?revision=1"))[:2] == (409, code)


def test_t054_the_plans_beside_it_say_nothing_and_no_line_asks_the_database(django_assert_num_queries):
    c = person()
    batch = publish(c, fixture(**panel()))
    before = look(c, "P/MO/1")
    with CaptureQueriesContext(connection) as few:
        look(c, "P/MO/1")
    count = len(few)
    top, *rest = panel()["orders"]
    more_ = [order_row(None, None, 1, code=f"A-{i:02}") for i in range(40)]
    lots = [receipt_row("IN/1", day(9), 5, code="STEEL")]
    has = stocks(RM_01=9, STEEL=(0, 5), **{f"A_{i:02}": i % 2 for i in range(40)})
    publish(c, fixture(orders=[top, *more_, *rest], receipts=lots, **has))
    with django_assert_num_queries(count):
        d = look(c, "P/MO/1")
    assert len(d["lines"]) == 41 and len(d["todo"]) == 21
    post(c, f"/api/plans/{batch.pk}/use", revision=2)
    n = Order.objects.get(batch=batch, ref="P/MO/1").n
    assert c.get(f"/api/orders/{n}").json() == before | {"revision": 3}


# ------------------------------------------------------------ the map of an order


def test_t131_the_map_is_the_answer_of_the_order_with_what_each_delivery_gives(today):
    """Page 16 again: 4 of the 20 come from the delivery of the 15th, too late for the 10th."""
    today(day(8))
    lines = [order_row("P/MO/1", day(8), 40), order_row("P/MO/2", day(10), 20), order_row("P/MO/4", day(30), 8)]
    lots = [receipt_row("IN/1", day(15), 8)]
    c = person()
    publish(c, fixture(orders=lines, receipts=lots, **stocks(RM_01=(56, 8))), cutoff="2026-12-08")
    for ref, qty, holds in (("P/MO/2", 4, True), ("P/MO/4", 4, False)):
        d = look(c, ref)
        r = c.get(f"/api/orders/{d['order']['n']}/map").json()
        given, ties = r.pop("gives"), r.pop("ties")
        assert (r, ties) == (d, [])
        assert given == [
            {
                "row": d["lines"][0]["row"], "key": VENDOR, "supplier": "Test Vendor", "transfer": "IN/1", "po": "PO-01",
                "due": "2026-12-15", "usable": "2026-12-16", "days": None, "qty": qty, "late": holds, "waits": holds,
            }
        ]  # fmt: skip
    one_ = Order.objects.get(ref="P/MO/1").n
    assert c.get(f"/api/orders/{one_}/map").json()["gives"] == []  # all of it is there
    assert c.get("/api/orders/9999/map").status_code == 404


def test_t131_what_deliveries_give_adds_up_to_the_shares_of_every_component():
    c = person()
    publish(c, fixture(**panel()))
    for n in Order.objects.values_list("n", flat=True):
        d = c.get(f"/api/orders/{n}/map").json()
        given = Counter()
        for g in d["gives"]:
            given[g["row"], g["days"] is not None] += g["qty"]
        for line in d["lines"]:
            if line["overdue"] is not None:
                assert (given[line["row"], True], given[line["row"], False]) == (line["overdue"], line["dated"])


def test_t131_a_delivery_after_the_start_is_late_also_where_nobody_is_asked_for_an_earlier_day(today):
    """The two files disagree (C43), so there is a check and no "bring it forward": it comes too late all the same."""
    today(day(8))
    c = person()
    lots = [receipt_row("IN/1", day(15), 8)]
    lines = [order_row("P/MO/1", day(10), 4), order_row("P/MO/2", day(30), 4)]
    publish(c, fixture(orders=lines, receipts=lots, **stocks(RM_01=(0, 5))), cutoff="2026-12-08")
    for ref, late in (("P/MO/1", True), ("P/MO/2", False)):
        d = c.get(f"/api/orders/{Order.objects.get(ref=ref).n}/map").json()
        assert {t["kind"] for t in d["todo"]} == {"check"}
        assert [(g["usable"], g["late"], g["waits"]) for g in d["gives"]] == [("2026-12-16", late, False)]


def test_t131_a_delivery_is_late_when_it_comes_after_the_start_of_any_order_above_the_part():
    """The order starts on the 12th, its part on the 8th and the part of that on the 20th: steel of the 11th is too late."""
    c = person()
    files = panel()
    leg = dict(code="STEEL", source="P/MO/2", kind="Semi-FG / Frame", product="[FR-2] Leg")
    files["orders"][2] = order_row("P/MO/3", day(20), 5, **leg)
    files["receipts"] = [receipt_row("IN/1", day(10), 5, code="STEEL")]
    publish(c, fixture(**files))
    for ref in ("P/MO/1", "P/MO/2"):
        d = c.get(f"/api/orders/{Order.objects.get(ref=ref).n}/map").json()
        assert [(g["usable"], g["late"]) for g in d["gives"]] == [("2026-12-11", True)]


def test_t131_a_part_waits_for_a_day_or_for_the_files_as_the_list_says_it(today):
    """The part waits for an overdue delivery through its own part alone: nothing of it is to be put right."""
    today(day(8))
    c = person()
    files = panel()
    files["receipts"] = [receipt_row("IN/1", date(2026, 11, 20), 50, code="STEEL")]
    publish(c, fixture(**files))
    said = {r["ref"]: r["unconfirmed"] for r in c.get("/api/orders?revision=1&months=12").json()["rows"]}
    parts = {}
    for n in Order.objects.values_list("n", flat=True):
        d = c.get(f"/api/orders/{n}/map").json()
        parts |= {p["ref"]: p["unconfirmed"] for p in (*d["parts"], d["partOf"]) if p}
    assert parts and parts == {ref: said[ref] for ref in parts}
    assert any(parts.values())


def test_t131_the_map_says_which_order_each_part_is_made_for():
    c = person()
    publish(c, fixture(**panel()))
    n = dict(Order.objects.values_list("ref", "n"))
    d = c.get(f"/api/orders/{n['P/MO/1']}/map").json()
    parents = dict(Part.objects.values_list("child_n", "parent_n"))
    ref = {v: k for k, v in n.items()}
    assert d["ties"] == [{"ref": p["ref"], "to": ref[parents[p["n"]]]} for p in d["parts"]] and d["ties"]
