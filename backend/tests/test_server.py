"""The road of a batch from the upload to the Excel file, and everything that must not happen on it."""

import io
import json
from datetime import date, datetime, timedelta
from decimal import Decimal
from unittest.mock import patch

import openpyxl
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import CommandError, call_command
from django.db import DatabaseError, connection
from django.test import Client
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from planning import jobs, store
from planning.models import BATCH_TABLES, STEP_TABLES, Batch, Event, Need, Order, SignInTry, Site, User
from team.models import Grant
from tests.make import fixture, order_row, receipt_row, stock_row

pytestmark = pytest.mark.django_db
PASSWORD = "A-long-enough-one"
DAY = "2026-12-01"


@pytest.fixture(autouse=True)
def fresh():
    store.lines.cache_clear()


def person(name="planner", *, publish=True, must_change=False) -> Client:
    """An account as they were before there were rights: who does not publish reads, and takes the Excel files (R057)."""
    user = User.objects.create_user(
        name, password=PASSWORD, is_superuser=publish, must_change=must_change, first_name="Pat"
    )
    if not publish:
        Grant.objects.create(user=user, right="export")
    c = Client(headers={"host": "localhost"})
    assert post(c, "/api/sign-in", name=name, password=PASSWORD).status_code == 200
    return c


def post(c, url, **data):
    return c.post(url, json.dumps(data), content_type="application/json")


def send(c, files=None, cutoff=DAY, **said):
    files = [SimpleUploadedFile(f"{k}.xlsx", v) for k, v in (files or fixture()).items()]
    return c.post("/api/uploads", {"cutoff": cutoff, "files": files} | said)


def work():
    batch = jobs.next_batch()
    jobs.work_out(batch)
    batch.refresh_from_db()
    return batch


def publish(c, files=None, cutoff=DAY):
    r = send(c, files, cutoff)
    assert r.status_code == 200, r.json()
    batch = work()
    assert batch.state == "ready", batch.problems
    r = post(c, f"/api/uploads/{batch.pk}/publish", revision=Site.objects.get().revision)
    assert r.status_code == 200, r.json()
    return batch


def more(n) -> dict:
    """The same files with another quantity, so that they are other files."""
    return fixture(
        orders=[
            order_row("P/PCON/00001", date(2026, 12, 3), 8, so="S-A"),
            order_row("P/MO/00002", date(2026, 12, 5), n, so="S-B"),
        ]
    )


# ------------------------------------------------------------ from the files to the page


def test_page_41_from_the_upload_to_the_page_and_the_excel_file(monkeypatch):
    monkeypatch.setattr("planning.views.timezone.localdate", lambda: date(2026, 12, 1))
    c = person()
    publish(c)
    r = c.get("/api/materials?months=6").json()
    assert r["revision"] == 1 and r["months"][0] == DAY and len(r["rows"]) == 1
    row = r["rows"][0]
    assert (row["code"], row["opening"], row["balances"][0], row["waiting"]) == ("RM-01", 10, 1, 1)
    assert row["actions"][0] == {"kind": "advance", "qty": 5} and row["conditions"] == ["wait"]
    d = c.get(f"/api/materials/{row['n']}?months=6&revision=1").json()
    second = d["needs"][1]
    assert (second["order"], second["fromStock"], second["fromDated"], second["sec"]) == (
        "P/MO/00002",
        2,
        5,
        "TEST-01",
    )
    assert [(x["qty"], x["usable"], x["askFor"], x["spare"]) for x in d["receipts"]] == [
        (4, "2026-12-07", "2026-12-04", 0), (2, "2026-12-07", "2026-12-04", 1),
    ]  # fmt: skip
    assert d["months"][0]["opening"] == 10 and d["months"][0]["closing"] == 1

    x = post(c, "/api/materials.xlsx", revision=1, months=6, rows=[row["n"]], shown="Everything")
    book = openpyxl.load_workbook(io.BytesIO(x.content))
    sheet = book["Data"]
    head = [h.value for h in sheet[1]]
    assert head[:7] == [
        "Material Code",
        "Material Description",
        "On Hand",
        "QC Hold Qty",
        "Dec 2026 Demand + Backlog",
        "Dec 2026 Incoming",
        "Dec 2026 Balance",
    ]
    values = [v.value for v in sheet[2]]
    assert values[:7] == ["RM-01", "Test wire", 12, 2, 15, 6, 1] and values[6] == values[9] == 1
    notes = {r[0].value: r[1].value for r in book["Report Notes"].iter_rows()}
    assert notes["Snapshot date"] == "01 Dec 2026" and notes["Shown"] == "Everything" and notes["Plan revision"] == "1"
    assert Event.objects.filter(what="exported").count() == 1


def test_the_files_keep_every_digit():
    c = person()
    publish(c, fixture(stock=[stock_row("RM-01", 12.123456789012, 6), stock_row("RM-02", 0)]))
    assert Need.objects.get(place=2).from_stock == Decimal("2.123456789012")
    assert c.get("/api/materials/1").json()["onHand"] == 12.123456789012


