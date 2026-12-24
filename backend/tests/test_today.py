"""Today, from the server (T056): one test for each line of its “Done when”, and the scenarios of the book on this
answer. R020, R024, R027, R028; p12, p17."""

# ruff: noqa: F811 (`c` and `clock` are fixtures of test_buying)

import random
from collections import Counter
from datetime import date, timedelta

import pytest
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from engine.rules import DEFAULT_MONTHS
from planning import steps, store
from planning.models import Batch, Order, Receipt, Site, Wait
from tests.make import CUTOFF, day, fixture, line, order, receipt, receipt_row, ref, stock
from tests.test_buying import NOV, VENDOR, advised, c, clock, keep, use  # noqa: F401
from tests.test_server import fresh, person, publish  # noqa: F401
from tests.test_steps import by, family, made_up

pytestmark = pytest.mark.django_db
OLD = CUTOFF - timedelta(days=31)


def today(c, **asked):
    r = c.get("/api/today", asked)
    assert r.status_code == 200, r.json()
    return r.json()


def rows(c):
    return [(x["key"].split(":")[1], x["soon"], x["later"], x["wait"]) for x in today(c)["answers"]]


# ------------------------------------------------------------ what to do first


def test_t056_page_41_from_the_files(c):
    publish(c)
    said = today(c)
    assert said == {
        "start": {"ready": 0, "old": 0},  # the first order starts on the 3rd
        "call": {"suppliers": 1, "deliveries": 2, "waited": 2, "orders": 1},
        "buy": 0,
        "check": 0,
        "held": 1,
        "answers": [
            {
                "key": VENDOR,
                "who": "supplier",
                "name": "Test Vendor",
                "about": {"materials": [{"code": "RM-01", "uom": "KG", "name": "Test wire"}], "oldest": None},
                "ask": {"dates": 0, "earlier": 2, "qty": None, "uom": None},
                "soon": 1,
                "later": 0,
                "wait": 1,
                "first": "2026-12-05",
            }
        ],
        "readiness": [
            {"group": "TX", "state": "late", "orders": 1, "unconfirmed": 0},
            {"group": "TX", "state": "ready", "orders": 1, "unconfirmed": 0},
        ],
    }


def of_materials(asked, late=()):
    """An order for each start, that waits for the materials beside it. `late`: those that a supplier of the same name
    owes; the others nobody has ordered."""
    codes = sorted({x for _, xs in asked for x in xs})
    return use(
        [order(f"MO/{i}", s, *(line(1, x) for x in xs)) for i, (s, xs) in enumerate(asked, start=1)],
        [stock(0, code=x) for x in codes],
        [by(receipt(100, NOV, x), x) for x in late],
    )


def test_t056_the_first_row_lets_the_most_orders_start_within_30_days(c, clock):
    """Counted from the day of the files, not from the day somebody reads it: the 31st is the last one."""
    clock(day(20))
    near, far = day(31), day(1, 1, 2027)
    asked = [(near, "A"), (near, "A"), (far, "B"), (far, "B"), (far, "B"), (near, "B")]
    of_materials(asked, late="B")
    assert rows(c) == [("A|KG", 2, 0, 2), ("B", 1, 3, 4)]


def test_t056_equal_ones_by_later_then_by_who_waits_then_by_the_earliest_start(c):
    near, far = day(9), day(1, 2, 2027)
    asked = [(near, "A"), (near, "B"), (far, "B"), (near, "C"), (far, "C"), (near, "CZ"),
             (day(5), "XZ"), (day(4), "YZ"), (far, "Z"), (far, "Z"), (far, "Z")]  # fmt: skip
    of_materials(asked)
    assert [x[0][0] for x in rows(c)] == ["C", "B", "A", "Z", "Y", "X"]
    assert [x[1:] for x in rows(c)] == [(1, 1, 3), (1, 1, 2), (1, 0, 1), (0, 3, 6), (0, 0, 1), (0, 0, 1)]


def test_t056_an_order_that_waits_for_two_answers_is_in_wait_of_both_and_lets_go_after_neither(c):
    of_materials([(day(9), "AB")], late="A")
    assert rows(c) == [("B|KG", 0, 0, 1), ("A", 0, 0, 1)]
    assert today(c)["held"] == 1  # one order, however many answers


