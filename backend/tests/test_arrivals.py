"""The strips of MO Readiness (T140): what stands on each, held against the list, the panel and the calculation."""

import random
from collections import Counter

import pytest
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from planning.models import Batch, Excluded, Material, Order, Site
from tests.make import CUTOFF, day, line, order, receipt, stock
from tests.test_buying import NOV, c, clock, family, keep, use  # noqa: F401
from tests.test_overview import asked
from tests.test_server import fresh, person  # noqa: F401
from tests.test_steps import by, made_up

# ruff: noqa: F811 (`c` is a fixture of test_buying)

pytestmark = pytest.mark.django_db


def strips(c, ns=None):
    """By the name of the order: what stands on its strip."""
    rows = asked(c, "orders", months=12)["rows"]
    of = {r["n"]: r["ref"] for r in rows if ns is None or r["n"] in ns}
    said = asked(c, "orders/arrivals", n=",".join(map(str, of)))
    return {of[r["n"]]: r["marks"] for r in said["rows"]}


def short(marks):
    return [(m["kind"], m["code"], m["day"], m["qty"]) for m in marks]


def test_t140_each_thing_an_order_waits_for_stands_on_its_day(c):
    """In time, after the Start, late without a date, and bought by nobody. What comes on the 25th or later can be used
    on the first of the next month (C19)."""
    use(
        [order("MO/1", day(10), *(line(5, f"RM-0{i}") for i in range(1, 6)))],
        [stock(5), *(stock(0, code=f"RM-0{i}") for i in range(2, 6))],
        [
            by(receipt(5, day(3), "RM-02"), "Hexley"),
            receipt(5, day(28), "RM-03"),
            receipt(5, NOV, "RM-04"),
        ],
    )
    assert short(strips(c)["MO/1"]) == [
        ("comes", "RM-02", "2026-12-04", 5),
        ("advance", "RM-03", "2027-01-01", 5),
        ("confirm", "RM-04", None, 5),
        ("buy", "RM-05", None, 5),
    ]
    first, *_, late, buy = strips(c)["MO/1"]
    assert first["supplier"] == "Hexley" and first["due"] == "2026-12-03" and first["name"] == "Name of RM-02"
    assert late["due"] == str(NOV) and buy["due"] is None and buy["supplier"] == ""


def test_t140_one_that_stock_covers_has_an_empty_strip_and_a_delivery_nobody_needs_is_on_none(c):
    use([order("MO/1", day(10), 5)], [stock(5)], [receipt(5, day(3))])
    assert strips(c) == {"MO/1": []}


def test_t140_r023_what_a_part_waits_for_stands_on_the_order_too(c):
    use(family(day(20), day(10), 5), [stock(0)], [receipt(5, day(14))])
    assert short(strips(c)["MO/1"]) == short(strips(c)["MO/2"]) == [("advance", "RM-01", "2026-12-15", 5)]


def test_t140_r022_a_part_that_starts_later_brings_its_delivery_after_the_start_of_the_order(c):
    use(family(day(5), day(12), 5), [stock(0)], [receipt(5, day(9))])
    kinds = {ref: {(m["kind"], m["day"]) for m in marks} for ref, marks in strips(c).items()}
    assert kinds == {"MO/1": {("start", None), ("comes", "2026-12-10")}, "MO/2": {("comes", "2026-12-10")}}


def test_t140_r033_no_day_is_said_where_the_figures_differ(c):
    use([order("MO/1", day(5), 10)], [stock(0, incoming=8)], [receipt(10, day(9))])
    assert short(strips(c)["MO/1"]) == [("check", "RM-01", None, None)]


def test_t140_r042_an_excluded_material_is_on_no_strip(c):
    batch = use(
        [order("MO/1", day(5), 5, line(5, "RM-02"))],
        [stock(0), stock(0, code="RM-02")],
        [receipt(5, day(3)), receipt(5, day(3), "RM-02")],
    )
    assert {m["code"] for m in strips(c)["MO/1"]} == {"RM-01", "RM-02"}
    Material.objects.filter(batch=batch, code="RM-02").update(excluded=True)
    assert {m["code"] for m in strips(c)["MO/1"]} == {"RM-01"}
    assert not Excluded.objects.exists()


def test_t140_the_strips_of_many_plans_end_where_the_list_says_that_the_order_can_start(c):
    """The calculation is right about the day, so the last thing on a strip is that day, and what holds an order is
    what the list names."""
    seen = Counter()
    for seed in range(150):
        keep(made_up(random.Random(seed)))
        rows = asked(c, "orders", months=12)["rows"]
        on = strips(c)
        for r in rows:
            marks = on[r["ref"]]
            holding = [m for m in marks if m["kind"] != "comes"]
            assert Counter(m["kind"] for m in holding) == Counter(h["kind"] for h in r["held"]), (seed, r["ref"])
            days = [m["day"] for m in marks if m["day"]]
            assert days == sorted(days) and all(m["day"] is None for m in marks[len(days) :])
            if r["ready"]:
                assert len(days) == len(marks) - sum(m["kind"] == "start" for m in marks)
                assert max([str(CUTOFF), *days]) == r["ready"], (seed, r["ref"])
            seen[r["status"]] += 1
            seen["dated"] += bool(days)
    assert min(seen[x] for x in ("ready", "covered", "late", "short", "data", "dated")) >= 5, seen


def test_t140_who_may_ask_and_what_is_refused(c):
    def code(n="1", who=c, **what):
        r = who.get("/api/orders/arrivals", {"n": n, **what})
        return r.status_code, r.json().get("code")

    assert code() == (404, "no_plan")
    batch = use([order("MO/1", day(5), 5)], [stock(0)])
    assert code() == code(who=person("reader", publish=False)) == code("") == code("999999") == (200, None)
    assert code(who=Client()) == (401, "sign_in")
    assert code("x") == code(",".join(map(str, range(401)))) == (400, "bad_request")
    assert code(revision=9) == (409, "stale")
    Order.objects.filter(batch=batch).update(step="")
    assert code() == (409, "steps_pending")


def test_t140_the_number_of_questions_to_the_database_does_not_grow(c):
    def count(n):
        use(
            [order(f"MO/{i}", day(5 + i % 20), line(3, f"RM-{i}")) for i in range(n)],
            [stock(0, code=f"RM-{i}") for i in range(n)],
            [by(receipt(3, day(20 + i % 9), f"RM-{i}"), f"S{i}") for i in range(n)],
        )
        Batch.objects.exclude(pk=Site.objects.get().active_id).delete()
        ns = ",".join(map(str, Order.objects.values_list("n", flat=True)))
        with CaptureQueriesContext(connection) as seen:
            asked(c, "orders/arrivals", n=ns)
        return len(seen)

    assert count(2) == count(40)
