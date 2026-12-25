"""A range of one's own on Overview (T106, p17): every figure is of its months, and the list that a figure opens has as
many rows for the same range. MO Readiness and Procurement take the range as Material Explorer does (T080)."""

# ruff: noqa: F811 (`c` and `clock` are fixtures of test_buying)

import random
from collections import Counter, defaultdict
from datetime import date, timedelta

import pytest

from engine.rules import months_from, next_month
from planning import store
from planning.models import Order, Receipt
from tests.make import CUTOFF, day, order, receipt, stock
from tests.test_buying import NOV, c, clock, keep, use  # noqa: F401
from tests.test_lists_excel import File
from tests.test_overview import NAMED, asked
from tests.test_steps import made_up

pytestmark = pytest.mark.django_db
FIRSTS = months_from(CUTOFF, 12)


def over_a_year(seed: int):
    """A made-up plan whose orders and deliveries lie over the twelve months of the plan, and a little before."""
    r = random.Random(seed)
    inputs = made_up(r)
    for o in inputs.orders:
        if o.start:
            o.start = CUTOFF + timedelta(days=r.randint(-40, 330))
    starts = [o.start for o in inputs.orders if o.start]
    for x in inputs.receipts:
        if starts and r.random() < 0.7:  # near a Start, so that some come too late for it
            x.scheduled = r.choice(starts) + timedelta(days=r.randint(-10, 40))
    return inputs


def of(first: date, months: int) -> dict[str, object]:
    return {"from": f"{first:%Y-%m}", "months": months}


def test_t106_many_made_up_plans_agree_with_the_lists_of_the_same_range(c):
    seen = Counter()
    for seed in range(3000, 3200):
        batch = keep(over_a_year(seed))
        store.lines.cache_clear()
        r = random.Random(seed)
        skip = r.randint(0, 11)
        months = r.randint(1, 12 - skip)
        asks = of(FIRSTS[skip], months)
        first, end = FIRSTS[skip], next_month(FIRSTS[skip + months - 1])
        said = asked(c, **asks, critical="all")
        shown = [f"{m}" for m in FIRSTS[skip : skip + months]]
        assert said["months"] == {"orders": shown, "materials": shown}, seed

        # MO Readiness. Which orders are in a range is counted here once more, from their Start alone.
        rows = asked(c, "orders", **asks)["rows"]
        every = asked(c, "orders", months=12)["rows"]
        inside = [
            x for x in every if not x["start"] or ((str(first) <= x["start"] or not skip) and x["start"] < str(end))
        ]
        assert rows == inside, seed
        state = Counter(x["status"] for x in rows)
        waits = [x for x in rows if x["unconfirmed"]]
        counted = {"all": len(rows), "ready": state["ready"], "short": state["short"], "unconfirmed": len(waits)}
        assert said["orders"] == counted, seed
        each = {(x["group"], x["state"]): x["orders"] for x in said["readiness"]}
        assert each == Counter((x["group"], x["status"]) for x in rows), seed

        # Procurement: the cards, and the suppliers with their late lines.
        buying = asked(c, "buying", **asks)
        assert said["pairs"] == {k: n["pairs"] for k, n in buying["counts"].items() if k != "all"}, seed
        for action, n in said["pairs"].items():
            assert n == len({(x["code"], x["uom"]) for x in buying["actions"] if x["action"] == action}), (seed, action)
        lots = Receipt.objects.filter(batch=batch, overdue=True, counted=True)
        assert said["pairs"]["late"] == len(set(lots.values_list("code", "uom"))), seed
        assert [(x["key"], x["lines"], x["ordersForLate"]) for x in said["suppliers"]["rows"]] == [
            (x["key"], x["dates"], sum(any((h["key"], h["kind"]) == (x["key"], "confirm") for h in o["held"]) for o in rows))
            for x in buying["calls"]
            if x["dates"]
        ], seed  # fmt: skip

        # Material Explorer from the same month on: the same actions in the same quantities, the same affected orders.
        materials = {(x["code"], x["uom"]): x for x in asked(c, "materials", **asks)["rows"]}
        named = defaultdict(set)
        for pair, x in materials.items():
            for a in x["actions"]:
                named[NAMED.get(a["kind"])].add(pair)
        assert {k: said["pairs"][k] for k in ("purchase", "expedite", "hold")} == {
            k: len(named[k]) for k in ("purchase", "expedite", "hold")
        }, seed
        affecting = {pair: (x["waiting"], x["first"]) for pair, x in materials.items() if x["waiting"]}
        critical = said["critical"]["rows"]
        assert said["critical"]["count"] == len(critical) == len(affecting), seed
        assert critical == sorted(critical, key=lambda x: (-x["orders"], x["first"], x["code"], x["uom"])), seed
        for x in critical:
            pair = x["code"], x["uom"]
            assert (x["orders"], x["first"]) == affecting[pair], (seed, pair)
            told = {NAMED[a["kind"]]: a["qty"] for a in materials[pair]["actions"] if a["kind"] != "check"}
            assert {a["kind"]: a["qty"] for a in x["actions"] if a["qty"] is not None} == told, (seed, pair)
            for action in ("purchase", "expedite", "late"):
                parts = [a["qty"] for a in buying["actions"] if (a["code"], a["uom"], a["action"]) == (*pair, action)]
                if parts and None not in parts:
                    assert sum(parts) == pytest.approx(told.get(action, 0)), (seed, pair, action)
        seen.update({k: bool(n) for k, n in said["pairs"].items()})
        seen.update({"later": bool(skip), "waits": bool(waits), "critical": bool(critical), "orders": bool(rows)})
    assert min(seen[k] for k in (*said["pairs"], "later", "waits", "critical", "orders")) >= 12, seen


