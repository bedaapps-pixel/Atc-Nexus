"""What the assistant carries out on the pages: which steps there are, what each becomes, what is refused and why, what
waits for the press of the person, and that nothing plays twice."""
# ruff: noqa: F811 (what a test asks for by the name of a fixture)

import json
import re
from datetime import timedelta
from pathlib import Path

import pytest

from ai import steps
from ai.models import Ask
from ai.offered import TOOLS
from ai.prompt import SYSTEM
from planning.kept import PAGES as KEPT
from planning.models import Event, Excluded, Note, Order, Site, User
from team.models import Task
from tests.test_ai import calls, says
from tests.test_ai_makes import SECRETS, asks, c, clock, desk, does, one, refuses, rows, two  # noqa: F401
from tests.test_rights import signed_in
from tests.test_server import post

pytestmark = pytest.mark.django_db
STEP = {"on": [], "to": "", "words": "", "person": "", "due": ""}
WHY = "Supplied by the customer"


def step(do: str, on: str | list[str] = "", to: str = "", **more) -> dict:
    return STEP | {"do": do, "on": [on] if isinstance(on, str) else on, "to": to} | more


def runs(d, *some: dict) -> list[dict]:
    """The steps as the page gets them."""
    does(d, "do_steps", title="Work on the page", steps=[*some])
    return d.ledger.shown[f"g{sum(x.startswith('g') for x in d.ledger.shown)}"]["steps"]


def last(d, *some: dict) -> dict:
    return runs(d, *some)[-1]


def no(d, *some: dict) -> str:
    return refuses(d, "do_steps", title="Work on the page", steps=[*some])


def knows(d) -> None:
    """M1 and M2, S1, P1, T1, O1 to O3."""
    for text in ("RM-0", "Test Vendor", "PO-01", "TEST/IN", "P/PCON", "P/MO"):
        does(d, "find", text=text)


def of(d, label: str) -> str:
    return next(symbol for symbol, x in d.ledger.names.items() if x["label"] == label)


# ------------------------------------------------------------------ pages, filters, order, months


def test_steps_follow_each_other_as_presses_on_the_page_do(two):
    d = desk()
    knows(d)
    there = runs(
        d,
        step("open", "orders"),
        step("filter", "held_by", of(d, "Test Vendor")),
        step("filter", "start", "soon"),
        step("sort", "ready", "down"),
        step("excel"),
    )
    assert [x["label"] for x in there] == [
        "Open MO Readiness", "What holds it: Test Vendor", "Start: Starts within 30 days, or has come",
        "Sort by Can start, latest first", "Take the list as Excel",
    ]  # fmt: skip
    assert [x["at"] for x in there] == [
        {"view": "all"}, {"view": "all", "held": "supplier:Test Vendor"},
        *[{"view": "all", "held": "supplier:Test Vendor", "start": "soon"}] * 3,
    ]  # fmt: skip
    assert there[3]["sort"] == {"id": "ready", "desc": True} and {x["page"] for x in there} == {"/orders"}


def test_the_rows_over_dates_and_the_earlier_plans(two):
    """The views of the third batch: a drawing keeps the order of its list, and the list again leaves nothing behind."""
    d = desk()
    knows(d)
    there = runs(d, step("open", "orders"), step("sort", "start", "up"), step("filter", "show_as", "timeline"),
                 step("filter", "show_as", "list"))  # fmt: skip
    assert [x["at"] for x in there] == [{"view": "all"}, {"view": "all"}, {"view": "all", "show": "timeline"},
                                        {"view": "all"}]  # fmt: skip
    assert there[2]["label"] == "Show as: Timeline" and there[2]["control"] == "Show as"
    assert runs(desk(), step("open", "materials"), step("filter", "show_as", "map"))[1]["at"]["show"] == "map"
    plans = runs(desk(), step("open", "shortages"), step("filter", "sec", "none"), step("filter", "view", "plans"),
                 step("months", "", "3"))  # fmt: skip
    assert plans[2]["label"] == "View: Earlier plans"
    assert plans[3]["at"] == {"view": "plans", "months": "3"} and plans[1]["at"].keys() == {"sec"}


