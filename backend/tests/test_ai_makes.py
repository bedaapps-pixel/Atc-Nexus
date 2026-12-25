"""What the assistant makes and what it lays before a person: files, reports and alerts that come by themselves, tasks,
views, messages, what changed since the plan before, and what would be if. Nothing of it happens without the press of
the person, and no name leaves Nexus on the way."""

import io
import json
import uuid
import zipfile
from datetime import date, datetime, time, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from openpyxl import load_workbook

from ai import paper_pdf, papers, regular, reports
from ai.asker import answer
from ai.ledger import Ledger
from ai.management.commands.assist import clean_up, take
from ai.models import KEPT_FOR, Ask, Paper, Regular
from ai.offered import TOOLS, carried_out
from ai.query import Query
from ai.tables import TABLES
from ai.tools import Desk
from planning.models import Event, KeptView, Material, Order, Site, User
from team.models import Grant, Notice, Task
from tests.make import fixture, order_row, receipt_row, stock_row
from tests.test_ai import NOTHING, Made, calls, is_there, says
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


def test_the_report_of_nexus_itself(c, two):
    d = desk()
    said = does(d, "my_reports", report="")
    assert "R1 | Shortages and orders at risk | Nexus' own" in said
    does(d, "make_again", report="R1", files=[])
    of = Paper.objects.get()
    assert bytes(of.pdf).startswith(b"%PDF")
    text = [str(x) for x in cells(book_of(d, "f1")["Summary"])]
    states = [*Order.objects.filter(batch=d.batch).values_list("state", flat=True)]
    held = sum(x in ("late", "short") for x in states) or None
    line = next(x for x in text if "cannot start on their day" in x)
    assert line.endswith(f"of {len(states)} open orders cannot start on their day"), (line, held)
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


# ------------------------------------------------------------------ what if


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
