"""Faults of Nexus itself (T125): the number the person is told, the line that counts up under it, and what never stands
in it."""

import json
import uuid
from datetime import timedelta

import pytest
from django.db import DatabaseError, OperationalError
from django.test import Client
from django.utils import timezone

from planning import jobs, views
from planning.management.commands.work import Worker
from planning.models import Batch, Event
from team import faults
from team.models import Fault
from tests.test_accounts import at_once, chief, refused
from tests.test_rights import signed_in
from tests.test_server import fresh, person, post, publish, send, work  # noqa: F401

pytestmark = pytest.mark.django_db
SECRET = "RM-01 is short by 7 and the password is Hush-Hush-2030"
WORDS = "Nexus could not do that. Try again."


def breaks(*a, **k):
    raise RuntimeError(SECRET)


def fault_of(r):
    assert r.status_code == 500, r.content
    said = r.json()
    assert said["code"] == "fault" and SECRET not in r.content.decode()
    return said["message"]


# ------------------------------------------------------------ in the three places


def test_t125_an_address_that_fails_tells_a_number_and_the_line_has_it(monkeypatch):
    c = chief()
    monkeypatch.setattr(views.store, "material_rows", breaks)
    publish(c)
    said = fault_of(c.get("/api/materials?months=6"))
    f = Fault.objects.get()
    assert said == f"{WORDS} If it happens again, tell a Super Admin this number: E-{f.pk}."
    [row] = c.get("/api/faults").json()["rows"]
    assert (row["number"], row["kind"], row["count"], row["new"]) == (f"E-{f.pk}", "RuntimeError", 1, True)
    where, _, line = row["place"].partition(" · ")
    assert where == "api/materials" and line.startswith("tests/test_faults.py:")  # the last line of ours


def test_t125_the_worker_that_fails_says_the_number_with_the_files(monkeypatch):
    c = person("ann")
    send(c)
    monkeypatch.setattr(jobs, "plan", breaks)
    batch = work()
    f = Fault.objects.get()
    assert batch.state == "failed" and f.place.startswith("worker · ")
    [said] = c.get("/api/data").json()["upload"]["problems"]
    assert said.endswith(f"tell a Super Admin this number: E-{f.pk}.") and SECRET not in said
    assert c.get("/api/activity").json()["rows"][0]["why"] == f"Nexus failed (E-{f.pk})"


def test_t125_the_worker_in_its_round_too_but_not_when_the_database_is_away(monkeypatch):
    monkeypatch.setattr("planning.management.commands.work.time.sleep", lambda _: None)
    monkeypatch.setattr("planning.management.commands.work.close_old_connections", lambda: None)
    for kind, kept in ((OperationalError, 0), (DatabaseError, 1), (ZeroDivisionError, 2)):

        def stops(kind=kind):
            raise kind(SECRET)

        monkeypatch.setattr(jobs, "next_batch", stops)
        if kind is ZeroDivisionError:
            with pytest.raises(kind):  # the program stops, and is started again
                Worker().round()
        else:
            Worker().round()
        assert Fault.objects.count() == kept, kind


def test_t125_a_page_that_breaks_gets_a_number_too():
    o, c = signed_in("omar"), chief()
    r = post(o, "/api/faults", page="/orders", kind="TypeError", at="index-Ab12_x.js:3:4551", message=SECRET)
    [f] = Fault.objects.all()
    assert r.json() == {"number": f"E-{f.pk}"}
    assert (f.place, f.kind) == ("page /orders · index-Ab12_x.js:3:4551", "TypeError")
    assert c.get("/api/faults").json()["rows"][0]["id"] == f.pk


# ------------------------------------------------------------ what never stands there


def test_t125_neither_a_code_nor_a_password_stands_in_a_line(monkeypatch):
    c = chief()
    publish(c)
    monkeypatch.setattr("planning.finder.with_steps", breaks)
    fault_of(c.get("/api/find?q=RM-01&revision=1"))
    for sent in (
        dict(page="/orders?open=RM-01", kind="Hush-Hush-2030", at="RM-01 is short"),
        dict(page="/orders/RM-01", kind=SECRET, at="https://nexus/x?q=RM-01"),
        dict(page=["RM-01"], kind={"RM-01": 1}, at=None),
        dict(page="/x" * 9, kind="x", at="RM-01:1:1"),
    ):
        assert post(c, "/api/faults", **sent).json()["number"]
    kept = json.dumps([*Fault.objects.values("place", "kind", "version")])
    for secret in ("RM-01", "Hush", "short", "https"):
        assert secret not in kept
    assert Fault.objects.filter(place="page ? · place not known", kind="Error").get().count == 4


# ------------------------------------------------------------ counting