def test_t106_ranges_that_follow_each_other_add_up_to_the_whole_year(c):
    """Nothing is counted twice and nothing falls between two ranges: orders with a Start, and what is to be bought or
    to be brought forward."""
    whole = Counter()
    for seed in range(4000, 4060):
        batch = keep(over_a_year(seed))
        store.lines.cache_clear()
        cut = random.Random(seed).randint(1, 11)
        year, parts = {"months": 12}, (of(FIRSTS[0], cut), of(FIRSTS[cut], 12 - cut))
        dated = lambda asks: {x["n"] for x in asked(c, "orders", **asks)["rows"] if x["start"]}  # noqa: E731
        one, two = map(dated, parts)
        assert not one & two and one | two == dated(year), seed

        def quantities(asks):
            rows = asked(c, "buying", **asks)["actions"]
            unsure = {(x["code"], x["uom"]) for x in rows if x["action"] == "verify" or x["qty"] is None}
            out = Counter()
            for x in rows:
                if x["action"] in ("purchase", "expedite", "late"):
                    out[x["code"], x["uom"], x["action"]] += x["qty"] or 0
            return out, unsure

        (a, x), (b, y), (all_, z) = (quantities(asks) for asks in (*parts, year))
        for key in all_:
            if key[:2] not in x | y | z:
                assert a[key] + b[key] == pytest.approx(all_[key]), (seed, key)
                whole[key[2]] += 1
    assert min(whole[k] for k in ("purchase", "expedite", "late")) >= 15, (whole, batch)


def test_t106_by_default_and_from_the_month_of_the_files_nothing_changes(c):
    use([order(f"MO/{i}", s, 5) for i, s in enumerate((date(2026, 11, 3), day(5), day(5, 2, 2027), None))], [stock(4)])
    for path in ("overview", "orders", "buying"):
        assert asked(c, path) == asked(c, path, months=6) == asked(c, path, **of(FIRSTS[0], 6)), path
    # One month alone has the materials of the next two (p17). Chosen as a range it is that month and no other.
    alone = asked(c, **of(FIRSTS[0], 1))
    assert alone["months"] == {"orders": ["2026-12-01"], "materials": ["2026-12-01"]}
    assert alone["orders"] == asked(c, months=1)["orders"] and alone["critical"]["rows"][0]["orders"] == 1 + 1


def test_t106_what_starts_before_the_range_is_not_in_it_and_an_order_without_a_start_is_in_every_one(c):
    starts = (date(2026, 11, 3), day(5), day(31, 1, 2027), day(1, 2, 2027), day(1, 3, 2027), None)
    use([order(f"MO/{i}", s, 5) for i, s in enumerate(starts)], [stock(0)], [receipt(2, NOV)])
    january = of(date(2027, 1, 1), 2)
    refs = [x["ref"] for x in asked(c, "orders", **january)["rows"]]
    assert refs == ["MO/2", "MO/3", "MO/5"] and asked(c, **january)["orders"]["all"] == 3
    # The late delivery has no day, so it is in every range, also where no order of the months has any of it (R027).
    said = asked(c, **january)
    assert (said["pairs"]["late"], said["needed"], said["suppliers"]["rows"][0]["ordersForLate"]) == (1, 0, 0)


@pytest.mark.parametrize("path", ["overview", "orders", "buying", "buying/supplier", "buying/material/1"])
@pytest.mark.parametrize("asks", ["from=2026-11", "from=2027-06&months=7", "from=2027-13", "from=2027-1", "from=x"])
def test_t106_a_month_that_the_plan_does_not_have_is_refused_with_a_sentence(c, path, asks):
    use([order("MO/1", day(5), 5)], [stock(0)])
    r = c.get(f"/api/{path}?{asks}")
    assert (r.status_code, r.json()["code"]) == (400, "bad_request")
    assert r.json()["message"].startswith("A plan reaches from Dec 2026 to Nov 2027. Choose months of these")


def test_t106_the_panels_and_the_excel_files_are_of_the_range(c):
    lots = [receipt(3, day(20, 2, 2027))]
    use(
        [order("MO/1", day(5), 5), order("MO/2", day(5, 2, 2027), 7), order("MO/3", day(5, 5, 2027), 9)],
        [stock(0)],
        lots,
    )
    asks = of(date(2027, 2, 1), 2)
    n = Order.objects.get(ref="MO/2").n
    bought = asked(c, "buying/material/1", **asks)
    assert [x["ref"] for x in bought["orders"]] == ["MO/2"]
    (row,) = (x for x in asked(c, "buying", **asks)["actions"] if x["action"] == "purchase")
    assert bought["qty"] == row["qty"] and row["orders"] == 1

    chart = File(c, "orders", view="readiness", **asks)
    assert [x["Order"] for x in chart.rows] == ["MO/2"] and chart.notes["Period"] == "Feb 2027 to Mar 2027"
    assert "Those that start before are left out." in chart.notes["Scope"]
    assert File(c, "orders", view="all", rows=[n], **asks).notes["Period"] == "Feb 2027 to Mar 2027"
    written = File(c, "buying", view="material", rows=[row["key"]], **asks)
    assert written.notes["Period"] == "Feb 2027 to Mar 2027" and written.rows[0]["Action Quantity"] == row["qty"]
    outside = {"revision": 1, "from": "2026-11", "months": 2, "view": "all", "rows": [n]}
    assert c.post("/api/orders.xlsx", outside, content_type="application/json").status_code == 400
