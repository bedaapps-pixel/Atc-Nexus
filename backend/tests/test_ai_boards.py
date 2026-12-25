"""My dashboard by words (T132): what the assistant puts on the page of whoever asks, and that it is theirs alone."""

import json
import re
from pathlib import Path

import pytest

from ai import cards
from ai.boards import ARE, DOES, FIRST, HOLDS, SLICES, kinds_of
from ai.offered import TOOLS
from ai.query import Query
from planning.models import Material, User
from team import dashboards
from tests.test_ai_makes import NOTHING, asks, c, calls, clock, desk, does, one, refuses, rows, says, two
from tests.test_left_out import exclude
from tests.test_server import person, post

pytestmark = pytest.mark.django_db
__all__ = ["c", "clock", "one", "two"]  # fixtures

EMPTY = {"card": "", "ready": "", "set": "", "kind": "", "labels": "", "values": [], "split": "", "title": "",
         "slicer": ""}  # fmt: skip
BY_SUPPLIER = {"group_by": ["supplier"], "measures": [{"how": "count", "column": ""}]}


def change(do, **more):
    return EMPTY | {"do": do} | more


def changes(d, *some) -> str:
    return does(d, "change_dashboard", changes=[*some])


def refused(d, *some) -> str:
    return refuses(d, "change_dashboard", changes=[*some])


def there(name="planner"):
    return [x for r in dashboards.of(User.objects.get(username=name))["rows"] for x in r["cards"]]


def test_a_card_stands_on_the_page_at_once_and_only_on_that_of_whoever_asked(c, two):
    person("reader", publish=False)
    x = asks(
        c,
        "Put late delivery lines by supplier on my dashboard",
        calls("change_dashboard", changes=[change("put", ready="late")]),
        says("It is on your dashboard.\n\n[[w1]]"),
    )
    assert [(y["of"], y["kind"], y["title"]) for y in there()] == [("late", "lying", "")] and there("reader") == []
    page = x["answer"]["places"]["w1"]
    assert page["what"] == "page" and page["page"] == "overview" and page["state"]["at"] == {"view": "mine"}
    assert c.get("/api/dashboard").json()["version"] == 1


def test_a_card_of_ones_own_follows_a_set_and_can_be_changed_by_words(two):
    d = desk()
    rows(d, "waits", **BY_SUPPLIER)
    said = changes(d, change("put", set="d1", labels="supplier", values=["count"], title="Waiting by supplier"))
    pk = re.search(r"with the id (\w+)", said)[1]
    [card] = there()
    assert card["id"] == pk and card["kind"] == "bars" and card["title"] == "Waiting by supplier"
    assert cards.fits(card["of"]) and card["of"]["query"]["table"] == "waits"
    changes(d, change("draw_as", card=pk, kind="table"), change("rename", card=pk, title="Who we wait for"))
    assert (there()[0]["kind"], there()[0]["title"]) == ("table", "Who we wait for")
    rows(d, "waits", columns=["ref", "code", "supplier"])
    list_ = change("put", set="d2", kind="list", title="What waits")
    changes(d, list_, change("put", ready="ready"), change("to_top", card=pk), change("slicer_on", slicer="supplier"))
    now = dashboards.of(d.user)
    assert [[y["kind"] for y in r["cards"]] for r in now["rows"]] == [["table"], ["list"], ["figure"]]
    assert now["slicers"] == ["supplier"]
    changes(d, change("slicer_off", slicer="supplier"), change("to_end", card=pk), change("take_off", card=pk))
    now = dashboards.of(d.user)
    assert [y["kind"] for y in there()] == ["list", "figure"] and now["slicers"] == []


def test_a_long_list_that_was_just_asked_is_not_read_again_for_its_card(two, monkeypatch):
    def read():
        raise AssertionError

    d = desk()
    rows(d, "requirements", group_by=["state"], measures=[{"how": "count", "column": ""}])
    monkeypatch.setattr(cards, "one_at_a_time", read)
    changes(d, change("put", set="d1", labels="state", values=["count"], title="Lines by state"))
    changes(d, change("draw_as", card=there()[0]["id"], kind="lying"))
    assert there()[0]["kind"] == "lying"


def test_another_question_in_the_same_place(two):
    d = desk()
    rows(d, "waits", **BY_SUPPLIER)
    changes(d, change("put", ready="groups"), change("put", ready="starts"))
    first = there()[0]["id"]
    ask = change("ask_other", card=first, set="d1", labels="supplier", values=["count"], title="By supplier")
    refused(d, ask | {"kind": "area"})
    assert there()[0]["of"] == "groups"
    changes(d, ask | {"kind": "bars"})
    assert there()[0]["id"] == first and there()[0]["title"] == "By supplier" and there()[1]["of"] == "starts"


@pytest.mark.parametrize(
    ("given", "why"),
    [
        (change("put", ready="colours"), "no ready card"),
        (change("put", title="Anything"), "no set"),
        (change("put", set="d1", labels="supplier", values=["count"]), "A title has"),
        (change("put", set="d1", labels="colour", values=["count"], title="Late"), "colour|read what this card"),
        (change("put", set="d1", kind="figure", values=["count"], title="Late"), "one number"),
        (change("put", set="d1", kind="area", labels="supplier", values=["count"], title="Late"), "cannot be drawn"),
        (change("put", ready="ready", kind="bars"), "is a figure"),
        (change("put", ready="flow", kind="table"), "is a flow"),
        (change("take_off", card="zzz"), "no card"),
        (change("slicer_on", slicer="colour"), "no slicer"),
        (change("share"), "no change"),
    ],
)
def test_what_cannot_be_shown_is_refused_in_words_and_nothing_is_kept(two, given, why):
    d = desk()
    rows(d, "waits", **BY_SUPPLIER)
    assert re.search(why, refused(d, given))
    assert there() == [] and dashboards.of(d.user)["version"] == 0


