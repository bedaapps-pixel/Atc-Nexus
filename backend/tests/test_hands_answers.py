"""If material changed hands, as the panel of an order asks for it (T065): A43 and C35 on the answers of the server. The
calculation itself is tried in test_hands.py, also from the kept rows."""

import os
import random
from pathlib import Path

import pytest
from django.test import Client
from django.utils.http import urlencode

from engine import hands
from engine.allocate import plan
from engine.steps import Kind
from planning.models import BATCH_TABLES, Batch, Event, Note, Order, Site
from tests.make import day, fixture, order_row, receipt_row
from tests.test_answers import written
from tests.test_order import look
from tests.test_orders import ASKS_FOR_PART, PART, keep, of, stocks
from tests.test_server import fresh, more, person, publish  # noqa: F401
from tests.test_steps import made_up

pytestmark = pytest.mark.django_db
RM = "RM-01|KG"
FILE = Path(__file__).parents[2] / "frontend/src/made/moves.ts"


def n_of(ref):
    return Order.objects.get(batch=Site.objects.get().active, ref=ref).n


def letting(c, ref="P/MO/1", status=200, revision=1):
    r = c.get(f"/api/orders/{n_of(ref)}/let-go?revision={revision}")
    assert r.status_code == status, r.content[:300]
    return r.json()


def moving(c, giver="P/MO/1", to="P/MO/2", status=200, revision=1, **asked):
    asked = {"material": RM, "revision": revision} | asked
    r = c.get(f"/api/orders/{n_of(to)}/from/{n_of(giver)}?{urlencode(asked)}")
    assert r.status_code == status, r.content[:300]
    return r.json()


def open_plan(**files):
    """Nothing is on its way, but for what the test says."""
    c = person()
    publish(c, fixture(**{"receipts": [receipt_row("IN/9", day(4), 1, code="ELSE")]} | files))
    return c


def states(change):
    return change["ref"], change["before"]["status"], change["after"]["status"]


def lacks(stand):
    return {w["material"]: w["qty"] for w in stand["held"] if w["kind"] == "buy"}


def everything():
    """Every row there is, but for who is signed in."""
    tables = (*BATCH_TABLES, Batch, Site, Note, Event)
    return {t.__name__: sorted(map(repr, t.objects.values_list())) for t in tables}


def a43():
    """100 copper and no steel. The first needs 100 of one and 50 of the other, the second 100 copper."""
    return dict(
        orders=[
            order_row("P/MO/1", day(5), 100, code="CU"),
            order_row(None, None, 50, code="ST"),
            order_row("P/MO/2", day(9), 100, code="CU"),
        ],
        **stocks(CU=100, ST=0),
    )


def blocked():
    """10 that the first has, and it waits for something else. The second needs these 10 and nothing else."""
    return dict(
        orders=[
            order_row("P/MO/1", day(5), 10),
            order_row(None, None, 5, code="ST"),
            order_row("P/MO/2", day(9), 10),
        ],
        **stocks(RM_01=10, ST=0),
    )


# ------------------------------------------------------------ a quantity goes to another order


def test_t065_a43_both_sides_are_shown_to_the_digit_and_nothing_changes():
    c = open_plan(**a43())
    rows, shown = everything(), c.get("/api/orders?revision=1&months=6").json()
    d = moving(c, material="CU|KG", qty="100")
    assert set(d) == {"revision", "code", "uom", "name", "qty", "receiver", "giver", "others"}
    assert of(d, "revision", "code", "uom", "name", "qty", "others") == (1, "CU", "KG", "Test wire", 100, [])
    assert states(d["receiver"]) == ("P/MO/2", "short", "ready")
    assert (d["receiver"]["after"]["ready"], d["receiver"]["after"]["held"]) == ("2026-12-01", [])
    assert states(d["giver"]) == ("P/MO/1", "short", "short")
    assert (lacks(d["giver"]["before"]), lacks(d["giver"]["after"])) == ({"ST": 50}, {"CU": 100, "ST": 50})
    letting(c)
    assert everything() == rows
    assert c.get("/api/orders?revision=1&months=6").json() == shown


