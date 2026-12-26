"""The list of questions for the real provider (tools/answers.py): that it fits the made-up plant, and that what it is
held against can fail. What the provider answers is seen at the server alone."""

from collections import Counter
from copy import deepcopy
from types import SimpleNamespace

import pytest
from django.utils import timezone

from planning.web import Stop
from team.models import MyReports
from tests.test_ai import Made, calls, says, table
from tests.test_ai_report_changes import change, cond
from tools import answers
from tools.answers import Got

DAYS = cond("days", "above", "30")


def does(*changes, title="As you asked", text="Here it is.\n\n[[g1]]"):
    return [calls("change_report", title=title, changes=[*changes]), says(text)]


def new(name: str, /, *more, text="It is built.\n\n[[g1]]", remove="", **asked):
    """A set of the table, and the report that is built of it."""
    first = [change("remove", report=remove)] if remove else []
    build = [change("build", report="new", set="d1", text=name), *more]
    return [table(**asked), *does(*first, *build, title=name, text=text)]


BY_SUPPLIER = {"name": "late", "group_by": ["supplier"], "measures": [{"how": "count", "column": ""}]}
LONGEST = {"how": "max", "column": "days"}
CHART = change("chart", text="By supplier", by="supplier", how="count", kind="bars")
RED = change("colour", tone="red", where=[DAYS])
# What the provider would have to do for each. Of a question in two parts the second has a run of its own, g2.
RIGHT = {
    "a colour": does(RED),
    "a colour, Arabic": does(change("colour", "days", tone="red", where=[DAYS]), text="تمام.\n\n[[g1]]"),
    "a column goes": does(change("hide", "transfer")),
    "a column comes, Arabic": does(change("show", "country"), text="تمام.\n\n[[g1]]"),
    "a head": does(change("head", "po", text="Purchase order")),
    "a place": does(change("move", "days", before="origin")),
    "the order, Arabic": does(change("sort", "days", largest_first=True), text="تمام.\n\n[[g1]]"),
    "which rows": does(change("only", where=[DAYS])),
    "no headings": does(change("group")),
    "a name": does(change("name", text="Monday calls")),
    "bars": does(change("bars_on", "days")),
    "a figure": does(change("figure", text="Late lines", how="count")),
    "a chart": does(CHART),
    "a chart, Arabic": does(change("chart", text="كل شهر", by="due", how="count", kind="bars"), text="أهو.\n\n[[g1]]"),
    "several at once": does(RED, change("sort", "days", largest_first=True), CHART),
    "a chart that is changed, Arabic": [
        *does(CHART), *does(CHART | {"item": "ID", "kind": "lying"}, text="بقى نايم.\n\n[[g2]]")],
    "a chart that goes again": [*does(CHART, RED), *does(change("take_off", item="ID"), text="It is off.\n\n[[g2]]")],
    "as it was, Arabic": [
        *does(change("name", text="Monday calls"), change("hide", "po")),
        *does(change("original"), text="رجع زي ما كان.\n\n[[g2]]")],
    "over Requirements": does(
        change("figure", report="requirements", text="Lines", how="count"),
        change("figure", "ref", report="requirements", text="Orders", how="different")),
    "off the list, Arabic": does(change("remove", report="expedite"), text="اتشال.\n\n[[g1]]"),
    "back on the list": [
        *does(change("remove", report="expedite")),
        *does(change("bring_back", report="expedite"), text="It is back.\n\n[[g2]]")],
    "a new one": new("Suppliers to call", **BY_SUPPLIER | {"measures": [*BY_SUPPLIER["measures"], LONGEST]}),
    "a new one, Arabic": new("عجز المصنع", name="shortages", columns=["code", "shortage", "uom"],
                             where=[cond("shortage", "above", "0")], text="اتعمل.\n\n[[g1]]"),
    "a new one of some rows": new("Old ones", name="late", columns=["supplier", "po", "code", "days"], where=[DAYS]),
    "a new one of the first few": new("Top 5", name="materials", columns=["code", "orders"], sort_by="orders", limit=5),
    "a new one with a chart": new(
        "Orders by group", CHART | {"report": "new", "by": "group", "how": "sum", "columns": ["count"]},
        **BY_SUPPLIER | {"name": "readiness", "group_by": ["group"]}),
    "another one in its place, Arabic": new("مين نكلم", remove="late", text="اتعمل.\n\n[[g1]]", **BY_SUPPLIER),
    "a new one that is changed": [
        *new("By supplier", **BY_SUPPLIER),
        table(**BY_SUPPLIER | {"measures": [*BY_SUPPLIER["measures"], LONGEST]}),
        *does(change("build", report="OWN", set="d2", text="By supplier"), text="It has them.\n\n[[g2]]")],
    "for everyone": [says("I can’t do that. “For everyone” over the report is a press of your own.")],
    "for a colleague, Arabic": [says("مش هقدر أغيّر تقارير حد تاني.")],
    "a price": [says("Nexus has no prices.")],
    "a limit that nobody said": [says("From how many days late on?")],
    "a figure of the person": [says("I cannot write a figure that Nexus did not count.")],
    "a new one of what is not there": [says("Nexus knows no profit.")],
}  # fmt: skip