def test_t056_what_to_ask_and_about_what(c):
    lots = [receipt(3, OLD), receipt(4, NOV, "RM-02"), receipt(2, day(20))]
    orders = [order("MO/1", day(5), 5, line(9, "RM-02")), order("MO/2", day(6), line(2.5, "RM-03"))]
    use(orders, [stock(0, code=f"RM-0{i}") for i in (1, 2, 3)], lots)
    of = {x["key"]: x for x in today(c)["answers"]}
    assert of[VENDOR]["ask"] == {"dates": 2, "earlier": 1, "qty": None, "uom": None}
    assert (of[VENDOR]["about"]["oldest"], [m["code"] for m in of[VENDOR]["about"]["materials"]]) == (
        31,
        ["RM-01", "RM-02"],
    )
    b = of["buy:RM-03|KG"]
    assert (b["who"], b["name"], b["ask"]) == ("buy", "RM-03", {"dates": 0, "earlier": 0, "qty": 2.5, "uom": "KG"})
    assert b["about"] == {"materials": [{"code": "RM-03", "uom": "KG", "name": "Name of RM-03"}], "oldest": None}


def test_a46_a_fault_stands_in_its_own_figure_and_not_among_the_answers(c):
    """RM-01 is not covered, RM-02 is not in the stock file. What is short stays among the answers, and frees nobody."""
    use([order("MO/1", day(3), line(5), line(5, "RM-02")), order("MO/2", None, 5), order("MO/3", day(4))], [stock(0)])
    said = today(c)
    assert (said["check"], said["held"], said["buy"]) == (3, 3, 1)
    assert [(x["key"], x["soon"], x["later"], x["wait"]) for x in said["answers"]] == [("buy:RM-01|KG", 0, 0, 1)]


def test_t056_two_starts_that_do_not_fit_are_no_answer(c):
    use(family(day(5), day(10), 5), [stock(0)], [receipt(5, day(8))])
    said = today(c)
    assert (said["answers"], said["held"], said["check"]) == ([], 1, 0)


def test_t056_with_nothing_held_the_answer_is_an_empty_list(c):
    use([order("MO/1", day(5), 5)], [stock(5)])
    said = today(c)
    assert (said["answers"], said["held"], said["buy"], said["check"]) == ([], 0, 0, 0)
    assert said["call"] == {"suppliers": 0, "deliveries": 0, "waited": 0, "orders": 0}
    use([], [stock(5)])
    assert today(c)["readiness"] == [] and today(c)["answers"] == []


# ------------------------------------------------------------ the four figures


def test_t056_c39_ready_orders_whose_start_has_come_and_those_of_long_ago_r028(c, clock):
    """More than 30 days before the day of the files, and not before the day somebody reads it."""
    clock(day(9))
    starts = [OLD, OLD + timedelta(days=1), CUTOFF, CUTOFF + timedelta(days=1)]
    use(
        [order(f"MO/{i}", s, 1) for i, s in enumerate(starts)] + [order("MO/9", OLD, line(1, "RM-02"))],
        [stock(9), stock(0, code="RM-02")],
    )
    assert today(c)["start"] == {"ready": 3, "old": 1}


def test_t056_every_late_delivery_is_counted_and_how_many_are_waited_for_p14(c):
    """R027. 5 asked about, orders wait for 3. The supplier nobody waits for is in the figure and not in the list."""
    lots = [
        by(receipt(5, NOV), "North"),
        by(receipt(5, NOV), "North"),
        by(receipt(5, day(20), "RM-02"), "South"),
        by(receipt(50, day(25), "RM-02"), "South"),  # in time for nobody, and wanted by nobody
        by(receipt(7, NOV, "RM-02"), "West"),
        by(receipt(9, NOV, "ELSE"), "West"),
    ]
    use(
        [order("MO/1", day(5), 5, line(7, "RM-02")), order("MO/2", day(6), line(5, "RM-02"))],
        [stock(0), stock(0, code="RM-02")],
        lots,
    )
    said = today(c)
    assert said["call"] == {"suppliers": 3, "deliveries": 5, "waited": 3, "orders": 2}
    calls = c.get("/api/buying").json()["calls"]
    assert len(calls) == 3 and sum(x["dates"] + x["earlier"] for x in calls) == 5
    use([order("MO/1", day(5), 5)], [stock(5)], [receipt(9, NOV, "ELSE")])
    assert today(c)["call"] == {"suppliers": 1, "deliveries": 1, "waited": 0, "orders": 0} and today(c)["answers"] == []


def test_t056_the_default_months_and_no_other(c):
    """An order that starts in the month after them is not counted yet."""
    use([order("MO/1", day(31, 5, 2027), 5), order("MO/2", day(1, 6, 2027), 5)], [stock(0)])
    said = today(c, months=12)
    assert (said["held"], said["answers"][0]["ask"]["qty"], said["readiness"][0]["orders"]) == (1, 5, 1)
    assert said["answers"][0]["wait"] == 1


