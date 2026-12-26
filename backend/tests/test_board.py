"""The two views of the first page, from the server (T129): every figure against the list that it opens, the weeks
against those of Material Explorer, and the orders that several answers free against the calculation itself."""

import random
from collections import Counter
from datetime import timedelta

import pytest
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from planning import board, once, store
from planning.models import Batch, Order, Receipt, Site
from planning.steps import CANNOT
from planning.web import note
from tests.make import day, line, order, receipt, stock
from tests.test_buying import NOV, c, clock, family, keep, use  # noqa: F401
from tests.test_overview import asked
from tests.test_server import fresh, person  # noqa: F401
from tests.test_steps import by, made_up

# ruff: noqa: F811 (`c` is a fixture of test_buying)

pytestmark = pytest.mark.django_db


def forget():
    store.lines.cache_clear()
    board._balances.cache_clear()


def of(c, **what):
    """The orders of the board, each with its names in place of its numbers."""
    said = asked(c, "overview/board", **what)
    o = said["orders"]
    keys = [[said["answers"][i]["key"] for i in some] for some in said["sets"]]
    return said, [
        {
            "n": n,
            "week": o["week"][i],
            "ready": o["ready"][i],
            "status": said["states"][o["state"][i]],
            "group": said["groups"][o["group"][i]],
            "waits": keys[o["waits"][i]],
            "fault": bool(o["fault"][i]),
            "unconfirmed": bool(o["unconfirmed"][i]),
        }
        for i, n in enumerate(o["n"])
    ]


