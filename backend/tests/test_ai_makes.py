"""What the assistant makes and what it lays before a person: files, reports and alerts that come by themselves, tasks,
views, messages, what changed since the plan before, and what would be if. Nothing of it happens without the press of
the person, and no name leaves Nexus on the way."""

import io
import json
import uuid
import zipfile
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
import typst
from django.utils import timezone
from openpyxl import load_workbook

from ai import paper_pdf, papers, regular, reports
from ai.asker import answer
from ai.changes import IDLE, _of_material
from ai.ledger import Ledger
from ai.management.commands.assist import clean_up, take
from ai.models import KEPT_FOR, Ask, Paper, Regular, Talk
from ai.offered import TOOLS, carried_out
from ai.query import ROWS_MOST, Query, Refused, run
from ai.tables import TABLES, Field, Table
from ai.tools import PERIODS_MOST, Desk
from ai.unnamed import Unnamed
from planning.excel import UNKNOWN
from planning.models import Event, Excluded, KeptView, Material, Order, Site, User
from team import notices
from team.models import Grant, Notice, Task
from tests.make import fixture, order_row, receipt_row, stock_row
from tests.test_ai import NOTHING, Made, calls, is_there, says
from tests.test_left_out import exclude, judge
from tests.test_rights import signed_in
from tests.test_server import PASSWORD, person, post, publish

pytestmark = pytest.mark.django_db
FIRST, SECOND = date(2026, 12, 1), date(2026, 12, 2)
SECRETS = ("P/PCON/00001", "P/MO/00002", "P/MO/00003", "RM-01", "RM-02", "Test Vendor", "TEST/IN", "PO-01", "planner")

A = [order_row("P/PCON/00001", date(2026, 12, 3), 8, so="S-A"), order_row("P/MO/00002", date(2026, 12, 5), 7, so="S-B")]
B = [*A, order_row("P/MO/00003", date(2026, 12, 9), 5, code="RM-02", so="S-C")]


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    """The day of the second files, at nine in the morning."""
    now = timezone.make_aware(datetime.combine(SECOND, time(9)))
    monkeypatch.setattr("django.utils.timezone.now", lambda: now)
    return lambda to: monkeypatch.setattr("django.utils.timezone.now", lambda: to)


@pytest.fixture
def c():
    return person()


@pytest.fixture
def one(c):
    publish(c, fixture(orders=A), FIRST.isoformat())
    is_there()


@pytest.fixture
def two(c, one):
    """The day after: a delivery is gone, and there is an order more, of a material that nobody has."""
    publish(c, fixture(orders=B, receipts=[receipt_row("TEST/IN/01", date(2026, 12, 6), 2)],
                       stock=[stock_row("RM-01", 12, 2), stock_row("RM-02", 0, 0)]), SECOND.isoformat())  # fmt: skip


def desk(name="planner") -> Desk:
    return Desk(User.objects.get(username=name), Site.objects.select_related("active").get(), Ledger())


def does(d: Desk, name: str, **given) -> str:
    text, refused = carried_out(d, name, given)
    assert not refused, text
    for secret in SECRETS:
        assert secret not in text, (name, secret)
    return text


def refuses(d: Desk, name: str, **given) -> str:
    text, refused = carried_out(d, name, given)
    assert refused, text
    for secret in SECRETS:
        assert secret not in text, (name, secret)
    return text


def rows(d: Desk, table: str, **more) -> str:
    return does(d, "ask_table", **NOTHING | {"table": table} | more)


def kept(d: Desk, symbol: str) -> dict:
    """The rows of a set as the page has them, by their first column."""
    return {r[0]: r[1:] for r in d.ask(Query.of(d.ledger.sets[symbol])).rows}


SHORT = {"table": "materials", "columns": ["code", "state", "shortage"]}
PART = {
    "title": "Materials", "about": "", "set": "d1", "front": False, "table": True, "columns": [], "under": "",
    "rows": 0, "chart": "none", "labels": "", "values": [], "split": "", "says": "", "points": [], "cards": False,
}  # fmt: skip
REPORT = {
    "title": "Missing", "dated": False, "files": ["excel"], "paper": "as_fits", "headline": "", "below": "",
    "words": "", "figures": [], "decide": "", "parts": [PART],
}  # fmt: skip
KEEP = {"report": "f1", "keep_as": "", "when": "on_days", "days": ["every_day"], "hour": "07:00"}
COUNT = {"set": "d1", "column": "", "label": "materials are asked for", "show": True}


def asks(c, question, *said) -> dict:
    r = post(c, "/api/ai/ask", key=str(uuid.uuid4()), question=question)
    made = Made(*said)
    answer(take(), made)
    for sent in made.sent:
        for secret in SECRETS:
            assert secret not in sent, secret
    x = c.get(f"/api/ai/talks/{r.json()['key']}").json()["asks"][-1]
    assert x["state"] == "done", x
    return x


def presses(c, x, symbol="p1", yes=True, status=200) -> dict:
    r = post(c, "/api/ai/do", key=x["key"], symbol=symbol, yes=yes)
    assert r.status_code == status, r.json()
    return r.json()


# ------------------------------------------------------------------ what changed


def test_what_changed_since_the_plan_before(two):
    d = desk()
    rows(d, "changed_orders", columns=["ref", "what", "before", "now"])
    found = kept(d, "d1")
    assert found["P/MO/00003"][0] == "New" and found["P/MO/00002"][0] == "Worse"
    assert "P/PCON/00001" not in found
    rows(d, "changed_materials", columns=["code", "what", "short_before", "short", "more"])
    found = kept(d, "d2")
    assert found["RM-02"][0] in ("New", "Worse") and found["RM-01"][0] == "Worse"
    # each figure is that of its page
    assert found["RM-01"][2] - found["RM-01"][1] == found["RM-01"][3] > 0


def test_with_one_plan_there_is_nothing_to_compare_with(one):
    assert "no plan before" in refuses(desk(), "ask_table", **NOTHING | {"table": "changed_orders"})


def test_no_name_leaves_by_the_tables_of_two_plans(two):
    d = desk()
    for t in TABLES.values():
        rows(d, t.id, columns=[*t.by_id])


# ------------------------------------------------------------------ files


def test_a_file_is_made_and_only_its_person_takes_it(c, two):
    chart = PART | {"chart": "bars", "labels": "code", "values": ["shortage"], "title": "How much is missing"}
    x = asks(
        c, "Give me Excel and PDF of what is missing",
        calls("ask_table", **NOTHING | SHORT),
        calls("make_report", **REPORT | {"title": "What is missing", "files": ["excel", "pdf"], "figures": [COUNT],
                                         "headline": "Of [[M1]] too little is there", "parts": [chart, PART]}),
        says("Here it is.\n\n[[f1]]"),
    )  # fmt: skip
    put = x["answer"]["places"]["f1"]
    assert (put["what"], put["files"]) == ("paper", ["excel", "pdf"])
    r = c.get(f"/api/ai/papers/{put['paper']}.xlsx")
    assert r.status_code == 200 and r["Content-Disposition"] == 'attachment; filename="What is missing.xlsx"'
    book = load_workbook(io.BytesIO(r.content))
    text = "\n".join(str(v) for s in book for row in s.iter_rows(values_only=True) for v in row)
    for there in ("RM-01", "RM-02", "What is missing", "too little is there"):
        assert there in text, there
    assert "[[" not in text
    r = c.get(f"/api/ai/papers/{put['paper']}.pdf")
    assert r.status_code == 200 and r.content.startswith(b"%PDF")
    taken = Event.objects.filter(what="exported", target="assistant")
    assert taken.count() == 2 and "RM-01" not in json.dumps([e.detail for e in taken])
    # Another Super Admin does not find it, and whoever may not take files out is turned away.
    other = signed_in("chief", is_superuser=True)
    assert other.get(f"/api/ai/papers/{put['paper']}.xlsx").status_code == 404
    assert [x["title"] for x in c.get("/api/ai/mine").json()["papers"]] == ["What is missing"]
    assert other.get("/api/ai/mine").json()["papers"] == []


