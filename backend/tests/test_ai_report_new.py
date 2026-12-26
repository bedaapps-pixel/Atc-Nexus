"""The reports that somebody had Ask AI build (T153), and what a Super Admin shows to everyone: every row held against
the rows of its table counted another way, also in Excel; the way back, that loses nothing; and who sees what."""
# ruff: noqa: F811 (what a test asks for by the name of a fixture)

import io
import json
import re
from collections import defaultdict
from datetime import date

import openpyxl
import pytest

from ai import report_look, report_new
from ai.query import Query
from ai.report_changes import became
from ai.tables import TABLES
from planning.models import Event, KeptView, Site, User
from planning.reports import REPORTS
from planning.web import Stop
from team import my_reports
from team.models import MyReports, SharedReports
from tests.make import day, line, order, receipt, stock
from tests.test_ai import calls, says
from tests.test_ai_makes import NOTHING, asks, c, clock, desk, does, refuses, rows  # noqa: F401
from tests.test_ai_report_changes import change, cond, lays, no, plan, ran, said, step  # noqa: F401
from tests.test_buying import use
from tests.test_left_out import exclude
from tests.test_report_look import many_late, page
from tests.test_reports import get
from tests.test_reports_all import period
from tests.test_rights import signed_in
from tests.test_server import post

pytestmark = pytest.mark.django_db
ID = "own-0a1b2c3d"


def planner() -> User:
    return User.objects.get(username="planner")


def base(table="late", **more) -> dict:
    return report_new.base_of(Query(table, **more))


def built(of: dict, name="Mine", id=ID, user=None, step="one", **look) -> str:
    """As the steps of an answer leave it."""
    my_reports.build(user or planner(), id, lambda _: {"base": of, "name": name} | look, step, "Build it")
    return id


BY_SUPPLIER = {"by": ("supplier",), "measures": (("count", ""), ("sum", "open"), ("max", "days"))}


# ------------------------------------------------------------ every row over many made-up plans


def test_t153_c1_a_built_report_has_the_figures_of_its_table_counted_another_way(c):
    built(base(**BY_SUPPLIER))
    built(base(where=(("days", "above", ("30",)),), show=("supplier", "code", "days", "open"), sort="days"), id="own-00000002",
          step="two")  # fmt: skip
    for seed in range(40):
        many_late(seed)
        asked = period(seed)
        _, late = page(c, "late", **asked)
        r, got = page(c, ID, **asked)
        there = defaultdict(list)
        for x in late:
            there[x["supplier"], x["uom"]].append(x)
        assert {(x["supplier"], x["uom"]) for x in got} == {*there} and len(got) == len(there)
        for x in got:
            some = there[x["supplier"], x["uom"]]
            assert x["count"] == len(some)
            assert x["sum_open"] == pytest.approx(sum(y["open"] for y in some))
            days = [y["days"] for y in some if isinstance(y["days"], (int, float))]
            assert x["max_days"] == (max(days) if days else x["max_days"])
        assert len({x["_"]["key"] for x in got}) == len(got)
        _, few = page(c, "own-00000002", **asked)
        old = [x for x in late if isinstance(x["days"], (int, float)) and x["days"] > 30]
        assert sorted((x["supplier"], x["code"], x["days"], x["open"]) for x in few) == sorted(
            (x["supplier"], x["code"], x["days"], x["open"]) for x in old
        )
        assert [x["days"] for x in few] == sorted((x["days"] for x in old), reverse=True)
        n = get(c, "my-reports", revision=r["revision"], built=1, **asked)["rows"]
        assert n == {ID: len(got), "own-00000002": len(few)}
    # The page of one report does not wait until all the others are counted.
    assert get(c, "my-reports", revision=r["revision"], **asked)["rows"] == {}


def test_t153_c1_what_stands_over_it_adds_up_the_groups_and_can_count_another_table(c):
    late_ones = {"table": "late", "how": "count", "column": "", "where": [["days", "above", ["30"]]]}
    built(
        base(**BY_SUPPLIER),
        figures=[
            {"id": "f1", "title": "Lines", "how": "sum", "column": "count", "where": []},
            {"id": "f2", "title": "Longest", "how": "max", "column": "max_days", "where": []},
            {"id": "f3", "title": "Very late", **late_ones},
        ],
        charts=[{"id": "c1", "title": "Lines by category", "kind": "bars", "by": "category", "split": "", "most": 0,
                 "how": "count", "column": "", "where": [], "table": "late"}],
    )  # fmt: skip
    for seed in range(20):
        many_late(seed)
        _, late = page(c, "late")
        r, got = page(c, ID)
        if not late:
            continue
        name = late[0]["supplier"]
        for chosen in ({}, {"supplier": name}):
            rows = [x for x in got if not chosen or x["supplier"] == name]
            of = [x for x in late if not chosen or x["supplier"] == name]
            keys = [x["_"]["key"] for x in rows]
            asked = {"revision": r["revision"], "rows": keys, "chosen": chosen, "q": "co" if chosen else ""}
            over = post(c, f"/api/reports/{ID}/over", **asked).json()
            f1, f2, f3 = over["figures"]
            assert f1["values"] == [{"value": len(of), "unit": ""}]
            assert f2["values"][0]["value"] == max(x["max_days"] for x in rows)
            assert f3["values"][0]["value"] == sum(isinstance(x["days"], (int, float)) and x["days"] > 30 for x in of)
            assert f3["from"] == "Overdue incoming" and f3.get("apart") == (["the search"] if chosen else None)
            [c1] = over["charts"]
            count = defaultdict(int)
            for x in of:
                count[x["category"]] += 1
            assert dict(zip(c1["chart"]["labels"], c1["chart"]["series"][0]["values"], strict=True)) == count


