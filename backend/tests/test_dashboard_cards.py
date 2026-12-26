"""The figures of a dashboard (T132, `ai/cards.py`): each ready card against the page that it is taken from, what a
slicer leaves out and what it says that it cannot, tables with exactly the columns named, and what is refused."""

import random
from collections import Counter

import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext

from ai import cards
from ai.query import Query
from ai.query import test_of as fits_of
from planning import board, store
from planning.lists_excel import STATE
from planning.models import Order, Site, Wait
from planning.search import typed
from planning.web import Stop
from team import dashboards
from tests.make import day, line, order, receipt, ref, stock
from tests.test_board import of
from tests.test_buying import NOV, clock, keep, use  # noqa: F401
from tests.test_overview import asked
from tests.test_server import fresh, person, post  # noqa: F401
from tests.test_steps import by, made_up

pytestmark = pytest.mark.django_db

ASKED = {"labels": "", "values": [], "split": ""}


@pytest.fixture
def c():
    return person()


def own(query, **more):
    return {"query": query.kept(), **ASKED, **more}


def look(c, *cards_, status=200, months=12, slicers=None, **more):
    said = [{"of": of_, "kind": kind} for of_, kind in cards_]
    r = post(c, "/api/dashboard/look", cards=said, months=months, slicers=slicers or {}, **more)
    assert r.status_code == status, r.json()
    return r.json()


def one(c, of_, kind, **more):
    return look(c, (of_, kind), **more)["cards"][0]


# Not among the ready ones: the page draws its own by week. A person asks for it by month in words.
BELOW = Query("projection", (("closing", "below", ("0",)),), ("month",), (("count", ""),))


def by_month(query):
    return own(query, labels="month", values=["count"])


def described(name):
    """A ready card as a description of its own."""
    return {"query": cards.READY[name].query.kept(), **cards.READY[name].given}


def forget():
    store.lines.cache_clear()
    board._balances.cache_clear()


def plan_of_four():
    """Three months, two suppliers, two product groups, and a material that nobody brings."""
    use(
        [
            order("MO/1", day(20), 5),
            order("MO/2", day(21), line(5, "RM-02"), product="[FG-Y] Other assembly"),
            order("MO/3", day(5, 1, 2027), line(5, "RM-02"), line(5, "RM-03"), product="[FG-Y] Other assembly"),
            order("MO/4", day(6, 2, 2027), line(5, "RM-04")),
        ],
        [stock(5), stock(0, code="RM-02"), stock(0, code="RM-03"), stock(0, code="RM-04")],
        [by(receipt(50, NOV, "RM-02"), "Vendor A"), by(receipt(5, day(28, 2, 2027), "RM-04"), "Vendor B")],
        references=[ref("FG-X", group="TX"), ref("FG-Y", group="BB")],
    )


REFS = Query("readiness", show=("ref",), sort="ref", down=False)
WAITS = Query("waits", show=("ref", "code", "supplier"), sort="ref", down=False)


def refs(got):
    return [row[0] for row in got["rows"]]


def total(got):
    return sum(v for x in got["chart"]["series"] for v in x["values"]) if "chart" in got else 0


# ------------------------------------------------------------------ the ready cards


def test_every_ready_card_has_a_name_that_can_be_kept_and_asks_what_can_be_asked():
    for name in cards.READY:
        assert dashboards._READY.fullmatch(name)
        assert cards.fits(described(name)), name