def test_a_view_that_is_not_known_here_is_named_to_the_page(two):
    """The page as the person has it can stand on a view without this filter: the page passes over the step there."""
    d = desk()
    knows(d)
    mine = lambda page, *then: runs(desk(), step("open", page, "as_it_is"), *then)[1:]  # noqa: E731
    [plans] = mine("shortages", step("filter", "view", "plans"))
    assert plans["label"] == "View: Earlier plans"
    assert {k: v for k, v in plans["at"].items() if v} == {"view": "plans"}
    assert {"group", "sec", "action", "moved", "plan"} <= plans["at"].keys()
    [now] = mine("shortages", step("filter", "view", "now"))
    assert now["label"] == "View: This plan" and now["at"] == {"moved": "", "plan": "", "view": ""}
    assert mine("shortages", step("filter", "action", "purchase"))[0]["unfit"] == ["plans"]
    assert mine("overview", step("filter", "group", "none"))[0]["unfit"] == ["mine"]
    assert mine("materials", step("filter", "show_as", "map"))[0]["unfit"] == ["idle"]
    assert mine("materials", step("months", "", "3"))[0]["unfit"] == ["idle"]
    assert "unfit" not in mine("shortages", step("filter", "search", "PB"))[0]
    assert "unfit" not in mine("shortages", step("filter", "view", "now"), step("filter", "action", "purchase"))[1]
    assert "unfit" not in runs(desk(), step("open", "shortages"), step("filter", "action", "purchase"))[1]


def test_every_filter_of_every_page_stands_where_its_address_has_it(two):
    """What a kept view may hold of a page is what its address takes: a filter with another name would do nothing."""
    d = desk()
    for name, page in steps.PAGES.items():
        if name in KEPT:
            # “Earlier plans” is a page of its own at the same address, and nobody keeps a view of it.
            own = {"view"} if name == "shortages" else set()
            assert {x.at or x.id for x in page.choices} - own <= {*KEPT[name]}, name
        assert not page.choices or page.by_id, name
    assert {*KEPT} <= {*steps.PAGES}
    there = (Path(__file__).parents[2] / "frontend/src/addresses.ts").read_text()
    for page in steps.PAGES.values():
        assert page.href.startswith("/reports/") or f'"{page.href}"' in there, page.href
    assert "start_soon" not in SYSTEM and "held_by (" in SYSTEM and "{pages}" not in SYSTEM
    assert d.batch


def test_a_page_and_its_steps_use_the_same_words():
    """The hand finds a control by its name, and the person reads on the card what stands on the page. The reports
    come from the server on both sides."""
    source = Path(__file__).parents[2] / "frontend/src"
    texts = {p.stem: p.read_text() for folder in ("pages", "words") for p in (source / folder).glob("*.ts*")}
    every = "\n".join([*texts.values(), (source / "words.ts").read_text()])
    for name, page in steps.PAGES.items():
        if name.startswith("report-"):
            continue
        for choice in page.choices:
            assert choice.id == "search" or f'"{choice.label}"' in every, (name, choice.label)
            try:
                choice.of(None, "?")
            except steps.Refused as e:  # one of a few: it says which
                few = re.search(r"There are: (.+)\.", str(e))
                for value in few[1].split(", ") if few else ():
                    assert f'"{choice.of(None, value)[1]}"' in every, (name, choice.id, value)
            except AttributeError:
                pass  # what the plan has
    for name, file in (("orders", "OrdersView"), ("materials", "MaterialsView"), ("shortages", "ShortageView"),
                       ("settings", "SettingsView")):  # fmt: skip
        for column, (head, _) in steps.PAGES[name].sorts.items():
            named = re.search(rf'"{column}",\s*(?:header: )?("[^"]+"|[^,]+),', texts[file])
            assert named and (f'"{head}"' in named[1] or re.fullmatch(r"[\w.]+", named[1])), (name, column, head, named)


def test_the_order_of_a_column_is_told_by_its_kind(two):
    d = desk()
    for page, column, down, words in (
        ("report-buy", "target", "up", "Sort by Arrive by, earliest first"),
        ("report-late", "po", "down", "Sort by PO, from Z to A"),
        ("report-late", "days", "down", "Sort by Days late, largest first"),
        ("materials", "short", "up", "Sort by Short from, earliest first"),
    ):
        assert last(d, step("open", page), step("sort", column, down))["label"] == words