def test_t153_c1_excel_has_what_the_page_has(c):
    built(
        base(**BY_SUPPLIER), name="Late: by / supplier", rules=[{"id": "r1", "tone": "red", "cells": [], "where": [["count", "above", ["2"]]]}],
        figures=[{"id": "f1", "title": "Lines there", "how": "count", "column": "", "where": [], "table": "late"}],
    )  # fmt: skip
    many_late(3)
    r, got = page(c, ID)
    ids = ["supplier", "count", "sum_open", "uom"]
    asked = {"months": 6, "revision": r["revision"], "columns": ids, "shown": "", "q": "x", "chosen": {}}
    file = post(c, f"/api/reports/{ID}.xlsx", **asked, rows=[x["_"]["key"] for x in got])
    assert file.status_code == 200, file.content[:300]
    assert file["Content-Disposition"].startswith('attachment; filename="Nexus Late- by - supplier')
    book = openpyxl.load_workbook(io.BytesIO(file.content))
    sheet = [list(x) for x in book["Data"].iter_rows(values_only=True)]
    assert sheet[0] == ["Supplier", "Deliveries", "Total open quantity", "Unit"] or len(sheet[0]) == 4
    assert [x[:2] for x in sheet[1:]] == [[x["supplier"], x["count"]] for x in got]
    notes = {k: v for k, v in book["Report Notes"].iter_rows(values_only=True, max_col=2)}
    assert notes["Set up"].startswith("Built with Ask AI") and "“Overdue incoming”" not in notes["Figures"]
    said_ = [x for row in book["Figures and Charts"].iter_rows(values_only=True) for x in row if x]
    _, late = page(c, "late")
    assert "Lines there" in said_ and len(late) in said_
    assert any("From Overdue incoming" in str(x) and "the search" in str(x) for x in said_)
    e = Event.objects.filter(what="exported").get()
    assert e.target == f"report-{ID}" and e.detail["report"] == "A report of their own"


def test_t153_every_table_can_be_a_report_whole_and_put_together(c):
    use([order("MO/1", day(20), line(5, "A"), line(3, "B")), order("MO/2", date(2027, 1, 9), line(9, "A"))],
        [stock(2, code="A"), stock(0, code="B")],
        [receipt(4, date(2026, 11, 22), "A", ref="IN/1"), receipt(4, day(9), "B", ref="IN/2")])  # fmt: skip
    full = 0
    for i, (name, table) in enumerate(TABLES.items()):
        id = f"own-0000{i:04x}"
        built(base(name), id=id, step=f"{i}")
        there = c.get(f"/api/reports/{id}")
        if name.startswith("changed_"):
            assert there.status_code == 409 and there.json()["code"] == "not_there"
            continue
        assert there.status_code == 200, (name, there.json())
        r = there.json()
        assert len(r["rows"]) == len([*table.rows(report_look.source_of(Site.objects.get(), {}))]), name
        full += bool(r["rows"])
        assert r["columns"][0]["id"] == table.fields[0].id
        first = next(f for f in table.fields if f.kind == "text")
        built(base(name, by=(first.id,)), id=id, step=f"{i} again")
        r = get(c, f"reports/{id}")
        assert sum(x["cells"][1] for x in r["rows"]) == len(
            [*table.rows(report_look.source_of(Site.objects.get(), {}))]
        )


def test_t153_the_first_of_many_are_said_to_be_the_first(c, monkeypatch):
    monkeypatch.setattr(report_look, "ROWS_MOST", 4)
    many_late(3)
    lines = {"title": "Lines", "how": "count", "column": "", "where": []}
    built(base(), figures=[lines | {"id": "f1"}, lines | {"id": "f2", "table": "late"}])
    _, late = page(c, "late")
    r, got = page(c, ID)
    assert len(got) == 4 < len(late) == r["look"]["first"]
    # What stands over it counts all of them, on the page and in the file. Of a choice among the first ones nobody can
    # say what it leaves of the others, so it says that and no figure.
    every = [{"value": len(late), "unit": ""}]
    keys = [x["_"]["key"] for x in got]
    over = lambda some: post(c, f"/api/reports/{ID}/over", revision=r["revision"], rows=some).json()["figures"]  # noqa: E731
    assert [f["values"] for f in r["look"]["over"]["figures"]] == [every] * 2 == [f["values"] for f in over(keys)]
    one, other = over(keys[:2])
    assert "Only the first" in one["refused"] and other["values"] == every
    file = post(c, f"/api/reports/{ID}.xlsx", months=6, revision=r["revision"], columns=["code"], shown="", rows=keys)
    book = openpyxl.load_workbook(io.BytesIO(file.content))
    assert len(late) in [x for row in book["Figures and Charts"].iter_rows(values_only=True) for x in row]
    notes = {k: v for k, v in book["Report Notes"].iter_rows(values_only=True, max_col=2)}
    assert notes["Not here"].startswith(f"The first 4 of {len(late)} rows")
    assert get(c, "my-reports", revision=r["revision"], months=6, built=1)["rows"] == {ID: len(late)}
    # A choice that every one of the first rows fits says nothing of the others either.
    asked = {"revision": r["revision"], "rows": keys, "q": "", "chosen": {"supplier": got[0]["supplier"]}}
    one, _ = post(c, f"/api/reports/{ID}/over", **asked).json()["figures"]
    assert "Only the first" in one["refused"]
    # “Show only” chooses among all of them.
    last = late[-1]["code"]
    built(base(), only=[["code", "is", [last]]], step="only")
    assert len(page(c, ID)[1]) == min(4, sum(x["code"] == last for x in late))
    built(base(limit=2, sort="days"), step="two")
    r, got = page(c, ID)
    assert len(got) == 2 and "first" not in r["look"]
    built(base(by=("transfer",), limit=3), step="three")
    assert len(page(c, ID)[1]) == 3 and "first" not in get(c, f"reports/{ID}")["look"]


# ------------------------------------------------------------ Requirements, which is long