def test_text_that_looks_like_a_formula_stays_text():
    c = person()
    bad = "=HYPERLINK(1)"
    publish(
        c,
        fixture(
            orders=[order_row("P/MO/1", date(2026, 12, 3), 1, code=bad)],
            stock=[stock_row(bad, 1), stock_row("RM-01", 5)],
            hold=[stock_row("RM-01", 1)],
        ),
    )
    x = post(c, "/api/materials.xlsx", revision=1, months=1, rows=[1], shown="=1+1")
    cell = openpyxl.load_workbook(io.BytesIO(x.content))["Data"]["A2"]
    assert (cell.value, cell.data_type) == (bad, "s")


# ------------------------------------------------------------ what must not happen


def test_a10_a45_files_that_are_refused_leave_the_plan_alone():
    c = person()
    publish(c)
    files = more(9)
    files["receipts"] = b"broken"
    assert send(c, files).status_code == 200
    batch = work()
    assert batch.state == "refused" and "receipts.xlsx is not an Excel file" in batch.problems[0]
    assert post(c, f"/api/uploads/{batch.pk}/publish", revision=1).status_code == 409
    assert c.get("/api/materials").json()["rows"][0]["balances"][0] == 1
    assert Site.objects.get().revision == 1
    assert c.get("/api/data").json()["upload"]["problems"] == batch.problems


def test_a_fault_of_ours_is_told_and_leaves_the_plan_alone(monkeypatch):
    c = person()
    publish(c)
    monkeypatch.setattr(store, "summarise", lambda *a: 1 / 0)
    send(c, more(9))
    batch = work()
    assert batch.state == "failed" and "was not touched" in batch.problems[0]
    assert Need.objects.filter(batch=batch).count() == 0  # nothing half written


def test_i02_two_people_cannot_publish_over_each_other():
    a, b = person("a"), person("b")
    publish(a)
    send(b, more(9))
    batch = work()
    assert post(b, f"/api/uploads/{batch.pk}/publish", revision=0).json()["code"] == "stale"
    assert post(b, f"/api/uploads/{batch.pk}/publish", revision=1).json() == {"revision": 2}
    assert post(a, f"/api/uploads/{batch.pk}/publish", revision=2).json()["code"] == "gone"  # pressed twice
    assert Site.objects.get().revision == 2
    for url in ("/api/materials?revision=1", "/api/materials/1?revision=1", "/api/findings?revision=1&kind=x"):
        r = a.get(url)
        assert r.status_code == 409 and r.json()["code"] == "stale"
    assert post(a, "/api/materials.xlsx", revision=1, months=6, rows=[1]).status_code == 409


def test_i03_ten_publications_are_kept_and_an_older_one_can_be_used_again():
    c = person()
    batches = [publish(c, more(n)) for n in range(1, 12)]
    jobs.clean_up()
    assert list(Batch.objects.order_by("pk").values_list("pk", flat=True)) == [b.pk for b in batches[1:]]
    r = post(c, f"/api/plans/{batches[1].pk}/use", revision=11)
    assert r.json() == {"revision": 12} and Batch.objects.count() == 10
    assert Site.objects.get().active_id == batches[1].pk
    assert [b["inUse"] for b in c.get("/api/data").json()["published"]].count(True) == 1
    assert post(c, f"/api/plans/{batches[1].pk}/use", revision=12).json()["code"] == "same"
    publish(c, more(50))
    publish(c, more(51))
    post(c, f"/api/plans/{batches[2].pk}/use", revision=14)
    publish(c, more(52))
    jobs.clean_up()
    # The one that was in use until now stays too, although ten newer ones exist: this step can be taken back.
    assert Batch.objects.filter(state="published").count() == 11 and Batch.objects.filter(pk=batches[2].pk).exists()
    publish(c, more(53))
    jobs.clean_up()
    assert Batch.objects.filter(state="published").count() == 10


def test_what_an_upload_may_not_be():
    c = person()
    tomorrow = str(timezone.localdate() + timedelta(days=1))
    assert send(c, cutoff=tomorrow).json()["message"] == "The day of the files cannot be after today."
    assert send(c, cutoff="").status_code == 400
    assert send(c, {"orders": b"x"}).json()["code"] == "files"
    publish(c)
    assert send(c).json()["code"] == "same"
    assert send(c, more(9), cutoff="2026-11-30").json()["message"].startswith("The plan in use is of 1 Dec 2026")
    assert send(c, more(9)).status_code == 200
    assert send(c, more(8)).json()["code"] == "busy"
    first = work()
    assert send(c, more(8)).status_code == 200  # a preview nobody published makes room
    assert not Batch.objects.filter(pk=first.pk).exists()


def test_a_preview_lasts_an_hour():
    c = person()
    send(c)
    batch = work()
    jobs.clean_up()
    assert Batch.objects.filter(pk=batch.pk).exists()
    Batch.objects.filter(pk=batch.pk).update(ready_at=timezone.now() - timedelta(minutes=61))
    jobs.clean_up()
    assert not Batch.objects.exists()


def test_a_worker_that_stopped_takes_the_upload_up_again_once():
    c = person()
    send(c)
    for state in ("waiting", "failed"):
        assert jobs.next_batch() is not None and jobs.next_batch() is None
        jobs.take_up_again()
        assert Batch.objects.get().state == state


