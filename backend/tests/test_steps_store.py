"""Where the steps are kept (T052), one test for each line of its “Done when”. The figures are the book's: page 41 (10 to
use, orders of 8 and 7, 4 and 2 that can be used on the 7th), A10, C3, C5, I01 to I03."""

import io
import threading
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal

import openpyxl
import pytest
from django.db import IntegrityError, OperationalError, connection, transaction
from django.utils import timezone

from engine import workbooks
from planning import bulk, jobs, steps, store
from planning.management.commands import work as program
from planning.models import (
    BATCH_TABLES,
    STEP_TABLES,
    Batch,
    Event,
    Idle,
    Material,
    Need,
    Note,
    Order,
    Part,
    Site,
    SourceFile,
    Take,
    User,
    Wait,
)
from tests.make import fixture, order_row, receipt_row, stock_row
from tests.test_server import fresh, more, person, post, publish, send, work  # noqa: F401

pytestmark = pytest.mark.django_db
VENDOR = "supplier:Test Vendor"
DEC = date(2026, 12, 1)


def rows(batch, *tables):
    """Every row of a plan, as it is kept."""
    return {t.__name__: list(t.objects.filter(batch=batch).order_by("n").values()) for t in tables or BATCH_TABLES}


def told(batch):
    return {o.ref: (o.step, o.alone, o.held) for o in Order.objects.filter(batch=batch)}


def as_the_version_before(batch, **of_an_order):
    """What the version before this one leaves: it writes neither steps nor their tables, and does not empty them."""
    Order.objects.filter(batch=batch).update(step="", alone="", held=0)
    Batch.objects.filter(pk=batch.pk).update(rules=0)
    for ref, was in of_an_order.items():
        Order.objects.filter(batch=batch, ref__endswith=ref).update(**was)


def without_rows(batch):
    for table in STEP_TABLES:
        table.objects.filter(batch=batch).delete()


def standing(c):
    return c.get("/api/revision").json()["steps"]


def round_of_the_worker(monkeypatch):
    monkeypatch.setattr(program.time, "sleep", lambda _: None)
    monkeypatch.setattr(program, "close_old_connections", lambda: None)  # the test runs inside one connection
    program.Worker().round()


def family():
    """Two panels with a frame each, and what they are made of; one more material that nobody asks for."""

    def frame(n, start, qty=None):  # fmt: skip
        head = dict(so=f"S-{n}", kind="Semi-FG / Frame", product="[FR-1] Frame", source=f"P/MO/0000{n}")
        return order_row(f"P/MO/0001{n}", start, qty, **(head if qty else head | {"code": None}))

    panel = dict(code="FR-1", uom="PC", category="Semi-FG / Frame")
    return fixture(
        orders=[
            order_row("P/MO/00001", date(2026, 12, 9), 1, so="S-1", **panel),
            frame(1, date(2026, 12, 2), 5),
            order_row("P/MO/00002", date(2026, 12, 9), 1, so="S-2", **panel),
            frame(2, date(2026, 12, 2)),
        ],
        stock=[stock_row("RM-01", 0, 0), stock_row("RM-02", 30, 0, uom="M")],
        hold=[stock_row("RM-02", 4, uom="M")],
        receipts=[receipt_row("IN/09", date(2026, 12, 15), 0, code="RM-02", uom="M")],
    )


# ------------------------------------------------------------ a new upload


def test_t052_a_new_upload_has_its_steps_page_41_c3():
    """The first order takes 8 of the 10. The second gets 2, and 5 come two days after its Start: that shortage stays,
    also when the month ends with 1 left (C3)."""
    c = person()
    batch = publish(c)
    assert batch.rules == steps.RULES and standing(c) == "ready"
    assert told(batch) == {"P/PCON/00001": ("ready", "", 0), "P/MO/00002": ("late", VENDOR, 1)}
    second = Order.objects.get(batch=batch, ref="P/MO/00002")
    waits = Wait.objects.filter(batch=batch).order_by("n")
    assert [(w.order_n, w.via_n, w.kind, w.key, w.supplier, w.qty) for w in waits] == [
        (second.n, second.n, "advance", VENDOR, "Test Vendor", 4),
        (second.n, second.n, "advance", VENDOR, "Test Vendor", 1),
    ]
    need = Need.objects.get(batch=batch, order_n=second.n)
    takes = Take.objects.filter(batch=batch, need_n=need.n).values_list("receipt_n", flat=True)
    assert {(w.need_n, w.material_n) for w in waits} == {(need.n, need.material_n)}
    assert {w.receipt_n for w in waits} == set(takes)
    assert c.get("/api/materials").json()["rows"][0]["balances"][0] == 1


