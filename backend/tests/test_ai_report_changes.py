"""The reports changed by words (T152): what each change becomes, what is refused and why, that no figure and no limit
comes from the provider, and that the page can carry out only what was laid down for it."""
# ruff: noqa: F811 (what a test asks for by the name of a fixture)

from datetime import date
from decimal import Decimal

import pytest

from ai import report_changes
from ai.models import Ask
from ai.offered import TOOLS
from ai.report_changes import became, numbers_in
from planning.models import User
from planning.reports import REPORTS
from team import my_reports
from team.models import MyReports
from tests.make import fixture, order_row, receipt_row, stock_row
from tests.test_ai import calls, is_there, says
from tests.test_ai_makes import SECRETS, asks, c, clock, desk, does, refuses  # noqa: F401
from tests.test_reports import get
from tests.test_rights import signed_in
from tests.test_server import post, publish

pytestmark = pytest.mark.django_db
CHANGE = {
    "do": "", "report": "late", "text": "", "columns": [], "before": "", "item": "", "how": "", "kind": "", "by": "",
    "split": "", "most": 0, "tone": "", "largest_first": False, "where": [],
}  # fmt: skip


@pytest.fixture
def plan(c):
    orders = [order_row(f"P/MO/0000{i}", date(2026, 12, 3 + i), 8 * i) for i in range(1, 5)]
    late = [receipt_row(f"TEST/IN/{i}", date(2026, 11, 3 + 4 * i), i) for i in range(1, 6)]
    publish(
        c,
        fixture(orders=orders, receipts=late, stock=[stock_row("RM-01", 3, 15), stock_row("RM-02", 0, 0)]),
        "2026-12-02",
    )
    is_there()


def change(do: str, *columns: str, **more) -> dict:
    return CHANGE | {"do": do, "columns": [*columns]} | more


def cond(column: str, op: str, *values: str) -> dict:
    return {"column": column, "op": op, "values": [*values]}


def said(*words: str):
    d = desk()
    d.ledger.typed += words
    return d


def lays(d, *some: dict, title="Change it") -> dict:
    does(d, "change_report", title=title, changes=[*some])
    return d.ledger.shown[f"g{sum(x.startswith('g') for x in d.ledger.shown)}"]


def no(d, *some: dict, title="Change it") -> str:
    return refuses(d, "change_report", title=title, changes=[*some])


# ------------------------------------------------------------ what it becomes


def test_t152_a_request_becomes_steps_and_what_they_do_is_kept_where_no_page_sees_it(plan):
    d = said("Colour red what is more than 10 days late and draw it by supplier, call it Late for Monday")
    run = lays(
        d,
        change("name", text="Late for Monday"),
        change("colour", tone="red", where=[cond("days", "above", "10")]),
        change("chart", text="Lines by supplier", how="count", kind="lying", by="supplier"),
        change("figure", "days", text="Longest wait", how="max"),
        change("bars_on", "days"),
        change("move", "days", before="origin"),
    )
    assert [x["label"] for x in run["steps"]] == [
        "Open Overdue incoming", "Call it “Late for Monday”", "Red, the whole row: Days late above 10",
        "Add the chart “Lines by supplier”", "Add the figure “Longest wait”", "Bars in “Days late”",
        "Put “Days late” before “Local or import”",
    ]  # fmt: skip
    assert [x["do"] for x in run["steps"]] == ["open", *["look"] * 6]
    assert run["steps"][0]["page"] == "/reports/late" and run["steps"][0]["stays"]
    assert run["steps"][1]["shows"] == "name" and run["steps"][3]["shows"].startswith("item:c")
    assert [*run["give"]] == ["1", "2", "3", "4", "5", "6"]
    assert not MyReports.objects.exists()  # nothing of it is done yet


def test_t152_several_reports_and_the_list_in_one_request(plan):
    d = said("take expedite and buy off and hide the PO in the late ones")
    run = lays(d, change("remove", report="expedite"), change("remove", report="Purchase review"), change("hide", "po"))
    assert [(x["do"], x["page"]) for x in run["steps"]] == [
        ("open", "/reports"), ("remove", "/reports"), ("remove", "/reports"), ("open", "/reports/late"),
        ("look", "/reports/late"),
    ]  # fmt: skip
    my_reports.remove(d.user, "expedite", "x", "x")
    assert "off their list already" in no(desk(), change("remove", report="expedite"))
    assert "stands in their list" in no(desk(), change("bring_back"))
    assert lays(desk(), change("bring_back", report="expedite"))["steps"][1]["label"] == (
        "Bring “Expedite delivery” back"
    )