def test_the_classification_is_kept_for_the_next_upload():
    c = person()
    publish(c)
    files = more(9)
    del files["reference"]
    batch = publish(c, files)
    assert c.get("/api/materials/1").json()["needs"][0]["sec"] == "TEST-01"
    assert batch.files.filter(kept=True, role="reference").count() == 1
    del (again := more(9))["reference"]
    assert send(c, again).json()["code"] == "same"


def test_t036_the_files_in_use_are_known_with_and_without_the_classification():
    c = person()
    publish(c)
    without = fixture()
    del without["reference"]
    assert send(c, without).json()["code"] == "same" and send(c).json()["code"] == "same"
    changed = fixture(reference=[{"Odoo_Category": "Finished Good", "Code": "FG-X", "SEC item": "TEST-02"}])
    assert send(c, changed).status_code == 200


def one(c, files, months=6) -> tuple[dict, dict]:
    """The first material: its line in the list and its details."""
    publish(c, files)
    row = next(r for r in c.get(f"/api/materials?months={months}").json()["rows"] if r["code"] == "RM-01")
    return row, c.get(f"/api/materials/{row['n']}?months={months}").json()


def test_t036_the_four_shortages_of_page_11():
    """10 on hand; 8 on the 3rd, 7 on the 5th, 5 come usable on the 7th: short at Start, not at the end of the month."""
    c = person()
    files = fixture(
        orders=[order_row("P/MO/00001", date(2026, 12, 3), 8), order_row("P/MO/00002", date(2026, 12, 5), 7),
                order_row("P/MO/00003", date(2027, 1, 5), 4), order_row("P/MO/00000", date(2026, 11, 5), 0.5)],
        stock=[stock_row("RM-01", 10.5, 5), stock_row("RM-02", 0)],
        hold=[stock_row("RM-02", 0)],
        receipts=[receipt_row("IN/01", date(2026, 12, 6), 5)],
    )  # fmt: skip
    _, d = one(c, files)
    assert [(n["order"][-1], n["gapAtStart"], n["uncovered"]) for n in d["needs"]] == [
        ("0", None, 0), ("1", 0, 0), ("2", 5, 0), ("3", 4, 4),
    ]  # fmt: skip
    assert [(m["gap"], m["closing"]) for m in d["months"][:3]] == [(0, 0), (4, -4), (0, -4)]


def test_t036_the_day_to_ask_for_is_measured_from_today(monkeypatch):
    c = person()
    files = fixture(
        orders=[order_row("P/MO/00001", date(2026, 12, 9), 5)],
        stock=[stock_row("RM-01", 0, 5), stock_row("RM-02", 0)],
        hold=[stock_row("RM-02", 0)],
        receipts=[receipt_row("IN/01", date(2026, 12, 15), 5)],
    )
    for today, asks in ((date(2026, 12, 8), "2026-12-08"), (date(2026, 12, 9), None)):
        monkeypatch.setattr("planning.views.timezone.localdate", lambda today=today: today)
        n = next(iter(c.get("/api/materials").json().get("rows", [])), None)
        d = c.get(f"/api/materials/{n['n']}").json() if n else one(c, files)[1]
        assert d["receipts"][0]["askFor"] == asks, today


def test_t036_what_is_not_known_is_not_zero():
    c = person()
    files = fixture(orders=[order_row("P/MO/00001", None, 8)])
    row, d = one(c, files)
    assert row["waiting"] is None and row["balances"][0] is None and row["conditions"] == ["check"]
    assert d["months"][0]["demand"] is None and d["lowest"] is None
    r = post(c, "/api/materials.xlsx", revision=1, months=6, rows=[row["n"]], shown="")
    cells = [x.value for x in openpyxl.load_workbook(io.BytesIO(r.content))["Data"][2]]
    # Need and balance of six months; need, shortage and closing balance of the period; who waits, and what is older;
    # and how much of it is to be bought, brought forward, taken from late deliveries or from a hold.
    assert cells.count("unknown") == 21

    row, d = one(c, fixture(orders=[order_row("P/MO/00001", date(2026, 12, 3), 9, uom="PC")]))
    assert [d["needs"][0][k] for k in ("qty", "fromStock", "fromOverdue", "fromDated", "uncovered", "gapAtStart")] == [
        9, None, None, None, None, None,
    ]  # fmt: skip


def test_the_summary_says_what_changes():
    c = person()
    publish(c)
    send(c, more(900))
    s = work().summary
    assert (
        s["conditions"]["short"] == 1 and s["against"]["newlyShort"] == 1 and s["against"]["conditions"]["short"] == 0
    )


# ------------------------------------------------------------ who may do what (I08)


def test_i08_nothing_is_open_without_a_sign_in():
    c = Client(headers={"host": "localhost"})
    for url in ("/api/materials", "/api/materials/1", "/api/data", "/api/revision", "/api/findings"):
        assert c.get(url).status_code == 401, url
    for url in (
        "/api/uploads",
        "/api/uploads/1/publish",
        "/api/uploads/1/withdraw",
        "/api/plans/1/use",
        "/api/materials.xlsx",
        "/api/password",
    ):
        assert post(c, url).status_code == 401, url
    assert c.get("/api/me").json()["user"] is None and c.get("/api/health").json()["ok"]


