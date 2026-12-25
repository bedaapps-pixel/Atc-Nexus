"""The first page, from the server (T056): one test for each figure, the examples of the book on this answer, and every
figure held against the list it opens. C5, C24, C39, C43, C45, A46; p12, p14 to p17, p41."""

# ruff: noqa: F811 (`c` and `clock` are fixtures of test_buying)

import random
from collections import Counter, defaultdict
from datetime import date, timedelta

import pytest
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from planning import steps, store
from planning.models import Batch, Order, Receipt, Site, Wait
from tests.make import day, fixture, line, order, receipt, receipt_row, ref, stock
from tests.test_buying import NOV, bushing, c, clock, keep, use  # noqa: F401
from tests.test_left_out import bolts, exclude
from tests.test_server import fresh, person, publish  # noqa: F401
from tests.test_steps import by, family, made_up

pytestmark = pytest.mark.django_db
NONE = {"purchase": 0, "expedite": 0, "late": 0, "hold": 0, "verify": 0}
NAMED = {"buy": "purchase", "advance": "expedite", "confirm": "late", "hold": "hold"}  # as Materials calls them


def asked(c, path="overview", **what):
    r = c.get(f"/api/{path}", what)
    assert r.status_code == 200, r.json()
    return r.json()


def critical(c, **what):
    return [(x["code"], x["orders"], x["first"]) for x in asked(c, **what)["critical"]["rows"]]


def late(c, **what):
    return [(x["supplier"], x["lines"], x["oldest"], x["ordersForLate"]) for x in asked(c, **what)["suppliers"]["rows"]]


# ------------------------------------------------------------ the examples of the book


def test_t056_page_41_from_the_files(c):
    publish(c)
    months = ["2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01", "2027-05-01"]
    assert asked(c) == {
        "revision": 1,
        "cutoff": "2026-12-01",
        "months": {"orders": months, "materials": months},
        "orders": {"all": 2, "ready": 1, "short": 0, "unconfirmed": 0},
        # Two lines of one purchase order are one material, and 2 KG of it are on hold (p14).
        "pairs": NONE | {"expedite": 1, "hold": 1},
        "needed": 0,
        "unsure": 0,
        "readiness": [
            {"group": "TX", "state": "late", "orders": 1, "unconfirmed": 0},
            {"group": "TX", "state": "ready", "orders": 1, "unconfirmed": 0},
        ],
        "starts": [{"late": 1, "ready": 1}, {}, {}, {}, {}, {}],
        "below": [0, 0, 0, 0, 0, 0],
        "critical": {
            "count": 1,
            "rows": [
                {
                    "n": 1,
                    "code": "RM-01",
                    "uom": "KG",
                    "name": "Test wire",
                    "actions": [{"kind": "expedite", "qty": 5}, {"kind": "hold", "qty": 0}],
                    "orders": 1,
                    "first": "2026-12-05",
                }
            ],
        },
        "suppliers": {"count": 0, "rows": []},
    }


def test_t056_page_16_the_bushing(c, clock):
    """36 to bring forward for two orders and 4 to buy for a third."""
    clock(day(8))
    bushing()
    said = asked(c)
    assert said["pairs"] == NONE | {"expedite": 1, "purchase": 1}
    (x,) = said["critical"]["rows"]
    assert x["actions"] == [{"kind": "purchase", "qty": 4}, {"kind": "expedite", "qty": 36}]
    assert (x["orders"], x["first"]) == (3, "2026-12-10")
    assert said["orders"] == {"all": 4, "ready": 1, "short": 1, "unconfirmed": 0}


def test_t056_page_15_the_cable(c, clock):
    """71,000 without a confirmed date, 19,854.94 to bring forward and nothing to buy."""
    clock(day(16))
    asks = [(day(20), "100497.25"), (day(9, 1, 2027), "15135"), (day(9, 2, 2027), "7995.40"),
            (day(9, 3, 2027), "6269.20"), (day(9, 4, 2027), "2944.50"), (day(9, 5, 2027), "3073.90")]  # fmt: skip
    lots = [receipt(71000, date(2026, 11, 26)), receipt("7040.88", day(30)), receipt(50727, day(30, 1, 2027))]
    use([order(f"MO/{i}", s, q) for i, (s, q) in enumerate(asks)], [stock("23616.84")], lots, cutoff=day(16))
    said = asked(c)
    assert said["pairs"] == NONE | {"expedite": 1, "late": 1}
    (x,) = said["critical"]["rows"]
    assert {a["kind"]: round(a["qty"], 2) for a in x["actions"]} == {"expedite": 19854.94, "late": 71000}
    assert (x["orders"], said["orders"]["unconfirmed"]) == (2, 1)
    assert late(c) == [("Test Vendor", 1, 20, 1)]


