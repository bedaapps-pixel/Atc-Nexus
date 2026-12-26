"""The activity (T120): each kind of thing that page 21 names, done once and once in vain, with who, when, what, about
what and with which result; who may read it; and that nothing stands in it that must not."""

import io
import json
import re
import time
import uuid
from pathlib import Path

import openpyxl
import pytest
from django.db import IntegrityError, connection, transaction
from django.test import Client
from django.utils import timezone

from engine.pairs import Why
from planning import jobs
from planning.models import Batch, Event, Site, User
from planning.web import BETWEEN, call, note
from team.acts import ACTS, KINDS, WHY
from team.models import Fault
from team.rights import RIGHT_WORDS, RIGHTS
from tests.make import fixture, order_row
from tests.test_accounts import as_is, chief, made, refused, sign_in
from tests.test_left_out import plan_now
from tests.test_rights import signed_in
from tests.test_server import PASSWORD, fresh, more, person, post, publish, send, work  # noqa: F401

pytestmark = pytest.mark.django_db
BACKEND = Path(__file__).resolve().parent.parent


def read(c, **asked):
    r = c.get("/api/activity", asked)
    assert r.status_code == 200, r.content
    return r.json()


def told(c, **asked):
    """What a person sees of each line, the oldest first."""
    rows = read(c, **asked)["rows"][::-1]
    return [(x["who"]["fullName"], x["did"], x["about"], x["result"] + (x["why"] and f": {x['why']}")) for x in rows]


# ------------------------------------------------------------ each kind, once and once in vain


def test_t120_signing_in_and_out():
    c = chief()
    signed_in("omar", first_name="Omar Planner")
    sign_in("OMAR", "not-the-password")
    sign_in("my-password-in-the-wrong-box", "x")
    o, _ = sign_in("omar", PASSWORD)
    post(o, "/api/password", old="wrong", new="One-of-my-own-31")
    post(o, "/api/password", old=PASSWORD, new="One-of-my-own-31")
    post(o, "/api/sign-out")
    post(o, "/api/sign-out")  # nobody is signed in any more, so nothing happened
    assert told(c, kind="sign_in")[1:] == [
        ("Omar Planner", "Signed in", "", "done"),
        ("Omar Planner", "Signed in", "", "refused: wrong password"),
        ("An unknown name", "Signed in", "", "refused: wrong password"),
        ("Omar Planner", "Signed in", "", "done"),
        ("Omar Planner", "Changed their password", "password", "refused: wrong password"),
        ("Omar Planner", "Changed their password", "", "done"),
        ("Omar Planner", "Signed out", "", "done"),
    ]
    kept = json.dumps([*Event.objects.values("who", "what", "target", "detail")])
    for typed in ("my-password", "not-the-password", "One-of-my-own", PASSWORD):
        assert typed not in kept


def test_t120_who_has_to_wait_is_a_line_and_a_flood_of_names_fills_nothing():
    c = chief()
    signed_in("omar")
    for _ in range(7):
        sign_in("omar", "wrong")
    whys = [e.detail["why"] for e in Event.objects.filter(who="omar", result="refused").order_by("pk")]
    assert whys == ["wrong"] * 5 + ["wait"] * 2
    from planning import web

    before = Event.objects.count()
    for n in range(5):
        web.not_done("an unknown name", "signed_in", "wrong")
        assert Event.objects.count() == before + n + 1
    assert told(c, who="an unknown name")[0][0] == "An unknown name"
    both = told(c, who=BETWEEN.join(["an unknown name", "omar"]))
    assert (
        len(both) == len(told(c, who="an unknown name")) + len(told(c, who="omar")) and len({x[0] for x in both}) == 2
    )
    assert len(told(c, kind=BETWEEN.join(["sign_in", "accounts"]))) == len(told(c, kind="sign_in")) + len(
        told(c, kind="accounts")
    )
    for wrong in ({"kind": BETWEEN.join(["sign_in", "none"])}, {"who": "x" * 4001}, {"q": "x" * 201}):
        assert c.get("/api/activity", wrong).status_code == 400


