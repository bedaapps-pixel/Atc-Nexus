"""The dashboard a person makes (T132): what the server keeps of it, who else sees it, and what it refuses."""

import json
from threading import Barrier, Thread

import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.utils import timezone

from ai import unnamed
from ai.query import Query
from planning import web
from planning.models import Event
from planning.web import Stop
from team import dashboards
from team.models import Dashboard, DashboardShown, Notice
from tests.test_server import person, post

pytestmark = pytest.mark.django_db


def card(pk="ready", span=12, **more):
    return {"id": pk, "of": "ready", "kind": "figure", "title": "", "span": span} | more


def row(*cards, high=136):
    return {"high": high, "cards": [*cards]}


ROWS = [row(card("a", 7), card("b", 5)), row(card("c", kind="stacked"), high=320)]


@pytest.fixture
def c():
    return person()


def read(c, url="/api/dashboard", status=200):
    r = c.get(url)
    assert r.status_code == status, r.json()
    return r.json()


def keep(c, rows=ROWS, slicers=("supplier",), version=0, status=200):
    r = post(c, "/api/dashboard", rows=rows, slicers=list(slicers), version=version)
    assert r.status_code == status, r.json()
    return r.json()


def show(c, *who, version=1, status=200):
    r = post(c, "/api/dashboard/show", who=[*who], version=version)
    assert r.status_code == status, r.json()
    return r.json()


def user(name="planner"):
    return get_user_model().objects.get(username=name)


def test_a_dashboard_comes_back_as_it_was_kept_and_is_ones_own(c):
    assert read(c) == {"rows": [], "slicers": [], "version": 0, "past": [], "shownTo": [], "others": []}
    kept = {"rows": ROWS, "slicers": ["supplier"], "version": 1, "past": [], "shownTo": [], "others": []}
    assert keep(c) == read(c) == kept
    reader = person("reader", publish=False)
    assert read(reader)["version"] == 0
    keep(reader, rows=[row(card())])
    assert read(c)["rows"] == ROWS
    nobody = c.__class__(headers={"host": "localhost"})
    assert nobody.get("/api/dashboard").status_code == post(nobody, "/api/dashboard").status_code == 401


def test_two_windows_and_the_second_is_told(c):
    keep(c)
    keep(c, rows=[], version=1)
    late = keep(c, version=1, status=409)
    assert late["code"] == "changed" and late["dashboard"] == read(c) and late["dashboard"]["version"] == 2


@pytest.mark.django_db(transaction=True)
def test_two_windows_in_the_same_moment_write_one_after_the_other(c):
    keep(c)
    me, start, said = user(), Barrier(2), []

    def write(rows):
        start.wait()
        try:
            dashboards.keep(me, rows, [], 1)
            said.append("kept")
        except Stop as e:
            said.append(e.body["code"])
        finally:
            connection.close()

    both = [Thread(target=write, args=([row(card(pk))],)) for pk in "xy"]
    [t.start() for t in both]
    [t.join() for t in both]
    assert sorted(said) == ["changed", "kept"] and read(c)["version"] == 2


@pytest.mark.parametrize(
    "rows",
    [
        None, {}, [None], [{"high": 136}], [row()], [row(card(span=11))], [row(card("a", 6), card("b", 5))],
        [row(card("a", 11), card("b", 1))], [row(*(card(x, 2) for x in "abcde"), card("f", 2))],
        [row(card(), high=119)], [row(card(), high=761)], [row(card(), high=True)], [row(card(), high=200.5)],
        [row(card(kind="pie"))], [row(card(kind=[]))], [row(card(pk="A b"))], [row(card(pk=7))], [row(card(span="12"))],
        [row(card(title="x" * 91))], [row(card(title=None))], [row(card(title="\0"))], [row(card(more=1))],
        [row(card(of="../me"))], [row(card(of={"table": "users"}))], [row(card(of=None))],
        [row(card("a", 6)), row(card("a", 6))], [row(card("a")), row(card("a"))],
        [row(card("a", 6, kind="list"), card("b", 6))],
    ],
)  # fmt: skip
def test_what_is_no_dashboard_is_refused_and_nothing_is_kept(c, rows):
    assert keep(c, rows=rows, status=400)["code"] == "bad_request"
    assert not Dashboard.objects.exists()