def test_t153_figures_and_charts_over_requirements_are_those_of_the_rows_left(c, monkeypatch):
    use([order(f"MO/{i}", day(20 + i), line(5 + i, "A"), line(3, "B")) for i in range(6)], [stock(2, code="A")])
    figure = {"id": "f1", "title": "Orders", "how": "different", "column": "ref", "where": []}
    look = {"figures": [figure], "charts": [{"id": "c1", "title": "By unit", "kind": "bars", "by": "code", "split": "",
            "most": 0, "how": "count", "column": "", "where": []}]}  # fmt: skip
    my_reports.change(planner(), "requirements", lambda _: look, "one", "x")
    r = get(c, "reports/requirements")
    assert r["look"]["over"] == {"figures": [], "charts": []}  # a page of the release before shows nothing there
    assert [x["title"] for x in r["look"]["later"]["figures"] + r["look"]["later"]["charts"]] == ["Orders", "By unit"]
    ask = {"q": "", "by": "", "sort": ""}
    over = lambda **more: post(c, "/api/reports/requirements/over", revision=r["revision"], ask=ask | more)  # noqa: E731
    got = over().json()
    assert got["figures"][0]["values"] == [{"value": 6, "unit": ""}]
    assert got["charts"][0]["chart"]["series"][0]["values"] == [6, 6]
    assert over(q="MO/1").json()["figures"][0]["values"] == [{"value": 1, "unit": ""}]
    assert post(c, "/api/reports/requirements/over", revision=r["revision"]).status_code == 400

    def file():
        return post(
            c,
            "/api/reports/requirements.xlsx",
            revision=r["revision"],
            months=6,
            columns=["ref", "code"],
            shown="",
            ask=ask,
        )

    book = openpyxl.load_workbook(io.BytesIO(file().content))
    assert 6 in [x for row in book["Figures and Charts"].iter_rows(values_only=True) for x in row]
    assert book["Data"].max_row == 13
    monkeypatch.setattr(report_look, "LONG_MOST", 11)
    assert "Filter the report" in over().json()["figures"][0]["refused"]
    book = openpyxl.load_workbook(io.BytesIO(file().content))
    assert book["Data"].max_row == 13


def test_t153_a_report_out_of_a_long_table_reads_so_many_rows_and_no_more(c, monkeypatch):
    use([order(f"MO/{i}", day(20 + i), line(5 + i, "A"), line(3, "B")) for i in range(6)], [stock(2, code="A")])
    built(base("requirements", by=("code",), measures=(("count", ""),)))
    r, got = page(c, ID)
    assert [(x["code"], x["count"]) for x in got] == [("A", 6), ("B", 6)]
    assert get(c, "my-reports", revision=r["revision"], months=6)["rows"] == {}  # the list does not wait for it
    monkeypatch.setattr(report_new, "LONG_MOST", 11)
    there = c.get(f"/api/reports/{ID}")
    assert there.status_code == 409 and "too many to hold" in there.json()["message"]


# ------------------------------------------------------------ built by words


def late_by_supplier(d, **more) -> None:
    rows(d, "late", **{"group_by": ["supplier"], "measures": [{"how": "count", "column": ""}]} | more)


def test_t153_a_set_becomes_a_report_step_by_step_before_the_eyes_of_the_person(plan):
    d = said("make me a report of the late ones by supplier with a chart, call it Who is late")
    late_by_supplier(d)
    run = lays(
        d,
        change("build", report="new", set="d1", text="Who is late"),
        change("chart", report="new", text="Lines by supplier", how="sum", kind="bars", by="supplier") | {"columns": ["count"]},
        change("figure", report="new", text="Late lines", how="count", of="late"),
    )  # fmt: skip
    id = run["give"]["1"][0]
    assert my_reports.is_own(id)
    assert [(x["do"], x["page"], x["label"]) for x in run["steps"]] == [
        ("open", "/reports", "Open Reports"),
        ("build", "/reports", "Build the new report “Who is late”, from Overdue incoming"),
        ("open", f"/reports/{id}", "Open Who is late"),
        ("look", f"/reports/{id}", "Add the chart “Lines by supplier”"),
        ("look", f"/reports/{id}", "Add the figure “Late lines”"),
    ]
    assert not MyReports.objects.exists()
    alone = lays(d, change("build", report="new", set="d1", text="Who is late"))
    assert [x["do"] for x in alone["steps"]] == ["open", "build", "open"]


def test_t153_c2_no_limit_and_no_name_is_the_provider_s_own(plan):
    d = said("a report of the very late ones")
    build = lambda set="d1", text="Very late": change("build", report="new", set=set, text=text)  # noqa: E731
    rows(d, "late", where=[cond("days", "above", "30")])
    assert "never said 30" in no(d, build())
    rows(d, "late", limit=5)
    assert "first 5 rows alone" in no(d, build("d2"))
    rows(d, "late")
    assert "nobody counted" in no(d, build("d3", "The seven worst"))
    assert "needs a name" in no(d, build("d3", ""))
    assert "Another report is called that" in no(d, build("d3", "Overdue incoming"))
    assert "no set" in no(d, build("d9"))
    assert lays(d, build("d3"))
    d = said("over 30 days, the 5 worst")
    rows(d, "late", where=[cond("days", "above", "30"), cond("due", "below", "2026-12-02")], limit=5, sort_by="days")
    run = lays(d, build())
    of = run["give"]["1"][1]["base"]
    assert of["where"] == [["days", "above", ["30"]], ["due", "below", ["files"]]] and of["limit"] == 5
    assert "months" not in of and "start" not in of


def test_t153_what_a_new_report_cannot_be_is_said(plan):
    d = said("x")
    late_by_supplier(d)
    new = change("build", report="new", set="d1", text="Mine")
    for some, why in (
        ([change("build", report="late", set="d1", text="Mine")], "a report of Nexus, which stays"),
        ([new, new], "built already in this request"),
        ([new, change("original", report="new")], "Nexus has none in its place"),
        ([new, change("name", report="new")], "give one in “text”"),
        ([new, change("figure", report="new", text="It", how="count", of="moon")], "no table “moon”"),
        ([new, change("figure", report="new", text="It", how="sum", of="late") | {"columns": ["count"]}], "no column “count”"),
        ([change("figure", text="It", how="count", of="orders")], "counts its own rows alone"),
        ([change("name", report="new", text="It")], "no report “new”"),
    ):  # fmt: skip
        assert why in (told := no(d, *some)), told
    assert not MyReports.objects.exists()
    for i in range(my_reports.BUILT_MOST):
        built(base(), name=f"It {i}", id=f"own-{i:08x}", step=f"{i}")
    assert "30 reports of one's own at most" in no(d, new)
    assert lays(d, new, change("remove", report="own-00000003"))  # one goes, and one comes
    my_reports.remove(planner(), "own-00000004", "z", "z")
    assert lays(desk_with(d), new)