def test_i08_an_account_without_the_right_cannot_change_the_plan():
    publish(person())
    c = person("viewer", publish=False)
    assert c.get("/api/materials").status_code == 200
    assert send(c, more(9)).status_code == 403
    for url in ("/api/uploads/1/publish", "/api/uploads/1/withdraw", "/api/plans/1/use"):
        assert post(c, url, revision=1).json()["code"] == "not_allowed"


def test_a_closed_account_is_out_at_once():
    c = person()
    User.objects.update(is_active=False)
    assert c.get("/api/data").status_code == 401


def test_a_temporary_password_opens_only_the_change_of_it():
    c = person(must_change=True)
    other = Client(headers={"host": "localhost"})
    post(other, "/api/sign-in", name="planner", password=PASSWORD)
    assert c.get("/api/data").json()["code"] == "new_password"
    assert post(c, "/api/password", old="wrong", new="Another-good-one").json()["code"] == "old"
    assert post(c, "/api/password", old=PASSWORD, new=PASSWORD).json()["code"] == "new"
    assert post(c, "/api/password", old=PASSWORD, new="short").json()["code"] == "new"
    assert post(c, "/api/password", old=PASSWORD, new="Another-good-one").status_code == 200
    assert c.get("/api/data").status_code == 200
    assert other.get("/api/data").status_code == 401  # every other session ended


def test_too_many_wrong_passwords():
    User.objects.create_user("planner", password=PASSWORD)
    c = Client(headers={"host": "localhost"})
    for _ in range(5):
        assert post(c, "/api/sign-in", name="planner", password="no").json()["code"] == "wrong"
    assert post(c, "/api/sign-in", name="planner", password=PASSWORD).json()["code"] == "wait"
    away = {"X-Forwarded-For": "1.1.1.1, 9.9.9.9"}
    r = c.post(
        "/api/sign-in",
        json.dumps({"name": "planner", "password": PASSWORD}),
        content_type="application/json",
        headers=away,
    )
    assert r.status_code == 200
    SignInTry.objects.update(at=timezone.now() - timedelta(minutes=16))
    assert post(c, "/api/sign-in", name="planner", password=PASSWORD).status_code == 200


def test_a_copy_of_the_sessions_signs_nobody_in():
    from django.contrib.sessions.models import Session

    c = person()
    stored = Session.objects.get().session_key
    assert stored != c.cookies["nexus_session"].value
    thief = Client(headers={"host": "localhost"})
    thief.cookies["nexus_session"] = stored
    assert thief.get("/api/data").status_code == 401
    post(c, "/api/sign-out")
    assert not Session.objects.exists()


def test_a_change_needs_the_token_of_the_page():
    c = Client(enforce_csrf_checks=True, headers={"host": "localhost"})
    User.objects.create_user("planner", password=PASSWORD)
    assert post(c, "/api/sign-in", name="planner", password=PASSWORD).json()["code"] == "form"
    token = c.get("/api/me").json()["csrf"]
    r = c.post(
        "/api/sign-in",
        json.dumps({"name": "planner", "password": PASSWORD}),
        content_type="application/json",
        headers={"X-CSRFToken": token},
    )
    assert r.status_code == 200


def test_odd_requests_get_an_answer():
    c = person()
    assert c.get("/api/materials").json()["code"] == "no_plan"
    publish(c)
    for url in ("/api/materials?months=13", "/api/materials?months=x", "/api/materials?revision=x"):
        assert c.get(url).status_code == 400, url
    assert c.get("/api/materials/99").status_code == 404 and c.get("/api/nothing").status_code == 404
    assert c.get("/api/uploads").status_code == 405
    for rows in (None, [99], [1, 1], ["1"], [[1]]):
        assert post(c, "/api/materials.xlsx", revision=1, months=6, rows=rows).status_code == 400, rows
    assert c.post("/api/sign-in", "[", content_type="application/json").status_code == 400
    assert "default-src 'self'" in c.get("/api/me").headers["Content-Security-Policy"]


def test_findings_are_listed_by_kind():
    c = person()
    publish(c, fixture(receipts=[receipt_row("IN/1", date(2026, 12, 6), 4), receipt_row(None, None, 2, code=None)]))
    r = c.get("/api/findings?kind=receipt_no_code&revision=1").json()
    assert r["total"] == 1 and r["rows"][0]["row"] == 3 and r["rows"][0]["ref"] == "IN/1"


# ------------------------------------------------------------ the tasks of docs/tasks


def two_late_orders():
    return fixture(
        orders=[
            order_row("P/MO/00001", date(2027, 1, 10), 10),
            order_row("P/MO/00002", date(2027, 4, 5), 30),
            order_row("P/MO/00003", date(2027, 5, 5), 4),
        ],
        stock=[stock_row("RM-01", 0, 44), stock_row("RM-02", 0)],
        hold=[stock_row("RM-02", 0)],
        receipts=[
            receipt_row("IN/00", date(2026, 11, 2), 6),
            receipt_row("IN/01", date(2027, 1, 20), 8),
            receipt_row("IN/02", date(2027, 4, 20), 30),
        ],
    )


def test_t010_the_steps_belong_to_the_months_on_the_page():
    c = person()
    publish(c, two_late_orders())
    n = c.get("/api/materials").json()["rows"][0]["n"]
    for months in (1, 2, 3, 5, 12):
        d = c.get(f"/api/materials/{n}?months={months}").json()
        does = {a["kind"]: a["qty"] for a in d["actions"]}
        assert sum(r["late"] for r in d["receipts"]) == does.get("advance", 0), months
        assert sum(r["used"] for r in d["receipts"] if r["overdue"]) == (does.get("confirm") or 0), months
    first = c.get(f"/api/materials/{n}?months=1").json()
    assert [r["serves"] for r in first["receipts"]] == [0, 0, 0]