@pytest.mark.parametrize("slicers", [["colour"], ["state", "state"], [["state"]], [None]])
def test_slicers_are_those_there_are_and_each_once(c, slicers):
    assert keep(c, slicers=slicers, status=400)["code"] == "bad_request"


@pytest.mark.parametrize("version", [None, "1", True, -1, 2**31])
def test_who_does_not_say_what_they_read_writes_nothing(c, version):
    assert keep(c, version=version, status=400)["code"] == "bad_request"
    assert post(c, "/api/dashboard/show", who=[], version=version).status_code == 400


def test_a_dashboard_has_an_end(c):
    many = [row(*(card(f"{r}-{i}", 3) for i in range(4))) for r in range(7)]
    assert keep(c, rows=many, status=400)["code"] == "too_many"
    assert keep(c, rows=many[:6])["version"] == 1
    assert keep(c, rows=[row(card(f"r{r}")) for r in range(13)], version=1, status=400)["code"] == "too_many"


# ------------------------------------------------------------------ shown to others


def test_who_is_shown_a_dashboard_looks_at_it_and_changes_nothing(c):
    keep(c)
    reader, me, them = person("reader", publish=False), user(), user("reader")
    assert read(reader, f"/api/dashboard/{me.pk}", 404)["code"] == "gone"
    assert show(c, them.pk)["shownTo"] == [them.pk]
    assert [x["id"] for x in read(reader)["others"]] == [me.pk]
    seen = read(reader, f"/api/dashboard/{me.pk}")
    assert (seen["rows"], seen["slicers"], seen["by"]["fullName"]) == (ROWS, ["supplier"], me.shown)
    assert "shownTo" not in seen  # nor whom else it is shown to
    assert post(reader, f"/api/dashboard/{me.pk}", rows=[], slicers=[], version=1).status_code == 405
    keep(c, rows=[row(card("new"))], version=2)
    assert read(reader, f"/api/dashboard/{me.pk}")["rows"] == [row(card("new"))]
    show(c, version=3)
    assert read(reader)["others"] == [] and read(reader, f"/api/dashboard/{me.pk}", 404)["code"] == "gone"


def test_a_dashboard_that_is_not_shown_is_said_to_be_as_absent_as_one_that_is_not_there(c):
    keep(c)
    other = person("other")
    there, not_there = read(other, f"/api/dashboard/{user().pk}", 404), read(other, "/api/dashboard/99999", 404)
    assert there == not_there
    assert read(c, f"/api/dashboard/{user().pk}", 404) == not_there  # one's own has an address of its own


def test_whoever_is_new_to_it_is_told_once_and_it_stands_in_the_activity(c):
    keep(c)
    ann_, _ = (person(name, publish=False) for name in ("ann", "omar"))
    ann, omar = user("ann"), user("omar")
    show(c, ann.pk)
    show(c, ann.pk, omar.pk, version=2)
    assert show(c, ann.pk, omar.pk, version=3)["version"] == 3  # nothing changed
    told = [*Notice.objects.order_by("pk").values_list("to", "kind", "detail")]
    assert told == [(ann.pk, "shown", {"by": user().pk}), (omar.pk, "shown", {"by": user().pk})]
    to_ann = read(ann_, "/api/notices")["rows"]
    assert [(x["kind"], x["by"]["id"]) for x in to_ann] == [("shown", user().pk)]
    lines = Event.objects.filter(what="dashboard_shown").order_by("pk")
    assert [x.detail["after"] for x in lines] == [ann.shown, f"{ann.shown}, {omar.shown}"]
    show(c, version=3)
    assert Event.objects.filter(what="dashboard_shown").latest("pk").detail["after"] == "nobody"
    # Given, taken back and given again: they have not read the first notice, and hear it no second time.
    show(c, ann.pk, version=4)
    assert Notice.objects.count() == 2
    Notice.objects.update(seen_at=timezone.now())
    show(c, version=5)
    show(c, ann.pk, version=6)
    assert Notice.objects.filter(to=ann).count() == 2


