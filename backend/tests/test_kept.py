"""Kept views (T088, R047; p19, p23): one test for each line of “Done when” that the server answers for. What a page
does with a view is in frontend/src/kept.test.tsx."""

import re
from pathlib import Path

import pytest
from django.contrib.auth import get_user_model

from planning import kept
from planning.models import Event, KeptView
from planning.reports import REPORTS
from planning.web import BETWEEN, CHOSEN_MOST
from tests.make import day, line, order, stock
from tests.test_buying import use
from tests.test_server import person, post

pytestmark = pytest.mark.django_db
SRC = Path(__file__).parents[2] / "frontend/src"
EMPTY = {"sort": [], "order": [], "filters": {}, "hidden": {}, "widths": {}}


@pytest.fixture
def c():
    return person()


def state(at=None, heads=None, **table):
    return {"at": at or {}, "table": EMPTY | table, "heads": heads or {}}


def views(c, page="orders"):
    r = c.get("/api/views", {"page": page})
    assert r.status_code == 200, r.json()
    return r.json()["views"]


def keep(c, name="For the Sunday call", page="orders", version=0, state=state(), status=200):  # noqa: B008
    r = post(c, "/api/views", page=page, name=name, version=version, state=state)
    assert r.status_code == status, r.json()
    return r.json()


def said(r, status):
    assert r.status_code == status, r.json()
    return r.json()


def opening(c, page="orders"):
    return [x["name"] for x in views(c, page) if x["opens"]]


def test_t088_a_view_comes_back_as_it_was_kept_on_every_computer(c):
    full = state(
        {"q": "Cable <b>", "months": "3", "group": "TX", "view": "all"},
        {"ref": "Order"},
        sort=[{"id": "start", "desc": True}],
        order=["ref", "start"],
        filters={"supplier": ["Test Vendor", "Ä & Söhne"]},
        hidden={"qty": True},
        widths={"ref": 140},
    )
    (x,) = keep(c, state=full)["views"]
    assert (x["name"], x["state"], x["opens"], x["version"]) == ("For the Sunday call", full, False, 1)
    other = c.__class__(headers={"host": "localhost"})  # another computer
    user = get_user_model().objects.get(username="planner")
    other.force_login(user)
    assert views(other) == views(c) == [x]
    assert views(c, "materials") == []  # of its page alone


def test_t088_r047_it_holds_no_plan_and_no_row_and_stays_when_the_plan_changes(c):
    use([order("MO/1", day(3), 5)], [stock(0)])
    keep(c, state=state({"material": "RM-01|KG"}))
    before = views(c)
    use([order("MO/2", day(3), line(5, "RM-09"))], [stock(0, code="RM-09")])
    assert views(c) == before and "revision" not in str(before)
    for more in ("open", "part", "revision", "rows", "or"):  # a row that is open, a plan, or something unknown
        keep(c, "x", state=state({more: "1"}), status=400)
        assert said(post(c, "/api/views", page="orders", name="x", version=0, state=state() | {more: [1]}), 400)
    assert views(c) == before


def test_t088_somebody_else_does_not_see_it_and_cannot_touch_it(c):
    keep(c)
    (mine,) = views(c)
    reader = person("reader", publish=False)  # who only looks keeps views as everybody does
    assert views(reader) == []
    asked = {"id": mine["id"], "version": 1}
    assert said(post(reader, "/api/views/delete", **asked), 404)["code"] == "gone"
    assert said(post(reader, "/api/views/open", page="orders", **asked), 404)["code"] == "gone"
    keep(reader, state=state({"q": "theirs"}))  # the same name is free for them
    assert views(c) == [mine] and len(views(reader)) == 1
    for path in ("/api/views", "/api/views/open", "/api/views/delete"):
        assert post(c.__class__(headers={"host": "localhost"}), path).status_code == 401
    assert not Event.objects.filter(what__contains="view").exists()  # personal: it stands in no record