def test_t052_what_belongs_to_what_is_kept_p13():
    batch = publish(person(), family())
    n = dict(Order.objects.filter(batch=batch).values_list("ref", "n"))
    assert set(Part.objects.filter(batch=batch).values_list("parent_n", "child_n")) == {
        (n["P/MO/00001"], n["P/MO/00011"]),
        (n["P/MO/00002"], n["P/MO/00012"]),
    }
    assert told(batch) == {
        "P/MO/00001": ("buy", "buy:RM-01|KG", 1),  # by the material of its frame
        "P/MO/00011": ("buy", "buy:RM-01|KG", 1),
        "P/MO/00002": ("check", "", 1),  # its frame has no components (R021)
        "P/MO/00012": ("check", "", 1),
    }
    above = Wait.objects.get(batch=batch, order_n=n["P/MO/00001"])
    assert (above.via_n, above.qty, above.receipt_n) == (n["P/MO/00011"], 5, None)
    assert Material.objects.get(batch=batch, n=above.material_n).code == "RM-01"
    idle = Idle.objects.get(batch=batch)
    assert (idle.code, idle.uom, idle.name, idle.on_hand, idle.held) == ("RM-02", "M", "Test wire", 30, 4)


def test_t052_a_stock_in_another_unit_than_the_orders_ask_for_is_not_lost():
    files = fixture(orders=[order_row("P/MO/1", date(2026, 12, 3), 8, uom="PC")])
    batch = publish(person(), files)
    assert set(Idle.objects.filter(batch=batch).values_list("code", "uom", "on_hand")) == {
        ("RM-01", "KG", 12), ("RM-02", "KG", 0),
    }  # fmt: skip
    assert told(batch)["P/MO/1"] == ("check", "", 1)


@pytest.mark.parametrize("cut", ["planning_order", "planning_wait", "planning_idle", "the end"])
def test_t052_cut_off_half_way_there_is_neither_plan_nor_step(monkeypatch, cut):
    c = person()
    old = publish(c)
    before = rows(old)
    real = bulk._copy

    def cut_off(table, columns, given):
        if table.as_string(None) == f'"{cut}"':
            raise OSError("the disk is full")
        real(table, columns, given)

    monkeypatch.setattr(bulk, "_copy", cut_off)
    if cut == "the end":
        monkeypatch.setattr(store, "summarise", lambda *a: 1 / 0)
    send(c, more(9))
    batch = work()
    assert batch.state == "failed" and batch.rules == 0
    assert not any(rows(batch).values())
    assert rows(old) == before and standing(c) == "ready"


def test_a10_a_refused_upload_leaves_the_steps_and_what_is_in_stock_is_not_counted_twice():
    c = person()
    done = [receipt_row("IN/01", date(2026, 12, 4), 4, status="Done"), receipt_row("IN/02", date(2026, 12, 6), 5)]
    batch = publish(c, fixture(stock=[stock_row("RM-01", 12, 5), stock_row("RM-02", 0)], receipts=done))
    before = rows(batch)
    # The 4 are in the stock already: the second order still misses 5, and one delivery is asked about, not two.
    answer = steps.answers(batch, 6)[VENDOR]
    assert (len(answer.orders), len(answer.deliveries)) == (1, 1)
    assert Wait.objects.get(batch=batch).qty == 5
    send(c, more(9) | {"receipts": b"broken"})
    assert work().state == "refused"
    assert rows(batch) == before and standing(c) == "ready" and Wait.objects.count() == 1


