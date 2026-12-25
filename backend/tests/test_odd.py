"""What looks odd in files that wait to be published, against the plan in use."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from ahead import odd
from ahead.models import Learned, Right
from ahead.odd import far
from engine.allocate import plan
from engine.model import Inputs
from planning import steps, store
from planning.models import Batch, Event, User
from tests.make import CUTOFF, line, order, receipt, stock
from tests.test_buying import use
from tests.test_rights import signed_in
from tests.test_server import fresh, post  # noqa: F401

pytestmark = pytest.mark.django_db
STEEL, BOARD = "CS-23", "PB-30"


def on(n):
    return CUTOFF + timedelta(days=n)


@pytest.fixture
def c():
    return signed_in("ann", is_superuser=True, first_name="Ann Planner")


ORDERS = [order("MO/1", on(20), line(100, STEEL)), order("MO/2", on(30), line(200, STEEL), line(4, BOARD))]
STOCKS = [stock(500, code=STEEL), stock(40, code=BOARD)]
COMES = [receipt(60, on(58), STEEL, ref="IN/1")]


def waits(orders=ORDERS, stocks=STOCKS, receipts=COMES, excluded=frozenset()):
    """Files that wait to be published, worked out as an upload is."""
    inputs = Inputs(on(1), list(orders), list(stocks), list(receipts), [], excluded=excluded)
    batch = Batch.objects.create(
        cutoff=on(1), uploaded_by=User.objects.get(username="ann"), state="ready", ready_at=timezone.now(),
        rules=steps.RULES,
    )  # fmt: skip
    store.save(batch, plan(inputs), inputs.stock, excluded)
    return batch


def found(c, batch):
    r = c.get(f"/api/uploads/{batch.pk}/odd")
    assert r.status_code == 200, r.json()
    return r.json()["rows"]


def test_files_that_changed_as_files_do_are_not_odd(c):
    use(ORDERS, STOCKS, COMES)
    assert found(c, waits(stocks=[stock(2400, code=STEEL), stock(9, code=BOARD)])) == []


@pytest.mark.parametrize(
    ("was", "now", "is_far"), [(100, 500, True), (100, 499, False), (100, 20, True), (100, 21, False), (0, 9, False)]
)
def test_five_times_and_a_fifth(was, now, is_far):
    assert far(Decimal(was), Decimal(now)) is is_far


@pytest.mark.parametrize(
    ("now", "times", "perhaps"), [(5000, 10, "digit"), (50, 0.1, "digit_less"), (500_000, 1000, "unit"), (3500, 7, "")]
)
def test_the_stock_is_many_times_what_it_was(c, now, times, perhaps):
    use(ORDERS, STOCKS, COMES)
    (x,) = found(c, waits(stocks=[stock(now, code=STEEL), STOCKS[1]]))
    assert (x["kind"], x["code"], x["was"], x["now"]) == ("stock", STEEL, 500, now)
    assert (x["times"], x["perhaps"], x["orders"], x["file"]) == (times, perhaps, 2, "stock")


@pytest.mark.parametrize(("stocks", "perhaps"), [([stock(0, code=BOARD)], "used"), ([], "missing")])
def test_no_stock_at_all_any_more(c, stocks, perhaps):
    use(ORDERS, STOCKS, COMES)
    (x,) = found(c, waits(stocks=[STOCKS[0], *stocks]))
    assert (x["kind"], x["code"], x["was"], x["now"], x["perhaps"]) == ("zero", BOARD, 40, 0, perhaps)
    assert x["orders"] == 1


def test_stock_that_is_gone_and_nobody_asks_for_is_not_odd(c):
    use(ORDERS, [*STOCKS, stock(7, code="OLD")], COMES)
    assert found(c, waits()) == []


def test_a_need_names_the_order_that_changed_the_most(c):
    use(ORDERS, STOCKS, COMES)
    (x,) = found(
        c, waits([order("MO/1", on(20), line(100, STEEL)), order("MO/2", on(30), line(2000, STEEL), line(4, BOARD))])
    )
    assert (x["kind"], x["ref"], x["was"], x["now"], x["times"]) == ("need", "MO/2", 300, 2100, 7)
    assert x["row"] and x["orders"] == 2 and x["perhaps"] == "digit"  # the order asks for ten times as much


@pytest.mark.parametrize(
    ("now", "ref", "perhaps"),
    [
        # Each of the others is less than half of it, so none is named.
        ([order(f"MO/{n}", on(40), line(500, STEEL)) for n in (3, 4, 5)], "", "new_orders"),
        ([order("MO/3", on(40), line(1500, STEEL))], "MO/3", "new_order"),
    ],
)
def test_a_need_that_grew_by_new_orders_is_no_digit(c, now, ref, perhaps):
    use(ORDERS, STOCKS, COMES)
    (x,) = found(c, waits([*ORDERS, *now]))
    assert (x["kind"], x["ref"], x["perhaps"], bool(x["row"])) == ("need", ref, perhaps, bool(ref))


def test_a_need_that_shrank_names_the_order_that_is_gone(c):
    big = order("MO/3", on(40), line(2700, STEEL))
    use([*ORDERS, big], STOCKS, COMES)
    (x,) = found(c, waits())
    assert (x["kind"], x["ref"], x["row"], x["perhaps"], x["times"]) == ("need", "MO/3", None, "finished", 0.1)


def test_another_unit_in_every_order_is_said_as_one(c):
    use(ORDERS, STOCKS, COMES)
    more = [order("MO/1", on(20), line(100_000, STEEL)), order("MO/2", on(30), line(200_000, STEEL), line(4, BOARD))]
    (x,) = [x for x in found(c, waits(more)) if x["kind"] == "need"]
    assert (x["perhaps"], x["times"]) == ("unit", 1000)


def test_one_order_that_asks_for_far_more_among_many(c):
    many = [order(f"MO/{n}", on(n), line(100, STEEL)) for n in range(10, 20)]
    use(many, STOCKS)
    (x,) = found(c, waits([order("MO/10", on(10), line(1000, STEEL)), *many[1:]], receipts=[]))
    assert (x["kind"], x["ref"], x["times"], x["perhaps"], x["orders"]) == ("one_need", "MO/10", 10, "digit", 1)


def test_another_unit_is_said_once_for_each_file(c):
    use(ORDERS, STOCKS, COMES)
    (x,) = found(c, waits(stocks=[stock(500_000, code=STEEL, uom="G"), STOCKS[1]]))
    assert (x["kind"], x["was"], x["now"], x["file"]) == ("unit", "KG", "G", "stock")
    batch = Batch.objects.get(state="ready")
    batch.delete()
    (x,) = found(
        c,
        waits(
            [order("MO/1", on(20), line(100, STEEL)), order("MO/2", on(30), line(200, STEEL), line(4, BOARD, uom="M"))]
        ),
    )
    assert (x["kind"], x["code"], x["was"], x["now"], x["file"]) == ("unit", BOARD, "KG", "M", "orders")


@pytest.mark.parametrize(
    ("day", "perhaps"), [(on(58).replace(year=on(58).year + 1), "year"), (on(58 + 181), ""), (on(58 + 180), None)]
)
def test_a_delivery_that_moved_by_more_than_half_a_year(c, day, perhaps):
    use(ORDERS, STOCKS, COMES)
    rows = found(c, waits(receipts=[receipt(60, day, STEEL, ref="IN/1")]))
    if perhaps is None:
        assert rows == []
        return
    (x,) = rows
    assert (x["kind"], x["ref"], x["was"], x["now"], x["perhaps"]) == ("moved", "IN/1", str(on(58)), str(day), perhaps)


def test_a_day_and_a_month_that_changed_places():
    assert odd._of_days(on(0).replace(month=2, day=11), on(0).replace(month=11, day=2)) == "swapped"


def test_two_lines_of_one_delivery_are_held_against_each_other_by_their_day(c):
    two = [receipt(60, on(10), STEEL, ref="IN/1"), receipt(60, on(300), STEEL, ref="IN/1")]
    use(ORDERS, STOCKS, two)
    assert found(c, waits(receipts=two[::-1])) == []


def test_more_orders_left_than_usual_once_it_is_known_what_is_usual(c):
    many = [order(f"MO/{n}", on(n), line(1, STEEL)) for n in range(10, 30)]
    use(many, STOCKS)
    batch = waits(many[7:], receipts=[])
    assert found(c, batch) == []
    told = lambda: c.get(f"/api/uploads/{batch.pk}/odd").json()["learning"]  # noqa: E731
    assert told() == {"left": 7, "seen": 0, "needed": 5}  # it is said, and nobody judges it yet
    for n, left in enumerate([1, 3, 3, 4, 9]):
        Learned.objects.create(batch=9000 + n, cutoff=on(-n - 1), orders_left=left)
    (x,) = found(c, batch)
    assert (x["kind"], x["was"], x["now"], x["orders"], x["file"]) == ("left", 3, 7, 7, "orders")
    assert told() is None


def test_where_no_order_left_nothing_is_said_of_it(c):
    use(ORDERS, STOCKS, COMES)
    assert c.get(f"/api/uploads/{waits().pk}/odd").json()["learning"] is None


def test_an_excluded_material_is_not_looked_at(c):
    use(ORDERS, STOCKS, COMES)
    assert found(c, waits(stocks=[stock(5000, code=STEEL), STOCKS[1]], excluded=frozenset({(STEEL, "KG")}))) == []


def test_it_is_right_says_who_and_can_be_taken_back(c):
    use(ORDERS, STOCKS, COMES)
    batch = waits(stocks=[stock(5000, code=STEEL), STOCKS[1]])
    key = found(c, batch)[0]["key"]
    at = f"/api/uploads/{batch.pk}/odd/right"
    for _ in range(2):  # the second press of the same
        r = post(c, at, key=key, right=True)
        assert r.status_code == 200 and r.json()["rows"][0]["right"]["by"] == "Ann Planner"
    assert Right.objects.count() == 1 and Event.objects.filter(what="odd_right").count() == 1
    assert post(c, at, key=key, right=False).json()["rows"][0]["right"] is None
    assert post(c, at, key="stock X KG", right=True).status_code == 409
    assert post(c, at, key=key, right="yes").status_code == 400
    post(c, at, key=key, right=True)
    batch.delete()
    assert not Right.objects.exists()


def test_nobody_but_who_uploaded_them_sees_it(c):
    use(ORDERS, STOCKS, COMES)
    batch = waits(stocks=[stock(5000, code=STEEL), STOCKS[1]])
    other = signed_in("omar", "publish", engineer=True)
    assert other.get(f"/api/uploads/{batch.pk}/odd").json()["code"] == "not_yours"
    assert post(other, f"/api/uploads/{batch.pk}/odd/right", key="x", right=True).status_code == 403
    Batch.objects.filter(pk=batch.pk).update(state="published", published_at=timezone.now())
    assert c.get(f"/api/uploads/{batch.pk}/odd").status_code == 404


def test_without_a_plan_in_use_nothing_is_odd(c):
    assert found(c, waits()) == []