def test_t120_accounts_and_rights():
    c = chief()
    a, _ = made(c, "omar", "viewer", given=["export"], fullName="Omar Planner")
    post(c, "/api/accounts", name="omar", fullName="O", role="viewer", key=str(uuid.uuid4()))
    b = post(c, f"/api/accounts/{a['id']}", **as_is(a, role="engineer", given=[])).json()["account"]
    post(c, f"/api/accounts/{a['id']}", **as_is(a, role="viewer"))
    d = post(c, f"/api/accounts/{a['id']}", **as_is(b, position="Buyer", email="o@example.org")).json()["account"]
    post(c, f"/api/accounts/{a['id']}/close", version=d["version"])
    [me] = [x for x in c.get("/api/accounts").json()["accounts"] if x["last"]]
    post(c, f"/api/accounts/{me['id']}/close", version=0)
    assert told(c, kind="accounts") == [
        ("Chief", "Made an account", "Omar Planner, Viewer, Take Excel files", "done"),
        ("Chief", "Made an account", "omar", "refused: a name that cannot be taken"),
        ("Chief", "Changed an account", "Omar Planner: position — to Buyer, another e-mail", "done"),
        ("Chief", "Closed an account", "Omar Planner", "done"),
        ("Chief", "Closed an account", "Chief", "refused: the last Super Admin"),
    ]
    assert told(c, kind="rights") == [
        ("Chief", "Changed a role or rights", "Omar Planner: Viewer to Engineer; taken away: Take Excel files", "done"),
        ("Chief", "Changed a role or rights", "Omar Planner", "refused: somebody else was quicker"),
    ]


def test_t120_files_publishing_going_back_and_dropping():
    c = person("ann")
    first = publish(c, cutoff="2026-12-01")
    publish(c, more(9), cutoff="2026-12-02")
    post(c, f"/api/plans/{first.pk}/use", revision=2)
    post(c, f"/api/plans/{first.pk}/use", revision=3)
    post(c, f"/api/plans/{first.pk}/use", revision=1)
    send(c, more(3), cutoff="2026-11-01")
    send(c, fixture(orders=[order_row("P/MO/1", None, "many")]), cutoff="2026-12-03")
    assert work().state == "refused"
    send(c, more(4), cutoff="2026-12-03")
    pk = work().pk
    post(c, f"/api/uploads/{pk}/withdraw")
    post(c, f"/api/uploads/{pk}/withdraw")
    post(c, f"/api/uploads/{pk}/publish", revision=3)
    name, files = "Pat", "Files of {} Dec 2026"
    assert told(c, kind="plan") == [
        (name, "Uploaded files", files.format(1), "done"),
        (name, "Published a plan", files.format(1) + ", plan 1", "done"),
        (name, "Uploaded files", files.format(2), "done"),
        (name, "Published a plan", files.format(2) + ", plan 2", "done"),
        (name, "Went back to another plan", files.format(1) + ", plan 3", "done"),
        (name, "Went back to another plan", f"plans/{first.pk}/use", "refused: the same as in use"),
        (name, "Went back to another plan", f"plans/{first.pk}/use", "refused: the plan changed meanwhile"),
        (name, "Uploaded files", "Files of 1 Nov 2026", "refused: the day of the files"),
        (name, "Uploaded files", files.format(3), "done"),
        (name, "Uploaded files", files.format(3), "refused: 1 thing to put right in the files"),
        (name, "Uploaded files", files.format(3), "done"),
        (name, "Dropped an upload", files.format(3), "done"),
        (name, "Dropped an upload", f"uploads/{pk}/withdraw", "refused: not there any more"),
        (name, "Published a plan", f"uploads/{pk}/publish", "refused: not there any more"),
    ]


def test_t120_files_that_nexus_could_not_work_out_are_a_line_too(monkeypatch):
    c = person("ann")
    send(c)
    monkeypatch.setattr(jobs, "_work_out", lambda batch: 1 / 0)
    work()
    send(c)
    Batch.objects.filter(state="waiting").update(state="working", tries=2)
    jobs.take_up_again()
    failed, stopped = (x[3] for x in told(c, kind="plan") if x[3] != "done")
    assert re.fullmatch(r"refused: Nexus failed \(E-\d+\)", failed)
    assert stopped == "refused: the calculation stopped twice"
    assert Batch.objects.get().state == "failed"