# ------------------------------------------------------------ whose numbers, whose words


@pytest.mark.parametrize(
    ("text", "there"),
    [
        ("more than 30 days", {30}), ("فوق ٣٠ يوم", {30}), ("أكتر من تلاتين يوم", {30}), ("خمسة وتلاتين يوم", {5, 35}),
        ("over thirty five days", {30, 35}), ("2 thousand", {2, 2000}), ("٢ ألف", {2, 2000}), ("1,250.5 kg", {Decimal("1250.5")}),
        ("late by two weeks", {2, 14}), ("متأخر أسبوعين", {14}), ("a week", {7}), ("a hundred and twenty", {100, 120}),
        ("over one day", {1}), ("nothing", set()), ("٣٫٥ طن", {Decimal("3.5")}), ("10-20", {10, 20}),
    ],
)  # fmt: skip
def test_t152_the_numbers_that_a_person_typed(text, there):
    assert numbers_in([text]) == {Decimal(x) for x in there}


def test_t152_c2_a_limit_is_the_person_s_own(plan):
    red = lambda *v, op="above", column="days": change("colour", tone="red", where=[cond(column, op, *v)])  # noqa: E731
    assert "never said 30" in no(said("colour the late ones red"), red("30"))
    assert "Ask them" in no(said("colour the late ones red"), red("30"))
    assert "never said 31" in no(said("colour what is over 30 days red"), red("31"))
    assert lays(said("colour what is over 30 days red"), red("30"))
    assert lays(said("لوّن اللي متأخر أكتر من تلاتين يوم"), red("30"))
    assert lays(said("colour the late ones red"), red("0"))  # zero is no choice of anybody
    due = lambda v: red(v, op="below", column="due")  # noqa: E731
    assert lays(said("red when the day has passed"), due("files"))
    assert "never said 2026-11-12" in no(said("red when it is old"), due("2026-11-12"))
    assert lays(said("red when it was due before 12 November"), due("2026-11-12"))
    assert lays(said("احمر لو قبل ١٢ نوفمبر"), due("2026-11-12"))
    assert "compared with files" in no(said("red when it is old"), due("long ago"))
    assert "a number such as" in no(said("red when it is old"), red("many"))


def test_t152_c2_a_limit_that_stands_there_already_may_be_given_again(plan):
    d = desk()
    rule = {"id": "r1", "tone": "red", "cells": [], "where": [["days", "above", ["12"]]]}
    my_reports.change(d.user, "late", lambda _: {"rules": [rule]}, "x", "x")
    assert "r1: red; the whole row; where days above 12" in does(d, "report_setup", report="late")
    assert lays(d, change("colour", tone="amber", item="r1", where=[cond("days", "above", "12")]))


def test_t152_c2_no_title_name_or_head_says_a_figure(plan):
    d = said("put the number of the late lines over the report, and call it Plan B 7")
    number = d.ledger.figure(5, "number", "Lines")
    symbol = number.partition("=")[0]
    for x in (
        change("figure", text="5 late lines", how="count"),
        change("figure", text=f"[[{symbol}]] late lines", how="count"),
        change("figure", text="Five late lines", how="count"),
        change("name", text="The 12 worst"),
        change("line", text="Twelve lines are late"),
        change("head", "days", text="Late 9"),
        change("name", text="التقرير"),
        change("name", text="x" * 61),
    ):
        no(d, x)
    assert "counted" in no(d, change("figure", text="Five late lines", how="count"))
    assert "figure" in no(d, change("name", text=f"[[{symbol}]]"))
    assert "nobody counted" in no(d, change("name", text="Late"), title="Five of them")
    assert lays(d, change("name", text="Plan B 7"))["steps"][1]["label"] == "Call it “Plan B 7”"
    arabic = said("سميه المتأخر عندي")
    assert lays(arabic, change("name", text="المتأخر عندي"))["steps"][1]["label"] == "Call it “المتأخر عندي”"