def test_i01_shuffled_rows_give_the_same_steps():
    c = person()
    orders = [order_row(f"P/MO/{n}", date(2026, 12, n), 7) for n in range(2, 9)]
    stocks, lots = (
        [stock_row("RM-01", 20, 24), stock_row("RM-02", 5)],
        [receipt_row("IN/1", date(2026, 12, 3), 9), receipt_row("IN/2", date(2026, 11, 3), 15)],
    )
    one = publish(c, fixture(orders=orders, stock=stocks, receipts=lots))
    two = publish(c, fixture(orders=orders[::-1], stock=stocks[::-1], receipts=lots[::-1]))
    assert told(one) == told(two) and {x[0] for x in told(one).values()} == {"ready", "confirm", "way", "buy"}

    def counted(b):
        return {k: (a.kinds, len(a.orders), len(a.frees), len(a.deliveries), len(a.waited))
                for k, a in steps.answers(b, 6).items()}  # fmt: skip

    assert counted(one) == counted(two)


# ------------------------------------------------------------ one count for every page


def test_c5_the_same_figure_wherever_it_is_read():
    """5 KG to bring forward: on Materials, in the waits, and under the supplier."""
    c = person()
    batch = publish(c)
    row = c.get("/api/materials?months=6").json()["rows"][0]
    waits = Wait.objects.filter(batch=batch, key=VENDOR)
    assert row["actions"][0] == {"kind": "advance", "qty": 5} and sum(w.qty for w in waits) == 5
    answer = steps.answers(batch, 6)[VENDOR]
    assert row["waiting"] == len(answer.orders) == 1 and answer.deliveries == {w.receipt_n for w in waits}
    assert (answer.kinds, answer.supplier, answer.waited) == ({"advance"}, "Test Vendor", answer.deliveries)
    assert set(answer.orders.values()) == {date(2026, 12, 5)} and answer.frees == set(answer.orders)


def late_ones():
    """Nine late deliveries of three suppliers; orders wait for six of them. One supplier only has what nobody needs."""

    def lot(n, code, supplier, qty=5):  # fmt: skip
        return receipt_row(f"IN/{n}", date(2026, 11, 2), qty, code=code) | {"Contact": supplier}

    both = order_row("P/MO/00003", date(2026, 12, 5), 10, code="A")
    return fixture(
        orders=[
            order_row("P/MO/00001", date(2026, 12, 3), 10, code="A"),
            order_row("P/MO/00002", date(2027, 3, 3), 10, code="B"),
            both,
            order_row(None, None, 5, code="B"),
            order_row("P/MO/00004", None, 5, code="A"),
        ],
        stock=[stock_row(x, 0, n) for x, n in (("A", 20), ("B", 20), ("C", 5))] + [stock_row("D", 3, 4)],
        hold=[stock_row("D", 0)],
        receipts=[
            *(lot(n, "A", "North") for n in range(4)),
            *(lot(n, "B", "South") for n in range(4, 8)),
            lot(8, "C", "West"),  # no order asks for it
            lot(9, "D", "West", 4) | {"Status": "Draft"},  # does not count (R005)
        ],
    )


def test_t052_every_late_delivery_is_counted_and_how_many_are_waited_for_r027():
    batch = publish(person(), late_ones())
    of = steps.answers(batch, 12)
    n = {o.ref[-1]: o.n for o in Order.objects.filter(batch=batch)}
    north, south, west = (of[f"supplier:{x}"] for x in ("North", "South", "West"))
    assert [(len(a.deliveries), len(a.waited)) for a in (north, south, west)] == [(4, 4), (4, 3), (1, 0)]
    assert set(north.orders) == {n["1"], n["3"]} and north.frees == {n["1"]}  # the third waits for South too
    assert set(south.orders) == {n["2"], n["3"]} and south.frees == {n["2"]}
    assert (west.orders, west.frees, west.kinds) == ({}, set(), {"confirm"})
    # Three months: the order of March is not in them. Its deliveries are late all the same, and are asked about.
    near = steps.answers(batch, 3)["supplier:South"]
    assert set(near.orders) == {n["3"]} and near.frees == set() and (len(near.deliveries), len(near.waited)) == (4, 1)