def desk_with(d):
    out = said("x")
    late_by_supplier(out)
    return out


def test_t153_c3_delete_and_build_anew_is_one_undo_and_never_leaves_the_person_with_neither(c, plan):
    ask = {**NOTHING, "table": "late", "group_by": ["supplier"], "measures": [{"how": "count", "column": ""}]}
    x = asks(
        c, "Delete Expedite delivery and build it anew",
        calls("ask_table", **ask),
        calls("change_report", title="Expedite anew", changes=[
            change("remove", report="expedite"), change("build", report="new", set="d1", text="Expedite delivery"),
            change("figure", report="new", text="Suppliers", how="count")]),
        says("I build it.\n\n[[g1]]"),
    )  # fmt: skip
    run = x["answer"]["places"]["g1"]
    assert [s["do"] for s in run["steps"]] == ["open", "build", "open", "look", "open", "remove"]
    id = run["steps"][1]["report"]
    ran(c, x, "begun")
    assert step(c, x, 3, 404)["code"] == "gone"  # there is no such report yet
    own = step(c, x, 1)
    assert [(b["id"], b["name"], b["own"]) for b in own["built"]] == [(id, "Expedite delivery", True)]
    assert own["removed"] == []  # stopped here, both are there
    ran(c, x, "stopped", steps=2)
    ran(c, x, "begun", again=True)
    for n in (1, 3, 5):
        own = step(c, x, n)
    assert (
        own["removed"] == ["expedite"] == own["gone"] and own["undo"][id] == own["undo"]["expedite"] == "Expedite anew"
    )
    assert get(c, f"reports/{id}")["look"]["over"]["figures"][0]["title"] == "Suppliers"
    undone = post(c, "/api/my-reports/undo", report="expedite", version=own["version"]).json()
    assert undone["removed"] == [id] and undone["changed"] == []
    assert [b["id"] for b in undone["built"]] == [id]  # nothing of it is deleted
    back = post(c, "/api/my-reports/back", report=id).json()
    assert back["removed"] == []
    assert get(c, f"reports/{id}")["look"]["over"]["figures"][0]["title"] == "Suppliers"  # as it was built


def test_t153_undo_after_later_changes_takes_back_those_alone(c, plan):
    built(base(), step="one")
    my_reports.change(planner(), ID, lambda x: x | {"name": "Second"}, "one", "Build it")  # of the same request
    my_reports.change(planner(), ID, lambda x: x | {"name": "Third"}, "two", "Call it")
    undo = lambda: my_reports.undo(planner(), ID, my_reports.of(planner()).seen)  # noqa: E731
    undo()
    now = my_reports.of(planner())
    assert now.look(ID)["name"] == "Second" and not now.off(ID)
    undo()
    now = my_reports.of(planner())
    assert now.look(ID)["name"] == "Second" and now.off(ID)
    with pytest.raises(Stop):
        undo()
    with pytest.raises(Stop):
        my_reports.original(planner(), ID, now.seen)


def test_t153_built_anew_in_its_place_it_keeps_what_still_fits():
    look = {
        "base": base(), "name": "Mine", "line": "For Monday", "heads": {"count": "Lines", "days": "Late"},
        "sort": [{"id": "days", "desc": True}], "bars": ["count", "days"], "group": "supplier",
        "figures": [{"id": "f1", "title": "a", "how": "count", "column": "", "where": []},
                    {"id": "f2", "title": "b", "how": "max", "column": "days", "where": []},
                    {"id": "f3", "title": "c", "how": "max", "column": "days", "where": [], "table": "late"}],
        "rules": [{"id": "r1", "tone": "red", "cells": [], "where": [["days", "above", ["0"]]]}],
    }  # fmt: skip
    new = base(by=("supplier",), measures=(("count", ""),))
    out = became(look, {"do": "build", "base": new, "value": "Other", "columns": ["supplier", "count"]})
    assert out == {
        "base": new, "name": "Other", "heads": {"count": "Lines"}, "bars": ["count"],
        "group": "supplier", "figures": [look["figures"][0], look["figures"][2]],
    }  # fmt: skip
    # Out of another table nothing stays: “Late lines” would stand over purchases.
    new = base("buy", by=("supplier",), measures=(("count", ""),))
    out = became(look | {"names": ["x"]}, {"do": "build", "base": new, "value": "Other", "columns": ["count"]})
    assert out == {"base": new, "name": "Other", "names": ["x"]}


def test_t153_the_setup_tells_what_it_asks_with_symbols_alone(plan):
    d = desk()
    built(
        base(where=(("supplier", "is", ("Test Vendor",)),), by=("supplier",), measures=(("count", ""),)),
        name="Vendor list",
    )
    told = does(d, "report_setup", report="")
    assert f"- {ID} = Vendor list, which they had built" in told
    told = does(d, "report_setup", report="vendor list")
    assert "Built of the table late; the rows where supplier is S" in told and "with count" in told
    assert "- count = " in told
    run = lays(d, change("hide", "count", report="Vendor list"))
    assert run["steps"][0]["page"] == f"/reports/{ID}"