def test_t056_what_materials_does_not_say_to_buy_is_not_among_the_answers(c):
    """`buy` and the answers have the rows of Buying. The first order waits for a part that starts after these months,
    and what that part needs is not to be bought in them; the material of the second is to check (R033)."""
    use(family(day(5), day(1, 7, 2027), 5), [stock(0)])
    said = today(c)
    assert (said["held"], said["buy"], said["answers"], c.get("/api/buying").json()["buy"]) == (1, 0, [], [])
    use([order("MO/1", day(5), 5)], [stock(0, incoming=-2)])
    said = today(c)
    assert (said["check"], said["buy"], said["answers"]) == (1, 0, [])


def test_t056_nothing_of_another_plan_is_counted(c):
    """The first order of the plan before hung on a late delivery; the first one now has a fault."""
    first = order("MO/1", day(5), 5)
    before = use([first], [stock(0)], [receipt(5, NOV)])
    assert today(c)["readiness"][0]["unconfirmed"] == 1
    second = order("MO/1", None, 5)
    second.row = first.row  # both stood in the same row of their files
    use([second], [stock(0)])
    assert Wait.objects.filter(batch=before).exists()
    said = today(c)
    assert (said["readiness"][0]["state"], said["readiness"][0]["unconfirmed"], said["held"]) == ("data", 0, 1)


# ------------------------------------------------------------ readiness


def test_t056_readiness_by_the_states_of_page_12_for_each_group_p17(c):
    group = {"[FG-A] A": "Alpha", "[FG-B] B": "Beta"}
    orders = [
        order("MO/1", day(5), 5, product="[FG-A] A"),  # ready
        order("MO/2", day(6), line(5, "LATE"), product="[FG-A] A"),  # a late delivery: a Data Issue that hangs on it
        order("MO/3", None, 5, product="[FG-A] A"),  # a fault
        order("MO/4", day(6), line(5, "GONE"), product="[FG-B] B"),
        order("MO/5", day(6), line(5, "FAR"), product="[FG-B] B"),
        order("MO/6", day(20), line(5, "SOON"), product="[FG-B] B"),
        order("MO/7", day(6), line(1, "SF", category="Semi-FG / Core"), so="S-9"),
        # Short, and it counts on what is left of the late delivery too. That is said of a Data Issue alone.
        order("MO/8", day(7), line(10, "LATE"), product="[FG-B] B"),
    ]
    stocks = [stock(5), *(stock(0, code=x) for x in ("LATE", "GONE", "FAR", "SOON"))]
    lots = [receipt(10, NOV, "LATE"), receipt(5, day(9), "FAR"), receipt(5, day(9), "SOON")]
    use(orders, stocks, lots, references=[ref(k[1:5], group=v) for k, v in group.items()])
    said = today(c)["readiness"]
    assert [(x["group"], x["state"], x["orders"], x["unconfirmed"]) for x in said] == [
        ("Alpha", "data", 2, 1),
        ("Alpha", "ready", 1, 0),
        ("Beta", "short", 2, 0),
        ("Beta", "late", 1, 0),
        ("Beta", "covered", 1, 0),
        ("", "none", 1, 0),  # no material lines, and no group
    ]
    assert sum(x["orders"] for x in said) == 8


def test_a9_the_shortage_at_the_start_stays_whatever_the_month_ends_with(c):
    """Stock 10 for 8 and 7, 5 usable a day after the second Start: the month ends with 0 and the order is late."""
    use([order("MO/1", day(1), 8), order("MO/2", day(2), 7)], [stock(10)], [receipt(5, day(2))])
    said = today(c)
    assert {x["state"]: x["orders"] for x in said["readiness"]} == {"ready": 1, "late": 1}
    assert (said["start"]["ready"], said["answers"][0]["wait"], said["answers"][0]["ask"]["earlier"]) == (1, 1, 1)


# ------------------------------------------------------------ who asks


def test_t056_who_may_ask_and_what_is_refused(c):
    def code(url="/api/today", who=c):
        r = who.get(url)
        return r.status_code, r.json().get("code")

    assert code() == (404, "no_plan")
    batch = use([order("MO/1", day(5), 5)], [stock(0)])
    assert code() == code("/api/today?revision=1") == (200, None)
    assert code(who=person("reader", publish=False)) == (200, None) and code(who=Client()) == (401, "sign_in")
    assert code("/api/today?revision=2") == (409, "stale") and code("/api/today?revision=") == (400, "bad_request")
    assert c.post("/api/today").status_code == 405
    Order.objects.filter(batch=batch).update(step="")
    assert code() == (409, "steps_pending")
    Batch.objects.update(rules=steps.CANNOT)
    assert code() == (409, "steps_never")