def test_a_window_that_has_not_heard_who_sees_it_neither_gives_nor_takes(c):
    """Both windows read version 1. One shows it to Ann; the other would take it from her without knowing."""
    person("ann", publish=False)
    keep(c)
    ann = user("ann")
    show(c, ann.pk)
    there = show(c, version=1, status=409)["dashboard"]
    assert (there["shownTo"], there["version"]) == ([ann.pk], 2)


def test_an_emptied_dashboard_can_be_taken_back_and_shown_to_nobody_new(c):
    person("ann", publish=False), person("omar", publish=False)
    ann, omar = user("ann"), user("omar")
    keep(c)
    show(c, ann.pk)
    assert keep(c, rows=[], version=2)["shownTo"] == [ann.pk]
    assert show(c, ann.pk, omar.pk, version=3, status=400)["code"] == "empty"
    assert show(c, version=3)["shownTo"] == []


def test_a_question_that_nexus_cannot_ask_any_more_stays_and_holds_nothing_else_up(c, monkeypatch):
    asked = {"query": Query("readiness", measures=(("count", ""),)).kept(), "labels": "", "values": [], "split": ""}
    old = card("old", of=asked | {"values": ["count"]})
    keep(c, rows=[row(old)])
    monkeypatch.setattr(dashboards, "asks", lambda what: False)
    keep(c, rows=[row(old | {"span": 6}, card("b", 6))], version=1)
    keep(c, rows=[row(old), row(card("new", of=asked))], version=2, status=400)
    dashboards.slicer(user(), "group", True)
    dashboards.change(user(), "b", {"title": "Mine"})
    dashboards.take_off(user(), "old")
    assert [x["id"] for r in read(c)["rows"] for x in r["cards"]] == ["b"]


def test_nothing_is_shown_to_oneself_to_nobody_known_or_of_an_empty_dashboard(c):
    person("ann", publish=False)
    ann = user("ann")
    assert show(c, ann.pk, version=0, status=400)["code"] == "empty"
    keep(c)
    assert show(c, user().pk, status=400)["code"] == show(c, 99999, status=400)["code"] == "who"
    assert show(c, ann.pk, version=7, status=409)["code"] == "changed"
    for who in (None, "all", ["1"], [True], [0], [1.5], [2**40]):
        assert post(c, "/api/dashboard/show", who=who, version=1).status_code == 400
    assert not DashboardShown.objects.exists()


def test_a_closed_account_neither_shows_nor_is_in_the_list_and_finds_all_again_when_it_is_opened(c):
    keep(c)
    reader = person("reader", publish=False)
    me, them = user(), user("reader")
    show(c, them.pk)
    type(them).objects.filter(pk=them.pk).update(is_active=False)
    assert read(c)["shownTo"] == []
    show(c, version=2)  # the page does not know of them, so it cannot mean to take it from them
    assert DashboardShown.objects.filter(to=them).exists()
    type(them).objects.filter(pk=them.pk).update(is_active=True)
    type(me).objects.filter(pk=me.pk).update(is_active=False)
    reader.force_login(them)
    assert read(reader)["others"] == [] and read(reader, f"/api/dashboard/{me.pk}", 404)["code"] == "gone"


# ------------------------------------------------------------------ one change at a time


def spans(me):
    return [[x["span"] for x in r["cards"]] for r in dashboards.of(me)["rows"]]