def test_t011_the_page_is_told_why_advice_is_withheld():
    c = person()
    files = fixture(
        orders=[order_row("P/MO/00001", date(2026, 12, 3), 5), order_row("P/MO/00002", date(2027, 4, 5), 30)],
        stock=[stock_row("RM-01", 5, 40), stock_row("RM-02", 0)],  # the control says 40, the delivery 10
        hold=[stock_row("RM-02", 0)],
        receipts=[receipt_row("IN/01", date(2027, 3, 1), 10)],
    )
    publish(c, files)
    n = c.get("/api/materials").json()["rows"][0]["n"]
    # December hangs on stock alone: the difference touches nobody there.
    near = c.get(f"/api/materials/{n}?months=1").json()
    assert near["disputed"] is False and near["actions"] == []
    far = c.get(f"/api/materials/{n}?months=6").json()
    assert far["disputed"] is True and [a["kind"] for a in far["actions"]] == ["check"]


def test_t012_a_refused_upload_does_not_come_back():
    c = person()
    bad = fixture() | {"stock": fixture()["receipts"]}
    send(c, bad)
    assert work().state == "refused"
    publish(c)
    assert c.get("/api/data").json()["upload"] is None
    assert Batch.objects.count() == 1


def test_t012_an_upload_that_is_being_worked_out_is_not_pushed_aside():
    c = person()
    for state in ("waiting", "working"):
        Batch.objects.all().delete()
        assert send(c).status_code == 200
        Batch.objects.update(state=state)
        assert send(c, more(9)).json()["code"] == "busy"
        assert Batch.objects.count() == 1


def test_t018_the_excel_file_and_the_page_use_the_same_words():
    from pathlib import Path

    from engine.workbooks import NAMES
    from planning.excel import CONDITIONS

    words = (Path(__file__).parents[2] / "frontend/src/words.ts").read_text(encoding="utf-8")
    for said in (*CONDITIONS.values(), *NAMES.values()):
        assert f'"{said}"' in words, said


def asked_to_count(do) -> list[str]:
    """The questions for new statistics while this is done. None of them inside a transaction of `jobs`, where the
    tables would stay taken for as long as it lasts."""
    with CaptureQueriesContext(connection) as q:
        do()
    asked, deep = [], 0
    for text in (str(x["sql"]) for x in q):
        deep += text.startswith("SAVEPOINT") - text.startswith("RELEASE SAVEPOINT")
        if text.startswith("ANALYZE"):
            assert deep == 0, text
            asked.append(text)
    return asked


def test_the_database_looks_at_a_plan_as_soon_as_it_is_written(monkeypatch):
    """Until it does, a page of a large plan takes a minute and a half in place of half a second."""
    c = person()
    send(c)
    (asked,) = asked_to_count(work)
    assert all(f'"{t._meta.db_table}"' in asked for t in BATCH_TABLES)
    batch = Batch.objects.get()
    post(c, f"/api/uploads/{batch.pk}/publish", revision=0)
    Batch.objects.update(rules=0)
    (asked,) = asked_to_count(jobs.fill_steps)
    assert all(f'"{t._meta.db_table}"' in asked for t in (*STEP_TABLES, Order))
    assert asked_to_count(jobs.fill_steps) == []
    send(c, fixture() | {"stock": b"no file"})
    assert asked_to_count(work) == [] and Batch.objects.latest("pk").state == "refused"


def test_a_plan_stays_ready_when_the_database_goes_away_before_it_has_looked(monkeypatch):
    c = person()
    send(c)

    def away(_):
        raise DatabaseError("gone")

    monkeypatch.setattr(jobs.bulk, "count", away)
    with pytest.raises(DatabaseError):  # the worker tries its connection again
        work()
    assert Batch.objects.get().state == "ready"


def test_t023_the_worker_takes_an_upload_up_again_after_an_outage(monkeypatch):
    from django.db import OperationalError

    from planning.management.commands import work as program

    c = person()
    send(c)
    real, monkeypatched = jobs.work_out, []

    def cut_off(batch):
        monkeypatched.append(batch.pk)
        if len(monkeypatched) == 1:
            raise OperationalError("the connection is gone")  # also for whoever would write down that it failed
        real(batch)

    monkeypatch.setattr(jobs, "work_out", cut_off)
    monkeypatch.setattr(program.time, "sleep", lambda _: None)
    monkeypatch.setattr(program, "close_old_connections", lambda: None)  # the test runs inside one connection
    worker = program.Worker()
    for _ in range(4):
        worker.round()
    assert Batch.objects.get().state == "ready" and len(monkeypatched) == 2


def test_t023_an_upload_that_waits_can_be_dropped_and_one_in_work_cannot():
    c = person()
    pk = send(c).json()["id"]
    assert post(c, f"/api/uploads/{pk}/withdraw").status_code == 200 and not Batch.objects.exists()
    pk = send(c).json()["id"]
    Batch.objects.update(state="working")
    assert post(c, f"/api/uploads/{pk}/withdraw").json()["code"] == "gone" and Batch.objects.exists()