def test_t125_a_thousand_times_the_same_is_one_line_that_says_a_thousand():
    first = faults.keep("api/orders", "KeyError")
    assert {faults.keep("api/orders", "KeyError") for _ in range(999)} == {first}
    f = Fault.objects.get()
    assert f.count == 1000 and f.first < f.last
    other = faults.keep("api/orders", "TypeError")
    assert Fault.objects.count() == 2 and other == first + 1  # the numbers stay short


@pytest.mark.django_db(transaction=True)
def test_t125_the_same_at_the_same_moment_is_counted_each_time():
    ns = at_once(*[lambda: [faults.keep("worker", "KeyError") for _ in range(10)] for _ in range(4)])
    assert len({n for some in ns for n in some}) == 1 and Fault.objects.get().count == 40


def test_t125_another_version_is_another_line(settings):
    faults.keep("worker", "KeyError")
    settings.VERSION = "a-later-one"
    faults.keep("worker", "KeyError")
    assert Fault.objects.count() == 2


def test_t125_when_the_line_cannot_be_written_the_person_gets_the_ordinary_answer(monkeypatch):
    c = chief()
    publish(c)
    monkeypatch.setattr(views.store, "material_rows", breaks)
    monkeypatch.setattr(faults.Fault, "objects", None)
    assert fault_of(c.get("/api/materials?months=6")) == WORDS
    send(c, cutoff="2026-12-02")
    monkeypatch.setattr(jobs, "_work_out", breaks)
    assert work().problems == ["Nexus could not work these files out. The plan in use was not touched."]


# ------------------------------------------------------------ what a page may send


def test_t125_ten_in_an_hour_for_one_session_1_kb_and_only_signed_in(monkeypatch):
    o, other = signed_in("omar"), signed_in("lena")
    one = dict(page="/orders", kind="TypeError", at="a.js:1:1")
    assert all(post(o, "/api/faults", **one).json()["number"] for _ in range(10))
    assert post(o, "/api/faults", **one).json() == {"number": None} and Fault.objects.get().count == 10
    assert post(other, "/api/faults", **one).json()["number"]
    now = faults.time.time()
    monkeypatch.setattr(faults.time, "time", lambda: now + 3601)
    assert post(o, "/api/faults", **one).json()["number"]
    refused(post(other, "/api/faults", **one, more="x" * 1024), 413, "too_large")
    refused(post(Client(headers={"host": "localhost"}), "/api/faults", **one), 401, "sign_in")


# ------------------------------------------------------------ reading them


def test_t125_looked_at_until_it_happens_again():
    c, d = chief("ann"), chief("ben")
    pk = faults.keep("worker", "KeyError")
    assert c.get("/api/faults").json()["new"] == 1
    now = post(c, f"/api/faults/{pk}/seen", count=1).json()
    assert now["new"] == 0 and (now["rows"][0]["seenBy"], now["rows"][0]["new"]) == ("Ann", False)
    assert post(d, f"/api/faults/{pk}/seen", count=1).json()["rows"][0]["seenBy"] == "Ann"  # who was first stays
    faults.keep("worker", "KeyError")
    assert c.get("/api/faults").json()["new"] == 1
    said = refused(post(c, f"/api/faults/{pk}/seen", count=1), 409, "changed")  # it was not on this page yet
    assert said["list"]["rows"][0]["count"] == 2
    assert post(d, f"/api/faults/{pk}/seen", count=2).json()["rows"][0]["seenBy"] == "Ben"
    refused(post(c, "/api/faults/999999/seen", count=1), 404, "gone")
    refused(post(c, f"/api/faults/{pk}/seen"), 400, "bad_request")


def test_t125_only_a_super_admin_reads_them():
    for o in (signed_in("omar", engineer=True), signed_in("lena")):
        refused(o.get("/api/faults"), 403, "not_allowed")
        refused(post(o, "/api/faults/1/seen", count=1), 403, "not_allowed")
    assert Event.objects.filter(what="asked", target="faults").count() == 2


def test_t125_a_year_after_it_last_happened_a_line_goes_and_nothing_with_it():
    old, new = faults.keep("worker", "KeyError"), faults.keep("worker", "TypeError")
    Fault.objects.update(first=timezone.now() - timedelta(days=900))
    Fault.objects.filter(pk=old).update(last=timezone.now() - timedelta(days=366))
    Fault.objects.filter(pk=new).update(last=timezone.now() - timedelta(days=364))
    events = Event.objects.count()
    jobs.clean_up()
    assert Fault.objects.get().pk == new and Event.objects.count() == events


def test_t125_a_refusal_is_no_fault(monkeypatch):
    c = chief()
    refused(post(c, "/api/accounts/9999/close", version=1, key=str(uuid.uuid4())), 404, "gone")
    c.post("/api/accounts", "{", content_type="application/json")
    assert not Fault.objects.exists() and not Batch.objects.exists()