def test_a_new_card_finds_its_place_and_every_row_stays_full(c):
    me = user()
    first = dashboards.add(me, "ready", "figure", "")
    dashboards.add(me, "short", "figure", "")
    dashboards.add(me, "starts", "stacked", "Starts")
    third = dashboards.add(me, "late", "figure", "")  # beside the other figures, not under the chart
    assert spans(me) == [[4, 4, 4], [12]]
    dashboards.add(me, "late", "figure", "")
    dashboards.add(me, "late", "figure", "")  # four are the most: a row of its own
    assert spans(me) == [[3, 3, 3, 3], [12], [12]]
    dashboards.add(me, "orders", "list", "Orders")  # a table never stands beside another
    dashboards.add(me, "groups", "ring", "")
    assert spans(me) == [[3, 3, 3, 3], [6, 6], [12], [12]]
    dashboards.take_off(me, first)
    dashboards.take_off(me, third)
    assert spans(me)[0] == [6, 6]
    assert dashboards.of(me)["version"] == 10
    keep(c, rows=dashboards.of(me)["rows"], version=10)  # what it makes, the page may send


def test_a_half_goes_up_as_it_does_on_the_page(c):
    """The same rows stand in frontend/src/dashboard.test.ts."""
    me = user()
    for version, (before, after) in enumerate([((4, 3, 5), [5, 7]), ((4, 3, 3, 2), [5, 5, 2]), ((2, 5, 5), [6, 6])]):
        cards = [card(x, n) for x, n in zip("abcd", before, strict=False)]
        keep(c, rows=[row(*cards)], version=version * 2)
        dashboards.take_off(me, "a")
        assert spans(me) == [after]


def test_one_card_is_changed_in_its_place_and_the_last_one_takes_its_row_along(c):
    me = user()
    keep(c)
    dashboards.change(me, "c", {"kind": "table", "title": "As a table", "span": 3, "id": "x"})
    assert dashboards.of(me)["rows"][1] == row(card("c", kind="table", title="As a table"), high=320)
    dashboards.take_off(me, "c")
    assert dashboards.of(me)["rows"] == ROWS[:1]
    with pytest.raises(Stop) as gone:
        dashboards.take_off(me, "c")
    assert gone.value.body["code"] == "gone" and dashboards.of(me)["version"] == 3
    with pytest.raises(Stop):
        dashboards.change(me, "a", {"kind": "list"})  # it would need the whole row
    assert dashboards.of(me)["rows"] == ROWS[:1]


def test_a_slicer_comes_and_goes(c):
    me = user()
    for name, on, left in [("state", True, ["state"]), ("month", True, ["state", "month"]),
                           ("state", True, ["month", "state"]), ("month", False, ["state"]), ("group", False, ["state"])]:  # fmt: skip
        dashboards.slicer(me, name, on)
        assert dashboards.of(me)["slicers"] == left
    with pytest.raises(Stop):
        dashboards.slicer(me, "colour", True)


def test_what_ask_ai_changed_can_be_taken_back_whenever_its_person_comes_to_the_page(c):
    me = user()
    keep(c)
    dashboards.take_off(me, "c", "one")
    dashboards.slicer(me, "group", True, "one")  # the same answer: taken back together
    dashboards.change(me, "a", {"title": "Mine"}, "two")
    dashboards.slicer(me, "supplier", True, "three")
    dashboards.slicer(me, "supplier", True, "four")  # it stood there: nothing to take back
    before = {"rows": ROWS, "slicers": ["supplier"]}
    past = read(c)["past"]
    assert past[0] == before and len(past) == 3 and past[1] == {"rows": ROWS[:1], "slicers": ["supplier", "group"]}
    now = read(c)
    back = keep(c, rows=past[0]["rows"], slicers=past[0]["slicers"], version=now["version"])
    assert (back["rows"], back["past"]) == (ROWS, [])  # from here on the page knows what stood before
    for i in range(8):
        dashboards.change(me, "a", {"title": f"No {i}"}, f"s{i}")
    assert len(read(c)["past"]) == dashboards.PAST_MOST