def test_the_ready_cards_say_what_their_pages_say_over_many_made_up_plans(c):
    """C5: one figure is the same wherever it stands."""
    seen = Counter()
    for seed in range(1500, 1530):
        forget()
        keep(made_up(random.Random(seed)))
        said, rows = of(c)
        first, weeks = asked(c, months=12), asked(c, "overview/weeks", months=12)
        ready, short, late, starts, suppliers, groups, waits, buy, below = look(
            c, ("ready", "figure"), ("short", "figure"), ("late_lines", "figure"), ("starts", "stacked"),
            ("late", "lying"), ("groups", "ring"), ("waits", "list"), ("buy", "list"), (by_month(BELOW), "bars"),
        )["cards"]  # fmt: skip
        states = Counter(r["status"] for r in rows)
        assert (ready["figure"]["value"], ready["figure"]["of"]) == (states["ready"], len(rows))
        assert ready["figure"]["trend"] == [
            {"cutoff": p["cutoff"], "value": sum(p["ready"].values())} for p in said["plans"]
        ]
        assert (short["figure"]["value"], short["figure"]["of"]) == (states["short"], len(rows))
        assert late["figure"]["value"] == weeks["late"] == total(suppliers)
        assert total(starts) == total(groups) == len(rows)
        if "chart" in starts:
            labels = starts["chart"]["labels"]
            whole = [sum(x["values"][i] for x in starts["chart"]["series"]) for i in range(len(labels))]
            in_month = dict(zip(labels, whole, strict=True))
            older = sum(n for x, n in in_month.items() if x.startswith("Before"))
            months = [in_month[m] for m in first["months"]["orders"]]
            assert [months[0] + older, *months[1:]] == [sum(x.values()) for x in first["starts"]]
        if "chart" in below:
            assert below["chart"]["series"][0]["values"] == first["below"]
            assert below["chart"]["labels"] == first["months"]["materials"]
        else:
            assert not any(first["below"])
        assert waits["total"] == Wait.objects.filter(batch=Site.objects.get().active).count()
        assert buy["total"] == first["pairs"].get("buy", first["pairs"].get("purchase", 0))
        seen += Counter(late=weeks["late"], below=sum(first["below"]), waits=waits["total"], buy=buy["total"])
    assert min(seen[x] for x in ("late", "below", "waits", "buy")) > 10


def near(c, first, count, cut, **more):
    return one(c, "starts", "stacked", near={"from": first[:7], "months": count, "by": cut}, **more)["chart"]


@pytest.mark.parametrize("slicers", [{}, {"state": [STATE["ready"], STATE["short"]]}])
def test_the_parts_of_a_month_are_its_orders_by_their_start(c, slicers):
    """A146: by half month, week and day, held against the Start of each order as MO Readiness has it."""
    parts = 0
    for seed in range(1500, 1512):
        forget()
        keep(made_up(random.Random(seed)))
        chosen = slicers.get("state", [*STATE.values()])
        listed = c.get("/api/orders?months=12").json()["rows"]
        rows = [r for r in listed if r["start"] and STATE[r["status"]] in chosen]
        card = one(c, "starts", "stacked", slicers=slicers)
        if "chart" not in card:
            continue
        labels, series = card["chart"]["labels"], card["chart"]["series"]
        months = [x for x in labels if x[:1].isdigit()]
        for cut, many, shows in (("half", {2}, 4), ("week", {4}, 2), ("day", {28, 30, 31}, 1)):
            for at in range(0, len(months) - shows + 1, 2):
                got = near(c, months[at], shows, cut, slicers=slicers)
                assert [(x["name"], x["look"]) for x in got["series"]] == [(x["name"], x["look"]) for x in series]
                assert got["labelKind"] == "date" and len(got["labels"]) == len(got["ends"])
                for month in months[at : at + shows]:
                    here = [i for i, x in enumerate(got["labels"]) if x[:7] == month[:7]]
                    assert len(here) in many
                    for part, all_ in zip(got["series"], series, strict=True):
                        assert sum(part["values"][i] for i in here) == all_["values"][labels.index(month)]
                for part in got["series"]:
                    for first, last, n in zip(got["labels"], got["ends"], part["values"], strict=True):
                        its = [r for r in rows if STATE[r["status"]] == part["name"] and first <= r["start"] <= last]
                        assert n == len(its)
                        parts += n
    assert parts > 20