def test_t052_a_late_delivery_of_a_material_with_a_fault_is_asked_about_and_the_period_ends_with_its_last_day():
    files = fixture(
        orders=[order_row("P/MO/00001", date(2026, 12, 31), 5), order_row("P/MO/00002", date(2027, 1, 1), 5)],
        stock=[stock_row("RM-01", 0, 0), stock_row("RM-02", 0, 0)],
        hold=[stock_row("RM-01", 0)],
        receipts=[receipt_row("IN/01", date(2026, 11, 2), 3, code="RM-09")],  # it is not in the stock file
    )
    batch = publish(person(), files)
    of = steps.answers(batch, 1)
    assert len(of["supplier:Test Vendor"].deliveries) == 1 and not of["supplier:Test Vendor"].orders
    first = Order.objects.get(batch=batch, ref="P/MO/00001").n
    assert set(of["buy:RM-01|KG"].orders) == {first} and len(steps.answers(batch, 2)["buy:RM-01|KG"].orders) == 2


def test_t052_an_order_without_a_start_is_in_every_period_and_a_fault_frees_nobody():
    batch = publish(person(), late_ones())
    for months in (1, 12):
        a = steps.answers(batch, months)["data:no_start:P/MO/00004"]
        assert (list(a.orders.values()), a.frees, a.deliveries, a.kinds) == ([None], set(), set(), {"check"})


def test_t052_what_has_to_be_bought_names_its_material():
    batch = publish(person(), fixture(orders=[order_row("P/MO/1", date(2026, 12, 3), 20)], receipts=[
        receipt_row("IN/01", date(2026, 12, 1), 6)]))  # fmt: skip
    a = steps.answers(batch, 1)["buy:RM-01|KG"]
    assert Material.objects.get(batch=batch, n=a.material_n).code == "RM-01" and a.supplier == ""
    assert (len(a.orders), len(a.frees), a.deliveries) == (1, 1, set())


# ------------------------------------------------------------ the plans that are there


def test_t052_a_plan_from_before_gets_its_steps_and_nothing_else_changes(monkeypatch):
    c = person()
    batch = publish(c, family())
    right, page = rows(batch), c.get("/api/materials?months=12").json()
    without_rows(batch)
    # So the version before had judged the panel whose frame is empty.
    as_the_version_before(batch, **{"00002": {"status": "ready", "reasons": [], "ready": DEC, "late_days": 0}})
    assert standing(c) == "pending" and c.get("/api/materials?months=12").json() == page
    events = Event.objects.count()
    round_of_the_worker(monkeypatch)
    said = Event.objects.order_by("-pk").first()  # p23: which calculation, and how many orders stand otherwise now
    assert (said.who, said.what, said.target) == ("Nexus", "worked_again", str(batch.pk))
    assert said.detail == {"rules": [0, steps.RULES], "orders": {"ready → data": 1}}
    assert rows(batch) == right and Order.objects.get(ref="P/MO/00002").reasons == ["no_components"]
    batch.refresh_from_db()
    assert (standing(c), batch.rules, batch.begun) == ("ready", steps.RULES, 0)
    assert c.get("/api/revision").json()["revision"] == 1 and Event.objects.count() == events + 1
    assert c.get("/api/materials?months=12").json() == page
    assert jobs.fill_steps() is False


def test_t052_the_one_in_use_comes_first_and_every_plan_gets_its_own():
    c = person()
    plans = [publish(c, more(n)) for n in (5, 7, 900)]
    post(c, f"/api/plans/{plans[1].pk}/use", revision=3)
    right = {b.pk: rows(b, *STEP_TABLES, Order) for b in plans}
    for b in plans:
        as_the_version_before(b)
    done = []
    while jobs.fill_steps():
        done += Batch.objects.filter(rules=steps.RULES).exclude(pk__in=done).values_list("pk", flat=True)
    assert done == [plans[1].pk, plans[2].pk, plans[0].pk]
    assert {b.pk: rows(b, *STEP_TABLES, Order) for b in plans} == right


def test_t052_a_newer_calculation_takes_the_same_road(monkeypatch):
    c = person()
    batch = publish(c)
    assert jobs.fill_steps() is False
    monkeypatch.setattr(steps, "RULES", steps.RULES + 1)
    assert standing(c) == "pending" and jobs.fill_steps() is True and standing(c) == "ready"
    batch.refresh_from_db()
    assert batch.rules == steps.RULES


def test_t052_a_plan_that_the_version_before_wrote_again_is_seen_by_its_orders():
    """`rules` says that there are steps, the rows say that there are none, and old waits are still there."""
    c = person()
    batch = publish(c)
    right = rows(batch)
    as_the_version_before(batch)
    Batch.objects.update(rules=steps.RULES)
    Wait.objects.create(batch=batch, n=77, order_n=1, via_n=1, kind="buy", key="of the plan before")
    assert standing(c) == "pending" and jobs.fill_steps() and standing(c) == "ready"
    assert rows(batch) == right


