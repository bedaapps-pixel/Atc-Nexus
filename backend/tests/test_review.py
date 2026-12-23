"""What the five readers of review 1 found (docs/review), each with the case they saw it in."""

import threading
from datetime import date

import pytest
from django.db import connection

from planning.models import Site, User
from tests.make import ORDER_COLUMNS, book, fixture, order_row, receipt_row, stock_row
from tests.test_acceptance import refused
from tests.test_server import DAY, fresh, more, one, person, post, publish, send, work  # noqa: F401

pytestmark = pytest.mark.django_db
OTHERS = {"hold": [stock_row("RM-02", 0)]}


def files(orders=(), stock=(), receipts=(), hold=()):
    return fixture(
        orders=list(orders) or [order_row("P/MO/00001", date(2026, 12, 9), 7)],
        stock=[*stock, stock_row("RM-02", 0)],
        hold=list(hold) or OTHERS["hold"],
        receipts=list(receipts) or [receipt_row("IN/99", date(2026, 12, 15), 5, code="RM-02")],
    )


# ------------------------------------------------------------ T044: what stands in the files is said


@pytest.mark.parametrize(("uom", "why"), [("M", "unit"), ("", "no_quantity")])
def test_t044_a_delivery_in_another_unit_stands_at_its_material(uom, why):
    row, d = one(
        person(), files(stock=[stock_row("RM-01", 0)], receipts=[receipt_row("IN/01", date(2026, 12, 5), 7, uom=uom)])
    )
    assert row["shortFrom"] == "2026-12-01"
    assert [(r["ref"], r["counted"], r["whyNot"], r["uom"], r["qty"]) for r in d["receipts"]] == [
        ("IN/01", False, why, uom, 7)
    ]


def test_t044_a_hold_without_a_unit_is_not_taken_for_the_unit_of_the_stock():
    c = person()
    row, d = one(c, files(stock=[stock_row("RM-01", 10)], hold=[stock_row("RM-01", 4, uom="")]))
    assert row["conditions"] == ["check"] and d["fault"] == "stock_value" and row["opening"] is None
    found = c.get("/api/findings?kind=stock_value").json()["rows"]
    assert [(f["role"], f["row"], f["code"]) for f in found] == [("hold", 2, "RM-01")]


def test_t044_everything_that_is_wrong_is_told_at_once():
    good = fixture()
    bad = book(ORDER_COLUMNS, [order_row("P/MO/1", date(2026, 12, 3), "many")])
    said = refused({"orders": bad, "receipts": good["receipts"], "stock": b"no Excel at all"})
    assert "stock.xlsx is not an Excel file" in said and "“many”" in said
    said = refused({"orders": bad, "again": good["receipts"], "receipts": files()["receipts"], "stock": good["stock"]})
    assert "2 files" in said and "“many”" in said


def test_t044_a_cell_with_only_a_blank_is_empty_and_an_underscore_is_no_digit():
    said = refused(fixture(orders=[order_row("P/MO/1", date(2026, 12, 3), "1_000")]))
    assert "“1_000”" in said
    row, _ = one(person(), files(orders=[order_row("P/MO/1", date(2026, 12, 3), " ")], stock=[stock_row("RM-01", 5)]))
    assert row["conditions"] == ["check"]


# ------------------------------------------------------------ T045: the day, and the way back


def test_t045_a_plan_published_with_the_wrong_day_is_put_right():
    c = person()
    publish(c, more(5), cutoff="2026-12-10")
    assert send(c, more(6), cutoff="2026-12-01").json()["code"] == "cutoff"  # other files stay refused when older
    assert send(c, more(5), cutoff="2026-12-10").json()["code"] == "same"
    batch = publish(c, more(5), cutoff="2026-12-01")
    assert Site.objects.get().active_id == batch.pk and batch.cutoff == date(2026, 12, 1)


def test_t045_a_preview_that_waits_never_compares_with_a_plan_that_is_not_in_use():
    c = person()
    a = publish(c, more(5))
    b = publish(c, more(900))
    send(c, more(7))
    assert work().compared_with == 2
    post(c, f"/api/plans/{a.pk}/use", revision=2)
    assert c.get("/api/data").json()["upload"]["state"] == "waiting"  # no figure of the plan before stays in sight
    batch = work()
    assert batch.compared_with == 3 and batch.summary["against"]["conditions"] == a.summary["conditions"]
    assert b.summary["conditions"] != a.summary["conditions"]


def test_t045_whose_upload_it_is_can_be_seen_and_only_by_who_may_publish():
    ann, rita = person("ann"), person("rita", publish=False)
    User.objects.filter(username="ann").update(first_name="Ann Planner")
    publish(ann)
    send(ann, more(9))
    assert ann.get("/api/data").json()["upload"]["uploadedBy"] == "Ann Planner"
    seen = rita.get("/api/data").json()
    assert seen["upload"] is None and len(seen["published"]) == 1


def test_t045_a_name_is_one_name_in_large_and_small_letters():
    person("ann")
    from django.test import Client

    c = Client(headers={"host": "localhost"})
    assert post(c, "/api/sign-in", name="ANN", password="wrong").status_code == 401
    assert post(c, "/api/sign-in", name="Ann", password="A-long-enough-one").status_code == 200


@pytest.mark.django_db(transaction=True)
def test_t048_two_at_the_very_same_moment():
    """K033: not one after the other, but in two connections at once."""
    a, b = person("a"), person("b")
    first = publish(a)
    publish(a, more(9))
    send(b, more(11))
    batch = work()
    start, said = threading.Barrier(2), {}

    def press(name, c, url):
        start.wait()
        said[name] = post(c, url, revision=2).status_code
        connection.close()

    pressed = [
        threading.Thread(target=press, args=("a", a, f"/api/plans/{first.pk}/use")),
        threading.Thread(target=press, args=("b", b, f"/api/uploads/{batch.pk}/publish")),
    ]
    for t in pressed:
        t.start()
    for t in pressed:
        t.join()
    assert sorted(said.values()) == [200, 409] and Site.objects.get().revision == 3
    won = first.pk if said["a"] == 200 else batch.pk
    assert Site.objects.get().active_id == won


# ------------------------------------------------------------ T048: what is not certain says so


def test_t048_a_balance_that_needs_a_late_delivery_says_so_month_by_month():
    c = person()
    orders = [order_row("P/MO/00001", date(2026, 12, 9), 4), order_row("P/MO/00002", date(2027, 1, 9), 4),
              order_row("P/MO/00003", date(2027, 2, 9), 9)]  # fmt: skip
    row, d = one(c, files(orders, [stock_row("RM-01", 5)], [receipt_row("IN/01", date(2026, 11, 20), 6)]), 3)
    # Without the late 6: 1, −3, −12. With them: 7, 3, −6. Only January looks safe and hangs on them.
    assert row["balances"] == [7, 3, -6] and row["hangs"] == [False, True, False]
    assert [m["hangs"] for m in d["months"]] == row["hangs"]