def test_t088_one_view_opens_the_page_choosing_another_ends_the_first_deleting_leaves_none(c):
    for name in ("One", "Two"):
        keep(c, name)
        keep(c, name, "materials")
    one, two = views(c)
    post(c, "/api/views/open", page="materials", id=views(c, "materials")[0]["id"], version=1)
    assert said(post(c, "/api/views/open", page="orders", id=one["id"], version=1), 200)["views"][0]["opens"]
    assert opening(c) == ["One"]
    assert said(post(c, "/api/views/open", page="orders", id=two["id"], version=1), 200)
    assert opening(c) == ["Two"] and [x["version"] for x in views(c)] == [3, 2]
    assert said(post(c, "/api/views/open", page="orders", id=None), 200)
    assert opening(c) == [] and [x["version"] for x in views(c)] == [3, 3]
    post(c, "/api/views/open", page="orders", id=one["id"], version=3)
    left = said(post(c, "/api/views/delete", id=one["id"], version=4), 200)["views"]
    assert [(x["name"], x["opens"]) for x in left] == [("Two", False)]
    assert opening(c, "materials") == ["One"]  # each page for itself
    # A view of another page does not open this one.
    other = views(c, "materials")[1]
    assert said(post(c, "/api/views/open", page="orders", id=other["id"], version=1), 404)["code"] == "gone"


def test_t088_two_windows_change_one_view_and_the_second_is_told(c):
    keep(c)
    (x,) = keep(c, version=1, state=state({"q": "first"}))["views"]
    assert (x["version"], x["state"]["at"]) == (2, {"q": "first"})
    r = keep(c, version=1, state=state({"q": "second"}), status=409)
    assert r["code"] == "changed" and "changed in another window" in r["message"]
    assert r["views"] == views(c) == [x]  # as it is now, and nothing was written
    for path in ("open", "delete"):
        r = said(post(c, f"/api/views/{path}", page="orders", id=x["id"], version=1), 409)
        assert r["code"] == "changed" and r["views"] == [x]
    post(c, "/api/views/delete", id=x["id"], version=2)
    r = keep(c, version=2, status=404)  # it was deleted there: not made again in silence
    assert r["code"] == "gone" and r["views"] == views(c) == []


def test_t088_a_name_is_there_once_and_there_is_a_limit(c):
    keep(c, "  Late   from  Áccent ")
    assert [x["name"] for x in views(c)] == ["Late from Áccent"]
    r = keep(c, "LATE from áccent", status=409)
    assert "“Late from Áccent” already" in r["message"] and len(r["views"]) == 1
    for name in ("", "  ", "x" * (kept.NAME_MOST + 1), None, 5, "a\0b"):
        assert said(post(c, "/api/views", page="orders", name=name, version=0, state=state()), 400)
    for i in range(1, kept.VIEWS_MOST):
        KeptView.objects.create(user_id=get_user_model().objects.get().pk, page="orders", name=f"V{i}", state=state())
    r = keep(c, "One more", status=400)
    assert r["code"] == "too_many" and str(kept.VIEWS_MOST) in r["message"]
    keep(c, "V1", version=1)  # what is there can still be changed
    keep(c, "One more", "materials")


@pytest.mark.parametrize(
    "bad",
    [
        None, [], {}, {"at": {}}, state({"q": 5}), state({"q": ""}), state({"q": "x" * 301}), state({"q": "a\0"}),
        state({"group": "x" * 4001}),
        state(sort=[{"id": "ref"}]), state(sort=[{"id": "ref", "desc": 1}]), state(sort={}), state(order=[5]),
        state(order=["x" * 41]), state(filters={"a": "b"}), state(filters={"a": [1]}), state(hidden={"a": 1}),
        state(widths={"a": "5"}), state(widths={"a": 0}), state(widths={"a": True}), state(heads={"a": 1}),
        state(heads={f"c{i}": "x" * 300 for i in range(150)}), state() | {"table": EMPTY | {"page": 3}},
    ],
)  # fmt: skip
def test_t088_what_is_no_view_is_refused(c, bad):
    assert said(post(c, "/api/views", page="orders", name="x", version=0, state=bad), 400)["code"] == "bad_request"
    assert views(c) == []


def test_a043_several_choices_of_one_filter_are_kept_as_the_address_has_them(c):
    many = BETWEEN.join(f"supplier:Test Vendor {i}" for i in range(100))
    (x,) = keep(c, state=state({"held": many, "months": "3"}))["views"]
    assert x["state"]["at"]["held"] == many