def test_a_file_that_nobody_asked_for_is_not_there(c, two):
    d = desk()
    rows(d, **SHORT)
    does(d, "make_report", **REPORT)
    key = Paper.objects.get().key
    assert c.get(f"/api/ai/papers/{key}.xlsx").status_code == 200
    assert c.get(f"/api/ai/papers/{key}.pdf").status_code == 404


def test_who_may_not_take_files_out_gets_none(c, two):
    reader = signed_in("omar", "assistant")
    d = desk("omar")
    rows(d, **SHORT)
    for tool, given in (
        ("make_report", REPORT),
        ("propose_report", KEEP),
        ("make_again", {"report": "f1", "files": []}),
    ):
        assert "may not take files out" in refuses(d, tool, **given)
    assert Paper.objects.count() == 0
    assert reader.get(f"/api/ai/papers/{uuid.uuid4()}.xlsx").status_code == 403


def test_a_figure_by_hand_does_not_come_into_a_file(two):
    d = desk()
    rows(d, **SHORT)
    assert "by hand" in refuses(d, "make_report", **REPORT | {"headline": "There are 12 of them"})
    assert "by hand" in refuses(d, "make_report", **REPORT | {"title": "The worst 5"})
    assert "[[k1]]" in refuses(d, "make_report", **REPORT | {"headline": "[[a1]] are missing"})
    assert "no figure [[k2]]" in refuses(d, "make_report", **REPORT | {"headline": "[[k2]]", "figures": [COUNT]})
    assert "no set" in refuses(d, "make_report", **REPORT | {"parts": [PART | {"set": "d9"}]})


# ------------------------------------------------------------------ a report as the person wants it


def book_of(d: Desk, symbol: str):
    return load_workbook(io.BytesIO(Paper.objects.get(key=d.ledger.shown[symbol]["paper"]).excel))


def cells(sheet) -> list:
    return [v for row in sheet.iter_rows(values_only=True) for v in row if v is not None]


def test_a_report_has_the_name_that_the_person_gave_it(c, two):
    """Letter for letter, in any language and with its numbers; and what no file can be called is left out."""
    d = desk()
    rows(d, **SHORT)
    d.ledger.typed.append("اعمل تقرير اسمه «متابعة الأسبوع 52» و تقرير تاني: Week 52: A/B")
    for title, name in (("متابعة الأسبوع 52", "متابعة الأسبوع 52"), ("Week 52: A/B", "Week 52 A B")):
        does(d, "make_report", **REPORT | {"title": title})
        of = Paper.objects.order_by("-pk").first()
        assert (of.title, papers.file_name(of)) == (title, name)
    does(d, "make_report", **REPORT | {"dated": True})
    assert papers.file_name(Paper.objects.order_by("-pk").first()) == "Missing 02 Dec 2026"
    assert "letter for letter" in refuses(d, "make_report", **REPORT | {"title": "متابعة الشهر"})


def test_the_parts_the_columns_and_their_order_are_those_that_were_asked_for(two):
    d = desk()
    rows(d, "materials", columns=["code", "name", "state", "demand", "shortage"])
    part = PART | {"title": "By state", "columns": [{"column": "shortage", "head": "To buy"},
                                                    {"column": "code", "head": ""}], "under": "state"}  # fmt: skip
    does(d, "make_report", **REPORT | {"parts": [part, PART | {"title": "All of them"}]})
    book = book_of(d, "f1")
    assert book.sheetnames == ["Summary", "By state", "All of them"]
    heads = [x.value for x in book["By state"][5]]
    assert heads == ["State", "To buy", "Material Code", "UoM"]  # no quantity without its unit
    assert {"RM-01", "RM-02"} <= {*cells(book["By state"])}
    assert "no column" in refuses(d, "make_report", **REPORT | {"parts": [PART | {"under": "supplier"}]})


@pytest.mark.parametrize("kind", ["bars", "lying", "line", "area", "ring", "stacked", "lying_stacked"])
def test_every_chart_is_drawn_in_both_files(two, kind):
    d = desk()
    rows(d, "readiness", group_by=["month", "state"], measures=[{"how": "count", "column": ""}])
    rows(d, "readiness", group_by=["state"], measures=[{"how": "count", "column": ""}])
    split = kind != "ring"
    part = PART | {"title": "Orders", "set": "d1" if split else "d2", "front": True, "chart": kind, "values": ["count"],
                   "labels": "month" if split else "state", "split": "state" if split else ""}  # fmt: skip
    does(d, "make_report", **REPORT | {"files": ["excel", "pdf"], "parts": [part]})
    of = Paper.objects.get()
    assert bytes(of.pdf).startswith(b"%PDF")
    with zipfile.ZipFile(io.BytesIO(of.excel)) as z:
        assert "xl/charts/chart1.xml" in z.namelist()
    if split:  # each month a row, each state a column, and what they come to together
        told = [*book_of(d, "f1")["Orders"].iter_rows(min_row=5, values_only=True)]
        assert told[0][0] == "Month of Start" and told[0][-1] == "All" and "Uncovered Shortage" in told[0]
        assert (
            sum(row[-1] for row in told[1:] if row[0] != "Total of the rows shown")
            == Order.objects.filter(batch=d.batch).count()
        )


def test_time_runs_from_left_to_right_in_a_chart(two):
    d = desk()
    does(d, "find", text="RM-01")
    rows(d, "projection", columns=["month", "closing"], where=[{"column": "code", "op": "is", "values": ["M1"]}],
         sort_by="month")  # fmt: skip
    does(d, "draw", set="d1", title="Balance", kind="line", labels="month", values=["closing"], split="")
    labels = d.ledger.shown["c1"]["labels"]
    assert len(labels) == 6 and labels == sorted(labels)


def test_what_is_below_zero_is_no_part_of_a_whole(two):
    """Neither in the conversation nor in a file: the bars would lie over each other."""
    d = desk()
    does(d, "find", text="RM-01")
    rows(d, "projection", columns=["month", "demand", "closing"], sort_by="month")
    chart = {"set": "d1", "title": "Balance", "labels": "month", "values": ["demand", "closing"], "split": ""}
    with pytest.raises(AssertionError, match="below 0"):
        does(d, "draw", **chart, kind="stacked")


def test_more_of_the_same_state_has_a_word_of_its_own():
    said = [_of_material(a, b, more) for a, b, more in (
        ("Runs short", "Runs short", 5), ("Runs short", "Runs short", -5), ("Enough", "Runs short", 5),
        ("Runs short", "Enough", -5), ("Runs short", "Runs short", None), ("", "Enough", None), ("Runs short", "", None), (IDLE, "Enough", None),
        ("Enough", IDLE, None), (IDLE, "Runs short", None))]  # fmt: skip
    assert said == [
        "More missing",
        "Less missing",
        "Worse",
        "Better",
        "Another day",
        "New",
        "Gone",
        "New",
        "Gone",
        "Worse",
    ]


@pytest.mark.parametrize("down", [True, False])
def test_the_figures_of_a_split_chart_stand_beside_their_own_month(c, clock, down):
    """Sorted either way, the sheet and the chart say the same of every month."""
    orders = [order_row(f"P/MO/1000{i}", date(2026, 12, 5) + timedelta(days=31 * m), 7, so=f"S-{i}")
              for i, m in enumerate((0, 1, 1, 2, 2, 2, 3))]  # fmt: skip
    publish(c, fixture(orders=orders), FIRST.isoformat())
    d = desk()
    rows(d, "readiness", group_by=["month", "state"], measures=[{"how": "count", "column": ""}], sort_by="month",
         largest_first=down)  # fmt: skip
    part = PART | {"title": "Orders", "chart": "stacked", "values": ["count"], "labels": "month", "split": "state"}
    does(d, "make_report", **REPORT | {"parts": [part]})
    there = [
        r
        for r in book_of(d, "f1")["Orders"].iter_rows(min_row=5, values_only=True)
        if r[0] != "Total of the rows shown"
    ]
    months = {r[0].date(): sum(x or 0 for x in r[1:-1]) for r in there[1:]}
    assert months == {date(2026, 12, 1): 1, date(2027, 1, 1): 2, date(2027, 2, 1): 3, date(2027, 3, 1): 1}
    drawn = papers.make(d.site, d.user, Paper.objects.get().recipe, d)  # and once more, from what is kept
    assert bytes(drawn.excel)[:2] == b"PK"