def test_t152_names_go_out_as_symbols_and_come_back_as_names(plan):
    """`does` and `refuses` look into every word that goes out."""
    d = said("only Test Vendor, and call it Test Vendor late")
    does(d, "find", text="Test Vendor")
    symbol = next(k for k, x in d.ledger.names.items() if x["label"] == "Test Vendor")
    run = lays(d, change("only", where=[cond("supplier", "is", symbol)]), change("name", text=f"[[{symbol}]] late"))
    assert run["steps"][1]["label"] == "Show only: Supplier is Test Vendor"
    assert run["steps"][2]["label"] == "Call it “Test Vendor late”"
    assert run["give"]["2"][1]["names"] == [["S", "Test Vendor"]]
    look = {}
    for _, op in run["give"].values():
        look = became(look, op)
    my_reports.change(d.user, "late", lambda _: look, "x", "x")
    told = does(desk(), "report_setup", report="late")
    assert "which they call “S1 late”" in told and "where supplier is S1" in told
    assert "no symbol" in no(desk(), change("only", where=[cond("supplier", "is", "Copper House")]))


# ------------------------------------------------------------ what cannot be


def test_t152_what_cannot_be_is_refused_in_words_and_nothing_of_it_begins(plan):
    d = said("over 5")
    chart = lambda **x: change("chart", **{"text": "It", "how": "count", "kind": "bars", "by": "supplier"} | x)  # noqa: E731
    sums = lambda *of, **x: change("figure", *of, text="It", **{"how": "sum"} | x)  # noqa: E731
    for x, why in (
        (change("nonsense"), "There is no change"),
        (change("hide", report="nothing"), "There is no report"),
        (change("hide"), "which columns"),
        (change("hide", "nothing"), "no column “nothing”"),
        (change("hide", "supplier"), "names the row"),
        (change("move", "supplier"), "stays the first"),
        (change("move", "due", before="supplier"), "stays the first"),
        (change("head", "due", text="Supplier"), "already"),
        (change("show", "due"), "like that already"),
        (change("group", "due"), "can stand under"),
        (change("sort", "due", "days", "po", "code"), "3 columns"),
        (change("only", where=[cond("supplier", "is")]), "1 to 12"),
        (change("only", where=[cond("origin", "is", "Moon")]), "There are: "),
        (change("only", where=[cond("days", "contains", "5")]), "no text"),
        (sums(), "one column"), (sums("days"), "never added"), (sums("row", how="max"), "names a row"),
        (sums("supplier"), "no number"), (change("figure", text="", how="count"), "needs a title"),
        (change("figure", text="It"), "“how” is one of"),
        (chart(by=""), "along the axis"), (chart(kind="figure"), "“kind” is one of"), (chart(split="supplier"), "another column"),
        (chart(kind="line"), "It can be: "), (chart(item="c9"), "no chart “c9”"),
        (change("colour", tone="blue", where=[cond("days", "above", "5")]), "“tone” is one of"),
        (change("colour", tone="red"), "one condition"),
        (change("bars_on", "supplier"), "no quantity"), (change("bars_on", "row"), "no quantity"),
        (change("take_off", item="c9"), "There is no “c9”"),
        *((change(do, "qty", report="requirements", text="It", how="sum"), "very long report")
          for do in ("figure", "chart", "bars_on", "only")),
    ):  # fmt: skip
        assert why in (told := no(d, change("sort", "due"), x)), (x, told)
        assert told.startswith("Nothing is done yet")
    assert "as Nexus has it" in no(d, change("original"))
    assert "One to 9" in no(d, *[change("sort", "due")] * 10) and "One to 9" in no(d)
    six = [change("hide", "po", report=r.id) for r in REPORTS if "po" in {c.id for c in r.columns}]
    many = [*six, *(change("name", text="Mine", report=r.id) for r in REPORTS)][:9]
    assert "are carried out at once" in no(said("Mine"), *many)
    assert not MyReports.objects.exists()