def test_t153_the_steps_of_ask_ai_open_filter_and_sort_it_like_the_others(plan):
    built(base(**BY_SUPPLIER))
    d = desk()
    rows(d, "late", group_by=["supplier"])
    step_ = {"do": "", "on": [], "to": "", "words": "", "person": "", "due": ""}
    symbol = d.ledger.name("S", "Test Vendor")
    does(d, "do_steps", title="Look", steps=[
        step_ | {"do": "open", "on": [f"report-{ID}"]}, step_ | {"do": "filter", "on": ["supplier"], "to": symbol},
        step_ | {"do": "sort", "on": ["count"], "to": "down"}])  # fmt: skip
    run = d.ledger.shown["g1"]
    assert run["steps"][1]["at"] == {"supplier": "Test Vendor"} and run["steps"][0]["page"] == f"/reports/{ID}"
    assert "no page" in refuses(
        d, "do_steps", title="Look", steps=[step_ | {"do": "open", "on": ["report-own-ffffffff"]}]
    )


# ------------------------------------------------------------ for everyone


def press(c, what: str, report: str, status=200, version=None) -> dict:
    version = get(c, "my-reports")["version"] if version is None else version
    r = post(c, f"/api/my-reports/{what}", report=report, version=version)
    assert r.status_code == status, r.json()
    return r.json()


def test_t153_for_everyone_is_a_press_of_a_super_admin(c, plan):
    built(base(**BY_SUPPLIER), name="Who is late")
    my_reports.change(
        planner(), "late", lambda _: {"name": "Late lines", "sort": [{"id": "days", "desc": True}]}, "two", "x"
    )
    ann, ben = signed_in("ann", "assistant", engineer=True), signed_in("ben")
    my_reports.change(User.objects.get(username="ben"), "late", lambda _: {"name": "Ben's"}, "b", "x")
    assert ann.get(f"/api/reports/{ID}").json()["code"] == "gone"
    for what in ("everyone/show", "everyone/only-me", "everyone/remove", "everyone/back"):
        said_ = press(ann, what, "late", 403)
        assert "reports of everyone" in said_["message"]
    before = get(c, "reports/late")
    own = press(c, "everyone/show", "late")
    assert own["changed"] == [] and own["everyone"]["late"]["who"] == "Pat" and own["everyone"]["late"]["own"] is False
    assert own["undo"].get("late") is None
    assert {k: v for k, v in get(c, "reports/late").items()} == before
    assert get(ann, "reports/late") == before
    assert get(ben, "reports/late")["name"] == "Ben's" and get(ben, "my-reports")["everyone"]["late"]["own"] is True
    press(c, "everyone/show", ID)
    assert [b["own"] for b in get(ann, "my-reports")["built"]] == [False]
    assert get(ann, f"reports/{ID}")["rows"] == get(c, f"reports/{ID}")["rows"]
    # Whoever changes it from then on has one of their own.
    my_reports.change(User.objects.get(username="ann"), ID, lambda x: x | {"name": "Ann's"}, "a", "x")
    assert get(ann, f"reports/{ID}")["name"] == "Ann's" and get(c, f"reports/{ID}")["name"] == "Who is late"
    assert press(ann, "as-everyone", ID)["undo"][ID] == "As everyone has it"
    assert get(ann, f"reports/{ID}")["name"] == "Who is late"
    press(ann, "undo", ID)
    assert get(ann, f"reports/{ID}")["name"] == "Ann's"
    # As Nexus has it, although everyone has it otherwise.
    assert press(ben, "original", "late")["everyone"]["late"]["own"] is True
    assert "look" not in get(ben, "reports/late")
    press(ben, "as-everyone", "late")
    assert get(ben, "reports/late")["name"] == "Late lines"
    # Only me.
    own = press(c, "everyone/only-me", "late")
    assert own["changed"] == ["late"] and own["everyone"].keys() == {ID}
    assert "look" not in get(ben, "reports/late")
    press(c, "everyone/only-me", ID)
    assert ben.get(f"/api/reports/{ID}").status_code == 404 and get(ann, f"reports/{ID}")["name"] == "Ann's"
    assert [x["what"] for x in Event.objects.filter(kind="reports", result="done").order_by("pk").values("what")] == [
        "report_shown", "report_shown", "report_own", "report_own"]  # fmt: skip
    line_ = Event.objects.filter(what="report_shown", result="done").earliest("pk")
    assert (line_.who, line_.target, line_.ref) == ("planner", "Late lines", "late")
    refused = Event.objects.filter(kind="reports", result="refused")
    assert {x.who for x in refused} == {"ann"} and refused.count() == 4


def test_t153_another_super_admin_takes_it_back_and_nobody_loses_what_they_had_built(c, plan):
    built(base())
    press(c, "everyone/show", ID)
    eve = signed_in("eve", is_superuser=True)
    old = get(c, "my-reports")["version"]
    press(eve, "everyone/only-me", ID)
    assert get(c, f"reports/{ID}")["name"] == "Mine" == get(eve, f"reports/{ID}")["name"]
    assert press(c, "everyone/show", ID, 409, version=old)["code"] == "changed"
    assert press(c, "everyone/only-me", ID, 409)["code"] == "nothing"
    press(c, "everyone/show", ID)
    assert press(c, "everyone/show", ID, 409)["code"] == "nothing"


def test_t153_off_the_list_for_everyone_and_back_for_oneself(c, plan):
    ben = signed_in("ben")
    own = press(c, "everyone/remove", "buy")
    assert own["removed"] == ["buy"] == own["offAll"]
    assert get(ben, "my-reports")["removed"] == ["buy"]
    assert get(ben, "reports/buy")["rows"] == get(c, "reports/buy")["rows"]  # its address opens it
    assert post(ben, "/api/my-reports/back", report="buy").json()["removed"] == []
    assert get(c, "my-reports")["removed"] == ["buy"]
    assert press(c, "everyone/remove", "buy", 409)["code"] == "nothing"
    press(c, "everyone/back", "buy")
    assert get(c, "my-reports")["removed"] == [] == get(ben, "my-reports")["removed"]
    press(c, "everyone/remove", "buy")
    assert get(ben, "my-reports")["removed"] == []  # they wanted it
    built(base())
    assert press(c, "everyone/remove", ID, 409)["code"] == "nothing"
    my_reports.remove(planner(), ID, "z", "z")
    press(c, "everyone/show", ID)
    assert ID not in get(c, "my-reports")["removed"]  # what is shown to everyone stands in the list
    press(c, "everyone/remove", ID)
    assert ID in get(ben, "my-reports")["removed"]
    press(c, "everyone/only-me", ID)
    assert SharedReports.objects.get().removed == ["buy"]