def test_t129_the_weeks_begin_with_that_of_the_files(c):
    """What is older stands before them; a range that begins later leaves it out (p17, R040)."""
    use([order("MO/1", day(5), 1)], [stock(5)], cutoff=day(16))
    said = asked(c, "overview/board", months=1)
    assert said["weeks"] == [
        {"first": None, "last": "2026-12-14"},
        {"first": "2026-12-15", "last": "2026-12-21"},
        {"first": "2026-12-22", "last": "2026-12-31"},
    ]
    later = asked(c, "overview/board", months=1, **{"from": "2027-02"})
    assert [w["first"] for w in later["weeks"]] == ["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]
    assert later["weeks"][-1]["last"] == "2027-02-28" and later["orders"]["n"] == [] and later["plans"] == []


def test_t129_an_order_stands_in_the_week_of_its_start_and_in_the_one_by_which_it_can_start(c):
    use(
        [
            order("MO/1", day(2), 5),  # in stock, and its Start has passed
            order("MO/2", day(18), line(5, "RM-02")),  # comes on the 23rd, usable on the 24th
            order("MO/3", day(18), line(5, "RM-03")),  # nobody brings it
            order("MO/4", None, 5),
        ],
        [stock(5), stock(0, code="RM-02"), stock(0, code="RM-03")],
        [receipt(5, day(23), "RM-02")],
        cutoff=day(16),
    )
    said, rows = of(c, months=1)
    assert [(r["week"], r["ready"], r["status"]) for r in rows[:3]] == [
        (0, 0, "ready"),
        (1, 2, "late"),
        (1, -1, "short"),
    ]
    assert (rows[3]["week"], rows[3]["fault"], said["passed"]) == (-1, True, 1)
    assert [r["waits"] for r in rows] == [[], ["supplier:Test Vendor"], ["buy:RM-03|KG"], []]
    assert said["answers"] == [
        {
            "key": "buy:RM-03|KG",
            "kinds": ["buy"],
            "supplier": "",
            "material": {"code": "RM-03", "uom": "KG", "name": "Name of RM-03", "here": True},
        },
        {"key": "supplier:Test Vendor", "kinds": ["advance"], "supplier": "Test Vendor", "material": None},
    ]


def test_c5_every_order_stands_as_mo_readiness_has_it(c):
    seen = Counter()
    for seed in range(1300, 1460):
        keep(made_up(random.Random(seed)))
        forget()
        months = (1, 3, 6, 12)[seed % 4]
        said, rows = of(c, months=months)
        listed = {r["n"]: r for r in asked(c, "orders", months=months)["rows"]}
        assert {r["n"] for r in rows} == listed.keys() and len(rows) == len(listed), seed
        assert [r["n"] for r in rows] == list(listed), seed  # the earliest Start first, then by number (R004)
        assert said["passed"] == sum(r["passed"] is not None for r in listed.values()), seed
        weeks = said["weeks"]
        for r in rows:
            x = listed[r["n"]]
            faults = [h for h in x["held"] if h["kind"] in ("check", "start")]
            assert (r["status"], r["group"], r["unconfirmed"]) == (x["status"], x["group"], x["unconfirmed"]), seed
            assert r["fault"] == bool(faults), seed
            assert set(r["waits"]) == {h["key"] for h in x["held"]} - {h["key"] for h in faults}, seed
            assert x["alone"] == (r["waits"][0] if len(r["waits"]) == 1 and not r["fault"] else ""), seed  # R024
            if x["start"]:
                w = weeks[r["week"]]
                assert (w["first"] or "") <= x["start"] <= w["last"], seed
            else:
                assert r["week"] == -1, seed
            for i, w in enumerate(weeks):  # by the end of a week, and never before the day of the files
                there = x["ready"] is not None and x["ready"] <= max(w["last"], said["cutoff"])
                assert there == (0 <= r["ready"] <= i), (seed, i)
            seen.update({r["status"]: 1, "fault": r["fault"], "two": len(r["waits"]) > 1, "waits": bool(r["waits"])})
    assert min(seen[k] for k in ("data", "short", "late", "ready", "none", "fault", "two")) >= 5 and seen["covered"], (
        seen
    )


def test_t129_what_comes_and_what_runs_out_is_what_material_explorer_says_by_week(c):
    seen = Counter()
    for seed in range(1400, 1490):
        batch = keep(made_up(random.Random(seed)))
        forget()
        months = (1, 3, 6)[seed % 3]
        begins = {} if seed % 2 else {"from": "2027-01"}
        said = asked(c, "overview/weeks", months=months, **begins)
        table = asked(c, "materials", months=months, by="week", **begins)
        short = {x["n"] for x in asked(c, "materials", months=months, **begins)["rows"] if "short" in x["conditions"]}
        at = {p["last"]: i for i, p in enumerate(table["periods"]) if p["last"]}
        before = None
        for i, w in enumerate(said["weeks"]):
            under = None
            if w["last"] in at:
                balance = {x["n"]: x["balances"][at[w["last"]]] for x in table["rows"] if x["n"] in short}
                under = {n for n, q in balance.items() if q is not None and q < 0}
            if w["first"]:
                assert said["below"][i] == len(under), (seed, i)
                assert said["fresh"][i] == (None if before is None else len(under - before)), (seed, i)
            one = asked(c, "overview/week", months=months, at=i, **begins)
            assert one["below"]["count"] == (said["below"][i] or 0), (seed, i)
            assert sum(x["fresh"] for x in one["below"]["rows"]) == (said["fresh"][i] or 0), (seed, i)
            assert all(x["closing"] < 0 for x in one["below"]["rows"])
            assert one["deliveries"]["count"] == said["deliveries"][i] == len(one["deliveries"]["rows"]), (seed, i)
            assert all((w["first"] or "") <= x["usable"] <= w["last"] for x in one["deliveries"]["rows"]), (seed, i)
            seen.update({"below": len(under or ()), "fresh": said["fresh"][i] or 0, "comes": said["deliveries"][i]})
            before = under
        last = said["weeks"][-1]["last"]
        first = said["weeks"][0]["first"] or ""
        lots = [r for r in Receipt.objects.filter(batch=batch) if r.counted and r.qty and not r.overdue]
        assert sum(said["deliveries"]) == sum(first <= str(r.usable) <= last for r in lots), seed
        assert said["late"] == sum(x["lines"] for x in asked(c, months=6)["suppliers"]["rows"]), seed
        seen["late"] += said["late"]
    assert min(seen[k] for k in ("below", "fresh", "comes", "late")) >= 25, seen


def test_t129_what_a_part_of_other_months_lacks_is_bought_in_no_list_of_these(c):
    """R023: the order waits for it, and Procurement has a row of it in the months in which the part starts."""
    use(family(day(3, 2, 2027), day(28, 1, 2027), 5), [stock(0)], cutoff=day(16))
    for first, here in (("2027-01", True), ("2027-02", False)):
        what = {"months": 2, "from": first}
        said, _ = of(c, **what)
        (a,) = said["answers"]
        rows = [r for r in asked(c, "buying", **what)["actions"] if r["action"] == "purchase"]
        assert (a["material"]["code"], a["material"]["here"], bool(rows)) == ("RM-01", here, here)


def test_t129_the_names_are_the_rows_of_mo_readiness(c):
    use([order(f"MO/{i}", day(i), i) for i in range(1, 6)], [stock(6)], [receipt(1, NOV)])
    listed = {r["n"]: r for r in asked(c, "orders")["rows"]}
    want = [r["n"] for r in listed.values()][::-1][:3]
    said = asked(c, "overview/orders", n=",".join(map(str, [want[0], 999_999, *want[1:]])))
    assert said["rows"] == [listed[n] for n in want]
    assert asked(c, "overview/orders")["rows"] == []


def test_t129_ready_now_in_the_plans_that_are_kept(c, clock):
    """Of each as many months from its own day on. The one in use stands last."""

    def publish(i, ready):
        before = Site.objects.get().active_id
        batch = use(
            [order(f"MO/{n}", day(20), 1) for n in range(4)] + [order("MO/9", day(20, 4, 2027), 1)],
            [stock(ready)],
            cutoff=day(16 + i),
        )
        Batch.objects.filter(pk=batch.pk).update(published_at=timezone.now() + timedelta(minutes=i))
        note("ann", "published", str(batch.pk), ref=batch.pk, before=before)
        return batch

    first, middle, last = [publish(i, ready) for i, ready in enumerate((1, 3, 2))]
    said = asked(c, "overview/board", months=1)
    assert [(p["cutoff"], sum(p["ready"].values())) for p in said["plans"]] == [
        ("2026-12-16", 1),
        ("2026-12-17", 3),
        ("2026-12-18", 2),
    ]
    assert sum(said["plans"][-1]["ready"].values()) == asked(c, months=1)["orders"]["ready"]
    # Materials are excluded: an older plan is held against it again when it is judged with the same list.
    assert not said["pending"]
    Site.objects.update(exclusions=1)
    Batch.objects.filter(pk__in=[last.pk, middle.pk]).update(judged=1)
    Order.objects.update(left_out=0)
    said = asked(c, "overview/board", months=1)
    assert ([p["cutoff"][-2:] for p in said["plans"]], said["pending"]) == (["17", "18"], True)
    # One that cannot be judged any more never is, and nobody waits for it.
    Batch.objects.filter(pk=first.pk).update(judged=CANNOT)
    said = asked(c, "overview/board", months=1)
    assert ([p["cutoff"][-2:] for p in said["plans"]], said["pending"]) == (["17", "18"], False)
    # Nor is anything held against the plan in use when it is that one: the last plan here is always the one in use.
    Batch.objects.filter(pk=last.pk).update(judged=CANNOT)
    Batch.objects.filter(pk=first.pk).update(judged=0)
    said = asked(c, "overview/board", months=1)
    assert (said["plans"], said["pending"]) == ([], False)
    Site.objects.update(exclusions=0)
    Batch.objects.update(judged=0)
    # The one before it is taken into use again: what came after it is not shown as its past.
    line = lambda: [p["cutoff"][-2:] for p in asked(c, "overview/board", months=1)["plans"]]  # noqa: E731
    Site.objects.update(active=middle)
    assert line() == ["16", "17"]
    # Nor after the next one is published. Where it is used again after all, it has its own past.
    publish(3, 4)
    assert line() == ["16", "17", "19"]
    Site.objects.update(active=last)
    assert line() == ["16", "17", "18"]
    Site.objects.update(active=first)
    assert line() == ["16"]


def test_t129_without_an_open_order_it_is_empty_and_no_fault(c):
    use([], [stock(5)])
    said = asked(c, "overview/board")
    assert said["orders"]["n"] == said["groups"] == said["answers"] == [] and said["passed"] == 0
    said = asked(c, "overview/weeks")
    assert not any(said["deliveries"]) and not any(filter(None, said["below"])) and said["late"] == 0


def test_t129_who_may_ask_and_what_is_refused(c):
    pages = ("board", "orders?n=1", "weeks", "week?at=0")

    def code(page, who=c):
        r = who.get(f"/api/overview/{page}")
        return r.status_code, r.json().get("code")

    assert {code(p) for p in pages} == {(404, "no_plan")}
    batch = use([order("MO/1", day(5), 5)], [stock(0)])
    reader = person("reader", publish=False)
    assert {code(p) for p in pages} == {code(p, reader) for p in pages} == {(200, None)}
    assert {code(p, Client()) for p in pages} == {(401, "sign_in")}
    many = ",".join(map(str, range(61)))
    wrong = (
        "board?months=0",
        "board?from=2020-01",
        "weeks?months=13",
        "week",
        "week?at=99",
        "week?at=-1",
        f"orders?n={many}",
        "orders?n=x",
    )
    assert {code(p) for p in wrong} == {(400, "bad_request")}
    assert code("board?revision=9") == (409, "stale")
    Order.objects.filter(batch=batch).update(step="")
    once.forget()  # the rows of a plan never change without another writing
    assert {code(p) for p in pages} == {(409, "steps_pending")}


def test_t129_the_number_of_questions_to_the_database_does_not_grow(c):
    def count(n, page, **what):
        lots = [by(receipt(1, day(20 + i % 9), f"RM-{i}"), f"S{i}") for i in range(n)]
        use(
            [order(f"MO/{i}", day(5 + i % 20), line(3, f"RM-{i}")) for i in range(n)],
            [stock(0, code=f"RM-{i}") for i in range(n)],
            lots,
        )
        Batch.objects.exclude(pk=Site.objects.get().active_id).delete()  # one more for each plan that is kept
        forget()
        with CaptureQueriesContext(connection) as seen:
            asked(c, page, **what)
        return len(seen)

    for page, what in (("overview/board", {}), ("overview/weeks", {}), ("overview/week", {"at": 1})):
        assert count(2, page, **what) == count(30, page, **what), page


# ------------------------------------------------------------ one month by day (A146)


def test_a090_a_month_by_day_says_what_its_weeks_say(c):
    """Every line and every bar of the days, added up, is the one of the weeks; and each day against Material Explorer."""
    seen = Counter()
    for seed in range(1500, 1560):
        keep(made_up(random.Random(seed)))
        forget()
        months = (1, 3, 6)[seed % 3]
        begins = {} if seed % 2 else {"from": "2027-01"}
        what = {"months": months, **begins}
        said, rows = of(c, **what)
        weeks = asked(c, "overview/weeks", **what)
        month = random.Random(seed).choice(sorted({w["last"][:7] for w in weeks["weeks"] if w["first"]}))
        near = asked(c, "overview/weeks", near=month, **what)
        days = near["weeks"]
        assert days[0]["first"] is None and all(d["first"] == d["last"] for d in days[1:])
        assert near["late"] == weeks["late"] and len(near["orders"]["week"]) == len(rows)
        cutoff = said["cutoff"]
        by_day = {o["n"]: (o["start"], o["ready"]) for o in asked(c, "orders", view="all", **what)["rows"]}
        for r, start, ready in zip(rows, near["orders"]["week"], near["orders"]["ready"], strict=True):
            day_, able = by_day[r["n"]]
            assert start == (-1 if not day_ else next((i for i, d in enumerate(days) if day_ <= d["last"]), len(days)))
            assert ready == (0 if able and able <= cutoff else next((i for i, d in enumerate(days) if able and able <= d["last"]), -1))  # fmt: skip
        inside = [(i, w) for i, w in enumerate(weeks["weeks"]) if w["first"] and w["last"][:7] == month]
        for i, w in inside:
            mine = [k for k, d in enumerate(days) if d["first"] and w["first"] <= d["first"] <= w["last"]]
            older = days[1]["first"] > w["first"]  # some days of the week of the files are before them
            assert near["below"][mine[-1]] == weeks["below"][i], (seed, w)
            if not older:
                assert sum(near["deliveries"][k] for k in mine) == weeks["deliveries"][i], (seed, w)
            end = mine[-1]
            for name in ("week", "ready"):
                got = sum(0 <= x <= end for x in near["orders"][name])
                assert got == sum(0 <= r[name] <= i for r in rows), (seed, name, w)
            seen.update(below=weeks["below"][i], comes=weeks["deliveries"][i], starts=sum(r["week"] == i for r in rows))
        for k in range(1, len(days), 5):
            one = asked(c, "overview/week", near=month, at=k, **what)
            assert one["below"]["count"] == near["below"][k], (seed, k)
            assert sum(x["fresh"] for x in one["below"]["rows"]) == (near["fresh"][k] or 0), (seed, k)
            assert one["deliveries"]["count"] == near["deliveries"][k], (seed, k)
            for x in one["below"]["rows"]:
                n = next(m["n"] for m in asked(c, "materials", **what)["rows"] if (m["code"], m["uom"]) == (x["code"], x["uom"]))  # fmt: skip
                line_ = asked(c, f"materials/{n}/near", by="day", months=1, **{"from": month})["months"]
                assert x["closing"] == next(t["closing"] for t in line_ if t["last"] == days[k]["last"]), (seed, k)
                seen["materials"] += 1
    assert min(seen[k] for k in ("below", "comes", "starts", "materials")) >= 25, seen


def test_a090_only_a_month_that_is_asked_for_is_looked_at_from_near(c):
    use([order("MO/1", day(5), 1)], [stock(5)], cutoff=day(16))
    ask = lambda page: c.get(f"/api/overview/{page}").status_code  # noqa: E731
    assert ask("weeks?months=3&near=2026-12") == ask("week?months=3&near=2027-02&at=28") == 200
    for wrong in ("near=2027-03", "near=2026-11", "near=soon", "near=2027-13"):
        assert ask(f"weeks?months=3&{wrong}") == 400, wrong
    assert ask("week?months=3&near=2027-02&at=29") == 400
    first = asked(c, "overview/weeks", months=3, near="2026-12")["weeks"]
    assert first[:2] == [{"first": None, "last": "2026-12-15"}, {"first": "2026-12-16", "last": "2026-12-16"}]


def test_a149_files_of_the_first_of_a_month_say_nothing_new_on_that_day(c):
    """All that is late from the months before counts on that day, so nobody can say what is new on it."""
    held = [order("MO/1", day(20, 11), 10), order("MO/2", day(9), 10, line(9, "RM-02"))]
    use(held, [stock(5), stock(3, code="RM-02")], cutoff=day(1))
    said = asked(c, "overview/weeks", months=3, near="2026-12")
    assert said["below"][:3] == [None, 1, 1] and said["fresh"][:3] == [None, None, 0]
    first = asked(c, "overview/week", months=3, near="2026-12", at=1)["below"]
    assert [(r["code"], r["fresh"]) for r in first["rows"]] == [("RM-01", False)]
    assert said["fresh"][2:].count(1) == 1 and said["fresh"][9] == 1  # RM-02 alone, on the day it runs out
    # A later month begins with what the one before it leaves.
    later = asked(c, "overview/weeks", months=3, near="2027-01")
    assert later["below"][:2] == [2, 2] and later["fresh"][:2] == [None, 0]


@pytest.mark.parametrize("files", (2, 16, 31))
def test_a149_files_of_a_later_day_say_what_falls_below_zero_on_it(c, files):
    held = [order("MO/1", day(files - 1), 10), order("MO/2", day(files), 10, line(9, "RM-02"))]
    use(held, [stock(5), stock(3, code="RM-02")], cutoff=day(files))
    said = asked(c, "overview/weeks", months=3, near="2026-12")
    assert (said["below"][1], said["fresh"][1]) == (2, 1)
    first = asked(c, "overview/week", months=3, near="2026-12", at=1)["below"]
    assert [(r["code"], r["fresh"]) for r in first["rows"]] == [("RM-02", True), ("RM-01", False)]