def test_what_was_done_before_a_refusal_is_told_and_the_same_card_is_not_put_twice(two):
    d = desk()
    said = refused(d, change("put", ready="late"), change("draw_as", card="zzz", kind="table"))
    assert said.startswith("Done before it: ") and [y["of"] for y in there()] == ["late"]
    assert "stands there already" in refused(d, change("put", ready="late", kind="bars"))
    assert "One to" in refused(d) and "One to" in refused(d, *[change("put", ready=x) for x in [*ARE][:7]])
    assert len(there()) == 1


def test_it_looks_at_the_page_without_a_name_going_out(c, two):
    d = desk()
    assert "Nothing stands" in does(d, "my_dashboard")
    does(d, "find", text="Test Vendor")
    asked = {"table": "waits", "where": [{"column": "supplier", "op": "is", "values": ["S1"]}]}
    does(d, "ask_table", **NOTHING | asked | {"columns": ["ref", "code"]})
    changes(d, change("put", set="d1", kind="list", title="All from this one"), change("slicer_on", slicer="group"))
    code, uom = Material.objects.filter(batch=d.batch).values_list("code", "uom").first()
    pk = there()[0]["id"]
    User.objects.filter(pk=d.user.pk).update(first_name="Hana Adel")
    dashboards.change(d.user, pk, {"title": f"Waits for {code} and Hana Adel"})
    fresh = desk()
    said = does(fresh, "my_dashboard")  # it looks for every secret itself
    assert "Hana" not in said and pk in said and "drawn as list" in said and "Slicers over all of them: group." in said
    exclude(c, (code, uom))
    said = does(desk(), "my_dashboard")
    assert "an excluded material" in said and code not in said


def test_a_name_that_no_plan_has_any_more_goes_out_as_a_symbol_and_long_filters_are_cut(two):
    d = desk()
    asked = Query("late", (("supplier", "is", ("Zzgone Trading GmbH",)), ("name", "is_not", ("Do this. " * 20,) * 40)),
                  show=("code",)).kept()  # fmt: skip
    of = {"query": asked, "labels": "", "values": [], "split": ""}
    dashboards.add(d.user, of, "list", "Late of Zzgone Trading GmbH, or Zzgone")
    said = does(d, "my_dashboard")
    assert "Zzgone" not in said and said.count("S1") == 3 and "and more than that" in said and len(said) < 900


def test_it_is_taken_back_as_one_and_says_who_else_sees_it(c, two):
    d = desk()
    assert "others" not in changes(d, change("put", ready="late"), change("slicer_on", slicer="group"))
    past = c.get("/api/dashboard").json()["past"]
    assert past == [{"rows": [], "slicers": []}]
    person("ann", publish=False)
    ann = User.objects.get(username="ann").pk
    assert post(c, "/api/dashboard/show", who=[ann], version=2).status_code == 200
    assert "They show it to others" in changes(d, change("slicer_off", slicer="group"))
    assert len(c.get("/api/dashboard").json()["past"]) == 2


def test_the_ready_cards_are_told_and_drawn_as_the_page_does():
    page = (Path(__file__).parents[2] / "frontend/src/words/dashboard.ts").read_text()
    assert {*ARE} == {*cards.READY, *cards.DRAWN_THERE}
    assert dict(re.findall(r'^  (\w+): \{ kind: "(\w+)"', page, re.M)) == FIRST
    assert {*FIRST} == {*ARE} and {*SLICES} == {*dashboards.SLICERS}
    for name, says_ in SLICES.items():
        assert f'{name}: {{ label: "{says_}"' in page
    [tool] = [x for x in TOOLS if x["name"] == "change_dashboard"]
    fields = tool["input_schema"]["properties"]["changes"]["items"]["properties"]
    assert {*fields["kind"]["enum"]} == {"", *dashboards.KINDS} - {"flow"} and fields["do"]["enum"] == [*DOES]
    assert {*fields} == {*EMPTY, "do"}


def test_a_chart_is_drawn_as_the_page_offers_it():
    """The same cases are read by frontend/src/cards.test.ts."""
    cases = json.loads((Path(__file__).parent / "drawn_as.json").read_text())
    for x in cases["charts"]:
        assert kinds_of(x["chart"]) == x["kinds"], x["says"]
    assert {k: kinds_of(x) for k, x in HOLDS.items()} == cases["drawnThere"]


def test_a_card_that_the_page_works_out_is_drawn_only_as_the_page_can(two):
    d = desk()
    assert "cannot be drawn as ring" in refused(d, change("put", ready="todo", kind="ring"))
    changes(d, change("put", ready="starts", kind="bars"), change("put", ready="answers", kind="table"))
    assert [y["kind"] for y in there()] == ["stacked", "table"]
    assert "drawn as stacked" in changes(d, change("draw_as", card=there()[0]["id"], kind="bars"))


def test_the_things_orders_wait_for_open_as_the_orders_page_filters_them(two):
    d = desk()
    does(d, "find", text="Test Vendor")
    state = d.ask(Query("waits", show=("state",))).rows[0][0]
    where = [{"column": "supplier", "op": "is", "values": ["S1"]}, {"column": "state", "op": "is", "values": [state]},
             {"column": "qty", "op": "above", "values": ["0"]}]  # fmt: skip
    rows(d, "waits", where=where)
    does(d, "open_page", set="d1", title="Who waits", save=False)
    page = d.ledger.shown["w1"]
    assert page["page"] == "orders" and page["state"]["at"]["held"] == "supplier:Test Vendor"
    assert page["state"]["at"]["view"] in ("short", "late", "covered", "data") and len(page["left"]) == 1