def test_a_chart_that_would_mislead_is_refused(two):
    d = desk()
    rows(d, "materials", columns=["code", "closing"])
    ring = PART | {"chart": "ring", "labels": "code", "values": ["closing"]}
    assert "below 0" in refuses(d, "make_report", **REPORT | {"parts": [ring]})
    assert "needs a chart" in refuses(d, "make_report", **REPORT | {"parts": [PART | {"front": True}]})


def test_a_report_is_changed_by_a_sentence_and_asked_for_by_its_name(c, two):
    d = desk()
    rows(d, "materials", columns=["code", "shortage"], where=[{"column": "shortage", "op": "above", "values": ["0"]}])
    d.ledger.typed.append("Call it Weekly 7")
    does(d, "make_report", **REPORT | {"title": "Weekly 7", "figures": [COUNT], "headline": "[[k1]] are missing"})
    assert d.ledger.faults("Weekly 7 is ready.") == [] and d.ledger.faults("All 7 are ready.")
    # Another conversation, on another day: the name leads to the set-up, and its sets can be asked anew.
    d = desk()
    assert "R1 | Weekly 7 | made on" in does(d, "my_reports", report="")
    said = does(d, "my_reports", report="R1")
    assert "d1: table materials; where shortage above 0" in said and "headline: “[[k1]] are missing”" in said
    again = REPORT | {"title": "Weekly 7", "figures": [COUNT], "headline": "[[k1]] are missing", "files": ["pdf"]}
    does(d, "make_report", **again)
    does(d, "make_again", report="R1", files=["excel"])
    assert Paper.objects.filter(title="Weekly 7").count() == 3
    assert "no report" in refuses(d, "make_again", report="R9", files=[])
    # What somebody else has is not there.
    signed_in("chief", is_superuser=True)
    assert "Weekly" not in does(desk("chief"), "my_reports", report="")


def test_no_name_leaves_with_a_set_up(two):
    d = desk()
    does(d, "find", text="RM-01")
    rows(d, "materials", columns=["code", "shortage"], where=[{"column": "code", "op": "is", "values": ["M1"]}])
    d.ledger.typed.append("All of M1")
    does(d, "make_report", **REPORT | {"title": "All of [[M1]]", "headline": "What [[M1]] needs"})
    assert Paper.objects.get().title == "All of RM-01"
    said = does(d, "my_reports", report="f1") + does(d, "my_reports", report="")  # `does` looks for the names
    assert "where code is M1" in said and "All of M1" in said


@pytest.mark.parametrize("wide", [True, False])
def test_the_decisions_find_their_place_wherever_they_begin(two, monkeypatch, wide):
    """On the first page, or all of them on the next one: a place that never settles splits them and spoils the numbers
    of the pages."""
    sent, set_ = [], paper_pdf._set
    monkeypatch.setattr(paper_pdf, "_set", lambda page: sent.append(page) or set_(page))
    d = desk()
    does(d, "my_reports", report="")
    does(d, "make_again", report="R1", files=["pdf"])
    of = json.loads(sent[0]) | {"wide": wide}
    assert of["decide"]
    here = Path(paper_pdf.__file__).parent
    page = {"main.typ": (here / "paper.typ").read_bytes(), "mark.svg": (here / "mark.svg").read_bytes()}
    fonts = typst.Fonts(include_system_fonts=False, include_embedded_fonts=True, font_paths=[str(here / "fonts")])
    for lines in range(0, 40, 2):
        said = of | {"words": of["below"][:1] * lines, "decide": (of["decide"] * 9)[:9]}
        given = page | {"paper.json": json.dumps(said).encode()}
        warned = typst.compile_with_warnings(given, format="pdf", font_paths=fonts, sys_inputs={"close": "n"})[1]
        assert [x.message for x in warned] == [], lines


def test_the_report_of_nexus_itself(c, two):
    d = desk()
    said = does(d, "my_reports", report="")
    assert "R1 | Shortages and orders at risk | Nexus' own" in said
    does(d, "make_again", report="R1", files=[])
    of = Paper.objects.get()
    assert bytes(of.pdf).startswith(b"%PDF")
    text = [str(x) for x in cells(book_of(d, "f1")["Summary"])]
    states = [*Order.objects.filter(batch=d.batch).values_list("status", flat=True)]
    held = sum(x in ("late", "short", "data") for x in states)
    line = next(x for x in text if "cannot start on their day" in x)
    assert line == f"{held} of {len(states)} open orders cannot start on their day as things stand"
    assert any(x.startswith("Buy ") for x in text)


def test_a_state_that_nothing_is_in_today_is_no_fault_of_a_report(two):
    d = desk()
    assert "is called that" in refuses(d, "ask_table", **NOTHING | {
        "table": "materials", "where": [{"column": "state", "op": "is", "values": ["Runs shorter"]}]})  # fmt: skip
    of = Query("materials", where=(("state", "is", ("To check",)),))
    assert papers.figure_of(d, {"query": of.kept(), "column": "", "label": "", "show": True}).said == "0"


# ------------------------------------------------------------------ reports at an hour


def scheduled(c, name="Missing every morning", **more):
    return asks(
        c, "Send me what is missing every day at seven",
        calls("ask_table", **NOTHING | SHORT),
        calls("make_report", **REPORT | {"title": name}),
        calls("propose_report", **KEEP | more),
        says("Press the button and it comes.\n\n[[p1]]"),
    )  # fmt: skip


def test_a_report_comes_at_its_hour_and_only_after_the_press(c, two, clock):
    x = scheduled(c)
    assert Regular.objects.count() == 0 and x["did"] == {}
    talk = presses(c, x)
    presses(c, x)  # a second press does it once
    of = Regular.objects.get()
    assert talk["asks"][-1]["did"]["p1"]["regular"] == of.pk
    assert timezone.localtime(of.next_at).isoformat() == "2026-12-03T07:00:00+03:00"
    assert regular.round_of() == 0
    clock(of.next_at + timedelta(seconds=5))
    assert regular.round_of() == 1 and regular.round_of() == 0
    of.refresh_from_db()
    assert of.last == "sent" and timezone.localtime(of.next_at).day == 4
    told = Notice.objects.get(kind="paper")
    assert told.to == of.user and Paper.objects.order_by("-pk").first().key == uuid.UUID(told.detail["paper"])
    post(c, "/api/sign-in", name="planner", password=PASSWORD)  # it is another day
    r = c.get("/api/notices").json()["rows"][0]
    assert (r["kind"], r["of"]["title"]) == ("paper", "Missing every morning")


def test_a_report_after_every_new_plan(c, two):
    presses(c, scheduled(c, when="after_every_plan", days=[], hour=""))
    assert regular.round_of() == 0  # not of the plan that is in use already
    publish(c, fixture(orders=A), SECOND.isoformat())
    assert regular.round_of() == 1 and regular.round_of() == 0
    assert Regular.objects.get().last == "sent"


def test_a_proposal_that_is_laid_aside_does_nothing(c, two):
    x = scheduled(c)
    presses(c, x, yes=False)
    presses(c, x)
    assert Regular.objects.count() == 0
    presses(c, x, symbol="p7", status=404)
    chief = signed_in("chief", is_superuser=True)
    presses(chief, x, status=404)


def test_a_right_that_was_taken_away_ends_the_reports(c, two, clock):
    omar = signed_in("omar", "assistant", "export")
    presses(omar, scheduled(omar))
    Grant.objects.filter(right="export").delete()
    of = Regular.objects.get()
    clock(of.next_at)
    assert regular.round_of() == 1
    of.refresh_from_db()
    assert of.last == "not_allowed" and Paper.objects.count() == 1 and Notice.objects.count() == 0


def test_a_press_after_the_right_was_taken_away_does_nothing(c, two):
    omar = signed_in("omar", "assistant", "export")
    x = scheduled(omar)
    Grant.objects.filter(right="export").delete()
    presses(omar, x, status=403)
    assert Regular.objects.count() == 0 and Ask.objects.get(key=x["key"]).did == {}