@pytest.mark.parametrize(
    ("page", "name", "to", "at"),
    [
        ("orders", "view", "Late Material", {"view": "late"}),
        ("orders", "view", "all", {"view": "all"}),
        ("orders", "search", "copper wire", {"q": "copper wire"}),
        ("orders", "start", "2026-12", {"start": "2026-12"}),
        ("orders", "group", "none", {"group": "-"}),
        ("orders", "alone", "yes", {"alone": "1"}),
        ("materials", "view", "short", {"view": "short"}),
        ("materials", "view", "idle", {"view": "idle"}),
        ("materials", "action", "Late delivery", {"do": "confirm"}),
        ("shortages", "action", "data", {"action": "data"}),
        ("shortages", "sec", "none", {"sec": "-"}),
        ("procurement", "action", "late", {"action": "late"}),
        ("procurement", "origin", "Import", {"origin": "import"}),
        ("overview", "view", "weeks", {"view": "weeks"}),
        ("tasks", "view", "team", {"view": "team"}),
        ("settings", "search", "RM", {"q": "RM"}),
        ("report-readiness", "state", "uncovered shortage", {"state": "Uncovered Shortage"}),
        ("report-projection", "month", "2026-12", {"month": "2026-12-01"}),
    ],
)
def test_a_filter_takes_the_words_of_the_page(two, page, name, to, at):
    found = last(desk(), step("open", page), step("filter", name, to))["at"]
    assert found == ({"view": "all"} if page in ("orders", "materials") and name != "view" else {}) | at


def test_a_symbol_becomes_the_name_that_the_page_goes_by(two):
    d = desk()
    knows(d)
    m, s, p = of(d, "RM-01"), of(d, "Test Vendor"), of(d, "PO-01")
    for page, name, symbol, at in (
        ("orders", "held_by", m, {"view": "all", "held": "material:RM-01|KG"}),
        ("orders", "held_by", p, {"view": "all", "held": "supplier:Test Vendor"}),
        ("orders", "material", f"[[{m}]]", {"view": "all", "material": "RM-01"}),
        ("procurement", "supplier", s, {"supplier": "supplier:Test Vendor"}),
        ("procurement", "material", m, {"material": "RM-01|KG"}),
        ("materials", "search", m, {"view": "all", "q": "RM-01"}),
        ("report-meeting", "supplier", s, {"supplier": "Test Vendor"}),
    ):
        assert last(d, step("open", page), step("filter", name, symbol))["at"] == at, (page, name)


def test_what_a_page_does_not_have_is_refused_with_what_it_has(two):
    d = desk()
    knows(d)
    m, s = of(d, "RM-01"), of(d, "Test Vendor")
    assert "Step 2, filter: Material Plan cannot filter by “supplier”. It has: search" in no(
        d, step("open", "plan"), step("filter", "supplier", s)
    )
    assert "no symbol that was given" in no(d, step("open", "orders"), step("filter", "held_by", "Test"))
    assert "no supplier" in no(d, step("open", "procurement"), step("filter", "supplier", m))
    assert "is none of them. There are: purchase" in no(d, step("open", "procurement"), step("filter", "action", "buy"))
    assert "This plan has no “Moon” there. It has:" in no(
        d, step("open", "shortages"), step("filter", "category", "Moon")
    )
    assert "keeps its order" in no(d, step("open", "procurement"), step("sort", "days", "down"))
    assert "It sorts by: ref" in no(d, step("open", "orders"), step("sort", "supplier", "up"))
    assert "up, the smallest" in no(d, step("open", "orders"), step("sort", "ref", "sideways"))
    assert "has only: search. Open another view" in no(
        d, step("open", "materials"), step("filter", "view", "idle"), step("filter", "action", "buy")
    )
    assert "has only: search, category" in no(
        d, step("open", "shortages"), step("filter", "view", "plans"), step("filter", "action", "purchase")
    )
    assert "Sort the list first" in no(
        d, step("open", "orders"), step("filter", "show_as", "timeline"), step("sort", "start", "up")
    )
    assert "no month" in no(d, step("open", "orders"), step("filter", "start", "2026-13"))
    assert "is no page, no set" in no(d, step("open", "moon"))
    assert "The first step opens" in no(d, step("filter", "view", "all"))
    assert "One to 10 steps" in no(d)
    assert "One to 10 steps" in no(d, *[step("open", "orders")] * 11)
    assert "takes one thing" in no(d, step("open", ["orders", "plan"]))
    # What nobody can do has no name here at all.
    for never in ("publish", "delete", "press", "send"):
        assert "There is no step" in no(d, step(never, "orders"))