def test_a_card_that_is_taken_back_keeps_what_it_asks_of_an_excluded_material(c, monkeypatch):
    asked = {"query": Query("readiness", show=("ref",), where=(("product", "contains", ("RM-01",)),)).kept(),
             "labels": "", "values": [], "split": ""}  # fmt: skip
    keep(c, rows=[row(card("x", of=asked, kind="list")), *ROWS])
    dashboards.take_off(user(), "x", "one")
    left = lambda said: unnamed_rows(said, "RM-01")  # noqa: E731
    monkeypatch.setattr(dashboards, "_names_left", lambda: left)
    past = read(c)["past"][0]
    assert "RM-01" not in str(past) and unnamed.SAID in str(past)
    keep(c, rows=past["rows"], slicers=past["slicers"], version=2)
    assert dashboards.of(user())["rows"][0]["cards"][0]["of"] == asked


def test_undo_by_hand_brings_back_what_the_page_could_not(c, monkeypatch):
    """A card that is taken off by hand, or that asks something else by now: the page only knows it with its words
    covered, or it asks what this version cannot ask any more."""
    about = lambda code: {"query": Query("readiness", show=("ref",), where=(("product", "contains", (code,)),)).kept(),  # noqa: E731
                          "labels": "", "values": [], "split": ""}  # fmt: skip
    old = about("RM-01") | {"query": {**about("RM-01")["query"], "table": "moon"}}
    keep(c, rows=[row(card("x", of=about("RM-01"), kind="list", title="About RM-01")), row(card("y"))])
    dashboards.change(user(), "x", {"of": about("RM-02"), "title": "RM-02"}, "one")
    monkeypatch.setattr(dashboards, "_names_left", lambda: lambda said: unnamed_rows(said, "RM-01"))
    now = read(c)
    before = now["past"][0]["rows"]
    keep(c, rows=before, slicers=[], version=now["version"])
    assert dashboards.of(user())["rows"][0]["cards"][0]["of"] == about("RM-01")
    # Taken off by hand, something else is done, and then Undo twice.
    keep(c, rows=before[1:], slicers=[], version=now["version"] + 1)
    keep(c, rows=before[1:], slicers=["state"], version=now["version"] + 2)
    assert "RM-01" not in str(read(c))
    keep(c, rows=before, slicers=[], version=now["version"] + 3)
    there = dashboards.of(user())["rows"][0]["cards"][0]
    assert there["of"] == about("RM-01") and there["title"] == "About RM-01"
    # What nobody can ask any more comes back as it was too.
    mine = Dashboard.objects.get(user=user())
    mine.rows = [row(card("z", of=old, kind="list")), row(card("y"))]
    mine.save()
    rows = read(c)["rows"]
    keep(c, rows=rows[1:], slicers=[], version=mine.version)
    keep(c, rows=rows, slicers=[], version=mine.version + 1)
    assert dashboards.of(user())["rows"][0]["cards"][0]["of"] == old


def unnamed_rows(said, code):
    return json.loads(json.dumps(said).replace(code, unnamed.SAID))


def test_showing_it_on_and_off_does_not_fill_the_activity(c, monkeypatch):
    person("ann", publish=False)
    ann = user("ann")
    keep(c)
    monkeypatch.setattr(web, "DONE_MOST", 2)
    show(c, ann.pk)
    show(c, version=2)
    assert show(c, ann.pk, version=3, status=429)["code"] == "too_many" and read(c)["shownTo"] == []
    # To take it back is never too often.
    monkeypatch.setattr(web, "DONE_MOST", 99)
    show(c, ann.pk, version=3)
    monkeypatch.setattr(web, "DONE_MOST", 1)
    assert show(c, version=4)["shownTo"] == []


def test_a_save_reads_the_excluded_materials_once_for_all_its_cards(c, monkeypatch):
    many = [row(card(f"a{i}", 6), card(f"b{i}", 6)) for i in range(5)]
    keep(c, many)
    read_, made = unnamed.Unnamed.__init__, []
    monkeypatch.setattr(unnamed.Unnamed, "__init__", lambda self, but="": made.append(1) or read_(self, but))
    keep(c, many[::-1], version=1)
    assert len(made) == 2  # what comes in, and what goes back out