def test_a_report_is_changed_turned_off_and_removed_by_its_person_alone(c, two, clock):
    presses(c, scheduled(c))
    of = Regular.objects.get()
    at = f"/api/ai/regulars/{of.pk}"
    r = post(c, at, version=1, days=[6, 0], hour="06:30").json()["regulars"][0]
    assert (r["days"], r["hour"], r["version"]) == ([0, 6], "06:30", 2)
    assert post(c, at, version=1, on=False).status_code == 409
    assert post(c, at, version=2, days=[9], hour="06:30").status_code == 400
    assert post(c, at, version=2, days=[1], hour="25:30").status_code == 400
    assert post(signed_in("chief", is_superuser=True), at, version=2, remove=True).status_code == 404
    assert post(c, at, version=2, on=False).json()["regulars"][0]["next"] is None
    clock(timezone.now() + timedelta(days=30))
    assert regular.round_of() == 0
    post(c, "/api/sign-in", name="planner", password=PASSWORD)
    assert post(c, at, version=3, now=True).status_code == 409  # it is turned off
    assert post(c, at, version=3, remove=True).json()["regulars"] == []


def test_a_report_is_kept_under_its_name_and_made_when_it_is_asked_for(c, two, clock):
    presses(c, scheduled(c, when="only_when_asked", days=[], hour=""))
    of = Regular.objects.get()
    assert of.asked and regular.said_of(of)["asked"]
    publish(c, fixture(orders=A), SECOND.isoformat())
    assert regular.round_of() == 0  # a new plan is nothing to it
    r = post(c, f"/api/ai/regulars/{of.pk}", version=1, now=True)
    assert r.status_code == 200 and r.json()["regulars"][0]["making"]
    assert regular.round_of() == 1 and regular.round_of() == 0
    of.refresh_from_db()
    assert of.last == "sent" and Notice.objects.filter(kind="paper").count() == 1
    # The same name once more is the same report, changed.
    x = scheduled(c)
    assert ("Replaces", "The report you keep under this name") in [
        (y["field"], y["after"]) for y in x["answer"]["places"]["p1"]["says"]]  # fmt: skip
    presses(c, x)
    now = Regular.objects.get()
    assert (now.pk, now.version, now.asked, now.days) == (of.pk, of.version + 1, False, [*range(7)])
    r = post(c, f"/api/ai/regulars/{of.pk}", version=2, days=[], hour=None, asked=True).json()["regulars"][0]
    assert r["asked"] and r["next"] is None


@pytest.mark.parametrize(
    "days, now, then",
    [
        ([0, 1, 2, 3, 4, 5, 6], "2026-12-02T06:59", "2026-12-02T07:00"),
        ([0, 1, 2, 3, 4, 5, 6], "2026-12-02T07:00", "2026-12-03T07:00"),
        ([2], "2026-12-02T07:00", "2026-12-09T07:00"),  # a Wednesday
        ([6], "2026-12-31T23:59", "2027-01-03T07:00"),
    ],
)
def test_the_next_turn(days, now, then):
    aware = lambda x: timezone.make_aware(datetime.fromisoformat(x))  # noqa: E731
    assert regular.next_after(days, time(7), aware(now)) == aware(then)


def test_one_that_fails_keeps_no_other_waiting(c, two, clock, monkeypatch):
    presses(c, scheduled(c))
    presses(c, scheduled(c, "Another"))
    make, seen = regular.papers.make, []

    def fails(site, user, recipe, *rest):
        seen.append(recipe["title"])
        if len(seen) == 1:
            raise RuntimeError("RM-01")
        return make(site, user, recipe, *rest)

    monkeypatch.setattr(regular.papers, "make", fails)
    clock(Regular.objects.first().next_at)
    assert regular.round_of() == 2
    assert sorted(Regular.objects.values_list("last", flat=True)) == ["failed", "sent"]


# ------------------------------------------------------------------ alerts


def alert(c, **more):
    given = {"title": "Something is missing", "set": "d1", "column": "shortage", "op": "above", "value": "0"} | more
    x = asks(c, "Tell me when something is missing", calls("ask_table", **NOTHING | SHORT),
             calls("propose_alert", **given), says("[[p1]]"))  # fmt: skip
    presses(c, x)
    return x


def test_an_alert_tells_only_of_what_was_not_there_before(c, one):
    x = alert(c)
    assert "above 0" in x["answer"]["places"]["p1"]["says"][0]["after"]
    more = fixture(orders=B)
    publish(c, more, SECOND.isoformat())
    assert regular.round_of() == 1
    of = Notice.objects.get(kind="alert").detail
    assert (of["new"], of["names"]) == (1, ["RM-02"]) and of["all"] >= 1
    publish(c, fixture(orders=[*B, order_row("P/MO/00004", date(2026, 12, 9), 1, code="RM-02", so="S-D")]),
            SECOND.isoformat())  # fmt: skip
    assert regular.round_of() == 1
    assert Notice.objects.filter(kind="alert").count() == 1 and Regular.objects.get().last == "quiet"


def test_an_alert_asks_for_a_column_of_numbers(two):
    d = desk()
    rows(d, **SHORT)
    of = {"title": "Missing", "set": "d1", "op": "above"}
    assert "column of numbers" in refuses(d, "propose_alert", **of, column="code", value="0")
    assert "a number" in refuses(d, "propose_alert", **of, column="shortage", value="many")


def test_an_alert_on_what_changed(c, two):
    d = desk()
    worse = [{"column": "what", "op": "is", "values": ["Worse"]}]
    x = asks(c, "Tell me when an order becomes worse",
             calls("ask_table", **NOTHING | {"table": "changed_orders", "columns": ["ref", "what"], "where": worse}),
             calls("propose_alert", title="Worse", set="d1", column="", op="above", value=""),
             says("[[p1]]"))  # fmt: skip
    presses(c, x)
    publish(c, fixture(orders=[order_row("P/PCON/00001", date(2026, 12, 3), 900, so="S-A"), *B[1:]]),
            SECOND.isoformat())  # fmt: skip
    assert regular.round_of() == 1
    assert "P/PCON/00001" in Notice.objects.get(kind="alert").detail["names"], d


# ------------------------------------------------------------------ tasks, pages and messages


def test_a_task_is_given_by_the_press_and_only_once(c, two):
    x = asks(
        c, "Ask me to call about P/MO/00002",
        calls("propose_task", title="Call about [[O1]]", words="It waits.", person="me", about="O1", due="2026-12-04"),
        says("[[p1]]"),
    )  # fmt: skip
    assert Task.objects.count() == 0
    did = presses(c, x)["asks"][-1]["did"]["p1"]
    presses(c, x)
    t = Task.objects.get()
    assert did["task"] == t.pk
    assert (t.title, t.words, t.about_kind, t.about, t.due) == (
        "Call about P/MO/00002", "It waits.", "order", "P/MO/00002", date(2026, 12, 4))  # fmt: skip


def test_a_task_for_nobody_is_refused(two):
    of = {"title": "Call", "words": "", "about": "", "due": ""}
    assert "not clear who" in refuses(desk(), "propose_task", person="U4", **of)
    assert "is a day" in refuses(desk(), "propose_task", person="me", **of | {"due": "tomorrow"})


def test_a_page_opens_filtered_and_is_kept_when_that_is_wanted(c, two):
    where = [{"column": "state", "op": "is", "values": ["Uncovered Shortage"]}]
    x = asks(c, "Open the orders that nothing covers and keep it",
             calls("ask_table", **NOTHING | {"table": "readiness", "where": where}),
             calls("open_page", set="d1", title="Not covered", save=True), says("[[w1]]\n\n[[p1]]"))  # fmt: skip
    put = x["answer"]["places"]["w1"]
    assert (
        put["page"] == "report-readiness" and put["state"]["at"] == {"state": "Uncovered Shortage"} and not put["left"]
    )
    presses(c, x)
    kept = KeptView.objects.get()
    assert (kept.page, kept.name, kept.state) == ("report-readiness", "Not covered", put["state"])