def test_i02_a_preview_that_waits_while_the_steps_are_filled_can_still_be_published():
    a, b = person("a"), person("b")
    batch = publish(a)
    as_the_version_before(batch)
    send(b, more(9))
    new = work()
    assert jobs.fill_steps() and Batch.objects.get(pk=new.pk).state == "ready"
    assert post(b, f"/api/uploads/{new.pk}/publish", revision=1).json() == {"revision": 2}
    assert post(a, f"/api/uploads/{new.pk}/publish", revision=1).json()["code"] == "stale"  # the second is still told
    assert standing(a) == "ready" and told(new)["P/MO/00002"][0] == "buy"


def test_t052_a_preview_of_the_version_before_gets_its_steps_when_it_is_published():
    c = person()
    send(c)
    batch = work()
    as_the_version_before(batch)
    assert jobs.fill_steps() is False  # it may be dropped yet
    assert post(c, f"/api/uploads/{batch.pk}/publish", revision=0).status_code == 200
    assert standing(c) == "pending" and jobs.fill_steps() and standing(c) == "ready"


def test_i03_p5_the_steps_go_back_with_the_plan_and_away_with_it():
    c = person()
    batches = [publish(c, more(n)) for n in range(1, 12)]
    jobs.clean_up()
    assert {*Order.objects.values_list("batch", flat=True)} == {b.pk for b in batches[1:]}
    for table in STEP_TABLES:
        assert not table.objects.filter(batch_id=batches[0].pk).exists()
    kept = rows(batches[1])
    post(c, f"/api/plans/{batches[1].pk}/use", revision=11)
    assert standing(c) == "ready" and rows(batches[1]) == kept and jobs.fill_steps() is False
    # 2 are left for the second order. The one that asks for 2 is ready, the one that asks for 11 misses 3.
    assert told(batches[1])["P/MO/00002"][0] == "ready" and told(batches[10])["P/MO/00002"][0] == "buy"


# ------------------------------------------------------------ what cannot be done


def test_t100_a_plan_from_before_that_lacks_a_quantity_stays_and_gets_its_steps(monkeypatch):
    c = person()
    files = fixture(orders=[order_row("P/MO/00001", date(2026, 12, 3), 5), order_row(None, None, None, uom="")])
    files |= fixture(stock=[stock_row("RM-01", 12, None), stock_row("RM-02", 0)], orders=[]) | {
        "orders": files["orders"]
    }
    with monkeypatch.context() as before:
        before.setattr(workbooks, "_given", lambda *_: None)
        batch = publish(c, files)
    right, page = rows(batch), c.get("/api/materials").json()
    as_the_version_before(batch)
    assert jobs.fill_steps() is True and rows(batch) == right and c.get("/api/materials").json() == page
    batch.refresh_from_db()
    assert batch.rules == steps.RULES and told(batch)["P/MO/00001"][0] == "check"
    send(c, files | {"orders": fixture(orders=[order_row("P/MO/00001", date(2026, 12, 3), None)])["orders"]})
    assert work().state == "refused"  # an upload that lacks one is not taken


def test_t052_a_plan_whose_files_cannot_be_read_is_marked_and_not_tried_again(monkeypatch):
    c = person()
    older, batch = publish(c), publish(c, more(9))
    page = c.get("/api/materials").json()
    for b in (older, batch):
        as_the_version_before(b)
    SourceFile.objects.filter(batch=batch, role="orders").update(data=b"broken")
    tried, real = [], jobs._from_files
    monkeypatch.setattr(jobs, "_from_files", lambda b, *more, **k: tried.append(b.pk) or real(b, *more, **k))
    for _ in range(5):
        jobs.fill_steps()
    assert tried == [batch.pk, older.pk]
    assert standing(c) == "never" and c.get("/api/materials").json() == page
    assert dict(Batch.objects.values_list("pk", "rules")) == {batch.pk: steps.CANNOT, older.pk: steps.RULES}
    assert set(told(batch).values()) == {("", "", 0)}


