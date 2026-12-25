"""The rescue plan of one order: each step against the plan it comes from, and the day it leads to."""

from datetime import timedelta
from uuid import UUID

import pytest

from ahead.models import Promise
from engine.hands import gather
from engine.model import ZERO
from planning.hands import sheet
from planning.models import Order, User
from planning.order import order_detail
from tests.make import CUTOFF, line, order, receipt, stock
from tests.test_buying import use
from tests.test_server import fresh, person  # noqa: F401
from tests.test_steps import by, family

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    def set_to(d):
        monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: d)

    set_to(CUTOFF)
    return set_to


@pytest.fixture
def c():
    return person()


def on(n):
    return CUTOFF + timedelta(days=n)


def asked(c, ref, status=200):
    r = c.get(f"/api/orders/{Order.objects.get(ref=ref).n}/rescue")
    assert r.status_code == status, r.json()
    return r.json()


def does(x):
    return [(s["do"], s["code"], s.get("qty")) for s in x["steps"]]


STEEL = line(3, "ST")


def a_hard_one():
    """MO/9 lacks copper that MO/1 has, waits for a late delivery of tape, for oil that comes too late, and nobody has
    ordered its paper."""
    return use(
        [
            order("MO/1", on(3), line(5, "CU"), STEEL),
            order("MO/9", on(20), line(5, "CU"), line(4, "TAPE"), line(2, "OIL"), line(7, "PAPER")),
            order("MO/10", on(30), line(6, "TAPE"), line(1, "PAPER")),
        ],
        [stock(5, code="CU"), *(stock(0, code=x) for x in ("ST", "PAPER", "TAPE", "OIL"))],
        [
            by(receipt(10, on(-33), "TAPE"), "Slow Tapes", "PO-7", "IN/7"),
            by(receipt(2, on(26), "OIL"), "Late Oils", "PO-8", "IN/8"),
        ],
    )


def test_each_step_and_the_day_they_lead_to(c):
    batch = a_hard_one()
    x = asked(c, "MO/9")
    assert does(x) == [("move", "CU", 5), ("call", "TAPE", 4), ("earlier", "OIL", 2), ("buy", "PAPER", 7)]
    move, call, earlier, buy = x["steps"]
    assert (move["to"], move["via"]) == (x["order"]["n"], "MO/9") and move["giver"] | {"n": 0} == {
        "n": 0, "ref": "MO/1", "status": "short", "waits": ["ST"], "back": None, "late": 0, "buy": 5,
    }  # fmt: skip
    assert (call["supplier"], call["po"], call["days"], call["others"]) == ("Slow Tapes", "PO-7", 33, 1)
    assert (earlier["due"], earlier["come"], earlier["others"]) == (str(on(26)), False, 0)
    assert (buy["supplier"], buy["others"]) == ("", 1)
    # To be usable by its start each has to be there the day before.
    assert {s["by"] for s in x["steps"][1:]} == {str(on(19))}
    assert x["then"] == {"day": str(on(20)), "by": str(on(19)), "why": ""}
    # What is left to ask is what its panel asks, but for the copper.
    todo = order_detail(batch, x["order"]["n"], CUTOFF)["todo"]
    assert {(t["material"], t["qty"], t["by"]) for t in todo if t["material"] != "CU"} == {
        (s["code"], s["qty"], on(19)) for s in x["steps"][1:]
    }


def test_a_call_says_what_the_supplier_promised_already_and_how_far_its_page_looks(c):
    batch = a_hard_one()
    ann = User.objects.get()
    for code, set_ in (("TAPE", 1), ("ELSE", 2)):
        Promise.objects.create(set=UUID(int=set_), supplier="supplier:Slow Tapes", po="PO-7", code=code, uom="KG",
                               qty=10, open=10, day=on(12), words="x", by=ann)  # fmt: skip
    x = asked(c, "MO/9")
    assert [s.get("promised") for s in x["steps"]] == [None, [str(on(12))], [], []] and x["months"] == 6
    Order.objects.filter(batch=batch, ref="MO/9").update(start=on(250))
    assert 9 <= asked(c, "MO/9")["months"] <= 10


def test_the_giver_gets_it_back_from_a_delivery(c):
    use(
        [order("MO/1", on(3), 5, STEEL), order("MO/9", on(5), 5)],
        [stock(5), stock(0, code="ST")],
        [receipt(5, on(15))],
    )
    x = asked(c, "MO/9")
    assert does(x) == [("move", "RM-01", 5)]
    assert (x["steps"][0]["giver"]["back"], x["steps"][0]["giver"]["buy"]) == (str(on(16)), 0)
    assert x["then"] == {"day": str(on(5)), "by": None, "why": ""}  # it can start on its day


def test_stock_on_quality_hold_is_said_before_it_is_bought(c):
    use([order("MO/9", on(9), 5)], [stock(3, held=3)])
    assert asked(c, "MO/9")["steps"][0]["held"] == 3


def test_nobody_can_be_asked_for_a_day_that_has_passed(c):
    use([order("MO/9", on(-2), 5)], [stock(0)])
    x = asked(c, "MO/9")
    assert does(x) == [("buy", "RM-01", 5)] and x["steps"][0]["by"] is None
    assert x["then"] == {"day": None, "by": None, "why": "late"}


def test_an_order_whose_start_has_passed_starts_today_with_what_is_handed_over(c):
    use([order("MO/1", on(-9), 5, STEEL), order("MO/9", on(-2), 5)], [stock(5), stock(0, code="ST")])
    assert asked(c, "MO/9")["then"]["day"] == str(CUTOFF)


def test_a_fault_comes_first_and_no_day_is_promised(c):
    use([order("MO/9", on(9), 5, line(2, "XX"))], [stock(0)])
    x = asked(c, "MO/9")
    assert does(x) == [("check", "XX", None), ("buy", "RM-01", 5)] and x["steps"][0]["check"]["cause"] == "no_stock"
    assert x["then"] == {"day": None, "by": None, "why": "check"}


def test_what_a_parts_order_lacks_is_a_step_too(c):
    top, part = family(on(9), on(6), 5)
    use([order("MO/0", on(3), 5, STEEL), top, part], [stock(5), stock(0, code="ST")])
    x = asked(c, "MO/1")
    assert [(s["do"], s["via"]) for s in x["steps"]] == [("move", "MO/2")]
    assert x["then"]["day"] == str(on(9))


def test_an_order_that_nothing_holds_has_no_steps(c):
    use([order("MO/9", on(9), 5)], [stock(5)])
    x = asked(c, "MO/9")
    assert (x["held"], x["steps"], x["then"]["day"]) == (0, [], str(on(9)))


def test_only_who_reads_and_only_what_is_there(c, client):
    a_hard_one()
    n = Order.objects.get(ref="MO/9").n
    assert client.get(f"/api/orders/{n}/rescue").status_code == 401
    assert c.get("/api/orders/99999/rescue").status_code == 404
    assert c.get(f"/api/orders/{n}/rescue?revision=99").status_code == 409


def test_what_the_page_says_is_what_the_calculation_finds(c):
    """The kept rows and the engine agree on who hands over, and on what each has afterwards."""
    batch = a_hard_one()
    a = gather(sheet(batch), Order.objects.get(ref="MO/9").n)
    assert [n.from_stock for n in a.pools["CU", "KG"].needs] == [ZERO, 5]