def test_t023_a_preview_older_than_an_hour_is_not_published():
    c = person()
    send(c)
    batch = work()
    Batch.objects.update(ready_at=timezone.now() - timedelta(minutes=61))
    assert post(c, f"/api/uploads/{batch.pk}/publish", revision=0).json()["code"] == "gone"
    assert Site.objects.get().active is None


def test_t023_a_preview_is_worked_out_again_when_the_plan_in_use_changed():
    c = person()
    first = publish(c, cutoff="2026-12-01")
    publish(c, more(900), cutoff="2026-12-03")
    post(c, f"/api/plans/{first.pk}/use", revision=2)
    send(c, more(20), cutoff="2026-12-05")
    batch = work()
    assert batch.summary["against"]["cutoff"] == "2026-12-01"
    post(c, f"/api/plans/{Batch.objects.get(cutoff='2026-12-03').pk}/use", revision=3)
    assert post(c, f"/api/uploads/{batch.pk}/publish", revision=4).json()["code"] == "compare"
    assert Site.objects.get().active.cutoff == date(2026, 12, 3)
    batch = work()
    assert batch.summary["against"]["cutoff"] == "2026-12-03"
    assert post(c, f"/api/uploads/{batch.pk}/publish", revision=4).status_code == 200


def test_t023_files_older_than_the_plan_in_use_are_not_published():
    c = person()
    first = publish(c, cutoff="2026-12-01")
    later = publish(c, more(900), cutoff="2026-12-10")
    post(c, f"/api/plans/{first.pk}/use", revision=2)
    send(c, more(20), cutoff="2026-12-05")
    work()
    post(c, f"/api/plans/{later.pk}/use", revision=3)
    batch = work()
    assert post(c, f"/api/uploads/{batch.pk}/publish", revision=4).json()["code"] == "cutoff"
    assert Site.objects.get().active_id == later.pk


def test_t029_more_files_than_five_get_an_answer():
    c = person()
    files = {f"{k}{i}": v for i in range(3) for k, v in fixture().items()}
    r = send(c, files)
    assert r.status_code == 400 and r.json()["code"] == "files"


def test_t031_an_upload_says_until_when_it_waits():
    c = person()
    send(c)
    work()
    until = c.get("/api/data").json()["upload"]["until"]
    batch = Batch.objects.get()
    assert abs(datetime.fromisoformat(until) - batch.ready_at - timedelta(hours=1)) < timedelta(seconds=1)


def test_a9_a_filtered_list_gives_the_figures_of_the_whole_plan():
    """A1 with a second material: a file of one material has the same row as the file of all."""
    c = person()
    orders = [
        order_row("P/MO/1", date(2026, 12, 1), 8),
        order_row("P/MO/2", date(2026, 12, 2), 7),
        order_row(None, None, 3, code="RM-02"),
    ]
    publish(c, fixture(orders=orders, hold=[], stock=[stock_row("RM-01", 10, 6), stock_row("RM-02", 0)]))
    rows = c.get("/api/materials?months=6").json()["rows"]
    n = next(r["n"] for r in rows if r["code"] == "RM-01")

    def sheet(chosen):
        x = post(c, "/api/materials.xlsx", revision=1, months=6, rows=chosen, shown="")
        return [[v.value for v in r] for r in openpyxl.load_workbook(io.BytesIO(x.content))["Data"].iter_rows()]

    all_of_them, one = sheet([r["n"] for r in rows]), sheet([n])
    assert len(all_of_them) == 3 and len(one) == 2 and one[1] in all_of_them
    later = c.get(f"/api/materials/{n}?months=6&revision=1").json()["needs"][1]
    assert (later["order"], later["fromStock"], later["qty"] - later["fromStock"]) == ("P/MO/2", 2, 5)
    assert not [h for h in all_of_them[0] if "free" in str(h).lower()]  # A22: the ignored field is in no export


# ------------------------------------------------------------ what the look at safety asked for (T020)


def account(name, *options, password="A-First-Word-2030"):
    out = io.StringIO()
    with patch("sys.stdin", io.StringIO(f"{password}\n")):
        call_command("account", name, *options, stdout=out)
    return User.objects.get(username=name), out.getvalue()


def test_t020_an_account_reads_unless_it_is_given_the_right_to_publish():
    account("keeper", "--super-admin")  # the last Super Admin cannot be lowered (R055)
    reader, said = account("sara", "--full-name", "Sara")
    assert not reader.may_publish and "reads" in said
    beth, said = account("beth", "--may-publish")
    assert beth.may_publish and beth.engineer and not beth.is_superuser and "publishes" in said
    again, _ = account("beth", password="Another-Word-2031")
    assert again.may_publish  # a new password alone changes no right
    lower, _ = account("beth", "--may-not-publish", password="Another-Word-2032")
    assert not lower.may_publish


def test_t020_an_account_can_be_closed_and_is_out_at_once():
    account("keeper", "--super-admin")  # the last Super Admin cannot be closed (R055)
    account("beth", "--may-publish")
    c = Client()
    assert post(c, "/api/sign-in", name="beth", password="A-First-Word-2030").status_code == 200
    out = io.StringIO()
    call_command("account", "beth", "--close", stdout=out)
    assert c.get("/api/me").json()["user"] is None and "closed" in out.getvalue()
    account("beth", password="Another-Word-2031")
    assert User.objects.get(username="beth").is_active  # a new password opens it again
    with pytest.raises(CommandError):
        call_command("account", "nobody", "--close")


