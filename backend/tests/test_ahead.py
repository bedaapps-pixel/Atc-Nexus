"""What looks ahead: the history of the deliveries, and the summary of the morning."""

from datetime import date, timedelta

import pytest

from ahead import history, morning
from ahead.models import Learned, Line
from engine.model import Inputs
from planning.management.commands.work import Worker
from planning.models import Batch, Event, Order, Receipt, Site
from tests.make import CUTOFF, line, order, receipt, stock
from tests.test_buying import keep, use
from tests.test_server import fresh, person  # noqa: F401
from tests.test_steps import by

pytestmark = pytest.mark.django_db
WHO = "Test Vendor"


@pytest.fixture(autouse=True)
def day(monkeypatch):
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)
    morning._said.cache_clear()


@pytest.fixture
def c():
    return person()


def on(n):
    return CUTOFF + timedelta(days=n)


def files(n, *lots, orders=("MO/1",)):
    """The plan of the day `n`, read into the history."""
    batch = keep(Inputs(on(n), [order(ref, on(50), 1) for ref in orders], [stock(0)], list(lots)))
    while history.learn():
        pass
    return batch


def lot(due, ref="IN/1", qty=5, status="Ready", code="RM-01", who=WHO):
    return by(receipt(qty, on(due), code, ref=ref, status=status), who, "PO-01", ref)


# ------------------------------------------------------------------ the history


def test_a_line_from_its_first_files_to_the_first_without_it(c):
    files(0, lot(5))
    files(3, lot(9, qty=4))
    files(6)
    x = Line.objects.get()
    assert (x.first_seen, x.last_seen, x.left) == (CUTOFF, on(3), on(6))
    assert (x.first_due, x.due, x.qty, x.moves) == (on(5), on(9), 4, [[str(on(3)), str(on(9))]])
    # Between the last files with it, on day 3, and the first without, on day 6: the middle.
    assert history.came(x.last_seen, x.left) == on(5)


def test_a_line_that_comes_back_was_never_delivered(c):
    files(0, lot(5))
    files(3)
    assert Line.objects.get().left == on(3)
    files(6, lot(5))
    x = Line.objects.get()
    assert (x.left, x.first_seen, x.last_seen, x.moves) == (None, CUTOFF, on(6), [])


def test_a_line_whose_day_is_left_out_is_still_to_come(c):
    files(0, lot(5), lot(9))
    batch = keep(Inputs(on(3), [order("MO/1", on(50), 1)], [stock(0)], [lot(5), lot(9)]))
    Receipt.objects.filter(batch=batch, scheduled=on(9)).update(scheduled=None)
    history.learn()
    assert [(x.left, x.last_seen, x.due) for x in Line.objects.order_by("due")] == [
        (None, on(3), on(5)),
        (None, on(3), on(9)),
    ]


def test_two_equal_lines_are_told_apart_by_their_day_and_then_by_their_turn(c):
    files(0, lot(5), lot(9), lot(20))
    files(3, lot(9), lot(30))
    lines = {x.first_due: x for x in Line.objects.all()}
    assert lines[on(9)].due == on(9) and lines[on(9)].left is None
    assert lines[on(5)].due == on(30) and lines[on(20)].left == on(3)


def test_what_nobody_can_date_does_not_count(c):
    files(0, lot(5), lot(6, "IN/2"), lot(7, "IN/3"))
    files(3, lot(5), lot(6, "IN/2", status="Cancelled"), lot(7, "IN/3", status="Done"))
    files(11)  # eight days later: when the first one came is anybody's guess
    lines = {x.ref: x for x in Line.objects.all()}
    came = {ref: history.came(x.last_seen, x.left) for ref, x in lines.items()}
    assert (came["IN/3"], came["IN/1"], lines["IN/1"].left) == (on(2), None, on(11))
    assert lines["IN/2"].cancelled and history.habits()[WHO].days == [-5]  # the third one alone


def test_files_older_than_the_last_ones_are_passed_by(c):
    files(5, lot(9))
    batch = files(2, lot(3), lot(4, "IN/7"))
    assert Learned.objects.get(batch=batch.pk).passed_by
    assert Line.objects.get().due == on(9)


def test_the_history_outlives_its_plans(c):
    batch = files(0, lot(5))
    Site.objects.update(active=None)
    batch.delete()
    files(3)
    assert Line.objects.get().left == on(3) and Learned.objects.count() == 2
    assert Learned.objects.order_by("-cutoff").first().orders_left is None


def test_how_many_orders_left_the_files(c):
    files(0, orders=("MO/1", "MO/2", "MO/3"))
    batch = files(3, orders=("MO/3", "MO/4"))
    assert Learned.objects.get(batch=batch.pk).orders_left == 2