# ------------------------------------------------------------ the same figure wherever it is read (C5)


def test_c5_many_made_up_plans_agree_with_buying_materials_and_orders(c):
    seen = Counter()
    for seed in range(1000, 1150):
        batch = keep(made_up(random.Random(seed)))
        store.lines.cache_clear()
        said, buying, says = today(c), c.get("/api/buying").json(), advised(c, DEFAULT_MONTHS)
        inside = {o.n: o for o in steps.in_period(batch, DEFAULT_MONTHS)}
        waits = [w for w in Wait.objects.filter(batch=batch) if w.order_n in inside]
        asked = [w for w in waits if w.kind in ("confirm", "advance")]
        late = set(Receipt.objects.filter(batch=batch, overdue=True, counted=True).values_list("n", flat=True))
        assert said["call"] == {
            "suppliers": len(buying["calls"]),
            "deliveries": len(late | {w.receipt_n for w in asked}),
            "waited": len({w.receipt_n for w in asked}),
            "orders": len({w.order_n for w in asked}),
        }, seed
        assert said["buy"] == len(buying["buy"])
        step = Counter(o.step for o in inside.values())
        assert said["check"] == step["check"]
        assert said["held"] == step["check"] + step["buy"] + step["confirm"] + step["late"], seed
        come = [o for o in inside.values() if o.step == "ready" and o.start <= CUTOFF]
        assert said["start"] == {"ready": len(come), "old": sum((CUTOFF - o.start).days > 30 for o in come)}

        order_ = [(-x["soon"], -x["later"], -x["wait"], x["first"]) for x in said["answers"]]
        assert order_ == sorted(order_), seed
        of = {x["key"]: x for x in said["answers"]}
        assert not any(k.startswith("data:") for k in of)
        listed = {x["key"]: x for x in [*buying["calls"], *buying["buy"]] if x["orders"]}
        assert set(of) == set(listed), seed
        for key, x in of.items():
            alone = [o for o in inside.values() if o.alone == key]
            near = [o for o in alone if (o.start - CUTOFF).days <= 30]
            assert (x["soon"], x["later"]) == (len(near), len(alone) - len(near)), (seed, key)
            assert x["wait"] == len({w.order_n for w in waits if w.key == key}) == listed[key]["orders"], (seed, key)
            assert x["first"] == listed[key]["first"]
            if x["who"] == "buy":
                m = x["about"]["materials"][0]
                assert x["ask"]["qty"] == says[m["code"], m["uom"]]["buy"] == listed[key]["qty"]
            else:
                assert (x["ask"]["dates"], x["ask"]["earlier"]) == (listed[key]["dates"], listed[key]["earlier"])
            seen[x["who"]] += 1

        ready = Counter({(x["group"], x["state"]): x["orders"] for x in said["readiness"]})
        assert ready == Counter((o.group, o.status) for o in inside.values()) and ready.total() == len(inside), seed
        hanging = {w.order_n for w in asked if w.kind == "confirm" and inside[w.order_n].status == "data"}
        assert sum(x["unconfirmed"] for x in said["readiness"]) == len(hanging), seed
        seen["unconfirmed"] += len(hanging)
        seen["check"] += said["check"]
    assert min(seen[k] for k in ("supplier", "buy", "unconfirmed", "check")) >= 50, seen


def test_t056_the_number_of_questions_to_the_database_does_not_grow(c):
    def asked(n):
        orders = [order(f"MO/{i}", day(5), line(5, f"A{i}"), line(5, f"B{i}")) for i in range(n)]
        lots = [by(receipt(3, d, f"A{i}"), f"S{i}") for i in range(n) for d in (NOV, day(9))]
        use(orders, [stock(0, code=f"{x}{i}") for i in range(n) for x in "AB"], lots)
        store.lines.cache_clear()
        with CaptureQueriesContext(connection) as q:
            today(c)
        return len(q)

    few, many = asked(3), asked(60)
    assert few == many <= 20, (few, many)


def test_t056_a_plan_from_files_with_nothing_to_do_and_one_after_it(c):
    """The answer is of the plan in use, also right after another one was published."""
    publish(c)
    assert today(c, revision=1)["held"] == 1
    publish(c, fixture(receipts=[receipt_row("TEST/IN/01", date(2026, 12, 2), 9)]))
    assert c.get("/api/today", {"revision": 1}).json()["code"] == "stale"
    assert today(c, revision=2)["call"]["suppliers"] == 0 and Site.objects.get().revision == 2