def test_what_a_page_cannot_filter_by_is_said_without_names(two):
    d = desk()
    does(d, "find", text="RM-01")
    where = [{"column": "code", "op": "is", "values": ["M1"]}, {"column": "shortage", "op": "above", "values": ["1"]}]
    rows(d, **SHORT, where=where)
    assert "shows more" in does(d, "open_page", set="d1", title="Missing", save=False)
    put = d.ledger.shown["w1"]
    assert put["state"]["at"]["q"] == "RM-01" and len(put["left"]) == 1


def test_a_message_to_a_supplier_is_written_and_not_sent(c, two):
    x = asks(
        c, "Write to the supplier of RM-01",
        calls("look_at", symbol="M1"),
        calls("write_message", to="", subject="[[M1]]", text="السلام عليكم،\nمحتاجين [[M1]] بسرعة."),
        says("[[m1]]"),
    )  # fmt: skip
    put = x["answer"]["places"]["m1"]
    assert put["text"] == "السلام عليكم،\nمحتاجين RM-01 بسرعة." and put["title"] == "RM-01"


# ------------------------------------------------------------------ a proposal, twice


def test_a_proposal_that_an_answer_lays_down_again_is_carried_out_once(c, two):
    task = {"title": "Call", "words": "", "person": "me", "about": "", "due": ""}
    first = asks(c, "Ask me to call", calls("propose_task", **task), says("[[p1]]"))
    talk = str(Ask.objects.get(key=first["key"]).talk.key)

    def again(*said):
        post(c, "/api/ai/ask", key=str(uuid.uuid4()), question="Once more?", talk=talk)
        answer(take(), Made(*said))
        return c.get(f"/api/ai/talks/{talk}").json()["asks"][-1]

    second = again(says("It is still here: [[p1]]"))
    did = presses(c, second)["asks"][-1]["did"]["p1"]
    assert presses(c, first)["asks"][0]["did"]["p1"] == did and Task.objects.count() == 1
    # What the same symbol stands for after a new plan is another one.
    Site.objects.update(revision=99)
    presses(c, again(calls("propose_task", **task), says("[[p1]]")))
    assert Task.objects.count() == 2
    # So it is after a fault, with the same plan.
    Talk.objects.update(said=[], ledger={}, revision=0)
    presses(c, again(calls("propose_task", **task), says("[[p1]]")))
    assert Task.objects.count() == 3


# ------------------------------------------------------------------ a material that is excluded


def test_a_material_is_excluded_by_a_sentence_and_a_press_and_comes_back_the_same_way(c, two):
    """The card names the orders that change, and what leaves Nexus is a symbol. From then on nothing that is asked for
    has the material, and nothing that was said before names it."""
    before = asks(c, "What is short?", calls("find", text="RM"), says("[[M2]] is short, and [[M1.name]] is not."))
    assert before["answer"]["places"]["M2"]["label"] == "RM-02"
    alert(c)
    x = asks(
        c, "Exclude RM-02, the workshop buys it",
        calls("propose_exclude", materials=["M1"], why="The workshop buys it"), says("[[p1]]"),
    )  # fmt: skip
    put = x["answer"]["places"]["p1"]
    said = {s["field"]: s["after"] for s in put["says"]}
    assert put["title"] == "RM-02" and said["Material"].startswith("RM-02, ") and said["Why"] == "The workshop buys it"
    assert said["Become No material lines"] == "1: P/MO/00003" and "give" not in put
    assert not Excluded.objects.exists()

    did = presses(c, x)["asks"][-1]["did"]["p1"]
    presses(c, x)
    one = Excluded.objects.get()
    assert (one.code, one.why, one.by.username, did["list"]) == ("RM-02", "The workshop buys it", "planner", 1)
    assert Event.objects.filter(what="excluded").count() == 1
    judge()

    d = desk()
    assert "Nothing in the plan" in does(d, "find", text="RM-02")
    rows(d, **SHORT)
    assert "RM-02" not in kept(d, "d1")
    d.known("What of RM-02?")
    assert "not in the plan" in refuses(d, "propose_exclude", materials=["M2"], why="Again")
    new = {"what": "new_delivery", "of": "M2", "day": "2026-12-09", "quantity": "5"}
    assert "not in the plan" in refuses(d, "what_if", changes=[new])
    then = c.get(f"/api/ai/talks/{Ask.objects.get(key=before['key']).talk.key}")
    assert "RM-02" not in then.content.decode() and "an excluded material" in then.content.decode()
    # Whoever typed the code reads it, and so does whoever excluded it.
    after = asks(c, "What of RM-02?", says("Nexus does not have [[M1]]."))
    assert after["answer"]["places"]["M1"] == {"kind": "material", "label": "RM-02"}
    assert c.get(f"/api/ai/talks/{Ask.objects.get(key=x['key']).talk.key}").json()["asks"][0]["answer"] == x["answer"]

    y = asks(c, "Bring RM-02 back", calls("propose_count_again", materials=["M1"]), says("[[p1]]"))
    put = y["answer"]["places"]["p1"]
    assert put["says"][1] == {"field": "Excluded by", "after": "Pat, 2 Dec 2026: The workshop buys it"}
    presses(c, y)
    judge()
    assert not Excluded.objects.exists() and "Nothing" not in does(desk(), "find", text="RM-02")
    then = c.get(f"/api/ai/talks/{Ask.objects.get(key=before['key']).talk.key}").json()
    assert then["asks"][0]["answer"] == before["answer"]


def test_who_may_not_exclude_is_told_so_and_no_press_does_it(c, two):
    signed_in("rita")
    d = desk("rita")
    does(d, "find", text="RM-02")
    for tool, more in (("propose_exclude", {"why": "x"}), ("propose_count_again", {})):
        assert "may not change" in refuses(d, tool, materials=["M1"], **more)
    x = asks(c, "Exclude RM-02", calls("propose_exclude", materials=["M1"], why="Bought"), says("[[p1]]"))
    User.objects.filter(username="planner").update(is_superuser=False)
    Grant.objects.filter(user__username="planner", right="leave_out").delete()
    Grant.objects.get_or_create(user=User.objects.get(username="planner"), right="assistant")
    assert presses(c, x, status=403)["code"] == "not_allowed" and not Excluded.objects.exists()


def goes_on(c, x, question, *said) -> dict:
    """The next question of the same conversation."""
    talk = str(Ask.objects.get(key=x["key"]).talk.key)
    there = post(c, "/api/ai/ask", key=str(uuid.uuid4()), question=question, talk=talk)
    assert there.status_code == 200, there.json()
    answer(take(), Made(*said))
    return c.get(f"/api/ai/talks/{talk}").json()["asks"][-1]


def test_a_conversation_carries_no_figure_over_an_exclusion(c, two):
    """The plan keeps its number when it is worked out with another list, and its figures are others (R042)."""
    short = calls("ask_table", **NOTHING | SHORT)
    x = asks(c, "How many are short?", short, says("[[a1]] are short."))
    before = x["answer"]["places"]["a1"]["value"]
    x = goes_on(c, x, "Exclude RM-02", calls("propose_exclude", materials=["M1"], why="Bought"), says("[[p1]]"))
    presses(c, x)
    judge()
    # The answer that names the old figure is sent back, since this conversation does not know it any more.
    x = goes_on(c, x, "And now?", says("Still [[a1]]."), short, says("[[a1]] are short."))
    assert x["answer"]["places"]["a1"]["value"] == before - 1


def test_a_proposal_shown_again_after_the_material_came_back_is_refused(c, two):
    x = asks(c, "Exclude RM-02", calls("propose_exclude", materials=["M1"], why="Bought"), says("[[p1]]"))
    presses(c, x)
    judge()
    done, of = Ask.objects.get(key=x["key"]), Excluded.objects.get()
    assert post(c, "/api/excluded/back", codes=[{"code": of.code, "uom": of.uom}], version=1).status_code == 200
    judge()
    Ask.objects.create(talk=done.talk, key=uuid.uuid4(), question="Again", state="done", answer=done.answer)
    presses(c, {"key": str(Ask.objects.latest("pk").key)}, status=409)
    assert not Excluded.objects.exists()