def test_t120_excluded_materials_reasons_and_files():
    c = person("ann")
    publish(c)
    codes = [{"code": "RM-01", "uom": "KG"}]
    uom = c.get("/api/materials?months=6").json()["rows"][0]["uom"]
    codes[0]["uom"] = uom
    post(c, "/api/excluded", **plan_now(c), codes=codes, why="Bought by the workshop itself", version=0)
    post(c, "/api/excluded", **plan_now(c), codes=codes, why="Again", version=0)
    post(c, "/api/excluded/back", codes=codes, version=1)
    post(c, "/api/excluded/back", codes=codes, version=2)
    note_ = {"orders": [{"ref": "P/MO/00002", "version": 0}], "choice": "other", "words": "The words of a person"}
    post(c, "/api/notes/reasons", **note_)
    post(c, "/api/notes/reasons", **note_)
    r = post(c, "/api/shortages.xlsx", revision=1, months=6, rows=[1], shown="Everything")
    assert r.status_code == 200
    post(c, "/api/shortages.xlsx", revision=9, months=6, rows=[1], shown="Everything")
    assert told(c, kind="materials") == [
        ("Pat", "Excluded materials", "RM-01: Bought by the workshop itself", "done"),
        ("Pat", "Excluded materials", "RM-01", "refused: somebody else was quicker"),
        ("Pat", "Brought materials back", "RM-01", "done"),
        ("Pat", "Brought materials back", "RM-01", "refused: not there any more"),
    ]
    assert told(c, kind="notes") == [
        ("Pat", "Wrote a reason", "P/MO/00002", "done"),
        ("Pat", "Wrote a reason", "P/MO/00002", "refused: somebody else was quicker"),
    ]
    assert told(c, kind="files") == [
        ("Pat", "Took an Excel file", "Shortage Analysis, 1 row, plan 1", "done"),
        ("Pat", "Took an Excel file", "shortages.xlsx", "refused: the plan changed meanwhile"),
    ]
    assert "The words of a person" not in json.dumps(read(c))


def test_t120_a_fault_in_the_middle_leaves_a_line_that_says_so(monkeypatch):
    c = person("ann")
    publish(c)

    def fails(*a, **k):
        raise RuntimeError("RM-01 and a password")

    monkeypatch.setattr("planning.excluded.the_list", fails)
    r = post(c, "/api/excluded", **plan_now(c), codes=[{"code": "RM-01", "uom": "x"}], why="W", version=9)
    assert r.status_code == 500
    number = f"E-{Fault.objects.get().pk}"  # by it the line and the fault find each other
    assert told(c, kind="materials") == [("Pat", "Excluded materials", "RM-01", f"refused: Nexus failed ({number})")]
    assert "password" not in json.dumps([*Event.objects.values("detail")])


# ------------------------------------------------------------ who may read it, and that it stays


@pytest.mark.parametrize("kind", [dict(engineer=True), {}], ids=["an Engineer", "a Viewer"])
def test_t120_whoever_is_no_super_admin_is_refused_also_with_the_address_typed_in(kind):
    c, o = chief(), signed_in("omar", "export", **kind)
    refused(o.get("/api/activity"), 403, "not_allowed")
    refused(post(o, "/api/activity.xlsx"), 403, "not_allowed")
    refused(Client(headers={"host": "localhost"}).get("/api/activity"), 401, "sign_in")
    assert told(c, who="omar")[1:] == [
        ("omar", "Asked for what their account may not do", "activity", "refused: not allowed"),
        ("omar", "Took an Excel file", "activity.xlsx", "refused: not allowed"),
    ]


def test_t120_no_address_changes_or_deletes_a_line_and_going_back_keeps_them_all():
    c = person("ann")
    first = publish(c, cutoff="2026-12-01")
    publish(c, more(9), cutoff="2026-12-02")
    was = {e["id"]: e for e in Event.objects.values()}
    assert post(c, f"/api/plans/{first.pk}/use", revision=2).status_code == 200
    now = {e["id"]: e for e in Event.objects.values()}
    assert was.items() < now.items() and len(now) == len(was) + 1
    for method in (c.post, c.delete, c.put, c.patch):
        assert method("/api/activity").status_code == 405
    with pytest.raises(IntegrityError), transaction.atomic():
        Event.objects.all().delete()