# ------------------------------------------------------------ the cards


def test_c24_c45_orders_that_wait_for_a_confirmed_date_stand_inside_data_issue_p17(c):
    """One that hangs on a late delivery, and one that waits for it and has a fault too. An order that is short and
    counts on a late delivery as well is short, and not in this figure."""
    lots = [receipt(5, NOV), receipt(5, NOV, "RM-02"), receipt(2, NOV, "RM-03")]
    use(
        [
            order("MO/1", day(5), 5),
            order("MO/2", day(6), line(5, "RM-02"), line(1, "GONE")),
            order("MO/3", day(7), line(5, "RM-03")),
            order("MO/4", None, 5),
        ],
        [stock(0), stock(0, code="RM-02"), stock(0, code="RM-03")],
        lots,
    )
    assert asked(c)["orders"] == {"all": 4, "ready": 0, "short": 1, "unconfirmed": 2}


def test_a46_a_shortage_and_a_late_delivery_without_a_day_are_a_data_issue_and_both_actions_stand(c):
    use(
        [order("MO/1", day(5), 5, line(5, "RM-02"))],
        [stock(0), stock(0, code="RM-02")],
        [receipt(5, NOV)],
    )
    said = asked(c)
    assert said["orders"] == {"all": 1, "ready": 0, "short": 0, "unconfirmed": 1}
    assert said["pairs"] == NONE | {"purchase": 1, "late": 1}


def test_t056_one_code_in_two_units_is_two_pairs_and_one_pair_can_stand_under_several_actions_p14(c):
    use(
        [order("MO/1", day(5), 9, line(4, uom="M"))],
        [stock(5, held=5)],
        [receipt(2, NOV), receipt(3, day(20))],
    )
    assert asked(c)["pairs"] == {"purchase": 1, "expedite": 1, "late": 1, "hold": 1, "verify": 0}
    a = order("MO/1", day(5), 5)
    use([a, order("MO/2", day(5), line(5, "RM-02", uom="PC"))], [stock(0), stock(0, code="RM-02", uom="PC")])
    assert asked(c)["pairs"]["purchase"] == 2


def test_c43_verify_supply_withholds_buying_and_bringing_forward_p14(c):
    use(
        [order("MO/1", day(5), 9), order("MO/2", day(6), line(5, "RM-02")), order("MO/3", day(7), line(5, "GONE"))],
        [stock(0, incoming=7), stock(0, code="RM-02", incoming=-2)],
        [receipt(4, day(9))],
    )
    said = asked(c)
    assert said["pairs"] == NONE | {"verify": 2}  # GONE has no stock line: a fault, and no difference to verify
    assert [(x["code"], x["actions"]) for x in said["critical"]["rows"]] == [
        ("RM-01", [{"kind": "verify", "qty": None}]),
        ("RM-02", [{"kind": "verify", "qty": None}]),
        ("GONE", [{"kind": "data", "qty": None}]),
    ]


def test_t056_every_material_past_its_day_is_counted_also_one_that_nobody_asks_for_p14_p18(c):
    """R027. `needed`: those that an order needs. Nobody asks for ELSE, and of RM-01 there is enough.
    `unsure`: RM-02 has a fault, so how much of it is needed is not known, and that is not said to be none."""
    lots = [receipt(5, NOV), receipt(1, NOV), receipt(5, NOV, "RM-02"), receipt(9, NOV, "ELSE"), receipt(9, day(9))]
    use([order("MO/1", day(5), 1, line(1, "RM-02"))], [stock(9)], lots)
    said = asked(c)
    assert (said["pairs"]["late"], said["needed"], said["unsure"]) == (3, 0, 1)
    assert late(c) == [("Test Vendor", 4, 11, 0)]  # four lines, and no order counts on one of them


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
    said = asked(c)
    assert [(x["group"], x["state"], x["orders"], x["unconfirmed"]) for x in said["readiness"]] == [
        ("Alpha", "data", 2, 1),
        ("Alpha", "ready", 1, 0),
        ("Beta", "short", 2, 0),
        ("Beta", "late", 1, 0),
        ("Beta", "covered", 1, 0),
        ("", "none", 1, 0),  # no material lines, and no group
    ]
    assert said["orders"] == {"all": 8, "ready": 1, "short": 2, "unconfirmed": 1}