# ------------------------------------------------------------ what hangs on it


def test_t153_views_tasks_and_the_place_of_a_question_know_it(c, plan):
    built(base(**BY_SUPPLIER))
    table = {"sort": [], "order": [], "filters": {}, "hidden": {}, "widths": {}}
    state = {"at": {"supplier": "Test Vendor", "q": "x"}, "table": table, "heads": {}}
    keep = lambda page: post(c, "/api/views", page=page, name="One", state=state, version=0).status_code  # noqa: E731
    assert keep(f"report-{ID}") == 200 and keep("report-own-1") == 400 and keep("report-late") == 200
    assert [x["name"] for x in get(c, "views/reports")["views"][f"report-{ID}"]] == ["One"]
    assert KeptView.objects.count() == 2
    about = get(c, "tasks/about", kind="report", key=ID)
    assert json.dumps(about)  # no plan is asked anything that it does not have
    from team import says as about_

    assert about_.of("report", ID, planner())["label"] == "Mine"
    assert about_.of("report", "own-ffffffff", planner())["there"] is False
    from ai.asker import _own_report

    assert "that was built with you, “Mine”" in _own_report(desk(), f"reports/{ID}")
    assert _own_report(desk(), "reports/own-ffffffff") == "" == _own_report(desk(), "reports/late")


def test_t153_r042_an_excluded_material_is_in_no_built_report(c, plan):
    built(base("materials"), name="All of RM-01")
    codes = lambda: {x["cells"][0] for x in get(c, f"reports/{ID}")["rows"]}  # noqa: E731
    assert "RM-01" in codes()
    exclude(c, ("RM-01", "KG"))
    assert "RM-01" not in codes()
    assert get(c, "my-reports")["built"][0]["name"] == "All of an excluded material"
    assert "RM-01" not in json.dumps([get(c, "my-reports"), get(c, f"reports/{ID}")])


def test_t153_a_question_that_nexus_cannot_ask_any_more_takes_nothing_down(c, plan):
    built(base("late") | {"table": "gone"})
    own = get(c, "my-reports")
    assert own["built"][0]["name"] == "Mine" and "no table" in own["built"][0]["one"]
    assert c.get(f"/api/reports/{ID}").json()["code"] == "not_there"
    revision = Site.objects.get().revision
    assert get(c, "my-reports", revision=revision, months=6)["rows"] == {}
    assert "- own-0a1b2c3d" in does(desk(), "report_setup", report="")
    assert all(r.id in does(desk(), "report_setup", report="") for r in REPORTS)


# ------------------------------------------------------------ what three readings found before it went out


def test_t153_the_largest_are_chosen_among_all_the_names(c, plan, monkeypatch):
    """Also where they stand behind as many names as a file takes."""
    n = 12
    use([order("MO/1", day(20), line(5, "A"))], [stock(2, code="A")],
        [receipt(10 + i, date(2026, 11, 1), "A", ref=f"IN/{i:02}") for i in range(n)])  # fmt: skip
    monkeypatch.setattr("ai.query.ROWS_MOST", 5)
    chart = {"id": "c1", "title": "Largest", "kind": "bars", "by": "transfer", "split": "", "how": "sum", "column": "open",
             "where": [], "most": 3}  # fmt: skip
    built(base(), charts=[chart, chart | {"id": "c2", "table": "late"}])
    for of in get(c, f"reports/{ID}")["look"]["over"]["charts"]:
        assert of["chart"]["labels"] == ["IN/11", "IN/10", "IN/09"] and of["chart"]["cut"] == n


def test_t153_what_it_holds_is_said_wherever_it_is_seen(c, plan):
    built(base(**BY_SUPPLIER, where=(("days", "above", ("30",)), ("due", "below", ("files",)))))
    r = get(c, f"reports/{ID}")
    assert r["look"]["asks"] == "Days late above 30, Was due before the day of the files"
    built(base(sort="days", down=True, limit=5), step="two")
    r = get(c, f"reports/{ID}")
    assert r["look"]["asks"] == "the highest 5 by Days late"
    file = post(c, f"/api/reports/{ID}.xlsx", months=6, revision=r["revision"], columns=["code"], shown="",
                rows=[x["key"] for x in r["rows"]])  # fmt: skip
    notes = openpyxl.load_workbook(io.BytesIO(file.content))["Report Notes"].iter_rows(values_only=True, max_col=2)
    assert dict(notes)["Holds only"] == "the highest 5 by Days late"


def test_t153_the_bars_of_a_file_follow_its_rows_under_their_headings(c):
    """The rows of a group stand together in the file, and a bar measures the rows it stands beside."""
    many_late(5)
    rules = [["code", "known", []]]
    my_reports.change(planner(), "late", lambda _: {"bars": ["open"], "only": rules}, "one", "x")
    r, got = page(c, "late")
    file = post(c, "/api/reports/late.xlsx", months=6, revision=r["revision"], columns=["uom", "open"], shown="",
                rows=[x["_"]["key"] for x in got], group="supplier")  # fmt: skip
    sheet = openpyxl.load_workbook(io.BytesIO(file.content))["Data"]
    most = r["look"]["bars"]["open"]
    seen = 0
    for of in sheet.conditional_formatting:
        for rule in of.rules:
            if rule.dataBar:
                full = float(rule.dataBar.cfvo[1].val)
                first, *_, last = [int(x) for x in re.findall(r"\d+", str(of.sqref))] * 2
                units = {row[0] for row in sheet.iter_rows(min_row=first, max_row=last, values_only=True)}
                assert {most[u] for u in units} == {full}
                seen += 1
    assert seen