def test_t065_without_a_quantity_it_is_as_much_as_can_change_hands():
    c = open_plan(
        orders=[order_row("P/MO/1", day(5), 7), order_row("P/MO/2", day(9), 5)],
        **stocks(RM_01=9),
    )
    d = moving(c)  # 7 there, 2 of the 5 stand there already
    assert d["qty"] == 3
    assert (states(d["giver"]), states(d["receiver"])) == (("P/MO/1", "ready", "short"), ("P/MO/2", "short", "ready"))
    assert lacks(d["giver"]["after"]) == {"RM-01": 3}


@pytest.mark.parametrize(("a", "b"), [(0.0001234567890122, 1234.56789022345), (0.0001234567890123, 1234.56789012345)])
def test_t065_the_most_that_can_go_is_taken_as_the_page_knows_it(a, b):
    """Two lines have more digits together than a page can write. What it sends back, a little more than there is or a
    little less, is all of it: nobody is told to buy the billionth part of a kilogram."""
    c = open_plan(
        orders=[
            order_row("P/MO/1", day(5), a),
            order_row(None, None, b),
            order_row("P/MO/2", day(9), a),
            order_row(None, None, b),
        ],
        **stocks(RM_01=1234.5681),
    )
    most = moving(c)["qty"]
    d = moving(c, qty=repr(most))
    assert d == moving(c) and lacks(d["receiver"]["after"]) == {}


def test_t065_every_other_order_that_changes_is_named_with_before_and_after():
    """The frame gets what it lacks from another order: the panel above it can start then, and says so."""
    c = open_plan(
        orders=[
            order_row("P/MO/1", day(4), 5),
            order_row(None, None, 1, code="ST"),
            order_row("P/MO/2", day(20), 1, so="S-9", **ASKS_FOR_PART),
            order_row("P/MO/3", day(10), 5, so="S-9", source="P/MO/2", **PART),
            order_row("P/MO/4", day(12), 5),
        ],
        receipts=[receipt_row("IN/1", day(14), 5)],
        **stocks(RM_01=(5, 5), ST=0),
    )
    d = moving(c, to="P/MO/3")
    assert states(d["receiver"]) == ("P/MO/3", "late", "ready")
    assert states(d["giver"]) == ("P/MO/1", "short", "short")
    assert [states(x) for x in d["others"]] == [("P/MO/2", "late", "ready")]
    assert "step" not in str(d)


@pytest.mark.parametrize(
    ("asked", "code", "says"),
    [
        (dict(to="P/MO/1"), "same_order", "itself"),
        (dict(qty="0"), "quantity", "above 0"),
        (dict(qty="-1"), "quantity", "above 0"),
        (dict(qty="NaN"), "quantity", "above 0"),
        (dict(to="P/MO/3"), "unit", "different units"),
        (dict(to="P/MO/4"), "not_asked", "does not ask"),
        (dict(to="P/MO/7"), "not_asked", "This order has no start date. Nothing is given out to it"),
        (dict(material="BAD|KG", to="P/MO/4"), "fault", "put right first"),
        (dict(qty="4.5"), "holds", "At most 4 KG"),
        (dict(qty="1e999999"), "holds", "At most 4 KG"),
        (dict(giver="P/MO/2", to="P/MO/5"), "holds", "None of it can change hands"),
        (dict(to="P/MO/6", qty="3.5"), "lacks", "At most 3 KG"),
        (dict(qty="a lot"), "bad_request", "could not be read"),
    ],
)
def test_t065_a_move_that_cannot_be_is_refused_with_its_reason(asked, code, says):
    c = open_plan(
        orders=[
            order_row("P/MO/1", day(5), 4),
            order_row(None, None, 4, code="BAD"),
            order_row("P/MO/2", day(9), 6),
            order_row("P/MO/3", day(9), 5, uom="M", code="RM-01"),
            order_row("P/MO/4", day(9), 5, code="BAD"),
            order_row("P/MO/5", day(10), 6),
            order_row("P/MO/6", day(11), 3),
            order_row("P/MO/7", None, 3),
        ],
        **stocks(RM_01=4),
    )
    d = moving(c, status=400, **asked)
    assert d["code"] == code and says in d["message"]