# ------------------------------------------------------------ reading it


def test_t120_a_hundred_at_a_time_by_person_kind_day_and_word():
    c = chief()
    signed_in("omar", first_name="Omar Planner")
    for n in range(150):
        note("omar", "exported", "shortages", report="Shortage Analysis", rows=n, revision=3)
    one = read(c)
    assert (one["total"], one["size"], len(one["rows"])) == (152, 100, 100)
    note("omar", "exported", "shortages")  # comes while the first page is read, and moves nothing
    two = read(c, before=one["before"], page=2)
    assert (two["total"], len(two["rows"])) == (152, 52) and read(c)["total"] == 153
    assert read(c, before=one["before"], page=3)["rows"] == []
    ids = [r["id"] for r in one["rows"] + two["rows"]]
    assert ids == sorted(ids, reverse=True) and len({*ids}) == 152
    assert read(c, who="chief")["total"] == 1 and read(c, kind="files")["total"] == 151
    assert read(c, q="PLANNER analysis")["total"] == 150 and read(c, q="signed omar")["total"] == 1
    assert read(c, q="nowhere")["rows"] == []
    assert [k["kind"] for k in one["kinds"]] == [*KINDS]
    assert {"name": "omar", "fullName": "Omar Planner"} in one["people"]
    assert {"name": "Nexus", "fullName": "Nexus itself"} in one["people"]
    for wrong in (
        dict(kind="x"),
        {"from": "yesterday"},
        dict(to="2026-13-01"),
        dict(before="x"),
        dict(page=0),
        dict(q="x" * 201),
    ):
        refused(c.get("/api/activity", wrong), 400, "bad_request")


def test_t120_a_day_is_one_of_the_calendar_in_riyadh():
    c = chief()
    Event.objects.bulk_create([Event(who="chief", what="exported", target=n) for n in ("a", "b")])
    # Nobody writes the time of a line, so the clock is set for them alone.
    with connection.cursor() as cur:
        cur.execute("insert into planning_event (at, who, what, target, detail) values "
                    "('2026-12-10T20:59:59Z', 'chief', 'exported', 'late on the 10th', '{}'),"
                    "('2026-12-10T21:00:00Z', 'chief', 'exported', 'early on the 11th', '{}')")  # fmt: skip
    asked = {"from": "2026-12-11", "to": "2026-12-11"}
    assert [x[2] for x in told(c, **asked)] == ["early on the 11th"]
    assert [x[2] for x in told(c, to="2026-12-10")] == ["late on the 10th"]
    assert told(c, kind="files", to="2026-12-11")[0][1] == "Took an Excel file"  # of the version before: no kind


def test_t120_lines_of_before_are_read_and_said():
    """As pieces 1 to 3 wrote them, without a kind, a number or a day."""
    c = chief()
    old = [
        ("published", "7", {"before": None, "revision": 4}, "plan 4"),
        ("uploaded", "8", {"cutoff": "2026-12-01", "files": ["a.xlsx"]}, "Files of 1 Dec 2026"),
        ("withdrew", "9", {}, "Upload 9"),
        ("exported", "readiness", {"revision": 4, "rows": 1, "shown": "All"}, "readiness, 1 row, plan 4"),
        ("copied_message", "supplier:Norrvik Steel", {"before": {}, "after": {}}, "Norrvik Steel"),
        ("taken_off", "7", {"pair": ["P/MO/1", "P/PCON/1"], "off": [["1", "2", "6"]]}, "P/MO/1, P/PCON/1"),
        ("taken_off_worked", "7", {"deductions": [["1", "2", "6"]], "orders": {}}, "Upload 7"),
        ("of a later version", "x", {}, "x"),
    ]
    for what, target, detail, _ in old:
        Event.objects.create(who="chief", what=what, target=target, detail=detail)
    assert [x[2] for x in told(c)][1:] == [about for *_, about in old]
    assert read(c, kind="plan")["total"] == 3 and '"6"' not in json.dumps(read(c)["rows"])