def test_what_a_person_named_after_an_excluded_material_does_not_name_it(c, two, clock):
    """The title of a report and of an alert, in the bell and in a file that is made afterwards."""
    x = asks(
        c, "Send me RM-02 every day at seven", calls("ask_table", **NOTHING | SHORT),
        calls("make_report", **REPORT | {"title": "[[M1]] every morning", "headline": "Watch [[M1]]"}),
        calls("propose_report", **KEEP), says("[[p1]]"),
    )  # fmt: skip
    presses(c, x)
    user = User.objects.get(username="planner")
    told = {"cutoff": "2026-12-02", "table": "materials"}
    notices.from_nexus(
        user, "alert", timezone.now(), title="RM-02 is short", names=["RM-02", "RM-01"], new=2, all=2, **told
    )
    notices.from_nexus(user, "alert", timezone.now(), title="Short", names=["RM-02"], new=1, all=3, **told)
    # Of seven it names three, so something is left of it.
    notices.from_nexus(user, "alert", timezone.now(), title="Many", names=["RM-02"], new=7, all=7, **told)
    assert c.get("/api/notices").json()["unread"] == 3
    exclude(c, ("RM-02", "KG"))
    clock(Regular.objects.get().next_at + timedelta(seconds=5))
    assert regular.round_of() == 1
    c.post("/api/sign-in", json.dumps({"name": "planner", "password": PASSWORD}), content_type="application/json")
    bell = c.get("/api/notices").json()
    assert "RM-02" not in json.dumps(bell) and bell["unread"] == 3
    assert [(n["of"]["title"], n["of"].get("all")) for n in bell["rows"]] == [
        ("an excluded material every morning", None), ("Many", 6), ("an excluded material is short", 1),
    ]  # fmt: skip
    paper = Paper.objects.latest("pk")
    assert papers.file_name(paper).startswith("an excluded material every morning")
    of = zipfile.ZipFile(io.BytesIO(bytes(paper.excel)))
    assert not [n for n in of.namelist() if b"RM-02" in of.read(n)]


def test_a_task_that_names_only_what_is_excluded_goes_with_it(c, two):
    """Also one about an order. One that names another material as well stays."""
    task = {"words": "", "person": "me", "about": "O1", "due": ""}
    for title in ("Buy [[M1]] for [[O1]]", "Buy [[M1]] and [[M2]]"):
        presses(c, asks(c, "RM-02 for P/MO/00002 and RM-01", calls("propose_task", **task | {"title": title}),
                        says("[[p1]]")))  # fmt: skip
    assert [t.then["names"] for t in Task.objects.order_by("pk")] == [["RM-02"], ["RM-01", "RM-02"]]
    exclude(c, ("RM-02", "KG"))
    assert [x["id"] for x in c.get("/api/tasks").json()["rows"]] == [Task.objects.latest("pk").pk]


def test_a_task_about_a_material_goes_with_that_one_alone(c, two):
    """Its words may name another one, which is excluded, and it is about one that counts."""
    presses(c, asks(c, "RM-01 and RM-02", calls("propose_task", title="Use it in place of [[M2]]", words="",
                    person="me", about="M1", due=""), says("[[p1]]")))  # fmt: skip
    exclude(c, ("RM-02", "KG"))
    assert [x["about"]["key"] for x in c.get("/api/tasks").json()["rows"]] == ["RM-01|KG"]


def test_the_button_of_an_old_first_step_leads_to_no_excluded_material(c, two):
    exclude(c, ("RM-02", "KG"))
    step = {"what": "step", "title": "Buy RM-02", "rescue": "", "open": {"kind": "material", "key": "RM-02|KG"}}
    assert Unnamed().of(step) == step | {"title": "Buy an excluded material", "open": None}
    assert Unnamed().of(step | {"open": {"kind": "material", "key": "RM-01|KG"}})["open"]["key"] == "RM-01|KG"


def test_a_change_meanwhile_is_told_and_nothing_is_excluded(c, two):
    x = asks(c, "Exclude RM-02", calls("propose_exclude", materials=["M1"], why="Bought"), says("[[p1]]"))
    Site.objects.update(exclusions=7)
    assert presses(c, x, status=409)["code"] == "changed"
    Site.objects.update(exclusions=0, revision=99)
    assert presses(c, x, status=409)["code"] == "stale"
    assert not Excluded.objects.exists() and Ask.objects.get(key=x["key"]).did == {}
    # While the plan is judged with another list nobody can say what would change.
    d = desk()
    does(d, "find", text="RM-02")
    Site.objects.update(exclusions=8)
    assert "working out" in refuses(d, "propose_exclude", materials=["M1"], why="Bought")
    for why, words in (("", "keeps a reason"), ("x" * 301, "300 letters"), ("الورشة بتشتريها", "in English")):
        assert words in refuses(d, "propose_exclude", materials=["M1"], why=why)
    assert "no symbol of a material" in refuses(d, "propose_exclude", materials=["O1"], why="x")
    assert "nothing to bring back" in refuses(d, "propose_count_again", materials=["M1"])


# ------------------------------------------------------------------ rows that would mislead


def of_rows(monkeypatch, *rows, id="made", **more) -> None:
    """A table with these rows and with every kind of column."""
    of = lambda name: lambda x: x.get(name)  # noqa: E731
    fields = (
        Field("code", "Code", "text", of("code"), hides="M"), Field("uom", "UoM", "text", of("uom")),
        Field("month", "Month", "month", of("month")), Field("day", "Day", "date", of("day")),
        Field("qty", "Quantity", "number", of("qty")), Field("stock", "Stock", "number", of("stock"), still="month"),
        Field("state", "State", "text", of("state")),
    )  # fmt: skip
    monkeypatch.setitem(TABLES, id, Table(id, "One", "Page", ("row", "rows"), lambda _: rows, fields))


DAY = date(2026, 12, 5)


def test_a_day_in_words_is_earlier_than_every_day(monkeypatch):
    of_rows(monkeypatch, {"code": "A", "day": "as soon as possible"}, {"code": "B", "day": DAY}, {"code": "C"},
            {"code": "D", "day": UNKNOWN})  # fmt: skip
    at = "2026-12-05"
    for op, those in (
        ("below", "A"),
        ("at_most", "AB"),
        ("above", ""),
        ("at_least", "B"),
        ("is", "B"),
        ("is_not", "A"),
    ):
        found = run(Query("made", where=(("day", op, (at,)),), show=("code",)), None)
        assert "".join(x[0] for x in found.rows) == those, op
    row = run(Query("made", measures=(("min", "day"), ("max", "day"))), None).rows[0]
    assert [x.value for x in row] == ["as soon as possible", DAY] and row[0].rows == 1


def test_quantities_of_two_units_and_a_stock_of_two_months_are_never_added_up(monkeypatch):
    of_rows(monkeypatch, {"code": "A", "uom": "KG", "qty": 2, "stock": 5, "month": DAY},
            {"code": "A", "uom": "M", "qty": 3, "stock": 5, "month": DAY})  # fmt: skip
    rows = run(Query("made", measures=(("sum", "qty"),)), None).rows
    assert sorted(rows, key=str) == [[Decimal(2), "KG"], [Decimal(3), "M"]] or len(rows) == 2
    with pytest.raises(Refused, match="more than once"):
        run(Query("made", measures=(("sum", "stock"),)), None)
    assert run(Query("made", by=("month",), measures=(("sum", "stock"),)), None).rows