def test_months_are_those_that_the_plan_has(two):
    d = desk()
    assert last(d, step("open", "orders"), step("months", to="3"))["at"] == {"view": "all", "months": "3"}
    range_ = last(d, step("open", "overview"), step("months", "2027-01", "4"))
    assert range_["at"] == {"from": "2027-01", "months": "4"} and range_["label"] == "Show 4 months from Jan 2027"
    assert "Choose months of these" in no(d, step("open", "orders"), step("months", "2028-01", "3"))
    assert "Overview shows 1, 3 or 6" in no(d, step("open", "overview"), step("months", to="4"))
    assert "not about a number of months" in no(d, step("open", "tasks"), step("months", to="3"))


@pytest.mark.parametrize("page", ["shortages", "plan"])
def test_a_page_that_begins_with_the_files_takes_no_later_month(two, page):
    """Its address has no such month, so the step would be ticked and the file be of other months."""
    d = desk()
    said = no(d, step("open", page), step("months", "2027-01", "3"))
    assert "always begins with the month of the files, never with Jan 2027. 4 months reach as far" in said
    assert last(d, step("open", page), step("months", to="4"))["at"] == {"months": "4"}
    # What the pages read is what stands here.
    source = Path(__file__).parents[2] / "frontend/src/pages"
    for name, file in (("orders", "OrdersView"), ("materials", "MaterialsView"), ("procurement", "BuyingView"),
                       ("overview", "OverviewView"), ("report-readiness", "ReportView"), ("plan", "PlanView"),
                       ("shortages", "ShortageView")):  # fmt: skip
        text = (source / f"{file}.tsx").read_text()
        begins = ("monthsIn(" in text or "viewOf(get, plan" in text) and "reaching(" not in text
        assert begins == steps.PAGES[name].later, name


def test_a_page_as_the_person_has_it_keeps_what_is_chosen_there(two):
    first, then, off = runs(
        desk(), step("open", "orders", "as_it_is"), step("filter", "view", "late"), step("filter", "start")
    )
    assert (first["at"], first["stays"]) == ({}, True)
    assert then["at"] == {"view": "late"} and off["at"] == {"view": "late", "start": ""}
    assert off["label"] == "Without the filter Start"
    # What the control of the page takes off with it goes too, but nothing that a step has chosen itself.
    d = desk()
    knows(d)
    x = last(d, step("open", "orders", "as_it_is"), step("filter", "held_by", of(d, "Test Vendor")))
    assert x["at"] == {"kind": "", "held": "supplier:Test Vendor"}
    assert last(d, step("open", "tasks", "as_it_is"), step("filter", "view", "mine"))["at"] == {"who": "", "view": ""}
    group = Order.objects.exclude(group="").values_list("group", flat=True).first()
    x = last(d, step("open", "shortages", "as_it_is"), step("filter", "group", group))
    assert x["at"]["sec"] == "" and x["label"] == f"Product group: {group}, any SEC item"
    by_both = last(d, step("open", "shortages"), step("filter", "sec", "none"), step("filter", "group", group))
    assert by_both["at"] == {"sec": "-", "group": group}
    # On a page that began anew there is nothing to take off.
    assert last(desk(), step("open", "orders"), step("filter", "start"))["at"] == {"view": "all"}


# ------------------------------------------------------------------ one thing, and a set


def test_one_thing_is_opened_in_the_list_that_is_there(two):
    d = desk()
    knows(d)
    o, m, p = of(d, "P/MO/00002"), of(d, "RM-01"), of(d, "PO-01")
    x = last(d, step("open", o))
    assert (x["page"], x["at"], x["label"]) == ("/orders", {"view": "all", "open": "P/MO/00002"}, "Open P/MO/00002")
    assert last(d, step("open", "orders"), step("filter", "view", "late"), step("open", o))["at"]["view"] == "late"
    x = last(d, step("open", m))
    assert (x["page"], x["at"]) == ("/materials", {"view": "all", "open": "RM-01|KG"})
    assert last(d, step("open", "plan"), step("open", m))["page"] == "/plan"
    x = last(d, step("open", p))
    assert (x["page"], x["at"]) == ("/procurement", {"open": "supplier:Test Vendor"})
    assert x["label"] == "Open the message to Test Vendor"
    # The months and the view that the person has there are not known here, so those that show the message are chosen.
    x = last(d, step("open", "procurement", "as_it_is"), step("open", p))
    assert x["at"] == {"view": "", "from": "", "months": "6", "open": "supplier:Test Vendor"}
    x = last(d, step("open", "procurement"), step("filter", "view", "likely"), step("open", p))
    assert x["at"] == {"open": "supplier:Test Vendor"}
    # Another choice of the list closes it, as on the page.
    assert "open" not in last(d, step("open", o), step("filter", "view", "late"))["at"]