# ------------------------------------------------------------ letting go


def test_t065_c35_the_orders_that_could_start_are_named():
    c = open_plan(**blocked())
    d = letting(c)
    assert set(d) == {"revision", "order", "holds", "starts", "others", "takes"}
    assert d["holds"] == [{"code": "RM-01", "uom": "KG", "name": "Test wire", "qty": 10, "excluded": False}]
    assert [states(x) for x in d["starts"]] == [("P/MO/2", "short", "ready")]
    assert states(d["order"]) == ("P/MO/1", "short", "short") and d["others"] == []
    assert lacks(d["order"]["after"]) == {"RM-01": 10, "ST": 5}
    assert d["starts"][0]["n"] == n_of("P/MO/2")
    # Nobody has steel, so nobody can give it.
    assert [(x["code"], x["lacks"], x["givers"]) for x in d["takes"]] == [("ST", 5, [])]


def test_p18_every_order_has_its_sec_item_and_one_without_stays():
    """Whoever could start, whoever could give, and both sides of a move."""
    files = blocked()
    files["orders"][0] = order_row("P/MO/1", day(5), 10, product="[FG-Z] Another", so="S-9")
    c = open_plan(**files)
    name = lambda x: (x["ref"], x["sec"])  # noqa: E731
    one, two = ("P/MO/1", ""), ("P/MO/2", "TEST-01")
    d = letting(c)
    assert (name(d["order"]), [name(x) for x in d["starts"]]) == (one, [two])
    (take,) = letting(c, "P/MO/2")["takes"]
    assert (name(take), [name(x) for x in take["givers"]]) == (two, [one])
    d = moving(c)
    assert (name(d["receiver"]), name(d["giver"])) == (two, one)


def test_t065_who_could_give_is_offered_with_the_quantity_that_would_help():
    c = open_plan(**blocked())
    d = letting(c, "P/MO/2")
    assert d["holds"] == d["starts"] == d["others"] == []
    assert d["order"]["before"] == d["order"]["after"]
    (take,) = d["takes"]
    assert of(take, "n", "ref", "code", "uom", "lacks") == (n_of("P/MO/2"), "P/MO/2", "RM-01", "KG", 10)
    assert take["givers"] == [
        {"n": n_of("P/MO/1"), "ref": "P/MO/1", "sec": "TEST-01", "start": "2026-12-05", "holds": 10, "could": 10}
    ]
    # And what is offered can be asked for.
    assert states(moving(c, qty="10")["receiver"]) == ("P/MO/2", "short", "ready")


def test_t065_what_a_parts_order_lacks_goes_to_the_parts_order():
    c = open_plan(
        orders=[
            order_row("P/MO/1", day(4), 5),
            order_row(None, None, 1, code="ST"),
            order_row("P/MO/2", day(20), 1, so="S-9", **ASKS_FOR_PART),
            order_row("P/MO/3", day(10), 5, so="S-9", source="P/MO/2", **PART),
        ],
        **stocks(RM_01=5, ST=0),
    )
    (take,) = letting(c, "P/MO/2")["takes"]
    assert of(take, "n", "ref", "code") == (n_of("P/MO/3"), "P/MO/3", "RM-01")
    assert [g["ref"] for g in take["givers"]] == ["P/MO/1"]


# ------------------------------------------------------------ as every answer about a plan


def test_t065_another_plan_no_order_and_nobody_signed_in():
    c = open_plan(**blocked())
    n = n_of("P/MO/1")
    for url in (f"/api/orders/{n}/let-go?", f"/api/orders/{n}/from/{n_of('P/MO/2')}?material={RM}&"):
        assert c.get(f"{url}revision=0").json()["code"] == "stale"
        assert Client(headers={"host": "localhost"}).get(f"{url}revision=1").status_code == 401
        assert c.post(f"{url}revision=1").status_code == 405
    for url in (
        "/api/orders/9999/let-go?revision=1",
        f"/api/orders/{n}/from/9999?revision=1&material={RM}",
        f"/api/orders/9999/from/{n}?revision=1&material={RM}",
        f"/api/orders/{n}/from/{n_of('P/MO/2')}?revision=1&material=NONE",
    ):
        r = c.get(url)
        assert (r.status_code, r.json()["code"]) == (404, "gone"), url
    Batch.objects.update(rules=0)
    assert letting(c, status=409)["code"] == "steps_pending"