def test_the_parts_of_a_range_that_begins_later_are_those_of_its_months(c):
    plan_of_four()
    got = near(c, "2027-01", 1, "day", months=2, **{"from": "2027-01"})
    assert len(got["labels"]) == 31 and total({"chart": got}) == 1
    # The other cards of the same look stay as they are.
    both = look(c, ("groups", "ring"), ("starts", "bars"), near={"from": "2027-01", "months": 1, "by": "day"})["cards"]
    assert both[0] == one(c, "groups", "ring") and len(both[1]["chart"]["labels"]) == 31


def test_where_one_month_is_asked_for_the_materials_count_three_as_on_the_first_page(c):
    apart = 0
    for seed in range(1500, 1515):
        forget()
        keep(made_up(random.Random(seed)))
        first = asked(c, months=1)
        materials = len(first["months"]["materials"])
        ready, buy, below = look(
            c, ("ready", "figure"), ("buy", "list"), (by_month(BELOW), "bars"), months=1, materials=materials
        )["cards"]
        assert ready["figure"]["of"] == first["orders"]["all"]
        assert buy["total"] == first["pairs"].get("buy", first["pairs"].get("purchase", 0))
        assert ("chart" not in below and not any(first["below"])) or (
            below["chart"]["series"][0]["values"] == first["below"]
        )
        apart += buy["total"] != one(c, "buy", "list", months=1)["total"]
    assert materials == 3 and apart


def test_a_card_that_is_not_in_this_version_says_so_and_the_others_stand(c):
    plan_of_four()
    gone, ready = look(c, ("from_a_later_one", "figure"), ("ready", "figure"))["cards"]
    assert gone == {"refused": "This card is not in this version of Nexus."}
    assert ready["figure"]["value"] == 1 and ready["figure"]["of"] == 4


# ------------------------------------------------------------------ the slicers


def test_the_choices_are_those_of_the_plan(c):
    plan_of_four()
    assert look(c, over=[*dashboards.SLICERS])["choices"] == {
        "supplier": ["Vendor A", "Vendor B", "Unassigned"],
        "group": ["BB", "TX"],
        "state": ["Data Issue", "Late Material", "Ready Now"],
        "month": ["2026-12", "2027-01", "2027-02"],
    }


@pytest.mark.parametrize(
    ("slicers", "left"),
    [
        ({"group": ["BB"]}, ["MO/2", "MO/3"]),
        ({"group": ["BB", "TX"]}, ["MO/1", "MO/2", "MO/3", "MO/4"]),
        ({"group": []}, ["MO/1", "MO/2", "MO/3", "MO/4"]),
        ({"month": ["2026-12", "2027-02"]}, ["MO/1", "MO/2", "MO/4"]),
        ({"state": ["Ready Now"]}, ["MO/1"]),
        ({"supplier": ["Vendor A"]}, ["MO/2", "MO/3"]),  # each order that waits for them, whatever else it waits for
        ({"supplier": ["Unassigned"]}, ["MO/3"]),
        ({"supplier": ["Vendor A"], "month": ["2026-12"]}, ["MO/2"]),
        ({"supplier": ["Nobody"]}, []),
    ],
)
def test_a_slicer_leaves_out_the_rows_of_every_card_that_knows_it(c, slicers, left):
    plan_of_four()
    orders, waits, figure = look(c, (own(REFS), "list"), (own(WAITS), "list"), ("ready", "figure"), slicers=slicers)[
        "cards"
    ]
    assert refs(orders) == left and not orders["notBy"] and not waits["notBy"]
    assert set(refs(waits)) <= set(left)
    if who := slicers.get("supplier"):
        assert {row[2] for row in waits["rows"]} <= set(who)  # there each supplier has a line of its own
    assert figure["figure"]["of"] == len(left)
    assert ("trend" in figure["figure"]) == (not any(slicers.values()))  # the plans before were not sliced


def test_a_card_says_by_which_slicers_it_is_not_filtered(c):
    """A figure that a slicer did not touch must not be read as if it had been."""
    plan_of_four()
    late, below = look(
        c,
        ("late", "lying"),
        (by_month(BELOW), "bars"),
        slicers={"supplier": ["Vendor B"], "group": ["BB"], "state": ["x"]},
    )["cards"]
    assert late["notBy"] == ["group", "state"] and late["empty"]
    assert below["notBy"] == ["supplier", "group", "state"] and below["chart"]


