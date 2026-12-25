"""The first step under an answer of the assistant: chosen by Nexus, said without a name, with its button."""

from datetime import timedelta
from uuid import UUID

import pytest

from ahead.models import Promise
from ahead.morning import MONTHS, start_of
from ahead.rescue import plan_for
from ai.ledger import Ledger
from ai.offered import DO, carried_out
from ai.tools import Desk
from planning.models import Order, Site, User
from planning.steps import answers
from tests.make import CUTOFF, line, order, receipt, stock
from tests.test_buying import use
from tests.test_server import person
from tests.test_steps import by

pytestmark = pytest.mark.django_db
STEEL, BOARD, HELD, TWO = "CS-23", "PB-30", "HD-1", "TW-2"
NORRVIK = "Norrvik Steel AB"


def on(n):
    return CUTOFF + timedelta(days=n)


@pytest.fixture(autouse=True)
def day(monkeypatch):
    person()
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)


def desk():
    return Desk(User.objects.get(), Site.objects.select_related("active").get(pk=1), Ledger())


@pytest.fixture
def d():
    use(
        [
            order("MO/1", on(20), line(3000, STEEL)),
            order("MO/2", on(40), line(4000, STEEL), line(50, BOARD)),
            order("MO/3", on(2), line(5, "FULL")),
            order("MO/4", on(12), line(8, HELD)),
        ],
        [stock(0, code=x) for x in (STEEL, BOARD)] + [stock(9, code="FULL"), stock(10, held=10, code=HELD)],
        [by(receipt(7000, on(-33), STEEL), NORRVIK, "P02988", "IN/1")],
    )
    return desk()


def step(d, of):
    said, refused = carried_out(d, "first_step", {"of": of})
    assert not refused, said
    shown = [x for x in d.ledger.shown.values() if x["what"] == "step"]
    return said, shown[-1] if shown else None


def test_an_order_begins_with_the_first_step_of_its_rescue_plan(d):
    said, shown = step(d, d.ledger.name("O", "MO/2"))
    n = Order.objects.get(ref="MO/2").n
    first = plan_for(d.batch, n, CUTOFF)["steps"][0]
    assert (first["do"], first["code"]) == ("call", STEEL)
    assert shown == {
        "what": "step", "title": f"Call {NORRVIK}", "open": {"kind": "supplier", "key": f"supplier:{NORRVIK}", "months": 6},
        "rescue": "MO/2",
    }  # fmt: skip
    assert "=4000 of M1" in said and "=33 late" in said and "[[n1]]" in said
    assert d.ledger.places("[[n1]]")["n1"]["what"] == "step"


def test_no_name_goes_out_with_it(d):
    said = [step(d, x)[0] for x in ("plan", *(d.ledger.name("O", f"MO/{n}") for n in (1, 2, 4)),
                                    d.ledger.name("M", BOARD), d.ledger.name("S", NORRVIK))]  # fmt: skip
    for secret in (STEEL, BOARD, HELD, NORRVIK, "Norrvik", "P02988", "MO/", "IN/1"):
        assert not any(secret in x for x in said), secret


def test_a_material_and_a_supplier_begin_with_their_first_row_of_procurement(d):
    said, shown = step(d, d.ledger.name("M", BOARD))
    assert (
        shown["open"] == {"kind": "material", "key": f"{BOARD}|KG", "do": "purchase", "months": 6} and "=50 of" in said
    )
    said, shown = step(d, d.ledger.name("S", NORRVIK))
    assert shown["open"] == {"kind": "supplier", "key": f"supplier:{NORRVIK}", "months": 6} and shown["rescue"] == ""
    assert step(d, d.ledger.name("P", "P02988"))[1]["open"]["kind"] == "supplier"
    said, shown = step(d, d.ledger.name("M", HELD))
    assert shown["open"]["do"] == "hold" and "on hold" in said


@pytest.mark.parametrize("due, today, asks", [
    (-61, 0, "is still coming, and when"), (-33, 0, "for a new day of"), (15, 0, "earlier"),
    (15, 16, "has left, and when it arrives"),
])  # fmt: skip
def test_it_asks_what_the_message_asks(monkeypatch, due, today, asks):
    use([order("MO/1", on(9), line(3, STEEL))], [stock(0, code=STEEL)],
        [by(receipt(20, on(due), STEEL), NORRVIK, "P1", "IN/1")])  # fmt: skip
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: on(today))
    d = desk()
    for of in (d.ledger.name("S", NORRVIK), d.ledger.name("O", "MO/1")):
        assert asks in step(d, of)[0]


def test_the_whole_plan_begins_as_this_morning_does(d):
    said, shown = step(d, "plan")
    first = start_of(answers(d.batch, MONTHS).values())
    assert shown["title"] == f"Call {first['supplier']}" and shown["open"]["key"] == first["key"]
    assert f"={first['orders']}; of these nothing else holds" in said


def test_looking_at_a_thing_brings_the_step_along(d):
    said, _ = carried_out(d, "look_at", {"symbol": d.ledger.name("O", "MO/1")})
    assert "The first step, chosen by Nexus" in said
    said, _ = carried_out(d, "look_at", {"symbol": d.ledger.name("O", "MO/3")})
    assert "irst step" not in said


def test_nothing_to_do_and_nothing_known(d):
    assert "Leave the line out" in step(d, d.ledger.name("O", "MO/3"))[0]
    assert "Leave the line out" in step(d, d.ledger.name("M", "FULL"))[0]
    assert "Leave the line out" in step(d, d.ledger.name("K", "SEC-1"))[0]
    assert carried_out(d, "first_step", {"of": "M99"})[1] and "first_step" in DO


def test_a_plan_in_which_only_the_files_are_wrong():
    use([order("MO/1", None, line(3, STEEL))], [stock(9, code=STEEL)], [])
    d = desk()
    said, shown = step(d, "plan")
    assert shown["open"] == {"kind": "order", "key": "MO/1", "months": 6} and "Odoo" in said


def test_a_fault_is_said_as_the_panel_of_the_order_says_it():
    use([order("MO/1", on(9), line(3, STEEL))], [stock(9, code="ELSE")], [])
    d = desk()
    said, shown = step(d, d.ledger.name("O", "MO/1"))
    assert "not in the stock file" in said and "a Start" not in said and STEEL not in said
    assert shown["open"]["kind"] == "order"


def test_a_supplier_who_promised_is_asked_whether_that_holds(d):
    Promise.objects.create(set=UUID(int=1), supplier=f"supplier:{NORRVIK}", po="P02988", code=STEEL, uom="KG", qty=7000,
                           open=7000, day=on(8), words="x", by=User.objects.get())  # fmt: skip
    for of in (d.ledger.name("O", "MO/2"), d.ledger.name("S", NORRVIK)):
        assert "They promised it for" in step(d, of)[0] and str(on(8)) in step(d, of)[0]


def test_two_totals_that_differ_come_before_everything():
    use(
        [order("MO/1", on(20), line(30, TWO))],
        [stock(0, incoming=99, code=TWO)],
        [by(receipt(20, on(-5), TWO), NORRVIK, "P1", "IN/1")],
    )
    d = desk()
    _, shown = step(d, d.ledger.name("M", TWO))
    assert shown["open"] == {"kind": "material", "key": f"{TWO}|KG", "do": "verify", "months": 6}