def test_t153_a_choice_goes_for_another_table_only_where_it_means_the_same(c):
    """The state of an order is not the state of a material, although both columns are called so."""
    use([order("MO/1", day(20), line(5, "A")), order("MO/2", day(21), line(3, "B"))], [stock(9, code="B")])
    figure = {"id": "f1", "title": "Short", "how": "count", "column": "", "where": [], "table": "shortages"}
    built(base("readiness"), figures=[figure])
    r, got = page(c, ID)
    n = r["look"]["over"]["figures"][0]["values"]
    asked = {"revision": r["revision"], "rows": [got[0]["_"]["key"]], "q": ""}
    [f] = post(c, f"/api/reports/{ID}/over", **asked, chosen={"state": got[0]["state"]}).json()["figures"]
    assert f["values"] == n and f["apart"] == ["“State”"]


def test_t153_where_a_row_has_no_word_it_stands_under_a_sign_of_that(c, plan):
    built(base("waits"), group="supplier")
    r = get(c, f"reports/{ID}")
    at = [x["id"] for x in r["columns"]].index("supplier")
    words = {x["cells"][at] for x in r["rows"]}
    assert "" not in words and None not in words
    assert {*next(g for g in r["groups"] if g["id"] == "supplier")["turn"]} == words
    from ai.report_look import _one_of
    from ai.tables import Field

    assert _one_of(Field("a", "A", "text", lambda x: x), {"—"})(None)


def test_t153_another_super_admin_who_shows_theirs_gives_the_first_one_back(c, plan):
    built(base(), name="Pat's")
    press(c, "everyone/show", ID)
    eve = signed_in("eve", is_superuser=True)
    my_reports.change(User.objects.get(username="eve"), ID, lambda x: x | {"name": "Eve's"}, "e", "x")
    press(eve, "everyone/show", ID)
    assert get(c, f"reports/{ID}")["name"] == "Pat's" and get(c, "my-reports")["everyone"][ID]["own"] is True
    press(eve, "everyone/only-me", ID)
    assert get(c, f"reports/{ID}")["name"] == "Pat's" and get(eve, f"reports/{ID}")["name"] == "Eve's"


def test_t153_whoever_showed_it_keeps_that_one_and_not_an_older_one(c, plan):
    built(base(), name="First")
    press(c, "everyone/show", ID)
    my_reports.change(planner(), ID, lambda x: x | {"name": "Second"}, "two", "x")
    press(c, "as-everyone", ID)
    eve = signed_in("eve", is_superuser=True)
    press(eve, "everyone/only-me", ID)
    own = get(c, "my-reports")
    assert own["removed"] == [] and get(c, f"reports/{ID}")["name"] == "First"
    # They had put the one of Nexus in its place, and another Super Admin shows another one: Undo has theirs.
    my_reports.change(planner(), "late", lambda _: {"name": "Pat's"}, "three", "x")
    press(c, "everyone/show", "late")
    press(c, "original", "late")
    my_reports.change(User.objects.get(username="eve"), "late", lambda _: {"name": "Eve's"}, "e", "x")
    press(eve, "everyone/show", "late")
    assert "look" not in get(c, "reports/late")
    press(c, "undo", "late")
    assert get(c, "reports/late")["name"] == "Pat's"


def test_t153_undo_and_as_everyone_has_it_lose_nothing_once_it_was_taken_back(c, plan):
    built(base(), name="Pat's")
    press(c, "everyone/show", ID)
    ann, ben = signed_in("ann"), signed_in("ben")
    for who in ("ann", "ben"):
        my_reports.change(User.objects.get(username=who), ID, lambda x, who=who: x | {"name": who}, "a", "x")
    press(ben, "as-everyone", ID)
    press(c, "everyone/only-me", ID)
    # Undo of the only change that Ann ever made leaves nothing in its place: hers is off the list, and comes back.
    own = press(ann, "undo", ID)
    assert own["removed"] == [ID] and [b["id"] for b in own["built"]] == [ID] and own["undo"] == {}
    # Ben follows a report that is not there any more: what he had before is off his list, too.
    own = get(ben, "my-reports")
    assert own["removed"] == [ID] and get(ben, f"reports/{ID}")["name"] == "ben"
    for one, name in ((ann, "ann"), (ben, "ben")):
        assert post(one, "/api/my-reports/back", report=ID).json()["removed"] == []
        assert get(one, f"reports/{ID}")["name"] == name


def test_t153_only_me_with_the_report_of_nexus_in_its_place_can_be_undone(c, plan):
    my_reports.change(planner(), "late", lambda _: {"name": "Pat's"}, "one", "x")
    press(c, "everyone/show", "late")
    press(c, "original", "late")
    own = press(c, "everyone/only-me", "late")
    assert own["changed"] == [] and own["undo"]["late"] == "Only me"
    press(c, "undo", "late")
    assert get(c, "reports/late")["name"] == "Pat's"


def test_t153_what_somebody_calls_their_report_is_told_to_nobody(c, plan):
    built(base(), name="Private plan")
    ann = signed_in("ann", "tasks")
    task = {"title": "Look", "words": "", "about": {"kind": "report", "key": ID}, "who": planner().pk, "due": None}
    from uuid import uuid4

    assert post(ann, "/api/tasks", **task, key=str(uuid4())).status_code == 404
    given = post(c, "/api/tasks", **task, key=str(uuid4()))
    assert given.status_code == 200 and "Private plan" in given.content.decode()  # whoever has it may name it
    assert ann.get("/api/reports/late%").status_code == 404 == ann.get("/api/reports/own-1__name").status_code
    for name in ('a"b', "a b", "a;b", "a%20b", "a--b"):
        assert ann.get(f"/api/reports/{name}").status_code == 404, name
    table = {"sort": [], "order": [], "filters": {}, "hidden": {}, "widths": {}}
    view = {"page": f"report-{ID}", "name": "One", "state": {"at": {}, "table": table, "heads": {}}, "version": 0}
    assert post(ann, "/api/views", **view).status_code == 404  # or there would be pages without end