@pytest.mark.parametrize("what", ["quantity", "order", "material"])
def test_t052_steps_never_stand_beside_the_figures_of_another_plan(what):
    c = person()
    batch = publish(c)
    as_the_version_before(batch)
    if what == "quantity":
        Need.objects.filter(batch=batch, place=2).update(uncovered=Decimal("0.00000000000000000001"))
    elif what == "order":
        Order.objects.filter(batch=batch, ref="P/MO/00002").delete()
    else:
        Material.objects.filter(batch=batch).update(uom="PC")
    before = rows(batch)
    assert jobs.fill_steps() and standing(c) == "never" and rows(batch) == before


def test_t052_a_quantity_with_more_digits_than_are_kept_is_the_same_quantity():
    c = person()
    batch = publish(c, more(1.0000000000000001e-7))
    as_the_version_before(batch)
    assert jobs.fill_steps() and standing(c) == "ready"


def test_t052_a_stop_in_the_middle_leaves_nothing_and_is_tried_three_times(monkeypatch):
    """The program is killed, or the database goes away: no difference for what is kept."""
    c = person()
    batch = publish(c)
    as_the_version_before(batch)
    before = rows(batch)
    real = bulk._copy

    def cut_off(table, columns, given):
        if table.as_string(None) == '"planning_idle"':
            raise OperationalError("the connection is gone")
        real(table, columns, given)

    monkeypatch.setattr(bulk, "_copy", cut_off)
    for n in (1, 2, 3):
        with pytest.raises(OperationalError):
            jobs.fill_steps()
        batch.refresh_from_db()
        assert (batch.begun, batch.rules, standing(c)) == (n, 0, "pending") and rows(batch) == before
    monkeypatch.setattr(bulk, "_copy", real)
    monkeypatch.setattr(jobs, "TRIES_AGAIN", 4)
    assert jobs.fill_steps() and standing(c) == "ready"  # after an outage it goes on by itself
    batch.refresh_from_db()
    assert batch.begun == 0
    as_the_version_before(batch)
    Batch.objects.update(begun=4)
    assert jobs.fill_steps() and standing(c) == "never" and jobs.fill_steps() is False


def test_t052_what_goes_wrong_in_the_database_is_not_taken_for_a_bad_plan(monkeypatch):
    """A full disk for one: the driver says so in its own words, in the middle of a COPY."""
    c = person()
    batch = publish(c)
    as_the_version_before(batch)
    monkeypatch.setattr(steps.Found, "_wait", lambda *_: (None,) * 9)
    with pytest.raises(IntegrityError):
        jobs.fill_steps()
    assert standing(c) == "pending" and set(told(batch).values()) == {("", "", 0)}
    # The worker does not use up its three tries in the same bad moment, and works out uploads meanwhile.
    monkeypatch.setattr(program.time, "sleep", lambda _: None)
    monkeypatch.setattr(program, "close_old_connections", lambda: None)
    worker = program.Worker()
    for _ in range(5):
        worker.round()
    batch.refresh_from_db()
    assert (batch.begun, standing(c)) == (2, "pending")


def test_t052_an_upload_comes_before_the_steps_of_old_plans(monkeypatch):
    c = person()
    batch = publish(c)
    as_the_version_before(batch)
    send(c, more(9))
    monkeypatch.setattr(program.time, "sleep", lambda _: None)
    worker, seen = program.Worker(), []
    for _ in range(2):
        worker.round()
        seen.append((Batch.objects.exclude(pk=batch.pk).get().state, standing(c)))
    assert seen == [("ready", "pending"), ("ready", "ready")]


# ------------------------------------------------------------ the version before this one