def test_what_a_total_leaves_out_is_said_wherever_it_stands(two, monkeypatch):
    of_rows(monkeypatch, {"code": "RM-01", "uom": "KG", "qty": 2, "state": "Open"},
            {"code": "RM-02", "uom": "KG", "qty": UNKNOWN, "state": "Open"},
            {"code": "RM-03", "uom": "KG", "qty": 5, "state": "Closed"})  # fmt: skip
    d = desk()
    total = {"group_by": ["uom"], "measures": [{"how": "sum", "column": "qty"}]}
    said = rows(d, "made", **total)
    a = next(k for k, x in d.ledger.figures.items() if x.get("without"))
    assert "without 1 rows" in said
    for how, figures in (("sum", [a, a]), ("difference", [a, a]), ("percent", [a, a])):
        assert "without 2 rows" in does(d, "work_out", how=how, figures=figures)
    left = "7 KG (without 1 row that is not known)"
    does(d, "write_message", to="", subject="Copper", text=f"We need [[{a}]].")
    assert d.ledger.shown["m1"]["text"] == f"We need {left}."
    figure = COUNT | {"column": "sum_qty", "label": "are open"}
    by_state = rows(d, "made", **total | {"group_by": ["state", "uom"]})
    chart = {"chart": "bars", "labels": "state", "values": ["sum_qty"], "set": "d2", "front": True, "about": "Two."}
    recipe = reports.recipe_of(d, REPORT | {
        "headline": "[[k1]] are open", "figures": [figure], "parts": [PART | chart]})  # fmt: skip
    of = papers.content(d, recipe)
    assert of.headline == f"{left} are open" and "without 1 rows" in by_state
    assert of.sections[0].about == "Two. Not in the chart: 1 row whose figure is not known"
    does(d, "draw", set="d2", title="Open", kind="bars", labels="state", values=["sum_qty"], split="")
    assert d.ledger.shown["c1"]["about"] == "Not in the chart: 1 row whose figure is not known"


def test_no_question_takes_more_than_a_file_has_room_for(two, monkeypatch):
    of_rows(monkeypatch, *({"code": str(i), "qty": i} for i in range(ROWS_MOST + 5)))
    assert len(run(Query("made", limit=10**9), None).rows) == ROWS_MOST
    d = desk()
    for i in range(PERIODS_MOST):
        rows(d, "materials", months=i + 1)
    assert "different periods" in refuses(d, "ask_table", **NOTHING | {"table": "materials", "months": 9})


# ------------------------------------------------------------------ alerts, whatever they show


def told_of(monkeypatch, query: Query, *rounds, column="", id="made"):
    """How many rows are new in each round, as an alert has them."""
    seen, out = set(), []
    for revision, rows in enumerate(rounds):
        of_rows(monkeypatch, *rows, id=id)
        monkeypatch.setattr(Table, "tells", property(lambda _: ("code", "uom", "month")))
        d = desk()
        d.site.revision = revision
        now = [k for k, _ in regular.fitting(d, {"query": query.kept(), "column": column, "op": "above", "value": "0"})]
        out.append(len({*now} - seen))
        assert len(now) == len({*now})
        seen = {*now}
    return out


def test_an_alert_knows_its_rows_whatever_columns_are_shown(two, monkeypatch):
    a, b = (
        {"code": "A", "uom": "KG", "month": DAY, "state": "x"},
        {"code": "B", "uom": "KG", "month": DAY, "state": "x"},
    )
    later = a | {"month": date(2027, 1, 1)}
    for show in ((), ("state",), ("code",)):
        assert told_of(monkeypatch, Query("made", show=show), [a], [a, b], [a, b], [b, later]) == [1, 1, 0, 1]
    assert told_of(monkeypatch, Query("made", by=("state", "month")), [a], [a, b], [a, later]) == [1, 0, 1]
    assert told_of(monkeypatch, Query("made", measures=(("sum", "qty"),)), [a | {"qty": 0}], [a | {"qty": 2}],
                   [a | {"qty": 3}], column="sum_qty") == [0, 1, 0]  # fmt: skip
    assert told_of(monkeypatch, Query("made"), [a], [a, a], [a, a]) == [1, 1, 0]  # two lines that bear the same


def test_what_changed_with_a_plan_is_news_with_every_plan(two, monkeypatch):
    a = {"code": "A", "uom": "KG", "month": DAY}
    assert told_of(monkeypatch, Query("changed_made"), [a], [a], id="changed_made") == [1, 1]


def test_every_table_says_what_tells_its_rows_apart(two):
    for of in TABLES.values():
        assert {*of.tells} <= {*of.by_id}, of.id


def test_an_alert_over_more_rows_than_it_can_look_at_is_refused(two, monkeypatch):
    of_rows(monkeypatch, *({"code": str(i), "qty": i} for i in range(ROWS_MOST + 5)))
    d = desk()
    rows(d, "made")
    of = {"title": "Many", "set": "d1", "column": "qty", "op": "above", "value": "0"}
    assert "Filter the set" in refuses(d, "propose_alert", **of)


# ------------------------------------------------------------------ what is kept, on a later day


def test_a_first_month_that_has_passed_does_not_end_a_report(c, two, clock):
    d = desk()
    rows(d, "materials", from_month="2026-12", months=3)
    recipe = reports.recipe_of(d, REPORT | {"figures": [COUNT]})
    kept_for = papers.of_now(recipe, date(2027, 1, 4))
    assert [x["query"]["start"] for x in (*kept_for["figures"], *kept_for["parts"])] == ["", ""]
    assert kept_for["parts"][0]["query"]["months"] == 3
    assert papers.of_now(recipe, date(2026, 12, 30)) == recipe


def test_a_report_from_before_there_were_slides_is_kept_under_another_name(two):
    d = desk()
    rows(d, "materials")
    does(d, "make_report", **REPORT)
    paper = Paper.objects.get()
    for x in paper.recipe["parts"]:
        del x["says"], x["points"], x["cards"]
    paper.save(update_fields=["recipe"])
    does(d, "propose_report", **KEEP | {"keep_as": "Every Monday"})
    assert d.ledger.shown["p1"]["title"] == "Every Monday"


def test_a_name_that_is_gone_from_the_plan_does_not_leave_with_a_kept_report(c, two):
    d = desk()
    does(d, "find", text="P/MO/00003")
    rows(d, "readiness")
    d.ledger.typed.append("What O1 waits for")
    does(d, "make_report", **REPORT | {"title": "What [[O1]] waits for", "set": "d1"})
    assert Paper.objects.get().title == "What P/MO/00003 waits for"
    for orders in (A, [*A, order_row("P/MO/00005", date(2026, 12, 9), 1, so="S-E")]):  # nor has the plan before
        publish(c, fixture(orders=orders), SECOND.isoformat())
    said = does(d := desk(), "my_reports", report="")  # `does` looks for the names
    assert "What O1 waits for" in said
    assert "What O1 waits for" in does(d, "my_reports", report="R1")


def test_an_order_that_went_with_the_last_files_is_still_hidden(c, two):
    publish(c, fixture(orders=A), SECOND.isoformat())
    d = desk()
    assert d.known("Where is P/MO/00003?") == "Where is O1?"
    assert d.said("Wire for P/MO/00003") == "Wire for O1"


def test_a_sheet_with_an_apostrophe_keeps_its_chart_and_its_links(two):
    d = desk()
    rows(d, "materials", columns=["code", "demand", "uom"])
    d.ledger.typed.append("Supplier's parts")
    part = {"title": "Supplier's parts", "chart": "bars", "labels": "code", "values": ["demand"]}
    does(d, "make_report", **REPORT | {"parts": [PART | part]})
    with zipfile.ZipFile(io.BytesIO(bytes(Paper.objects.get().excel))) as z:
        text = "".join(z.read(x).decode() for x in z.namelist() if x.endswith(".xml"))
    assert "'Supplier''s parts'!" in text or "&#39;Supplier&#39;&#39;s parts&#39;!" in text
    assert "'Supplier's parts'!" not in text


def test_a_report_that_is_being_made_says_so_and_a_second_press_makes_no_second(c, two, clock, monkeypatch):
    presses(c, scheduled(c))
    of, seen = Regular.objects.get(), []
    make = papers.make

    def slow(*a, **k):
        seen.append(regular.said_of(Regular.objects.get()))
        post(c, f"/api/ai/regulars/{of.pk}", version=1, now=True)
        return make(*a, **k)

    monkeypatch.setattr("ai.regular.papers.make", slow)
    post(c, f"/api/ai/regulars/{of.pk}", version=1, now=True)
    assert regular.round_of() == 1 and regular.round_of() == 0
    assert (seen[0]["making"], seen[0]["last"]) == (True, "")
    of.refresh_from_db()
    assert (regular.said_of(of)["making"], of.last) == (False, "sent")
    Regular.objects.update(last="making")  # its container was stopped in the middle
    clock(timezone.now() + timedelta(minutes=16))
    now = regular.said_of(Regular.objects.get())
    assert (now["making"], now["last"]) == (False, "failed")