# ------------------------------------------------------------ what holds the most orders


def test_t056_critical_materials_by_orders_then_by_the_earliest_need_p17(c):
    """Two lines of one order are one order. What is in stock or comes in time affects nobody."""
    orders = [
        order("MO/1", day(9), line(1, "TWO"), line(1, "TWO"), line(1, "EARLY")),
        order("MO/2", day(10), line(1, "TWO"), line(1, "LATER"), line(1, "FINE"), line(1, "SOON")),
        order("MO/3", day(3), line(1, "EARLY")),
        order("MO/4", day(12), line(1, "LATER"), line(1, "FINE")),
        order("MO/5", day(2), line(1, "ONE")),
        order("MO/6", day(13), line(0, "ONE")),
    ]
    stocks = [stock(9 if x == "FINE" else 0, code=x) for x in ("TWO", "EARLY", "LATER", "FINE", "SOON", "ONE")]
    lots = [receipt(9, NOV, "TWO"), receipt(9, day(20), "EARLY"), receipt(9, day(5), "SOON")]
    use(orders, stocks, lots)
    assert critical(c) == [
        ("EARLY", 2, "2026-12-03"),
        ("TWO", 2, "2026-12-09"),
        ("LATER", 2, "2026-12-10"),
        ("ONE", 1, "2026-12-02"),
    ]


def test_t056_the_first_ten_and_how_many_there_are_p17(c):
    codes = [f"A{i:02}" for i in range(12)]
    lots = [by(receipt(1, NOV, x), f"S{i:02}") for i, x in enumerate(codes)]
    orders = [order(f"MO/{i}", day(5), *(line(1, x) for x in codes[i:])) for i in range(12)]
    use(orders, [stock(0, code=x) for x in codes], lots)
    said = asked(c)
    assert (said["critical"]["count"], [x["code"] for x in said["critical"]["rows"]]) == (12, codes[:1:-1])
    assert (said["suppliers"]["count"], len(said["suppliers"]["rows"])) == (12, 10)
    # T064: all of them, in the same order and with the same figures; nothing else of the answer changes.
    every = asked(c, critical="all")
    assert (every["critical"]["count"], [x["code"] for x in every["critical"]["rows"]]) == (12, codes[::-1])
    assert every["critical"]["rows"][:10] == said["critical"]["rows"]
    assert {k: x for k, x in every.items() if k != "critical"} == {k: x for k, x in said.items() if k != "critical"}


def test_t056_a_part_affects_its_own_order_and_its_supplier_holds_both_p13(c):
    """As on Materials: the material counts whose component it is, once. Both orders wait for the supplier (R023)."""
    use(family(day(9), day(2), 5), [stock(0)], [receipt(5, NOV)])
    assert critical(c) == [("RM-01", 1, "2026-12-02")] and late(c) == [("Test Vendor", 1, 11, 2)]
    assert asked(c)["orders"]["unconfirmed"] == 2


# ------------------------------------------------------------ late suppliers


def test_t056_late_suppliers_by_their_lines_then_by_the_oldest_p17(c):
    lots = [
        by(receipt(1, NOV), "Two new"),
        by(receipt(1, NOV), "Two new"),
        by(receipt(1, NOV - timedelta(days=1), "RM-02"), "Two old"),
        by(receipt(1, NOV, "RM-02"), "Two old"),
        by(receipt(9, day(1, 1), "RM-02"), "One"),
        by(receipt(9, NOV, "ELSE"), ""),
        by(receipt(5, day(20), "RM-03"), "In time"),
        # Only the first of these orders waits for what he owes; the other wants a delivery with a day earlier.
        by(receipt(3, day(20), "RM-04"), "Two new"),
    ]
    lots[2].country = lots[3].country = "Oman"
    lots[4].country = "-"
    use(
        [order("MO/1", day(5), 2), order("MO/2", day(6), line(3, "RM-04"))],
        [stock(0), *(stock(0, code=f"RM-0{i}") for i in (2, 3, 4))],
        lots,
    )
    said = asked(c)["suppliers"]
    assert said["count"] == 4 and late(c) == [
        ("Two old", 2, 12, 0),
        ("Two new", 2, 11, 1),
        ("One", 1, 334, 0),
        ("Supplier not named", 1, 11, 0),
    ]
    assert [(x["key"][:8], x["origin"], x["country"]) for x in said["rows"]][:3] == [
        ("supplier", "import", "Oman"),
        ("supplier", "local", "Saudi Arabia"),
        ("supplier", "unknown", ""),
    ]