def test_a_set_opens_its_page_and_what_it_leaves_out_is_said(two):
    d = desk()
    knows(d)
    where = [{"column": "state", "op": "is", "values": ["Uncovered Shortage"]},
             {"column": "late", "op": "above", "values": ["3"]}]  # fmt: skip
    rows(d, "readiness", where=where, sort_by="start", largest_first=False)
    said = does(d, "do_steps", title="Not covered", steps=[step("open", "d1")])
    assert "shows more" in said
    first, then = d.ledger.shown["g1"]["steps"]
    assert (first["page"], first["at"], len(first["left"])) == (
        "/reports/readiness", {"state": "Uncovered Shortage"}, 1,
    )  # fmt: skip
    assert then["sort"] == {"id": "start", "desc": False}
    # A page with columns of its own keeps its order, and says so.
    rows(d, "materials", sort_by="code", largest_first=True)
    assert "the order of the rows" in last(d, step("open", "d2"))["left"]


def test_a_supplier_whom_nobody_asks_anything_has_no_message(one):
    """The page would open an empty panel, and the step would look as if it had worked."""
    d = desk()
    knows(d)
    said, refused = steps.do_steps, None
    d.sources.clear()
    first = d.source(steps.Query(table="suppliers", months=12))
    first.suppliers = []
    first = d.source(steps.Query(table="suppliers"))
    first.suppliers = []
    assert said and refused is None
    assert "has no message for them" in no(d, step("open", of(d, "Test Vendor")))


def test_no_more_steps_are_played_than_are_promised(two):
    """One step of the assistant can be several on the page."""
    d = desk()
    knows(d)
    many = [step("open", x) for x in ("orders", "materials", "tasks", "orders", "materials", "tasks", "orders")]
    assert "become 12 steps, and 10 are carried out" in no(d, *many, step("exclude", of(d, "RM-01"), words=WHY))


# ------------------------------------------------------------------ rights


def test_who_may_not_do_it_on_the_page_gets_no_step_for_it(two):
    signed_in("omar", "assistant")
    d = desk("omar")
    knows(d)
    m, o = of(d, "RM-01"), of(d, "P/MO/00002")
    assert "may not take files out" in no(d, step("open", "orders"), step("excel"))
    assert "may not change which materials" in no(d, step("exclude", m, words=WHY))
    assert "may not change which materials" in no(d, step("count_again", m))
    assert "may not write reasons" in no(d, step("reason", o, "postponed"))
    assert last(d, step("open", "orders"), step("fill_screen"))["do"] == "full"


# ------------------------------------------------------------------ what waits for a press


def test_a_material_is_ticked_and_nothing_is_excluded(two):
    d = desk()
    knows(d)
    m = of(d, "RM-01")
    said = does(d, "do_steps", title="Leave it out", steps=[step("exclude", m, words=WHY)])
    assert "nothing changes until they press" in said
    there = d.ledger.shown["g1"]["steps"]
    assert [x["do"] for x in there] == ["open", "form", "fill", "fill", "wait"]
    assert there[2]["tick"] == ["RM-01|KG"] and there[3]["why"] == WHY and there[1]["at"] == {"open": "add"}
    assert there[-1]["label"] == "Exclude it, for everybody"
    assert not Excluded.objects.exists() and not Event.objects.filter(what="excluded").exists()
    assert "Everybody reads why" in no(d, step("exclude", m))
    assert "the last step" in no(d, step("exclude", m, words=WHY), step("open", "orders"))
    assert "is not on the list" in no(d, step("count_again", m))


def test_a_material_that_is_excluded_is_found_in_the_list(two):
    d = desk()
    knows(d)
    Excluded.objects.create(code="RM-01", uom="KG", why=WHY, by=User.objects.get(), version=1)
    m = of(d, "RM-01")
    assert "excluded already" in no(d, step("exclude", m, words=WHY))
    there = runs(d, step("open", "settings"), step("count_again", m))
    assert [x["do"] for x in there] == ["open", "form", "wait"] and there[1]["keys"] == ["RM-01|KG"]
    assert Excluded.objects.count() == 1