def test_so_many_files_are_made_within_a_day(c, two, monkeypatch):
    monkeypatch.setattr(papers, "DAY_MOST", 1)
    presses(c, scheduled(c))
    r = post(c, f"/api/ai/regulars/{Regular.objects.get().pk}", version=1, now=True)
    assert r.status_code == 409 and r.json()["code"] == "many"
    d = desk()
    rows(d, **SHORT)
    assert "within a day" in refuses(d, "make_report", **REPORT)


def test_a_material_in_two_units_has_no_unit_of_its_own(c, one):
    publish(c, fixture(orders=[*A, order_row("P/MO/00003", date(2026, 12, 9), 5, uom="M", so="S-C")]),
            SECOND.isoformat())  # fmt: skip
    d = desk()
    does(d, "find", text="RM-01")
    assert "two units" in refuses(d, "propose_task", title="Call", words="", person="me", about="M1", due="")


def test_a_supplier_of_no_plan_is_refused_kindly(two):
    d = desk()
    said = refuses(d, "ask_table", **NOTHING | {
        "table": "materials", "where": [{"column": "name", "op": "is", "values": ["Nothing"]}]})  # fmt: skip
    assert "is called that" in said


# ------------------------------------------------------------------ what if


def test_a_new_delivery_counts_wherever_the_others_come_from(c, one):
    """Of a material whose deliveries so far come from somewhere else, and are not counted for that."""
    from_afar = receipt_row("TEST/IN/01", date(2026, 12, 6), 2, code="RM-02") | {
        "Source Location": "Partner Locations/Elsewhere"}  # fmt: skip
    publish(c, fixture(orders=B, receipts=[from_afar], stock=[stock_row("RM-01", 12, 2), stock_row("RM-02", 0, 0)]),
            SECOND.isoformat())  # fmt: skip
    d = desk()
    does(d, "find", text="RM-02")
    told(d, {"what": "new_delivery", "of": "M1", "day": "2026-12-03", "quantity": "500"})
    assert figures(d)["Not covered then, RM-02"] == 0
    refuses(d, "what_if", changes=[{"what": "new_delivery", "of": "M1", "day": "2026-12-03", "quantity": "1e12"}])


def told(d, *changes):
    empty = {"day": "", "quantity": ""}
    return does(d, "what_if", changes=[empty | x for x in changes])


def figures(d) -> dict:
    return {x["of"]: x["value"] for x in d.ledger.figures.values()}


def test_all_that_is_made_is_in_english(two):
    """The owner, 25 December 2026. Only an answer, and a message for a supplier who reads it, may be in Arabic."""
    d, said = desk(), "النواقص"
    does(d, "ask_table", **NOTHING | {"table": "materials"})
    task = {"title": "Call", "words": "", "person": "me", "about": "", "due": ""}
    alert = {"title": said, "set": "d1", "column": "", "op": "anything", "value": ""}
    chart = {"title": said, "set": "d1", "kind": "bars", "labels": "code", "values": ["demand"],
             "split": ""}  # fmt: skip
    for name, given in (
        ("make_report", REPORT | {"title": said}), ("make_report", REPORT | {"words": said}),
        ("make_report", REPORT | {"headline": said}), ("make_report", REPORT | {"parts": [PART | {"title": said}]}),
        ("make_report", REPORT | {"figures": [COUNT | {"label": said}]}), ("draw", chart), ("propose_alert", alert),
        ("propose_task", task | {"title": said}), ("propose_task", task | {"words": said}),
        ("open_page", {"set": "d1", "title": said, "save": True}),
    ):  # fmt: skip
        assert "in English" in refuses(d, name, **given), name


def test_what_if_works_out_and_changes_nothing(two):
    held = lambda: [*Order.objects.order_by("pk").values(), *Material.objects.order_by("pk").values()]  # noqa: E731
    before, revision = held(), Site.objects.get().revision
    d = desk()
    does(d, "find", text="RM-01")
    told(d, {"what": "new_delivery", "of": "M1", "day": "2026-12-03", "quantity": "500"})
    assert figures(d)["Orders in a better state"] == 1 and figures(d)["Orders in a worse state"] == 0
    assert figures(d)["Not covered then, RM-01"] == 0
    assert held() == before and Site.objects.get().revision == revision


def test_what_if_a_delivery_an_order_or_a_hold_is_another(two):
    d = desk()
    for text in ("P/PCON/00001", "RM-01"):
        does(d, "find", text=text)
    told(d, {"what": "order_left_out", "of": "O1"})
    assert figures(d)["Orders in a better state"] == 1
    d = desk()
    does(d, "find", text="RM-01")
    assert "released" not in told(d, {"what": "hold_released", "of": "M1"})  # its words would hold the code
    d = desk()
    does(d, "find", text="P/PCON/00001")
    told(d, {"what": "order_starts", "of": "O1", "day": "2026-12-20"})
    assert figures(d)["Start, P/PCON/00001"] == "2026-12-20"


def test_long_lists_share_the_paper_and_say_what_is_not_there(two):
    """What sets a page takes memory by the cell, so a report has only so many of them."""
    part = {"about": "", "front": False, "table": True, "columns": [], "under": "", "rows": 1000, "chart": None}
    parts = [part | {"title": x, "query": Query(table=x).kept()} for x in ("requirements", "materials", "readiness")]
    needs, materials, orders = papers.content(desk(), reports.BRIEF | {"parts": parts}).sections
    for of, stand, total in ((needs, 30, 30), (materials, 5000, 58_523), (orders, 5000, 5000)):
        of.rows, of.total = of.rows[:1] * stand, total
    of_needs, of_materials, of_orders = paper_pdf._room([needs, materials, orders])
    assert of_needs >= 30 and 100 < of_materials < 1000 and 100 < of_orders < 1000

    said = paper_pdf._section(materials, True, of_materials)
    assert sum(len(g["rows"]) for g in said["groups"]) == of_materials
    first = f"The first {of_materials} of 58,523 materials stand here. The first 5,000 stand in the Excel file."
    assert first in said["note"]
    assert "All of it stands in the Excel file." in paper_pdf._section(orders, True, of_orders)["note"]
    assert "stand here" not in paper_pdf._section(needs, True, of_needs)["note"]


@pytest.mark.parametrize(
    "value, says",
    [("0.025", "0.03"), ("0.005", "0.01"), ("1234.565", "1,234.57"), ("-0.025", "−0.03"), ("0.004", "< 0.01"),
     ("-0.004", "> −0.01"), ("-2", "−2"), ("1500", "1,500"), ("2.50", "2.5")],
)  # fmt: skip
def test_a_quantity_in_a_file_is_rounded_as_on_the_page(value, says):
    """frontend/src/quantity.ts: a half goes away from zero."""
    assert papers.number(Decimal(value)) == says


def test_what_if_refuses_what_it_cannot_do(two):
    d = desk()
    does(d, "find", text="RM-01")
    of = {"day": "", "quantity": "", "of": "M1"}
    assert "needs a day" in refuses(d, "what_if", changes=[of | {"what": "new_delivery"}])
    assert "above 0" in refuses(d, "what_if", changes=[of | {"what": "new_delivery", "day": "2026-12-09"}])
    assert "order_starts is of order" in refuses(d, "what_if", changes=[of | {"what": "order_starts"}])
    assert "One to" in refuses(d, "what_if", changes=[])


# ------------------------------------------------------------------ all of it


def test_every_tool_says_every_field_and_allows_no_other():
    def look(schema):
        if schema.get("type") == "object":
            assert schema["additionalProperties"] is False and set(schema["required"]) == {*schema["properties"]}
        for x in (*schema.get("properties", {}).values(), *([schema["items"]] if "items" in schema else [])):
            look(x)

    for tool in TOOLS:
        assert tool["strict"] is True
        look(tool["input_schema"])


def test_files_are_kept_as_long_as_the_questions(c, two, clock):
    d = desk()
    rows(d, **SHORT)
    does(d, "make_report", **REPORT)
    Paper.objects.update(at=timezone.now())
    clean_up()
    assert Paper.objects.count() == 1
    clock(timezone.now() + KEPT_FOR + timedelta(minutes=1))
    clean_up()
    assert Paper.objects.count() == 0
