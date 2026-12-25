"""The shortages of the plans that are kept (T142): every figure against what Shortage Analysis says of the same plan."""

from datetime import timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from planning import store
from planning.models import Batch, Excluded, Site, User
from planning.plans import stood
from planning.steps import CANNOT
from planning.web import note
from team.models import Grant
from tests.make import day, line, order, receipt, stock
from tests.test_buying import c, clock, keep, use  # noqa: F401
from tests.test_left_out import rough
from tests.test_lists_excel import File
from tests.test_overview import asked
from tests.test_server import person, post

# ruff: noqa: F811 (`c` is a fixture of test_buying)

pytestmark = pytest.mark.django_db


def publish(batch, i, before):
    """As if it was published `i` minutes after the others, over the plan `before`."""
    Batch.objects.filter(pk=batch.pk).update(published_at=timezone.now() + timedelta(minutes=i))
    note("ann", "published", str(batch.pk), ref=batch.pk, before=before)
    return batch


def three():
    """RM-01 becomes less, RM-02 is new, RM-03 is solved, and nobody asks for RM-04 in the last one."""
    out = []
    for i, (one, two, three, four) in enumerate(((0, 9, 0, 0), (2, 9, 4, 0), (6, 4, 5, None))):
        needs = [order("MO/1", day(20), 8), order("MO/2", day(20), line(5, "RM-02"))]
        needs += [order("MO/3", day(21), line(5, "RM-03")), order("MO/9", day(20, 4, 2027), 100)]
        needs += [] if four is None else [order("MO/4", day(21), line(1, "RM-04"))]
        stocks = [stock(one), stock(two, code="RM-02"), stock(three, code="RM-03"), stock(four or 0, code="RM-04")]
        before = Site.objects.get().active_id
        out.append(publish(use(needs, stocks, cutoff=day(16 + i)), i, before))
    return out


def test_t142_every_plan_beside_the_others_and_the_one_in_use_last(c):
    three()
    said = asked(c, "shortages/plans", months=1)
    assert {r["code"]: r["shortage"] for r in said["rows"]} == {
        "RM-01": [8, 6, 2], "RM-02": [0, 0, 1], "RM-03": [5, 1, 0], "RM-04": [1, 1, 0],
    }  # fmt: skip
    assert next(r for r in said["rows"] if r["code"] == "RM-02")["orders"] == [0, 0, 1]
    assert [(p["cutoff"], p["short"], p["unknown"], p["orders"]) for p in said["plans"]] == [
        ("2026-12-16", 3, 0, {"short": 3, "all": 4}),
        ("2026-12-17", 3, 0, {"short": 3, "all": 4}),
        ("2026-12-18", 2, 0, {"short": 2, "all": 3}),
    ]
    # Each counts as many months: five reach the order of April in all of them.
    assert asked(c, "shortages/plans", months=5)["rows"][0]["shortage"] == [108, 106, 102]


def test_t142_one_material_in_each_of_them(c):
    three()
    said = asked(c, "shortages/plans/material", months=1, code="RM-04", uom="KG")
    assert said["plans"] == [{"opening": 0, "demand": 1, "incoming": 0, "shortage": 1, "orders": 1}] * 2 + [None]
    assert said["name"]
    for code, uom in (("RM-04", "M"), ("RM-99", "KG"), ("", "")):
        r = c.get("/api/shortages/plans/material", {"code": code, "uom": uom})
        assert (r.status_code, r.json()["code"]) == (404, "unknown")


def test_t142_a_plan_that_was_taken_back_is_none_of_them(c):
    first, middle, last = three()
    Site.objects.update(active=middle)
    assert [p["cutoff"][-2:] for p in asked(c, "shortages/plans")["plans"]] == ["16", "17"]
    Site.objects.update(active=first)
    assert [p["cutoff"][-2:] for p in asked(c, "shortages/plans")["plans"]] == ["16"]
    Site.objects.update(active=last)
    # The list and the first page mean the same plans.
    board = asked(c, "overview/board")["plans"]
    assert [p["cutoff"] for p in asked(c, "shortages/plans")["plans"]] == [p["cutoff"] for p in board]


def test_t142_an_excluded_material_is_in_none_and_the_orders_wait_for_the_judgement(c):
    three()
    Excluded.objects.create(code="RM-01", uom="KG", why="x", by=User.objects.first(), version=1)
    Site.objects.update(exclusions=1)
    said = asked(c, "shortages/plans", months=1)
    assert [r["code"] for r in said["rows"]] == ["RM-02", "RM-03", "RM-04"]
    assert [(p["short"], p["orders"]) for p in said["plans"]] == [(2, None), (2, None), (1, None)]
    assert all(p["pending"] for p in said["plans"])
    assert c.get("/api/shortages/plans/material", {"code": "RM-01", "uom": "KG"}).status_code == 404
    # One that cannot be judged again never will be known: no page waits for it.
    Batch.objects.update(judged=CANNOT)
    assert {(p["orders"], p["pending"]) for p in asked(c, "shortages/plans", months=1)["plans"]} == {(None, False)}
    Batch.objects.update(judged=1)
    assert asked(c, "shortages/plans", months=1)["plans"][0]["orders"]["all"] == 4