def test_t120_the_file_has_what_the_page_is_asked_for():
    c = chief()
    sign_in("chief", "wrong")
    data = {"kind": "sign_in", "who": "", "q": "", "shown": "Signing in"}
    r = post(c, "/api/activity.xlsx", **data)
    book = openpyxl.load_workbook(io.BytesIO(r.content))
    head, *rows = book["Data"].iter_rows(values_only=True)
    assert head == ("Day", "Time", "Who", "Signs In As", "Did What", "About", "Result", "Why Refused")
    now = timezone.localtime()
    assert [(x[0].date(), *x[2:]) for x in rows] == [
        (now.date(), "Chief", "chief", "Signed in", None, "Refused", "wrong password"),
        (now.date(), "Chief", "chief", "Signed in", None, "Done", None),
    ]
    notes = {a: b for a, b in book["Report Notes"].iter_rows(values_only=True)}
    assert notes["Lines"] == "2" and notes["Shown"] == "Signing in"
    assert told(c)[-1][1:] == ("Took an Excel file", "Activity, 2 rows", "done")
    refused(post(c, "/api/activity.xlsx", kind=7), 400, "bad_request")


def test_t120_a_hundred_thousand_lines_answer_within_a_second():
    c = chief()
    with connection.cursor() as cur:
        cur.execute(
            "insert into planning_event (at, who, what, target, detail, kind) select now(), 'chief', 'exported', "
            "'shortages', '{\"report\": \"Shortage Analysis\", \"rows\": 3}', 'files' from generate_series(1, 100000)"
        )
        cur.execute("analyze planning_event")
    for asked in ({}, dict(kind="sign_in"), dict(who="omar"), dict(q="chief nowhere"), {"from": "2030-01-01"}):
        began = time.perf_counter()
        read(c, **asked)
        assert time.perf_counter() - began < 1, asked


# ------------------------------------------------------------ the names of the acts


def test_t120_every_act_has_an_address_or_is_nexus_itself():
    text = "".join(p.read_text(encoding="utf-8") for of in ("planning", "team", "ai", "ahead") for p in (BACKEND / of).rglob("*.py")
                   if p.name != "acts.py") + (BACKEND / "nexus/urls.py").read_text()  # fmt: skip
    for act in ACTS:
        assert f'"{act}"' in text, act
    assert {a.kind for a in ACTS.values()} == {*KINDS}
    with pytest.raises(Exception, match="There is no act"):
        call("POST", right="read", act="flew")


def test_t120_every_refusal_of_an_act_has_words_and_no_other_does():
    text = "".join(
        p.read_text(encoding="utf-8")
        for of in ("planning", "team", "ai", "ahead")
        for p in (BACKEND / of).rglob("*.py")
    )
    codes = {*re.findall(r'Stop\(\s*\d{3},\s*"(\w+)"', text), *re.findall(r'^\s+4\d\d,\n\s+"(\w+)"', text, re.M)}
    of_reading = {"text", "unknown", "question", "ran", "other_plan"}
    of_reading |= {"full", "nothing", "not_there"}  # of how one's own reports look, which is no act (my_reports.py)
    assert {*codes, *Why} - {*WHY} <= of_reading, codes - {*WHY}


def test_t120_the_rights_are_called_as_in_the_table_of_the_paper():
    text = (BACKEND.parent / "docs" / "system.md").read_text(encoding="utf-8")
    rows = {r: words.removesuffix(" *") for words, r in re.findall(r"^\| ([^|]+) \| `(\w+)` \|", text, re.M)}
    assert rows == RIGHT_WORDS and [*RIGHT_WORDS] == [*RIGHTS]


@pytest.mark.django_db(transaction=True)
def test_t120_two_who_are_refused_in_the_same_moment_leave_a_line_each():
    from tests.test_accounts import at_once

    a, b = chief("ann"), chief("ben")
    at_once(*(lambda c=c: post(c, "/api/accounts/9999/close", version=1) for c in (a, b)))
    assert {*Event.objects.filter(what="account_closed").values_list("who", "result")} == {("ann", "refused"), ("ben", "refused")}  # fmt: skip


def test_t120_the_answer_comes_also_when_the_line_cannot_be_written(monkeypatch):
    c = chief()
    monkeypatch.setattr("planning.web.note", lambda *a, **k: 1 / 0)
    refused(post(c, "/api/accounts/9999/close", version=1), 404, "gone")
    assert Site.objects.get().revision == 0 and User.objects.count() == 1