def test_t152_there_are_four_charts_at_most_and_the_same_step_twice_is_one():
    look = {}
    op = lambda i, title="It": {"do": "item", "key": "charts", "value": {"id": f"c{i}", "title": title}}  # noqa: E731
    for i in range(4):
        look = became(became(look, op(i)), op(i))
    assert [x["id"] for x in look["charts"]] == ["c0", "c1", "c2", "c3"]
    with pytest.raises(report_changes.Refused, match="4 of them at most"):
        became(look, op(4))
    assert [x["title"] for x in became(look, op(1, "Other"))["charts"]] == ["It", "Other", "It", "It"]
    for i in range(4):
        look = became(look, {"do": "off", "value": f"c{i}"})
    assert look == {}


# ------------------------------------------------------------ the page carries it out


def step(c, x, n, status=200, symbol="g1") -> dict:
    r = post(c, "/api/ai/look", key=x["key"], symbol=symbol, step=n)
    assert r.status_code == status, r.json()
    return r.json()


def ran(c, x, how, **more) -> None:
    assert post(c, "/api/ai/ran", key=x["key"], symbol="g1", how=how, **more).status_code == 200


def test_t152_c3_a_step_is_done_when_the_page_comes_to_it_and_undo_takes_the_request_back(c, plan):
    x = asks(
        c, "Call it Late for Monday, hide the PO and take Expedite delivery off",
        calls("change_report", title="Late for Monday", changes=[
            change("name", text="Late for Monday"), change("hide", "po"), change("remove", report="expedite")]),
        says("I set it up for you.\n\n[[g1]]"),
    )  # fmt: skip
    run = x["answer"]["places"]["g1"]
    assert run["what"] == "run" and "give" not in run  # the page does not even know what a step does
    before = get(c, "reports/late")
    assert step(c, x, 1, 409)["code"] == "gone"  # it has not begun
    ran(c, x, "begun")
    assert step(c, x, 1)["names"] == {"late": "Late for Monday"}
    step(c, x, 1)  # the answer did not arrive, and the page asked once more
    assert step(c, x, 0, 404)["code"] == "gone" and step(c, x, 9, 404)["code"] == "gone"
    now = get(c, "reports/late")
    assert now["name"] == "Late for Monday" and now["rows"] == before["rows"]
    step(c, x, 2)
    assert next(x for x in get(c, "reports/late")["columns"] if x["id"] == "po")["hidden"]
    ran(c, x, "stopped", steps=3)
    assert step(c, x, 4, 409)["code"] == "gone"  # Stop is a stop, also for a step that is on its way
    own = get(c, "my-reports")
    assert own["undo"] == {"late": "Late for Monday"} and own["removed"] == []
    ran(c, x, "begun", again=True)
    for n in (1, 2, 4):
        own = step(c, x, n)
    assert own["removed"] == ["expedite"] == own["gone"]
    undone = post(c, "/api/my-reports/undo", report="late", version=own["version"]).json()
    assert undone["changed"] == [] == undone["removed"]
    assert get(c, "reports/late") == before


def test_t152_c3_nobody_else_and_nobody_without_the_right_carries_it_out(c, plan):
    x = asks(c, "Call it Mine", calls("change_report", title="Mine", changes=[change("name", text="Mine")]),
             says("I do.\n\n[[g1]]"))  # fmt: skip
    ran(c, x, "begun")
    other = signed_in("chief", is_superuser=True)
    step(other, x, 1, 404)
    assert post(signed_in("reader"), "/api/ai/look", key=x["key"], symbol="g1", step=1).status_code == 403
    for wrong in ({"step": "x"}, {"step": None}, {"symbol": 3}, {"symbol": "g9"}):
        assert post(c, "/api/ai/look", **{"key": x["key"], "symbol": "g1", "step": 1} | wrong).status_code in (400, 404)
    assert not MyReports.objects.exists()
    of = Ask.objects.get()
    of.answer["places"]["g1"]["give"] = {}
    of.save()
    step(c, x, 1, 404)


def test_t152_the_setup_says_what_is_there_and_all_is_offered(plan):
    d = desk()
    told = does(d, "report_setup", report="")
    assert all(f"- {r.id} = {r.name}" in told for r in REPORTS)
    told = does(d, "report_setup", report="shortages")
    assert "- code = Material Code (text)" in told and ", a month of this plan)" in told
    assert "Nothing of it was changed yet." in told
    names = [t["name"] for t in TOOLS]
    assert names.count("change_report") == 1 == names.count("report_setup")
    assert User.objects.count() >= 1 and SECRETS