def test_the_usual_lateness_needs_ten_deliveries_and_is_the_middle_one(c):
    late = [-2, 0, 1, 1, 2, 4, 6, 9, 30]
    gone = [
        Line(
            ref=f"IN/{i}",
            supplier=WHO,
            code="RM",
            uom="KG",
            first_seen=on(0),
            last_seen=on(d + 9),
            left=on(d + 10),
            first_due=on(10),
            due=on(10),
        )
        for i, d in enumerate(late)
    ]
    Line.objects.bulk_create(gone)
    assert history.habits()[WHO] == (late, None)
    gone[0].pk, gone[0].left, gone[0].last_seen = None, on(13), on(12)
    gone[0].save()
    assert history.habits()[WHO].usual == 3  # between 2 and 3, and a day is a whole one


def test_the_worker_learns_when_nobody_waits(c):
    keep(Inputs(CUTOFF, [order("MO/1", on(5), 1)], [stock(0)], [lot(3)]))
    Worker().round()
    assert Line.objects.count() == 1
    assert history.learn() is False


# ------------------------------------------------------------------ the morning


def said(c, status=200):
    r = c.get("/api/morning")
    assert r.status_code == status, r.json()
    return r.json()


def test_the_three_sentences(c):
    first = use(
        [order("MO/1", on(3), 5), order("MO/2", on(4), line(5, "RM-02")), order("MO/3", on(5), line(5, "RM-02"))],
        [stock(0), stock(0, code="RM-02")],
        [lot(-1), lot(-9, "IN/2", 10, code="RM-02")],
    )
    x = said(c)
    assert x["before"] is None and (x["ready"], x["short"]) == (0, 0)
    assert x["worst"] | {"n": 0} == {
        "n": 0,
        "code": "RM-02",
        "uom": "KG",
        "name": "Name of RM-02",
        "orders": 2,
        "late": 9,
    }
    assert (x["start"]["supplier"], x["start"]["frees"], x["start"]["orders"]) == (WHO, 3, 3)

    second = use(
        [order("MO/1", on(3), 5), order("MO/2", on(4), line(5, "RM-02")), order("MO/3", on(5), line(5, "RM-02"))],
        [stock(5), stock(0, code="RM-02")],
    )
    Event.objects.create(who="planner", what="published", detail={"before": first.pk})
    x = said(c)
    assert (x["ready"], x["short"], x["before"]) == (1, 1, {"cutoff": str(CUTOFF), "ready": 0, "newlyShort": 1})
    assert x["worst"]["late"] is None
    assert x["start"] | {"n": 0} == {"key": "buy:RM-02|KG", "buy": True, "supplier": "", "n": 0, "code": "RM-02", "uom": "KG", "frees": 2, "orders": 2}  # fmt: skip
    # the figures of the pages the sentences lead to
    rows = c.get("/api/orders?months=6").json()["rows"]
    assert sum(r["status"] == "ready" for r in rows) == x["ready"]
    assert c.get("/api/overview?months=6").json()["critical"]["rows"][0]["orders"] == x["worst"]["orders"]
    assert Site.objects.get().active_id == second.pk


def test_a_new_month_makes_nothing_newly_short(c):
    """The files of the next month look one month further, and see a shortage that was there before."""
    far = CUTOFF.replace(year=CUTOFF.year + (CUTOFF.month + 6 > 12), month=(CUTOFF.month + 5) % 12 + 1, day=15)
    use([order("MO/1", far, 5)], [stock(0)])
    first = Site.objects.get().active_id
    after = (CUTOFF.replace(day=1) + timedelta(days=32)).replace(day=3)
    keep(Inputs(after, [order("MO/1", far, 5)], [stock(0)], []))
    Event.objects.create(who="planner", what="published", detail={"before": first})
    x = said(c)
    assert (x["short"], x["before"]["newlyShort"]) == (1, 0)


def test_nothing_holds_anything(c):
    use([order("MO/1", on(3), 5)], [stock(5)])
    x = said(c)
    assert (x["ready"], x["worst"], x["start"]) == (1, None, None)


def test_a_plan_that_is_judged_again_is_said_again(c):
    batch = use([order("MO/1", on(3), 5)], [stock(5)])
    assert said(c)["ready"] == 1
    Order.objects.filter(batch=batch).update(status="short")
    Batch.objects.filter(pk=batch.pk).update(written=batch.written + 1)
    assert said(c)["ready"] == 0


def test_whoever_reads_may_have_it_and_nobody_else(client):
    assert client.get("/api/morning").status_code == 401
    c = person("viewer", publish=False)
    use([order("MO/1", date(2026, 12, 4), 5)], [stock(5)])
    assert said(c)["ready"] == 1
