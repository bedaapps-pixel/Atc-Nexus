"""“Likely late”: the day a delivery likely comes by, and the orders that rest on the one it says."""

from datetime import date, timedelta
from io import BytesIO

import pytest
from openpyxl import load_workbook

from ahead import history
from ahead.likely import likely_day
from ahead.models import Learned, Line
from planning.models import Order
from tests.make import CUTOFF, line, order, receipt, stock
from tests.test_buying import use
from tests.test_server import person
from tests.test_steps import by, family

pytestmark = pytest.mark.django_db
SLOW, NEW, STEEL, BOARD = "Slow Steel", "New Boards", "CS-1", "PB-1"


@pytest.fixture(autouse=True)
def day(monkeypatch):
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)


@pytest.fixture
def c():
    return person()


def on(n):
    return CUTOFF + timedelta(days=n)


def past(who, *late):
    """So many deliveries of a supplier that came, each so many days after its first day."""
    Line.objects.bulk_create(
        Line(ref=f"OLD/{who}/{i}", supplier=who, code="RM", uom="KG", first_seen=on(-90), last_seen=on(d - 31),
             left=on(d - 30), first_due=on(-30), due=on(-30))
        for i, d in enumerate(late)
    )  # fmt: skip


def lot(due, code=STEEL, ref="IN/1", who=SLOW, qty=10):
    return by(receipt(qty, on(due), code, ref=ref), who, f"P-{ref}", ref)


def said(c):
    r = c.get("/api/likely")
    assert r.status_code == 200, r.json()
    return r.json()


def plan(*lots):
    return use(
        [
            order("MO/1", on(3), line(4, STEEL)),  # too late already by the day it says
            order("MO/2", on(8), line(3, STEEL)),
            order("MO/3", on(12), line(2, STEEL), line(1, BOARD)),
            order("MO/4", on(40), line(1, STEEL)),
        ],
        [stock(0, code=STEEL), stock(0, code=BOARD)],
        list(lots),
    )


def test_the_orders_that_rest_on_a_day_the_supplier_usually_misses(c):
    past(SLOW, *([10] * 10))
    plan(lot(5), lot(6, BOARD, "IN/2", NEW))
    x = said(c)
    steel, board = x["rows"]
    assert (steel["code"], steel["says"], steel["usual"], steel["likely"]) == (STEEL, str(on(5)), 10, str(on(15)))
    # In time on day 5, and not on day 15. MO/1 is late in any case, and MO/4 has time.
    assert [o["ref"] for o in steel["risk"]] == ["MO/2", "MO/3"] and "orders" not in steel
    assert steel["needs"] == str(on(3)) and x["orders"] == 2
    assert (board["usual"], board["likely"], board["risk"]) == (None, None, None)


def test_whom_another_delivery_covers_is_not_at_risk_and_who_waits_for_a_part_is(c):
    past(SLOW, *([10] * 10))
    use(
        [
            *family(on(8), on(5), line(2, "PL")),
            order("MO/3", on(8), line(3, STEEL)),
            order("MO/4", on(9), line(4, BOARD)),
        ],
        [stock(0, code=x) for x in (STEEL, BOARD, "PL")],
        [lot(5), lot(6, ref="IN/2", who=NEW), lot(5, BOARD, "IN/3"), lot(4, "PL", "IN/4")],
    )
    risk = {(r["code"], r["transfer"]): [o["ref"] for o in r["risk"] or ()] for r in said(c)["rows"]}
    assert risk[STEEL, "IN/1"] == []  # the one of the other supplier comes on day 6
    assert risk[BOARD, "IN/3"] == ["MO/4"]
    assert risk["PL", "IN/4"] == ["MO/2", "MO/1"]


def test_nothing_is_said_of_a_supplier_before_ten_deliveries(c):
    past(SLOW, *([10] * 9))
    past(NEW, 1, 2)
    plan(lot(5))
    x = said(c)
    assert (x["rows"][0]["likely"], x["orders"], x["needed"]) == (None, 0, 10)
    assert [(s["supplier"], s["usual"], len(s["days"])) for s in x["suppliers"]] == [(SLOW, None, 9), (NEW, None, 2)]


def test_the_supplier_who_is_latest_stands_first(c):
    past("On time", *([0] * 10))
    past(SLOW, *([10] * 10))
    past(NEW, 50)
    plan(lot(5))
    assert [s["supplier"] for s in said(c)["suppliers"]] == [SLOW, "On time", NEW]


def test_a_day_that_moved_already_is_not_moved_twice(c):
    past(SLOW, *([10] * 10))
    batch = plan(lot(5))
    while history.learn():
        pass
    assert Learned.objects.filter(batch=batch.pk).exists()
    plan(lot(9))
    x = said(c)
    # First told for day 5, so likely day 15, and not ten days after the new one.
    assert (x["rows"][0]["first"], x["rows"][0]["likely"], x["plans"]) == (str(on(5)), str(on(15)), 1)


def test_the_likely_day():
    d = lambda n: date(2027, 1, n)  # noqa: E731
    assert likely_day(d(10), d(10), 5) == d(15)
    assert likely_day(d(20), d(10), 5) == d(20)  # it says a later day itself
    assert likely_day(d(10), d(10), -3) == d(10)  # nobody is promised to be early
    assert likely_day(d(10), d(25), 5) == d(15)  # brought forward


def test_what_is_late_or_needed_by_nobody_is_not_there(c):
    past(SLOW, *([10] * 10))
    plan(lot(-3), lot(60, BOARD, "IN/5"), lot(5, "NOBODY", "IN/6"))
    codes = [x["code"] for x in said(c)["rows"]]
    assert STEEL not in codes and "NOBODY" not in codes


def test_it_changes_no_order(c):
    past(SLOW, *([10] * 10))
    batch = plan(lot(5))
    before = list(Order.objects.filter(batch=batch).order_by("n").values("n", "status", "ready", "late_days"))
    said(c)
    assert before == list(Order.objects.filter(batch=batch).order_by("n").values("n", "status", "ready", "late_days"))


def test_the_file_says_the_same(c):
    past(SLOW, *([10] * 10))
    plan(lot(5), lot(6, BOARD, "IN/2", NEW))
    x = said(c)
    asked = {"revision": x["revision"], "rows": [r["n"] for r in x["rows"]], "shown": "All"}
    r = c.post("/api/likely.xlsx", asked, content_type="application/json")
    assert r.status_code == 200, r.content
    book = load_workbook(BytesIO(r.content))
    head, *cells = book["Data"].iter_rows(values_only=True)
    rows = [dict(zip(head, row, strict=True)) for row in cells]
    assert (rows[0]["Orders That Take from It"], rows[0]["Deliveries Counted"], rows[0]["Quantity"]) == (4, 10, 10)
    assert rows[0]["Likely Day"].date() == on(15) and rows[0]["Which Orders"] == "MO/2, MO/3"
    assert rows[1]["Likely Day"] == "unknown" and rows[1]["Orders at Risk"] == "unknown"
    notes = {a.value: b.value for a, b in book.worksheets[1].iter_rows(max_col=2)}
    assert notes["Period"] == "All open deliveries"