def test_t020_every_page_has_the_same_protection(tmp_path, settings):
    order = settings.MIDDLEWARE
    files = order.index("whitenoise.middleware.WhiteNoiseMiddleware")
    assert order.index("planning.web.Headers") < files
    assert order.index("django.middleware.clickjacking.XFrameOptionsMiddleware") < files


def test_t021_the_password_of_the_nexus_before_goes_on_working():
    from django.contrib.auth.hashers import make_password

    account("beth", "--hashed", "--may-publish", password=make_password("The-Word-Of-Before"))
    r = post(Client(), "/api/sign-in", name="beth", password="The-Word-Of-Before")
    said = {"id": User.objects.get(username="beth").pk, "fullName": "beth", "mustChange": False, "mayPublish": True}
    assert r.status_code == 200 and r.json()["user"] == said
    with pytest.raises(CommandError):
        account("beth", "--hashed", password="not a hash")


def test_t021_the_version_that_runs_can_be_asked_for(settings):
    settings.VERSION = "0123456789ab"
    assert Client().get("/api/health").json()["version"] == "0123456789ab"


# ------------------------------------------------------------ T037


def sheets(c, months=6, **more):
    data = c.get(f"/api/materials?months={months}").json()
    rows = [r["n"] for r in data["rows"]]
    r = post(c, "/api/materials.xlsx", revision=data["revision"], months=months, rows=rows, shown="Runs short", **more)
    book = openpyxl.load_workbook(io.BytesIO(r.content))
    heads, *lines = [[x.value for x in row] for row in book["Data"].iter_rows()]
    return data, [dict(zip(heads, x, strict=True)) for x in lines], dict(book["Report Notes"].values), heads


def everything():
    """One material with a figure of its own in every column, one that nobody can work out, one that is enough."""
    return fixture(
        orders=[
            order_row("P/MO/00001", date(2026, 11, 3), 3),  # from before
            order_row("P/MO/00002", date(2026, 12, 10), 40),
            order_row("P/MO/00003", date(2027, 1, 10), 50),
            order_row("P/MO/00004", date(2027, 2, 10), 200),
            order_row("P/MO/00005", date(2027, 2, 11), 9, code="RM-09"),  # not in the stock file
            order_row("P/MO/00006", date(2027, 2, 12), 1, code="RM-02"),
        ],
        stock=[stock_row("RM-01", 20, 98), stock_row("RM-02", 5)],
        hold=[stock_row("RM-01", 7)],
        receipts=[
            receipt_row("IN/00", date(2026, 11, 2), 17),
            receipt_row("IN/01", date(2026, 12, 26), 21),  # usable on 1 January
            receipt_row("IN/02", date(2027, 1, 20), 60),
        ],
    )


def test_t037_each_column_of_the_excel_file_holds_its_own_figure():
    c = person()
    publish(c, everything())
    data, lines, notes, heads = sheets(c)
    by_code = {x["Material Code"]: x for x in lines}
    assert [x["Material Code"] for x in lines] == [r["code"] for r in data["rows"]]
    assert heads[:7] == [
        "Material Code", "Material Description", "On Hand", "QC Hold Qty",
        "Dec 2026 Demand + Backlog", "Dec 2026 Incoming", "Dec 2026 Balance",
    ]  # fmt: skip
    assert heads[7:10] == ["Jan 2027 Demand", "Jan 2027 Incoming", "Jan 2027 Balance"]
    x = by_code["RM-01"]
    # 13 can be used. 43 are asked for in December and 17 are overdue; 50 in January, and 21 and 60 come; 200 in February.
    assert [x[h] for h in heads[2:13]] == [20, 7, 43, 17, -13, 50, 81, 18, 200, 0, -182]
    # The order of 10 December gets 10 of the stock, the 17 and 13 that come on 1 January. The one of January gets 8 in
    # time and 42 on the 21st. The one of February gets 18 and misses 182.
    assert heads[22:] == [
        "UoM", "Category", "Usable Opening", "Demand of the Period", "Incoming of the Period", "Shortage of the Period",
        "Closing Balance", "State", "Short From", "Orders Affected", "First Affected Start",
        "Overdue Demand in Dec 2026", "Purchase Required", "Expedite Delivery", "Late Delivery",
        "Overdue Incoming — Delivery Date Unconfirmed", "Oldest Was Due", "Days Overdue", "QC Hold Review", "Exceptions",
    ]  # fmt: skip
    assert [x[h] for h in heads[22:]] == [
        "KG", "Raw Material / Wire", 13, 293, 98, 13 + 182, -182, "Runs short", datetime(2026, 12, 1), 3, datetime(2026, 12, 10),
        3, 182, 13 + 42, 17, 17, datetime(2026, 11, 2), 29, 7, None,
    ]  # fmt: skip
    y = by_code["RM-09"]
    assert [y[h] for h in ("On Hand", "QC Hold Qty", "Dec 2026 Balance", "Usable Opening")] == ["unknown"] * 4
    assert (
        y["Feb 2027 Demand"] == 9
        and y["State"] == "To check"
        and y["Short From"] is None
        and y["Exceptions"] == "Data Issue"
    )
    z = by_code["RM-02"]
    assert (z["State"], z["Orders Affected"], z["Purchase Required"], z["Oldest Was Due"]) == ("Enough", 0, 0, None)
    assert notes["Shown"] == "Runs short" and notes["Snapshot date"] == "01 Dec 2026" and notes["Rows"] == "3"
    assert notes["Period"] == "Dec 2026 to May 2027" and notes["Plan revision"] == "1"