def test_t153_activity_has_the_name_that_everyone_has_it_by(c, plan):
    built(base(), name="Public")
    press(c, "everyone/show", ID)
    ann = signed_in("ann", "export")
    my_reports.change(User.objects.get(username="ann"), ID, lambda x: x | {"name": "My own words"}, "a", "x")
    r = get(ann, f"reports/{ID}")
    asked = {"months": 6, "revision": r["revision"], "columns": ["code"], "shown": "", "rows": [r["rows"][0]["key"]]}
    assert post(ann, f"/api/reports/{ID}.xlsx", **asked).status_code == 200
    press(ann, "everyone/show", ID, 403)
    built(base(), name="Secret", id="own-0a1b2c3e", user=User.objects.get(username="ann"), step="s")
    press(ann, "everyone/show", "own-0a1b2c3e", 403)
    told = json.dumps([*Event.objects.values("target", "detail", "ref")], default=str)
    assert "My own words" not in told and "Secret" not in told and "Public" in told


def test_t153_a_refused_step_says_no_name_that_stands_in_the_one_of_the_report(plan):
    """`refuses` looks through all that goes to the provider for the names of the files."""
    built(base(**BY_SUPPLIER), name="Call Test Vendor")
    step_ = {"do": "", "on": [], "to": "", "words": "", "person": "", "due": ""}
    opened = step_ | {"do": "open", "on": [f"report-{ID}"]}
    for do, more in (("filter", {"on": ["moon"], "to": "x"}), ("sort", {"on": ["moon"], "to": "down"})):
        told = refuses(desk(), "do_steps", title="Look", steps=[opened, step_ | {"do": do} | more])
        assert "Test Vendor" not in told and "Call S" in told


def test_t153_a_day_that_they_said_stays_that_day(plan):
    before = lambda text: base_of(text, where=[cond("due", "below", "2026-12-02")])  # noqa: E731

    def base_of(text, **more):
        d = said(text)
        rows(d, "late", **more)
        run = lays(d, change("build", report="new", set="d1", text="Mine"))
        return run["give"]["1"][1]["base"]["where"]

    files = Site.objects.get().active.cutoff
    assert files == date(2026, 12, 2)
    assert before("a report of what was due before the files") == [["due", "below", ["files"]]]
    for words in ("before 2 December 2026", "before December 2nd", "before 2/12/2026", "before 2026-12-02"):
        assert before(f"a report of what was due {words}") == [["due", "below", ["2026-12-02"]]], words
    for words in ("before 2/12", "before 2-12", "before 2.12.2026", "before Dec 2, 2026, please"):
        assert before(f"a report of what was due {words}") == [["due", "below", ["2026-12-02"]]], words
    for words in ("12 suppliers, 2 rows each, due before the files", "late since 2 December 2025 till today",
                  "lines of 12.2 kg due before today", "2-12 days late, due before today", "since 2/12/2025"):  # fmt: skip
        assert before(words) == [["due", "below", ["files"]]], words


def test_t153_an_average_of_averages_is_refused(plan):
    built(base(by=("supplier",), measures=(("count", ""), ("average", "days"))))
    d = said("the average of the days late over it, please")
    told = no(d, change("figure", report=ID, text="Average days late", how="average", columns=["average_days"]))
    assert "“of”: late" in told
    lays(d, change("figure", report=ID, text="Average days late", how="average", columns=["days"], of="late"))
    lays(d, change("figure", report=ID, text="Lines each", how="average", columns=["count"]))


def test_t153_over_a_long_report_only_what_can_be_drawn_is_promised(c, monkeypatch):
    use(
        [order(f"MO/{i}", day(20 + i), line(5 + i, "A"), line(3, "B", uom="PC")) for i in range(6)],
        [stock(2, code="A")],
    )
    d = said("a chart of the quantity by category, please")
    chart = change(
        "chart",
        report="requirements",
        text="Quantity by category",
        how="sum",
        kind="bars",
        by="category",
        columns=["qty"],
    )
    assert "several units" in no(d, chart)
    from ai import report_changes

    monkeypatch.setattr(report_changes, "LONG_MOST", 11)
    assert "several units" in no(said("a chart of the quantity by category, please"), chart)
    d = said("how many orders, please")
    told = does(
        d,
        "change_report",
        title="Orders",
        changes=[change("figure", report="requirements", text="Orders", how="different", columns=["ref"])],
    )
    assert "once a filter leaves" in told


def test_t153_a_figure_of_requirements_reads_those_alone_that_it_counts(c, monkeypatch):
    use([order(f"MO/{i}", day(20 + i), line(5 + i, "A"), line(3, "B")) for i in range(6)], [stock(2, code="A")])
    monkeypatch.setattr(report_new, "LONG_MOST", 11)
    figure = {
        "id": "f1",
        "title": "Of A",
        "how": "count",
        "column": "",
        "where": [["code", "is", ["A"]]],
        "table": "requirements",
    }
    built(base("readiness"), figures=[figure, figure | {"id": "f2", "where": []}])
    one, every = get(c, f"reports/{ID}")["look"]["over"]["figures"]
    assert one["values"] == [{"value": 6, "unit": ""}] and "More than 11" in every["refused"]


def test_t153_what_cannot_be_shown_now_is_a_refusal_for_ask_ai_and_no_fault(c, plan, monkeypatch):
    use([order(f"MO/{i}", day(20 + i), line(5 + i, "A"), line(3, "B")) for i in range(6)], [stock(2, code="A")])
    built(base("requirements"))
    monkeypatch.setattr(report_new, "LONG_MOST", 11)
    from ai.offered import carried_out

    told, refused = carried_out(desk(), "change_report", {"title": "Name it", "changes": [
        change("figure", report=ID, text="Lines", how="count")]})  # fmt: skip
    assert refused and "too many to hold" in told