def test_t065_the_answers_are_those_of_the_calculation_on_made_up_plans():
    """And before it, an order stands as its panel says."""
    c, moved = person(), 0
    for seed in range(30):
        inputs = made_up(random.Random(seed))
        p = plan(inputs)
        keep(p, inputs.stock)
        of_plan = hands.sheet(p)
        for r in p.orders:
            d, a = letting(c, r.order.ref, revision=0), hands.let_go(of_plan, r.order.row)
            assert [x["ref"] for x in d["starts"]] == [x.order.ref for x in a.starts], seed
            assert {x["ref"] for x in d["others"]} == {x.order.ref for x in (*a.others, *a.same_step)}, seed
            panel = look(c, r.order.ref)["order"]
            assert of(d["order"]["before"], "status", "ready", "lateDays") == of(panel, "status", "ready", "lateDays")
            for take in d["takes"]:
                for g in take["givers"]:
                    m = moving(c, g["ref"], take["ref"], revision=0, material=f"{take['code']}|{take['uom']}")
                    assert m["qty"] == g["could"] > 0
                    moved += 1
    assert moved > 30


# ------------------------------------------------------------ what the panel is built on

HEAD = """/**
 * What the server really answers when material would change hands, of one small made-up plan. Written by
 * backend/tests/test_hands_answers.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_hands_answers.py -k built
 *
 * `satisfies` holds it against the types of the page: a field more, a field less or another name is a fault of `tsc`.
 */
import type { LetGo, Move } from "../api/hands";

export const handsAnswers = """


def test_t065_the_answers_the_page_is_built_on_are_those_of_the_server():
    """What is asked of whoever has to answer: of each kind there is one that waits for it before or after a move."""
    c = open_plan(
        orders=[
            order_row("P/MO/1", day(5), 10, product="[NO-S] Without a SEC item", so="S-8"),
            order_row(None, None, 5, code="ST"),
            order_row(None, None, 3, code="OLD"),
            order_row("P/MO/2", day(9), 10, product="[FG-Y] Another"),
            order_row("P/MO/3", day(10), 2, code="NONE"),
            order_row(None, None, 3),
            order_row("P/MO/4", day(20), 1, so="S-9", **ASKS_FOR_PART),
            order_row("P/MO/5", day(22), 4, so="S-9", source="P/MO/4", **PART),
            order_row("P/MO/6", day(27), 6, code="SOON"),
            order_row(None, None, 1),
            order_row("P/MO/7", day(6), 2, code="LATE"),
            order_row("P/MO/8", day(28), None, None),
            order_row("P/MO/9", None, 5),
        ],
        receipts=[
            receipt_row("IN/1", day(14), 5),
            receipt_row("IN/2", day(20, 10), 3, code="OLD"),
            receipt_row("IN/3", day(28), 6, code="SOON"),
            receipt_row("IN/4", day(9), 2, code="LATE"),
        ],
        **stocks(RM_01=(10, 5), ST=0, OLD=(0, 3), SOON=(0, 6), LATE=(0, 2)),
    )
    said = {
        "letGo": {ref: letting(c, ref) for ref in (f"P/MO/{n}" for n in range(1, 10))},
        "from": {f"P/MO/{to}": moving(c, to=f"P/MO/{to}") for to in (2, 3)},
        "refused": moving(c, qty="11", status=400),
    }
    kinds = {w["kind"] for x in said["letGo"].values() for y in (x["order"], *x["others"]) for w in y["before"]["held"]}
    assert kinds == set(Kind)
    now = f"{HEAD}{written(said)} satisfies {{ letGo: Record<string, LetGo>; from: Record<string, Move>; refused: object }};\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    kept = FILE.read_text(encoding="utf-8") if FILE.exists() else ""
    differ = [x for x in now.splitlines() if x not in set(kept.splitlines())]
    assert now == kept, f"The answers changed. Write {FILE.name} again (see its top). First: {differ[:3]}"