# ------------------------------------------------------------ which months


def test_t056_one_month_shows_the_materials_of_the_next_two_as_well_p17(c):
    starts = [day(5), day(5, 1, 2027), day(28, 2, 2027), day(1, 3, 2027)]
    orders = [order(f"MO/{i}", s, line(1, f"A{i}")) for i, s in enumerate(starts)]
    use(orders, [stock(0, code=f"A{i}") for i in range(4)], [receipt(1, NOV, "A2")])
    one, three = asked(c, months=1), asked(c, months=3)
    assert one["months"] == {
        "orders": ["2026-12-01"],
        "materials": ["2026-12-01", "2027-01-01", "2027-02-01"],
    }
    assert (one["orders"], one["pairs"], one["critical"]["count"]) == (
        {"all": 1, "ready": 0, "short": 1, "unconfirmed": 0}, NONE | {"purchase": 2, "late": 1}, 3,
    )  # fmt: skip
    assert one["suppliers"]["rows"][0]["ordersForLate"] == 1  # as the materials
    assert three["orders"]["all"] == 3 and all(one[k] == three[k] for k in ("pairs", "critical", "suppliers"))
    two, all_of_them = asked(c, months=2), asked(c)
    assert len(two["months"]["materials"]) == 2 and two["critical"]["count"] == 2
    assert len(all_of_them["months"]["orders"]) == 6 and all_of_them["critical"]["count"] == 4


def test_t056_an_order_after_the_period_neither_waits_nor_is_touched(c):
    """Its late delivery is counted all the same: that has no day. The second plan: only a part that starts after these
    months hangs on the difference, so no order of them is touched with a component of its own."""
    use([order("MO/1", day(5), 1), order("MO/2", day(5, 7, 2027), 1)], [stock(0)], [receipt(2, NOV)])
    assert late(c) == [("Test Vendor", 1, 11, 1)] and late(c, months=12) == [("Test Vendor", 1, 11, 2)]
    use(family(day(5), day(1, 7, 2027), 5), [stock(0, incoming=3)])
    assert asked(c)["pairs"]["verify"] == 0 and asked(c, months=12)["pairs"]["verify"] == 1


# ------------------------------------------------------------ who asks, and of which plan


def test_a036_a_range_of_ones_own_by_month_opens_the_same_rows_p17(c):
    """An order from before the range is in none of its months, and one without a Start neither."""
    for seed in range(1200, 1230):
        keep(made_up(random.Random(seed)))
        store.lines.cache_clear()
        said = asked(c, months=3, **{"from": asked(c)["months"]["orders"][2][:7]})
        for month, states, n in zip(said["months"]["orders"], said["starts"], said["below"], strict=True):
            alone = {"months": 1, "from": month[:7]}
            of = [x["status"] for x in asked(c, "orders", **alone)["rows"] if x["start"]]
            assert states == Counter(of), (seed, month)
            assert n == sum("short" in x["conditions"] for x in asked(c, "materials", **alone)["rows"]), (seed, month)


def test_a036_an_excluded_material_is_below_zero_in_no_month(c):
    """It still lacks what it lacks, and neither the chart nor the list it opens counts it."""
    publish(c, bolts())
    before = asked(c)["below"]
    exclude(c, ("FB-1700", "PC"))
    left = next(x for x in asked(c, "materials")["rows"] if x["code"] == "FB-1700")
    assert left["conditions"] == ["excluded"] and left["balances"][0] < 0
    assert asked(c)["below"] == [n - 1 for n in before]