def test_a_task_and_a_reason_are_filled_in_and_not_written(two):
    d = desk()
    knows(d)
    o = of(d, "P/PCON/00001")
    form, wait = runs(d, step("task", o, "Call about [[M1]]", words="Ask for a day", person="me", due="2026-12-30"))
    assert form["task"] == {
        "title": "Call about RM-01", "words": "Ask for a day", "due": "2026-12-30", "who": d.user.pk,
        "about": {"kind": "order", "key": "P/PCON/00001", "label": "P/PCON/00001"},
    }  # fmt: skip
    assert wait["do"] == "wait" and wait["form"] == "task"
    assert "has not come" in no(d, step("reason", o, "postponed"))
    Order.objects.filter(ref="P/PCON/00001").update(start=d.batch.cutoff - timedelta(days=2))
    form, wait = runs(d, step("reason", o, "postponed", words="The customer asked"))
    assert form["reason"] == {"refs": ["P/PCON/00001"], "choice": "postponed", "words": "The customer asked"}
    assert "is one of: waits" in no(d, step("reason", o, "back"))
    assert "needs the words" in no(d, step("reason", o, "other"))
    assert not Task.objects.exists() and not Note.objects.exists()


# ------------------------------------------------------------------ it plays once


def _asked(c, *some) -> dict:
    return asks(c, "Show me the late orders", calls("do_steps", title="Late orders", steps=[*some]),
                says("I open the late orders.\n\n[[g1]]"))  # fmt: skip


def _ran(c, x, how, status=200, **more) -> dict:
    r = post(c, "/api/ai/ran", key=x["key"], symbol="g1", how=how, **more)
    assert r.status_code == status, r.json()
    return r.json()


def test_the_steps_of_an_answer_play_once(c, two):
    x = _asked(c, step("open", "orders"), step("filter", "view", "late"))
    assert x["answer"]["places"]["g1"]["what"] == "run" and x["did"] == {}
    assert _ran(c, x, "done", 409, steps=1)["code"] == "gone"  # it has to begin first
    _ran(c, x, "begun")
    assert _ran(c, x, "begun", 409)["code"] == "ran"  # another window, or a reload
    talk = _ran(c, x, "stopped", steps=1)
    assert {k: v for k, v in talk["asks"][-1]["did"]["g1"].items() if k != "at"} == {"ran": "stopped", "steps": 1}
    _ran(c, x, "begun", again=True)  # the person pressed “Run again”
    _ran(c, x, "done", steps=2)
    assert _ran(c, x, "done", 404, steps=9)["code"] == "gone"
    for wrong in ({"how": "publish"}, {"how": "done", "steps": "x"}, {"how": "begun", "again": 1}):
        assert post(c, "/api/ai/ran", **{"key": x["key"], "symbol": "g1"} | wrong).status_code == 400
    # A press under a proposal does not reach them, and nobody else finds them.
    assert post(c, "/api/ai/do", key=x["key"], symbol="g1", yes=True).status_code == 404
    other = signed_in("chief", is_superuser=True)
    assert post(other, "/api/ai/ran", key=x["key"], symbol="g1", how="begun").status_code == 404


def test_steps_for_another_plan_are_not_carried_out(c, two):
    x = _asked(c, step("open", "orders"))
    of = Ask.objects.get()
    of.answer["plan"]["revision"] -= 1
    of.save()
    assert _ran(c, x, "begun", 409)["code"] == "other_plan"
    assert Ask.objects.get().did == {}


# ------------------------------------------------------------------ who did it


def test_the_activity_says_that_the_assistant_helped(c, two):
    plan = Site.objects.select_related("active").get()
    given = {"codes": [{"code": "RM-01", "uom": "KG"}], "why": WHY, "version": 0}
    given |= {"revision": plan.revision, "written": plan.active.written}
    r = c.post("/api/excluded", json.dumps(given), "application/json", headers={"Nexus-Helped": "1"})
    assert r.status_code == 200, r.json()
    post(c, "/api/excluded/back", codes=given["codes"], version=1)
    back, added = c.get("/api/activity?kind=materials").json()["rows"][:2]
    assert added["did"].endswith(", with Ask AI") and "Ask AI" not in back["did"]
    assert added["who"]["name"] == "planner"
    found = c.get("/api/activity?q=ask+ai+excluded").json()["rows"]
    assert [x["id"] for x in found] == [added["id"]]


def test_the_tool_is_offered_once_and_names_nobody():
    assert [t["name"] for t in TOOLS].count("do_steps") == 1
    assert not any(secret in SYSTEM for secret in SECRETS)