def test_a043_the_page_and_the_server_part_the_choices_alike_and_the_page_stops_first():
    source = (SRC / "several.ts").read_text("utf-8")
    assert re.search(r'const BETWEEN = "\\u(\w{4})";', source)[1] == f"{ord(BETWEEN):04x}"
    room, address = (int(re.search(rf"const {name} = (\d+);", source)[1]) for name in ("ROOM", "ADDRESS"))
    assert (
        room < CHOSEN_MOST and room < address < 4094 - 100
    )  # one line of a request, with its path and what a page adds


def test_t088_what_else_is_refused(c):
    for page in ("data", "", None, ["orders"], "report-none"):
        assert said(post(c, "/api/views", page=page, name="x", version=0, state=state()), 400)
    assert c.get("/api/views", {"page": "data"}).status_code == c.get("/api/views").status_code == 400
    for asked in ({}, {"id": "1", "version": 1}, {"id": 1}, {"id": 1, "version": "1"}, {"id": 1, "version": True}):
        assert said(post(c, "/api/views/delete", **asked), 400)
    assert c.put("/api/views").status_code == 405


def test_t088_the_pages_know_the_same_names_as_the_server():
    """What a view may hold of an address stands on both sides."""
    source = (SRC / "kept.ts").read_text("utf-8")
    (block,) = re.findall(r"PAGES[^=]*= \{(.*?)\n\}", source, re.DOTALL)
    there = {k: tuple(re.findall(r'"(\w+)"', v)) for k, v in re.findall(r"(\w+): \[(.*?)\]", block)}
    assert there == {k: v for k, v in kept.PAGES.items() if not k.startswith("report-")}
    assert all(len(p) <= KeptView._meta.get_field("page").max_length for p in kept.PAGES)
    assert {f"report-{r.id}" for r in REPORTS} < set(kept.PAGES)


def test_t114_a_view_gets_another_name_and_what_two_windows_and_two_names_make_of_it(c):
    keep(c, name="Second")
    (one, two) = keep(c, name="First")["views"]
    call_it = lambda **asked: post(c, "/api/views/rename", **asked)  # noqa: E731
    left = said(call_it(id=one["id"], version=1, name="  Third   call "), 200)["views"]
    assert [(x["name"], x["version"], x["state"]) for x in left] == [("Second", 1, state()), ("Third call", 2, state())]
    assert said(call_it(id=one["id"], version=1, name="Late"), 409)["views"] == left  # another window was faster
    taken = said(call_it(id=one["id"], version=2, name="SECOND"), 409)
    assert "“Second” already" in taken["message"] and taken["views"] == left
    assert said(call_it(id=one["id"], version=2, name="third CALL"), 200)["views"][1]["name"] == "third CALL"
    for name in ("", "  ", "x" * 61, 5, None):
        assert said(call_it(id=one["id"], version=3, name=name), 400)["code"] == "name"
    reader = person("reader", publish=False)
    assert said(post(reader, "/api/views/rename", id=two["id"], version=1, name="Mine"), 404)["code"] == "gone"
    assert [x["name"] for x in views(c)] == ["Second", "third CALL"]


def test_t114_the_list_of_reports_has_ones_own_views_and_when_one_took_each_file(c):
    use([order("MO/1", day(3), 5)], [stock(0)])
    of = lambda who: said(who.get("/api/views/reports"), 200)  # noqa: E731
    assert of(c) == {"views": {f"report-{r.id}": [] for r in REPORTS}, "taken": {}}
    keep(c, name="Steel", page="report-late")
    keep(c, name="Not a report", page="orders")
    revision = c.get("/api/revision").json()["revision"]
    for _ in range(2):
        asked = {"revision": revision, "months": 6, "rows": [], "columns": ["supplier"]}
        assert post(c, "/api/reports/late.xlsx", **asked).status_code == 200
    mine = of(c)
    assert [x["name"] for x in mine["views"]["report-late"]] == ["Steel"]
    assert mine["views"]["report-late"] == views(c, "report-late") and not mine["views"]["report-buy"]
    last = Event.objects.filter(what="exported").latest("at")
    assert mine["taken"].keys() == {"report-late"} and mine["taken"]["report-late"][:19] == last.at.isoformat()[:19]
    reader = person("reader", publish=False)  # of others nothing is said
    assert of(reader)["taken"] == {} and not of(reader)["views"]["report-late"]