def test_t056_without_an_open_order_it_is_empty_and_no_fault(c):
    use([], [stock(5)])
    said = asked(c)
    assert said["orders"] == {"all": 0, "ready": 0, "short": 0, "unconfirmed": 0} and said["pairs"] == NONE
    assert said["readiness"] == [] and said["critical"] == said["suppliers"] == {"count": 0, "rows": []}


def test_t056_who_may_ask_and_what_is_refused(c):
    def code(url="/api/overview", who=c):
        r = who.get(url)
        return r.status_code, r.json().get("code")

    assert code() == (404, "no_plan")
    batch = use([order("MO/1", day(5), 5)], [stock(0)])
    assert code() == code("/api/overview?revision=1&months=12") == (200, None)
    assert code(who=person("reader", publish=False)) == (200, None) and code(who=Client()) == (401, "sign_in")
    assert code("/api/overview?revision=2") == (409, "stale")
    assert {code(f"/api/overview?{x}") for x in ("revision=", "months=0", "months=13", "critical=1")} == {
        (400, "bad_request")
    }
    assert c.post("/api/overview").status_code == 405 and c.get("/api/today").status_code == 404
    Order.objects.filter(batch=batch).update(step="")
    assert code() == (409, "steps_pending")
    Batch.objects.update(rules=steps.CANNOT)
    assert code() == (409, "steps_never")


def test_t056_nothing_of_another_plan_is_counted(c):
    """The first order of the plan before hung on a late delivery; the first one now has a fault."""
    first = order("MO/1", day(5), 5)
    before = use([first], [stock(0)], [receipt(5, NOV)])
    said = asked(c)
    assert (said["orders"]["unconfirmed"], said["pairs"]["late"], said["critical"]["count"]) == (1, 1, 1)
    second = order("MO/1", None, 5)
    second.row = first.row  # both stood in the same row of their files
    use([second], [stock(0)])
    assert Wait.objects.filter(batch=before).exists()
    said = asked(c)
    assert said["orders"] == {"all": 1, "ready": 0, "short": 0, "unconfirmed": 0} and said["pairs"] == NONE
    assert said["critical"]["count"] == said["suppliers"]["count"] == 0


def test_t056_the_answer_is_of_the_plan_in_use_right_after_another_one(c):
    publish(c)
    assert asked(c, revision=1)["pairs"]["expedite"] == 1
    publish(c, fixture(receipts=[receipt_row("TEST/IN/01", date(2026, 12, 2), 9)]))
    assert c.get("/api/overview", {"revision": 1}).json()["code"] == "stale"
    said = asked(c, revision=2)
    assert (said["revision"], said["pairs"]["expedite"]) == (Site.objects.get().revision, 0) == (2, 0)


# ------------------------------------------------------------ the same figure wherever it is read (C5)