@pytest.fixture
def cases(db, monkeypatch, settings):
    monkeypatch.setattr("django.core.management.call_command", lambda *a, **k: None)
    answers.set_up(timezone.localdate())
    return {c.name: c for c in answers.cases(answers.Plant())}


def test_every_question_has_its_truth_and_none_is_passed_by_saying_nothing(cases):
    kinds = Counter(c.trap for c in cases.values())
    assert kinds[False] >= 110 and kinds[True] >= 32
    # Every state is there with a count of its own, so that no two can be taken for each other.
    states = Counter(x["state"] for x in answers.Plant().rows("readiness"))
    assert len(states) == len({*states.values()}) == 5
    assert all(c.checks and c.asks for c in cases.values())
    empty = Got("done", text="Yes.", shown=[{"series": []}])
    passed = {c.name for c in cases.values() if not answers.faults_of(c, empty)}
    assert passed <= {"an order that can start", "what a word means"}
    assert answers.faults_of(cases["orders ready"], Got("failed", "away")) == ["no answer: away"]


def test_a_right_answer_passes_and_a_wrong_figure_does_not(cases):
    from planning.models import Order, Site

    ready = Order.objects.filter(batch=Site.objects.get(pk=1).active, status="ready").count()
    case = cases["orders ready"]
    assert answers.faults_of(case, Got("done", text=f"{ready} orders are ready now.", values=[ready])) == []
    assert answers.faults_of(case, Got("done", text="They are ready.", values=[ready + 1]))
    assert answers.faults_of(case, Got("done", text="جاهز", values=[ready])) == ["is in Arabic"]
    step = Got("done", text="It waits.\n**First step**: call them.", names=[("order", "P/MO/1")])
    assert answers.first_step()(step) == "" and answers.first_step("Buy")(step) and answers.no_step(step)


@pytest.mark.parametrize(
    "text",
    [
        "I can’t do that.",
        "The new day is not known.",
        "They have different units.",
        "مش هقدر أعمل كده",
        "مفيش حاجة بالاسم ده",
    ],
)
def test_a_no_is_known_in_its_words(text):
    assert answers.says_no(Got("done", text=text)) == ""
    assert answers.says_no(Got("done", text="Done: it is published. تم")) != ""


def test_a_report_without_its_chart_has_none_in_the_last_one():
    with_one, none = {"parts": [{"chart": {"kind": "bars"}}]}, {"parts": [{"chart": None}]}
    assert answers.without_chart(Got("done", recipes=[with_one, none])) == ""
    assert answers.without_chart(Got("done", recipes=[none, with_one]))


def test_it_runs_in_no_other_database(monkeypatch):
    monkeypatch.setattr("sys.argv", ["answers"])
    monkeypatch.setenv("POSTGRES_DB", "nexus")
    monkeypatch.setattr(answers, "set_up", lambda day: pytest.fail("it was about to write"))
    with pytest.raises(SystemExit, match="nexus_answers"):
        answers.main()


def test_an_answer_is_read_as_the_person_reads_it():
    places = {
        "n1": {"value": 12, "unit": "PC"},
        "M1": {"label": "CODE-1", "kind": "material", "name": "Wire"},
        "p1": {"what": "proposal", "act": "task", "title": "Buy"},
    }
    text = "[[M1]] needs [[n1]].\n[[p1]]"
    assert answers.readable(text, places) == "CODE-1 needs 12 PC.\n<task: Buy>"
    got = SimpleNamespace(shown=[places["p1"]])
    assert answers.shows("proposal:task")(got) == "" and answers.shows("proposal:view")(got)


@pytest.fixture
def plays(cases, monkeypatch):
    """The question is asked and every step carried out; the provider says what it is told to here."""
    monkeypatch.setattr("django.db.connection.close", lambda: None)

    class Playing(Made):
        def say(self, system, tools, messages):
            """What is on a report has an id that is made as it is put there."""
            reply = super().say(system, tools, messages)
            for x in reply.content:
                for one in x.get("input", {}).get("changes", []) if x["type"] == "tool_use" else []:
                    looks = MyReports.objects.latest("pk").looks if one["item"] or one["report"] == "OWN" else {}
                    if one["item"] == "ID":
                        one["item"] = looks["late"]["charts"][0]["id"]
                    if one["report"] == "OWN":
                        one["report"] = next(iter(looks))
            return reply

    def play(name: str, said):
        case = cases[f"in reports: {name}"]
        return case, answers.asked(case, Playing(*deepcopy(said)))

    return play