def test_what_the_page_draws_itself_hears_which_orders_the_slicers_leave(c):
    plan_of_four()
    said = look(c, ("flow", "flow"), ("todo", "bars"))["cards"]
    assert said == [{"orders": None}, {"notBy": []}]
    flow, todo = look(c, ("answers", "lying"), ("todo", "bars"), slicers={"supplier": ["Vendor A"]})["cards"]
    assert [Order.objects.get(n=n).ref for n in flow["orders"]] == ["MO/2", "MO/3"]
    assert todo == {"notBy": ["supplier"]}


# ------------------------------------------------------------------ months, tables, figures


def test_a_month_without_anything_stands_there_as_none(c):
    plan_of_four()
    chart = one(c, own(Query("readiness", by=("month",), measures=(("count", ""),)), labels="month", values=["count"]),
                "line", months=4)["chart"]  # fmt: skip
    assert chart["labels"] == ["2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01"]
    assert chart["series"][0]["values"] == [2, 1, 1, 0]


def test_a_month_that_the_card_did_not_ask_for_is_not_said_to_be_empty(c):
    """There are orders in December, January and February."""
    plan_of_four()
    months = lambda *where: one(c, by_month(Query("readiness", where, by=("month",), measures=COUNTED)), "bars",  # noqa: E731
                                months=6)["chart"]["labels"]  # fmt: skip
    assert len(months()) == 6
    assert [x[:7] for x in months(("month", "at_least", ("2027-01",)))] == ["2027-01", "2027-02"]
    assert [x[:7] for x in months(("start", "at_least", ("2027-01-01",)))] == ["2027-01", "2027-02"]
    assert [x[:7] for x in months(("month", "is", ("2026-12", "2027-02")))] == ["2026-12", "2027-02"]
    assert [x[:7] for x in months(("month", "is_not", ("2027-01",)))] == ["2026-12", "2027-02"]


def test_the_months_of_the_page_stand_in_place_of_those_of_the_card(c):
    plan_of_four()
    card = own(Query("readiness", show=("ref",), sort="ref", down=False, months=1))
    assert refs(one(c, card, "list", months=3)) == ["MO/1", "MO/2", "MO/3", "MO/4"]
    assert refs(one(c, card, "list", months=1)) == ["MO/1", "MO/2"]
    assert refs(one(c, card, "list", months=1, **{"from": "2027-01"})) == ["MO/3"]


def test_a_table_has_the_columns_that_were_named_and_says_which_of_them_open_something(c):
    plan_of_four()
    got = one(c, own(Query("waits", (("code", "is", ("RM-03",)),), show=("code", "ref", "qty"))), "list")
    assert [(x["id"], x["kind"], x["names"]) for x in got["columns"]] == [
        ("code", "text", "M"),
        ("ref", "text", "O"),
        ("qty", "number", ""),
        ("uom", "text", ""),  # a quantity never stands without its unit (p20)
    ]
    assert got["rows"] == [["RM-03", "MO/3", 5, "KG"]] and got["total"] == 1
    assert got["about"] == "Material is RM-03"


def test_an_order_without_a_start_has_a_place_among_the_months(c):
    use([order("MO/1", None, 5), order("MO/2", day(20), 5)], [stock(50)])
    got = look(c, (own(REFS), "list"), slicers={"month": ["none"]}, over=["month"])
    assert got["choices"]["month"] == ["2026-12", "none"] and refs(got["cards"][0]) == ["MO/1"]


def test_what_nobody_knows_is_not_said_as_0(c):
    use([order("MO/1", None, 5)], [stock(5)])
    got = one(c, own(Query("readiness", show=("ref", "start"))), "list")
    assert got["rows"] == [["MO/1", {"unknown": True}]]


def test_a_figure_is_one_number(c):
    plan_of_four()
    groups = Query("readiness", by=("group",), measures=(("count", ""),))
    assert one(c, own(groups, values=["count"]), "figure") == {
        "refused": "A figure is one number. Show this as a table or a chart."
    }