def test_c5_many_made_up_plans_agree_with_the_lists_that_each_figure_opens(c):
    seen = Counter()
    for seed in range(1000, 1120):
        batch = keep(made_up(random.Random(seed)))
        store.lines.cache_clear()
        months = (1, 3, 6, 12)[seed % 4]
        wide = 3 if months == 1 else months
        said = asked(c, months=months)

        # MO Readiness: by state, by group, and by “waits for a confirmed date”.
        rows = asked(c, "orders", months=months)["rows"]
        state = Counter(r["status"] for r in rows)
        waits = [r for r in rows if r["status"] == "data" and any(h["kind"] == "confirm" for h in r["held"])]
        assert said["orders"] == {
            "all": len(rows),
            "ready": state["ready"],
            "short": state["short"],
            "unconfirmed": len(waits),
        }, seed
        each = {(x["group"], x["state"]): x["orders"] for x in said["readiness"]}
        assert each == Counter((r["group"], r["status"]) for r in rows), seed

        # By month: what a press on one opens, the orders with those without a Start and the materials that run short.
        firsts = said["months"]["orders"], said["months"]["materials"]
        for i, states in enumerate(said["starts"]):
            of = asked(c, "orders", months=1, **({"from": firsts[0][i][:7]} if i else {}))["rows"]
            assert states == Counter(r["status"] for r in of if r["start"]), (seed, i)
            seen["starts"] += sum(states.values()) if i else 0
        for i, n in enumerate(said["below"]):
            of = asked(c, "materials", months=1, **({"from": firsts[1][i][:7]} if i else {}))["rows"]
            assert n == sum("short" in x["conditions"] for x in of), (seed, i)
            seen["below"] += n
        assert (len(said["starts"]), len(said["below"])) == (months, wide), seed

        # Materials: the same pairs under the same actions, and in the same quantities.
        materials = {(x["code"], x["uom"]): x for x in asked(c, "materials", months=wide)["rows"]}
        named = defaultdict(set)
        for pair, x in materials.items():
            for a in x["actions"]:
                named[a["kind"]].add(pair)
        disputed = {x.n for x in store.lines(batch.pk, wide) if x.advice.disputed}
        buying = asked(c, "buying", months=wide)
        verify = {(x["code"], x["uom"]) for x in buying["actions"] if x["action"] == "verify"}
        assert said["pairs"] == {k: n["pairs"] for k, n in buying["counts"].items() if k != "all"}, seed
        assert said["pairs"]["purchase"] == len(named["buy"]), seed
        assert said["pairs"]["expedite"] == len(named["advance"]), seed
        assert said["pairs"]["hold"] == len(named["hold"]), seed
        hopes = [a["qty"] for x in materials.values() for a in x["actions"] if a["kind"] == "confirm"]
        assert said["needed"] == sum(1 for qty in hopes if qty), seed
        unsure = {(x["code"], x["uom"]) for x in buying["actions"] if x["action"] == "late" and x["qty"] is None}
        assert said["unsure"] == len(unsure), seed
        assert said["pairs"]["verify"] == len({k for k, x in materials.items() if x["n"] in disputed}), seed
        lots = Receipt.objects.filter(batch=batch, overdue=True, counted=True)
        assert said["pairs"]["late"] == len(set(lots.values_list("code", "uom"))), seed

        # Material Explorer by code: the same number of affected orders, also with a fault or two totals that differ (R035).
        for x in said["critical"]["rows"]:
            m = materials[x["code"], x["uom"]]
            assert x["n"] == m["n"] and (x["orders"], x["first"]) == (m["waiting"], m["first"]), (seed, x)
            told = {NAMED[a["kind"]]: a["qty"] for a in m["actions"] if a["kind"] != "check"}
            does = {a["kind"]: a["qty"] for a in x["actions"]}
            # With a fault a late delivery is named here too, and how much of it is needed is not known.
            assert {k: q for k, q in does.items() if q is not None} == told and does, (seed, x)
            if (x["code"], x["uom"]) in verify:
                assert "verify" in does and not {"purchase", "expedite"} & does.keys(), (seed, x)
            seen["critical"] += 1

        # Procurement by supplier: who has a late line, how many, and who waits for one of them.
        wide_rows = asked(c, "orders", months=wide)["rows"]
        assert [
            (x["key"], x["lines"], x["oldest"], x["origin"], x["ordersForLate"]) for x in said["suppliers"]["rows"]
        ] == [
            (
                x["key"],
                x["dates"],
                x["oldest"],
                x["origin"],
                sum(any((h["key"], h["kind"]) == (x["key"], "confirm") for h in r["held"]) for r in wide_rows),
            )
            for x in buying["calls"]
            if x["dates"]
        ], seed
        assert sum(x["lines"] for x in said["suppliers"]["rows"]) == lots.count(), seed
        seen.update(said["pairs"])
        seen.update({"late": said["suppliers"]["count"], "needed": said["needed"], "waits": len(waits)})
    assert (
        min(seen[k] for k in ("critical", "late", "waits", "starts", "below", *NONE)) >= 25 and seen["needed"] >= 5
    ), seen


def test_t056_the_number_of_questions_to_the_database_does_not_grow(c):
    def count(n):
        orders = [order(f"MO/{i}", day(5), line(5, f"A{i}"), line(5, f"B{i}")) for i in range(n)]
        lots = [by(receipt(3, d, f"A{i}"), f"S{i}") for i in range(n) for d in (NOV, day(9))]
        use(orders, [stock(0, code=f"{x}{i}") for i in range(n) for x in "AB"], lots)
        store.lines.cache_clear()
        with CaptureQueriesContext(connection) as q:
            asked(c)
        return len(q)

    few, many = count(3), count(60)
    assert few == many <= 25, (few, many)
