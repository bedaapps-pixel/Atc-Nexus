"""What the assistant makes and what it lays before a person: files, reports and alerts that come by themselves, tasks,
views, messages, what changed since the plan before, and what would be if. Nothing of it happens without the press of
the person, and no name leaves Nexus on the way."""

import io
import json
import uuid
from datetime import date, datetime, time, timedelta

import pytest
from django.utils import timezone
from openpyxl import load_workbook

from ai import regular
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
    asked = {k: v for k, v in d.ledger.sets[symbol].items() if k != "revision"}
    return {r[0]: r[1:] for r in d.ask(Query.of(asked)).rows}


SHORT = {"table": "materials", "columns": ["code", "state", "shortage"]}
PART = {"title": "Materials", "set": "d1", "chart": "none", "labels": "", "values": []}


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
        calls("make_report", title="What is missing", files=["excel", "pdf"], words="Of [[M1]] too little is there.",
              parts=[chart, PART]),
        says("Here it is.\n\n[[f1]]"),
    )  # fmt: skip
    put = x["answer"]["places"]["f1"]
    assert (put["what"], put["files"]) == ("paper", ["excel", "pdf"])
    r = c.get(f"/api/ai/papers/{put['paper']}.xlsx")
    assert r.status_code == 200 and "What%20is%20missing" in r["Content-Disposition"].replace(" ", "%20")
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
    does(d, "make_report", title="Missing", files=["excel"], words="", parts=[PART])
    key = Paper.objects.get().key
    assert c.get(f"/api/ai/papers/{key}.xlsx").status_code == 200
    assert c.get(f"/api/ai/papers/{key}.pdf").status_code == 404


def test_who_may_not_take_files_out_gets_none(c, two):
    reader = signed_in("omar", "assistant")
    d = desk("omar")
    rows(d, **SHORT)
    for tool, more in (("make_report", {"words": ""}), ("propose_report", {"days": ["every_day"], "hour": "07:00"})):
        said = refuses(d, tool, title="Missing", files=["excel"], parts=[PART], **more)
        assert "may not take files out" in said
    assert Paper.objects.count() == 0
    assert reader.get(f"/api/ai/papers/{uuid.uuid4()}.xlsx").status_code == 403


def test_a_figure_by_hand_does_not_come_into_a_file(two):
    d = desk()
    rows(d, **SHORT)
    given = {"title": "Missing", "files": ["pdf"], "parts": [PART]}
    assert "by hand" in refuses(d, "make_report", words="There are 12 of them.", **given)
    assert "by hand" in refuses(d, "make_report", words="", **given | {"title": "The worst 5"})
    assert "no set" in refuses(d, "make_report", words="", **given | {"parts": [PART | {"set": "d9"}]})


# ------------------------------------------------------------------ reports at an hour


def scheduled(c, **more):
    return asks(
        c, "Send me what is missing every day at seven",
        calls("ask_table", **NOTHING | SHORT),
        calls("propose_report", **{"title": "Missing every morning", "files": ["excel"], "parts": [PART],
                                   "days": ["every_day"], "hour": "07:00"} | more),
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
    assert told.to == of.user and Paper.objects.get().key == uuid.UUID(told.detail["paper"])
    post(c, "/api/sign-in", name="planner", password=PASSWORD)  # it is another day
    r = c.get("/api/notices").json()["rows"][0]
    assert (r["kind"], r["of"]["title"]) == ("paper", "Missing every morning")


def test_a_report_after_every_new_plan(c, two):
    presses(c, scheduled(c, days=[], hour=""))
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
    assert of.last == "not_allowed" and Paper.objects.count() == 0 and Notice.objects.count() == 0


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
    assert post(c, at, version=3, remove=True).json()["regulars"] == []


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
    presses(c, scheduled(c, title="Another"))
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
    part = {"title": "Short", "set": "d1", "chart": "none", "labels": "", "values": []}
    report = {"title": "Short", "files": ["pdf"], "words": "", "parts": [part]}
    task = {"title": "Call", "words": "", "person": "me", "about": "", "due": ""}
    alert = {"title": said, "set": "d1", "column": "", "op": "anything", "value": ""}
    chart = {"title": said, "set": "d1", "kind": "bars", "labels": "code", "values": ["demand"]}
    for name, given in (
        ("make_report", report | {"title": said}), ("make_report", report | {"words": said}),
        ("make_report", report | {"parts": [part | {"title": said}]}), ("draw", chart),
        ("propose_report", report | {"title": said, "days": [], "hour": ""}), ("propose_alert", alert),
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
    does(d, "make_report", title="Missing", files=["excel"], words="", parts=[PART])
    Paper.objects.update(at=timezone.now())
    clean_up()
    assert Paper.objects.count() == 1
    clock(timezone.now() + KEPT_FOR + timedelta(minutes=1))
    clean_up()
    assert Paper.objects.count() == 0