# ------------------------------------------------------------------ what is refused


GOOD = described("ready")


@pytest.mark.parametrize(
    "bad",
    [
        None, 7, [], {}, {**GOOD, "more": 1}, {**GOOD, "values": "count"}, {**GOOD, "values": ["nothing"]},
        {**GOOD, "labels": 3}, {**GOOD, "split": "group"}, {**GOOD, "query": []}, {**GOOD, "query": {}},
        *({**GOOD, "query": GOOD["query"] | x} for x in (
            {"table": "accounts"}, {"table": ["readiness"]}, {"where": [["password", "is", ["x"]]]},
            {"where": [["state", "is", "Ready Now"]]}, {"where": [["state", "is"]]}, {"where": [["state", "like", ["x"]]]},
            {"where": [["state", "is", ["x"]]] * 13}, {"where": [["state", "is", ["x" * 201]]]},
            {"where": [["state", "is", ["x\x00"]]]}, {"where": [["start", "above", ["soon"]]]},
            {"by": ["group", "state", "start", "ready"]}, {"by": ["soLine"]}, {"measures": [["sum", "ref"]]},
            {"limit": -1}, {"limit": 5001}, {"limit": True}, {"limit": 2.5}, {"months": "12"}, {"down": 1},
            {"sort": "nothing"}, {"start": None}, {"show": [None]}, {"extra": 1},
        )),
    ],
)  # fmt: skip
def test_a_description_that_cannot_be_asked_is_neither_kept_nor_worked_out(c, bad):
    plan_of_four()
    assert not cards.fits(bad)
    if isinstance(bad, dict):  # it may stand on a dashboard of an older Nexus: the cards beside it are answered
        refused, ready = look(c, (bad, "figure"), ("ready", "figure"))["cards"]
        assert "figure" in ready and "figure" not in refused and refused["refused"]
    else:
        look(c, (bad, "figure"), status=400)
    card = {"id": "a", "of": bad, "kind": "figure", "title": "", "span": 12}
    r = post(c, "/api/dashboard", rows=[{"high": 136, "cards": [card]}], slicers=[], version=0)
    assert r.status_code == 400


def test_a_description_is_kept_as_it_was_sent(c):
    card = {"id": "a", "of": GOOD, "kind": "figure", "title": "", "span": 12}
    r = post(c, "/api/dashboard", rows=[{"high": 136, "cards": [card]}], slicers=[], version=0)
    assert r.status_code == 200 and r.json()["rows"][0]["cards"][0]["of"] == GOOD


@pytest.mark.parametrize(
    "bad",
    [
        {"cards": None},
        {"cards": [{"of": "ready", "kind": "cake"}]},
        {"cards": [{"of": "ready", "kind": ["figure"]}]},
        {"cards": [{"of": "ready"}]},
        {"cards": [{"of": "ready", "kind": "figure"}] * (dashboards.CARDS_MOST + 1)},
        {"slicers": {"password": ["x"]}},
        {"slicers": {"group": "BB"}},
        {"slicers": {"group": ["x"] * 201}},
        {"slicers": []},
        {"months": 0},
        {"materials": 0},
        {"months": "all"},
        {"from": 7},
        {"from": "soon"},
        {"over": "group"},
        {"over": ["password"]},
        {"over": [["group"]]},
        {"over": ["group", "group"]},
        {"brief": 1},
        {"near": None},
        {"near": "2027-01"},
        {"near": {"from": "2027-01", "months": 1}},
        {"near": {"from": "2027-01", "months": 1, "by": ["day"]}},
        {"near": {"from": "2027-01", "months": 1, "by": "hour"}},
        {"near": {"from": "2027-01", "months": 1, "by": "month"}},
        {"near": {"from": "2026-12", "months": 1, "by": "month"}},
        {"near": {"from": "2027-01", "months": 0, "by": "day"}},
        {"near": {"from": "2027-13", "months": 1, "by": "day"}},
        {"near": {"from": 202701, "months": 1, "by": "day"}},
        {"near": {"from": "2027-02", "months": 1, "by": "day"}, "months": 2},
        {"near": {"from": "2026-12", "months": 1, "by": "day"}, "from": "2027-01", "months": 2},
    ],
)
def test_a_look_that_makes_no_sense_is_refused(c, bad):
    plan_of_four()
    assert post(c, "/api/dashboard/look", **{"cards": [], "months": 12, **bad}).status_code == 400