def test_t052_the_version_before_can_write_a_plan_and_delete_one():
    """Its own words to the database, without the new columns and tables. The whole of it: scripts/try-back.sh."""
    batch = publish(person())
    with connection.cursor() as c:
        c.execute(
            "insert into planning_batch (state, cutoff, uploaded_by_id, uploaded_at, tries, problems, summary) "
            "select 'published', cutoff, uploaded_by_id, uploaded_at, 0, '[]', '{}' from planning_batch returning id"
        )
        new = c.fetchone()[0]
        old = [f.column for f in Order._meta.local_concrete_fields if f.name not in ("batch", "step", "alone", "held")]
        names = ", ".join(connection.ops.quote_name(x) for x in old)
        c.execute(f"insert into planning_order (batch_id, {names}) select %s, {names} from planning_order", [new])
        assert Batch.objects.get(pk=new).rules == 0 and {o.step for o in Order.objects.filter(batch=new)} == {""}
        assert steps.standing(Batch.objects.get(pk=new)) == "pending"
        c.execute("update planning_site set active_id = %s", [new])
        for table in (*BATCH_TABLES[len(STEP_TABLES) :], SourceFile):
            c.execute(f"delete from {table._meta.db_table} where batch_id = %s", [batch.pk])
        c.execute("delete from planning_batch where id = %s", [batch.pk])
        c.execute("set constraints all immediate")  # nothing in the database holds the plan
    assert Wait.objects.filter(batch_id=batch.pk).count() == 2 and Idle.objects.count() == 1
    jobs.clean_up()
    assert not any(t.objects.exists() for t in STEP_TABLES)


def test_t052_the_clean_up_takes_only_what_has_no_plan():
    c = person()
    batch = publish(c, family())
    send(c, more(9))
    new = work()
    before = rows(batch), rows(new)
    for table, more_ in ((Part, dict(parent_n=1, child_n=2)), (Idle, dict(code="X", uom="", name=""))):
        table.objects.create(batch_id=10**6, n=1, **more_)
    Note.objects.create(kind="reason", about="P/MO/00001", by=User.objects.get(), choice="postponed")
    jobs.clean_up()
    assert (rows(batch), rows(new)) == before and Note.objects.count() == 1
    assert Counter({*Part.objects.values_list("batch", flat=True)}) == Counter([batch.pk])


def test_t052_a_note_outlives_every_plan_and_there_is_one_for_each_order():
    c = person()
    batch = publish(c)
    by = User.objects.get()
    Note.objects.create(kind="reason", about="P/MO/00002", by=by)
    Note.objects.create(kind="message", about="P/MO/00002", by=by)
    with pytest.raises(IntegrityError), transaction.atomic():
        Note.objects.create(kind="reason", about="P/MO/00002", by=by)
    publish(c, more(9))
    Site.objects.update(active=Batch.objects.latest("pk"))
    batch.delete()
    assert Note.objects.count() == 2


# ------------------------------------------------------------ two workers, two connections


@pytest.fixture
def two_sides():
    """A worker that stands still in the middle of a plan, until it is told to go on."""
    Site.objects.get_or_create(pk=1)  # another test like this one has emptied the tables

    class Halted:
        def __init__(self, monkeypatch, at):
            self.reached, self.go, self.said = threading.Event(), threading.Event(), []
            real = getattr(*at)

            def halt(*a, **k):
                if threading.current_thread() is self.thread:
                    self.reached.set()
                    assert self.go.wait(20)
                return real(*a, **k)

            monkeypatch.setattr(*at, halt)
            self.thread = threading.Thread(target=self.run)

        def run(self):
            try:
                self.said.append(jobs.fill_steps())
            except Exception as e:
                self.said.append(e)
            finally:
                connection.close()

        def __enter__(self):
            self.thread.start()
            assert self.reached.wait(20)
            with connection.cursor() as c:  # whoever has to wait for the other one shows it here
                c.execute("set lock_timeout = '3s'")
            return self

        def __exit__(self, *_):
            self.go.set()
            self.thread.join(20)

    return Halted


@pytest.mark.django_db(transaction=True)
def test_t052_two_workers_never_take_the_same_plan_and_nobody_waits_for_them(two_sides, monkeypatch):
    c = person()
    one, two = publish(c), publish(c, more(9))
    right = rows(one), rows(two)
    for b in (one, two):
        as_the_version_before(b)
    with two_sides(monkeypatch, (jobs, "read_batch")) as other:  # it works on the plan in use
        assert jobs.fill_steps() is False  # one at a time: this one does not count the work of the other as a try
        assert set(Batch.objects.values_list("pk", "rules", "begun")) == {(one.pk, 0, 0), (two.pk, 0, 1)}
        assert standing(c) == "pending"
        # Going back, and forward to the very plan that is being worked on.
        assert post(c, f"/api/plans/{one.pk}/use", revision=2).status_code == 200
        assert post(c, f"/api/plans/{two.pk}/use", revision=3).status_code == 200
        send(c, more(11))
        assert work().state == "ready"
        jobs.clean_up()
    assert other.said == [True] and standing(c) == "ready"
    assert jobs.fill_steps() is True  # the next one, and the lock is free again
    assert (rows(one), rows(two)) == right