def test_t142_a_material_with_a_fault_is_not_known_and_not_zero(c):
    use([order("MO/1", day(20), 8), order("MO/2", day(20, 4, 2027), line(5, "RM-02"))], [])
    said = asked(c, "shortages/plans", months=1)
    # Nobody asks for RM-02 in these months: that is no open question.
    assert [(r["code"], r["shortage"]) for r in said["rows"]] == [("RM-01", [None])]
    assert (said["plans"][0]["short"], said["plans"][0]["unknown"]) == (0, 1)
    assert [r["code"] for r in asked(c, "shortages/plans", months=6)["rows"]] == ["RM-01", "RM-02"]
    one = asked(c, "shortages/plans/material", code="RM-01", uom="KG")["plans"][0]
    assert one["shortage"] is None and one["opening"] is None and one["demand"] == 8


def test_t142_the_same_as_shortage_analysis_on_many_made_up_plans():
    """The database adds up here, and `store.lines` there."""
    person()
    kinds = set()
    for seed in range(40):
        inputs, _ = rough(seed)
        batch = keep(inputs)
        for months in (1, 2, 12):
            here = stood([batch.pk], months)[batch.pk]
            there = {(x.code, x.uom): x for x in store._of_materials(batch.pk, months)}
            assert here.keys() == there.keys()
            for key, x in there.items():
                y = here[key]
                gap = x.total("gap")
                unasked = gap is None and not x.unread and not x.total("demand")
                assert y.shortage == (0 if unasked else gap), (seed, months, key)
                assert (y.opening, y.demand, y.incoming, y.orders) == (
                    x.opening, x.total("demand"), x.total("incoming"), x.waiting,
                ), (seed, months, key)  # fmt: skip
                assert stood([batch.pk], months, key)[batch.pk] == {key: y}
                kinds.add("not known" if y.shortage is None else "short" if y.shortage else "enough")
                kinds |= {"blind"} if x.blind else set()
                kinds |= {"unasked"} if unasked else set()
    assert kinds == {"not known", "short", "enough", "blind", "unasked"}


def test_t142_the_file_has_a_column_for_each_plan_and_the_rows_of_the_screen(c):
    three()
    keys = [["RM-03", "KG"], ["RM-01", "KG"]]
    f = File(c, "shortages/plans", months=1, rows=keys, shown="New")
    assert f.heads[4:] == (
        "Shortage, 16 Dec 2026", "Shortage, 17 Dec 2026", "Shortage, 18 Dec 2026", "Affected Orders",
    )  # fmt: skip
    assert [next(iter(r.values())) for r in f.rows] == ["RM-03", "RM-01"]
    assert [list(r.values())[4:] for r in f.rows] == [[5, 1, 0, 0], [8, 6, 2, 1]]
    assert f.notes["Shown"] == "New" and "Nexus Shortages over the Plans" in f.name
    revision = Site.objects.get().revision
    for rows in ([["RM-77", "KG"]], [["RM-01"]], [keys[0], keys[0]], "x", None):
        r = post(c, "/api/shortages/plans.xlsx", revision=revision, months=1, rows=rows)
        assert r.status_code == 400, rows


def test_t142_two_plans_of_one_day_are_told_apart(c):
    for i in range(2):
        before = Site.objects.get().active_id
        publish(use([order("MO/1", day(20), 8)], [stock(i)], cutoff=day(16)), i, before)
    f = File(c, "shortages/plans", rows=[["RM-01", "KG"]])
    assert all(h.startswith("Shortage, 16 Dec 2026, published ") for h in f.heads[4:6])


def test_t142_not_known_is_a_word_in_the_file(c):
    use([order("MO/1", day(20), 8)], [])
    f = File(c, "shortages/plans", rows=[["RM-01", "KG"]])
    assert list(f.rows[0].values())[4] == "unknown"


def test_t142_without_a_shortage_and_with_the_plan_of_before(c):
    use([order("MO/1", day(20), 8)], [stock(8)], [receipt(1, day(18))])
    said = asked(c, "shortages/plans")
    assert said["rows"] == [] and len(said["plans"]) == 1
    r = c.get("/api/shortages/plans", {"revision": said["revision"] - 1})
    assert (r.status_code, r.json()["code"]) == (409, "stale")
    assert c.get("/api/shortages/plans", {"months": 13}).status_code == 400


def test_t142_the_database_is_asked_once_for_all_materials(c):
    three()
    with CaptureQueriesContext(connection) as few:
        asked(c, "shortages/plans", months=1)
    assert sum("jsonb_array_elements" in q["sql"] for q in few.captured_queries) == 1


def test_t142_who_may_take_no_files_reads_all_the_same(c):
    three()
    reader = person("reader", publish=False)
    reader_id = User.objects.get(username="reader").pk
    assert reader.get("/api/shortages/plans").status_code == 200
    Grant.objects.filter(user_id=reader_id).delete()
    revision = Site.objects.get().revision
    r = post(reader, "/api/shortages/plans.xlsx", revision=revision, months=1, rows=[["RM-01", "KG"]])
    assert (r.status_code, r.json()["code"]) == (403, "not_allowed")