def test_t037_the_list_starts_with_what_runs_short_first_and_then_with_what_holds_back_most():
    c = person()
    codes = {
        "B": (1, 2),
        "A": (1, 1),
        "D": (2, 1),
        "C": (2, 1),
        "E": (12, 1),
        "F": (12, 3),
        "G": (0, 0),
    }  # month, orders
    lines, n = [], 0
    for code, (month, orders) in codes.items():
        for _ in range(orders or 1):
            n += 1
            when = date(2027, month, 3) if 0 < month < 12 else date(2026, 12, 3)
            lines.append(order_row(f"P/MO/{n:05}", when, 1 if orders else 0, code=code))
    publish(c, fixture(orders=lines, stock=[stock_row(x, 0) for x in codes] + [stock_row("RM-01", 1)], receipts=[
        receipt_row("IN/01", date(2027, 1, 2), 0)
    ]))  # fmt: skip
    assert [r["code"] for r in c.get("/api/materials").json()["rows"]] == ["F", "E", "B", "A", "C", "D", "G"]


def test_t037_how_late_a_delivery_is_counts_to_the_day_of_the_files():
    c = person()
    _, d = one(c, everything())
    assert [(r["overdue"], r["daysOverdue"]) for r in d["receipts"]] == [(True, 29), (False, None), (False, None)]


def test_t037_who_did_what_stays_written_down():
    c = person("ann")
    publish(c)
    publish(c, more(9))
    first = Batch.objects.order_by("pk").first()
    post(c, f"/api/plans/{first.pk}/use", revision=2)
    send(c, more(11))
    post(c, f"/api/uploads/{work().pk}/withdraw")
    sheets(c)
    assert list(Event.objects.order_by("pk").values_list("who", "what")) == [
        ("ann", x)
        for x in (
            "signed_in",
            "uploaded",
            "published",
            "uploaded",
            "published",
            "used_again",
            "uploaded",
            "withdrew",
            "exported",
        )
    ]


def test_t037_a_sign_in_lasts_eight_hours(settings):
    assert settings.SESSION_COOKIE_AGE == 8 * 3600
    c = person()
    from django.contrib.sessions.models import Session

    from planning.sessions import SessionStore

    assert SessionStore.get_model_class() is Session
    left = Session.objects.get().expire_date - timezone.now()
    assert timedelta(hours=7, minutes=59) < left <= timedelta(hours=8)
    Session.objects.update(expire_date=timezone.now() - timedelta(seconds=1))
    assert c.get("/api/materials").status_code == 401


@pytest.mark.parametrize("days", [4, 5])
def test_t037_p11_the_page_is_given_what_it_needs_to_say_that_the_files_are_old(days):
    c = person()
    day = timezone.localdate() - timedelta(days=days)
    publish(c, cutoff=day.isoformat())
    d = c.get("/api/data").json()
    old = (date.fromisoformat(d["today"]) - date.fromisoformat(d["published"][0]["cutoff"])).days > d["staleAfter"]
    assert old is (days > 4)


# ------------------------------------------------------------ T038


def test_t038_what_was_found_in_the_new_files_is_open_before_they_are_published():
    c = person()
    publish(c)
    send(c, fixture(stock=[stock_row("RM-01", 12, 9), stock_row("RM-02", 0)]))
    new = work()
    url = f"/api/findings?kind=incoming_differs&upload={new.pk}"
    assert c.get(url).json()["total"] == new.summary["findings"]["incoming_differs"] == 1
    assert c.get("/api/findings?kind=incoming_differs&revision=1").json()["total"] == 0
    assert person("reader", publish=False).get(url).status_code == 403
    assert c.get("/api/findings?kind=incoming_differs&upload=999").status_code == 404
    old = Batch.objects.get(state="published").pk
    assert c.get(f"/api/findings?kind=incoming_differs&upload={old}").status_code == 404


def test_t038_a_page_left_open_hears_of_the_new_day_too(settings, tmp_path):
    settings.SITE = tmp_path  # without pages, also where they are built
    said = person().get("/api/revision").json()
    assert said == {"revision": 0, "today": timezone.localdate().isoformat()}


def test_a_page_left_open_over_a_release_hears_which_program_the_pages_have_now(settings, tmp_path):
    settings.SITE = tmp_path / "none"
    assert "site" not in person().get("/api/revision").json()
    settings.SITE = tmp_path
    script = '<script type="module" crossorigin src="/assets/index-4f2a.js"></script>'
    (tmp_path / "index.html").write_text(f'<head><script src="/other.js"></script>{script}</head>')
    assert person("reader", publish=False).get("/api/revision").json()["site"] == "/assets/index-4f2a.js"