@pytest.mark.django_db(transaction=True)
def test_t052_a_plan_that_goes_while_its_steps_are_written(two_sides, monkeypatch):
    c = person()
    gone, stays = publish(c), publish(c, more(9))
    as_the_version_before(gone)
    without_rows(gone)
    monkeypatch.setattr(jobs, "kept_plans", lambda active: [stays.pk])
    with two_sides(monkeypatch, (jobs, "read_batch")) as other:
        jobs.clean_up()  # this version leaves it to the next time, and waits for nobody
        assert Batch.objects.filter(pk=gone.pk).exists()
    assert other.said == [True] and steps.standing(Batch.objects.get(pk=gone.pk)) == "ready"
    jobs.clean_up()
    assert not Batch.objects.filter(pk=gone.pk).exists() and not Wait.objects.filter(batch_id=gone.pk).exists()


@pytest.mark.django_db(transaction=True)
def test_t052_the_version_before_deletes_a_plan_while_its_steps_are_written(two_sides, monkeypatch):
    """It asks nobody and waits for the row. One of the two is sent back by the database, or rows are left: after the
    next clean-up there is no row without a plan."""
    c = person()
    gone, stays = publish(c), publish(c, more(9))
    as_the_version_before(gone)
    without_rows(gone)

    def delete():
        with connection.cursor() as x:
            x.execute("begin")
            for table in (*BATCH_TABLES[len(STEP_TABLES) :], SourceFile):
                x.execute(f"delete from {table._meta.db_table} where batch_id = %s", [gone.pk])
            x.execute("delete from planning_batch where id = %s", [gone.pk])
            x.execute("commit")
        connection.close()

    with two_sides(monkeypatch, (steps.Found, "write")):
        t = threading.Thread(target=delete)
        t.start()
        t.join(0.5)
    t.join(20)
    monkeypatch.setattr(jobs, "kept_plans", lambda active: [stays.pk])
    jobs.clean_up()
    assert {*Batch.objects.values_list("pk", flat=True)} == {stays.pk}
    for table in STEP_TABLES:
        assert {*table.objects.values_list("batch", flat=True)} <= {stays.pk}


@pytest.mark.django_db(transaction=True)
def test_t052_a_worker_that_is_killed_leaves_the_plan_to_the_next_one(two_sides, monkeypatch):
    c = person()
    batch = publish(c)
    right = rows(batch)
    as_the_version_before(batch)
    with two_sides(monkeypatch, (steps.Found, "write")) as other, connection.cursor() as x:
        x.execute(
            "select pg_terminate_backend(pid) from pg_stat_activity "
            "where datname = current_database() and pid <> pg_backend_pid()"
        )
    assert isinstance(other.said[0], OperationalError)
    batch.refresh_from_db()
    assert (batch.begun, batch.rules, standing(c)) == (1, 0, "pending") and set(told(batch).values()) == {("", "", 0)}
    assert jobs.fill_steps() and rows(batch) == right


def test_t052_an_hour_later_a_preview_goes_with_its_steps():
    c = person()
    send(c, family())
    batch = work()
    assert Part.objects.filter(batch=batch).count() == 2
    Batch.objects.update(ready_at=timezone.now() - timedelta(minutes=61))
    jobs.clean_up()
    assert not Batch.objects.exists() and not any(t.objects.exists() for t in STEP_TABLES)


def test_t052_every_excel_file_says_which_calculation_it_is_p23():
    c = person()
    batch = publish(c)
    for rules, says in (steps.RULES, f"Version {steps.RULES}"), (0, "Version 0"), (steps.CANNOT, "Not known"):
        Batch.objects.filter(pk=batch.pk).update(rules=rules)
        r = post(c, "/api/materials.xlsx", revision=1, months=6, rows=[], shown="")
        notes = openpyxl.load_workbook(io.BytesIO(r.content))["Report notes"]
        assert {a.value: b.value for a, b in notes.iter_rows(max_col=2)}["Calculation"] == says