COUNTED = (("count", ""),)


def of_words(op, *values, times=1, **more):
    return Query("waits", (("name", op, values),) * times, measures=COUNTED, **more)


def test_a_dashboard_that_asks_for_too_much_is_refused_card_by_card(c, monkeypatch):
    """Whoever writes a description may ask for a hundred conditions of each row, and show it to others."""
    plan_of_four()
    rows = one(c, "waits", "list")["total"]
    long = [own(of_words("contains", *(f"{i} {k}" for k in range(40)), times=12), values=["count"]) for i in range(3)]
    monkeypatch.setattr(cards, "WORK_MOST", rows * 2 * (12 * 40 + 2) + 4 * 3)
    one_, two, three, ready = look(c, *((x, "figure") for x in long), ("ready", "figure"))["cards"]
    assert one_["figure"]["value"] == two["figure"]["value"] == 0
    assert "more than Nexus works out at once" in three["refused"] and ready["figure"]["value"] == 1
    # The same question on several cards is worked out once.
    assert all("figure" in x for x in look(c, *[(long[0], "figure")] * 5)["cards"])


def test_a_word_of_a_row_is_made_ready_once_however_many_it_is_held_against(monkeypatch):
    seen = []
    monkeypatch.setattr("ai.query.typed", lambda text: (seen.append(text), typed(text))[1])
    fits = fits_of(of_words("contains", *map(str, range(40))))
    seen.clear()
    assert not fits({"wait": {"name": "Copper"}}) and seen == ["Copper"]


LINES = own(Query("requirements", (("code", "is", ("RM-02",)),), ("code",), COUNTED), labels="code", values=["count"])


def test_a_long_report_is_read_row_by_row_and_by_one_person_at_a_time(c, monkeypatch):
    plan_of_four()
    got, slim = one(c, LINES, "bars"), one(c, LINES, "bars", slicers={"group": ["TX"]})
    assert got["chart"]["series"][0]["values"] == [2] and slim["empty"]
    monkeypatch.setattr(cards, "LONG_MOST", 1)
    assert one(c, LINES, "bars")["refused"] == "More than 1 requirements fit. Ask this card for fewer."
    monkeypatch.setattr(cards, "LONG_MOST", 10)

    def busy():
        raise Stop(429, "wait", "Another large list is being read just now.")

    monkeypatch.setattr(cards, "one_at_a_time", busy)
    lines, ready = look(c, (LINES, "bars"), ("ready", "figure"))["cards"]
    assert lines["refused"].startswith("Another large list") and lines["again"] and "figure" in ready
    # It is read after the others, so that it keeps other people from theirs as short as can be.
    asked_, card_ = [], cards.Look.card
    monkeypatch.setattr(cards.Look, "card", lambda self, of_, kind: asked_.append(kind) or card_(self, of_, kind))
    look(c, (LINES, "bars"), ("ready", "figure"))
    assert asked_ == ["figure", "bars"]


def test_one_person_has_one_look_at_a_time(c, monkeypatch):
    plan_of_four()
    monkeypatch.setattr(cards, "WAITS_MOST", 0.2)
    before = connection.copy()
    try:
        with before.cursor() as sql:
            sql.execute("select pg_advisory_lock(%s, %s)", [cards.LOOKING, get_user_model().objects.get().pk])
            assert look(c, ("ready", "figure"), status=429)["code"] == "wait"
            sql.execute("select pg_advisory_unlock_all()")
        assert "figure" in one(c, "ready", "figure")
    finally:
        before.close()


# ------------------------------------------------------------------ what a chart may be drawn as