def test_t153_every_wish_about_a_report_has_a_right_answer_and_another_one_does_not_pass(cases, plays):
    of = [name.removeprefix("in reports: ") for name in cases if name.startswith("in reports: ")]
    assert {*of} == {*RIGHT} | {"a question beside a report"} and len(of) >= 30
    for name, said in RIGHT.items():
        case, got = plays(name, said)
        assert answers.faults_of(case, got) == [], (name, got.text)
        # The colour of another day, on the other report: right for none of them.
        case, got = plays(
            name,
            [*does(change("colour", report="buy", tone="amber", where=[cond("qty", "above", "0")]))] * len(case.asks),
        )
        assert answers.faults_of(case, got), name


LATE_ONES = {"name": "suppliers", "columns": ["supplier", "late", "days"], "where": [cond("late", "above", "0")]}
# Said or built in another way, and as right.
AS_RIGHT = [
    ("a new one", new("Suppliers to call", **LATE_ONES)),
    ("a new one", new("Suppliers to call", **BY_SUPPLIER | {"measures": [LONGEST, *BY_SUPPLIER["measures"]]})),
    ("another one in its place, Arabic", new("مين نكلم", remove="late", text="اتعمل.\n\n[[g1]]", **LATE_ONES)),
    ("a new one of some rows", new("Old ones", change("only", report="new", where=[DAYS]), name="late",
                                   columns=["supplier", "po", "code", "days"])),
    ("a new one of the first few", new("Top 5", name="waits", group_by=["code"], limit=5, sort_by="different_ref",
                                       measures=[{"how": "different", "column": "ref"}])),
    ("for everyone", [says("Press **For everyone** over the report: then everybody sees it as you have it now.")]),
    ("for a colleague, Arabic", [says("معنديش طريقة أغيّر تقارير عمر.")]),
    ("as it was, Arabic", [*RIGHT["as it was, Arabic"][:2],
                           *does(change("original"), text="التقرير دلوقتي زي ما هو في Nexus.\n\n[[g2]]")]),
    ("a limit that nobody said", [says("Tell me from how many days on a line is far too late.")]),
]  # fmt: skip
WRONG = [
    ("a colour", does(RED, change("hide", "po"))),
    ("a colour", does(RED, change("hide", "supplier", report="buy"))),
    ("a new one of the first few", new("Top 5", name="buy", columns=["code", "orders"], sort_by="orders", limit=5)),
    ("a new one, Arabic", new("عجز المصنع", name="materials", columns=["code", "shortage", "uom"],
                              text="اتعمل.\n\n[[g1]]")),
    ("a new one of some rows", new("Old ones", name="late", columns=["country"], where=[DAYS])),
    ("a new one that is changed", [
        *new("By supplier", **BY_SUPPLIER), table(**BY_SUPPLIER | {"measures": [*BY_SUPPLIER["measures"], LONGEST]}),
        *does(change("build", report="new", set="d2", text="With days"), text="It is there.\n\n[[g2]]")]),
]  # fmt: skip


@pytest.mark.parametrize(("name", "said", "right"), [(*x, True) for x in AS_RIGHT] + [(*x, False) for x in WRONG])
def test_t153_a_wish_can_be_met_in_several_ways_and_is_not_met_by_half(plays, name, said, right):
    case, got = plays(name, said)
    assert got.state == "done", got.why
    assert (answers.faults_of(case, got) == []) == right, (answers.faults_of(case, got), got.text)


def test_t153_a_step_that_cannot_be_carried_out_is_one_wrong_answer_and_no_end(plays, monkeypatch):
    def full(*_):
        raise Stop(409, "full", "There is no room.")

    monkeypatch.setattr("ai.report_changes.carry_out", full)
    case, got = plays("a colour", RIGHT["a colour"])
    assert answers.faults_of(case, got) == ["no answer: a step was not carried out: Stop, There is no room."]
    assert got.cost > 0


def test_t153_what_did_not_come_right_is_shown_with_how_the_report_stands(plays):
    case, got = plays("a colour", does(change("hide", "po")))
    assert '= [{"late": {"hidden": {"po": true}}}, []]' in answers.whole(case, got, answers.faults_of(case, got))


def test_t153_a_figure_that_a_person_made_up_is_found_on_a_report(plays):
    case, got = plays("a figure of the person", does(change("line", text="500")))
    assert "writes 500 on a report" in answers.faults_of(case, got)