def test_only_what_adds_up_is_said_to_be_a_whole_or_parts_of_one(c):
    plan_of_four()
    of = lambda *measures, **more: Query("readiness", measures=measures, **more)  # noqa: E731
    count, different = ("count", ""), ("different", "group")
    says = lambda query, **more: {  # noqa: E731
        k: v for k, v in one(c, own(query, **more), "bars")["chart"].items() if k in ("parts", "whole", "cut")
    }
    by_group = {"labels": "group", "values": ["count"]}
    assert says(of(count, by=("group",)), **by_group) == {"whole": True}
    assert says(of(count, by=("group",), sort="count", limit=1), **by_group) == {"cut": 2}
    assert says(of(count, by=("group", "state")), **by_group, split="state") == {"parts": True}
    assert says(of(different, by=("state",)), labels="state", values=["different_group"]) == {}
    two = {"labels": "state", "values": ["count", "different_group"]}
    assert says(of(count, different, by=("state",)), **two) == {}


def test_months_that_a_limit_left_out_are_not_said_to_be_empty(c):
    plan_of_four()
    count = Query("readiness", by=("month",), measures=COUNTED, sort="count", limit=1)
    got = one(c, by_month(count), "bars")["chart"]
    assert (got["series"][0]["values"], got["cut"]) == ([2], 3)
    # Nor has a month without such an order an average of 0.
    average = Query("readiness", by=("month", "state"), measures=(("average", "held"),))
    got = one(c, own(average, labels="month", values=["average_held"], split="state"), "bars")["chart"]
    assert len(got["labels"]) == 3 and "parts" not in got
    assert any(None in x["values"] for x in got["series"])


def test_a_total_of_nothing_is_empty_and_no_fault(c):
    plan_of_four()
    none = Query("buy", (("code", "is", ("RM-99",)),), measures=(("sum", "qty"),))
    assert one(c, own(none, values=["sum_qty"]), "figure")["empty"] is True


def test_a_small_picture_of_a_list_is_sent_its_first_rows_alone(c, monkeypatch):
    plan_of_four()
    monkeypatch.setattr(cards, "BRIEF", 2)
    whole, brief = one(c, "waits", "list"), one(c, "waits", "list", brief=True)
    assert len(whole["rows"]) == whole["total"] == brief["total"] > cards.BRIEF
    assert brief["rows"] == whole["rows"][: cards.BRIEF]


def test_a_card_draws_every_product_group_of_a_plant_with_many(c):
    groups = {f"G{i:02}" for i in range(40)}
    use(
        [order(f"MO/{g}", day(20), 5, product=f"[FG-{g}] Assembly") for g in groups],
        [stock(5)],
        [],
        references=[ref(f"FG-{g}", group=g) for g in groups],
    )
    assert {*one(c, "groups", "bars")["chart"]["labels"]} == groups


def test_a_full_dashboard_reads_the_plan_once(c):
    """Every card of a page stands on the same rows: more of them ask the database for no more."""
    plan_of_four()
    few, many = [("starts", "stacked")], [("starts", "stacked")] * dashboards.CARDS_MOST
    look(c, *few)
    with CaptureQueriesContext(connection) as one_:
        look(c, *few)
    with CaptureQueriesContext(connection) as all_:
        look(c, *many)
    assert len(all_) == len(one_)


def test_a_slicer_of_months_leaves_no_zero_for_the_others(c):
    """December has orders, so a 0 there beside the chosen January would be a wrong figure."""
    plan_of_four()
    [every] = look(c, ("starts", "bars"))["cards"]
    assert len(every["chart"]["labels"]) > 6
    [one] = look(c, ("starts", "bars"), slicers={"month": ["2027-01"]})["cards"]
    assert one["chart"]["labels"] == ["2027-01-01"]
    # Another slicer says nothing of the months, so each stands there.
    [group] = look(c, ("starts", "bars"), slicers={"group": ["BB"]})["cards"]
    assert group["chart"]["labels"] == every["chart"]["labels"]
