"""Overview: each number equals its drill-down list. Notifications: who is told, and nobody else."""

from collections import Counter
from datetime import date

import pytest
from rest_framework.test import APIClient

from apps.accounts.capabilities import Role
from apps.notifications.models import Notification
from apps.planning import exclusions
from apps.snapshots import services as snapshots
from apps.snapshots.models import Activation, SnapshotPointer
from tests.engine.builders import Fixture

from .conftest import make_user, signed_in
from .test_planning import DEC1, get, random_fixture, seed

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture(autouse=True)
def eager(settings):
    settings.CELERY_TASK_ALWAYS_EAGER = True


@pytest.fixture
def owner(db):
    return make_user("owner", Role.SUPER_ADMIN)


@pytest.fixture
def viewer(db):
    make_user("view1", Role.VIEWER)
    return signed_in("view1")


@pytest.mark.parametrize("seed_value", [2, 9])
@pytest.mark.parametrize("rng", [{"first": 0, "last": 5}, {"first": 2, "last": 4}])
def test_every_number_equals_its_drill_down(owner, viewer, seed_value, rng):
    seed(owner, random_fixture(seed_value))
    body = get(viewer, "plan/overview", **rng)
    count = lambda path, **q: get(viewer, path, **{**rng, **q})["count"]  # noqa: E731
    assert sum(body["status_counts"].values()) == body["orders_total"] == count("plan/orders")
    for status, n in body["status_counts"].items():
        assert n == count("plan/orders", status=status)
    for action, n in body["material_counts"].items():
        assert n == count("plan/shortages", action=action)
    assert sum(c["count"] for c in body["causes"]) == body["status_counts"].get("data_issue", 0)
    for c in body["causes"]:
        assert c["count"] == count("plan/orders", cause=c["key"])
    assert body["awaiting"] == count("plan/orders", awaiting="1")
    assert [m["offset"] for m in body["months"]] == list(range(rng["first"], rng["last"] + 1))
    for m in body["months"]:
        for status, n in m["counts"].items():
            assert n == count("plan/orders", first=m["offset"], last=m["offset"], status=status)
    assert sum((Counter(m["counts"]) for m in body["months"]), Counter()) == Counter(body["status_counts"])
    for s in body["suppliers"]:
        assert s["receipts"] == count("procurement/actions", action="late", group=s["supplier"])
    for x in body["exposure"]:
        for action in ("late", "expedite"):
            assert x[action] == count("procurement/actions", action=action, origin=x["origin"])
    for c in body["critical"]:  # the sum that opens must end in the number selected
        if c["figure"]:
            m = get(viewer, "plan/material", code=c["code"], uom=c["uom"], **rng)
            assert m["incoming_conditional" if c["figure"] == "conditional" else c["figure"]] == c["quantity"]
    listed = get(viewer, "plan/shortages", **rng)["results"][:10]
    assert [(c["code"], c["affected_count"]) for c in body["critical"]] == [(r["code"], r["affected_count"]) for r in listed]


def test_ranking_quantities_and_missing_dates(owner, viewer):
    f = Fixture(DEC1)
    f.on_hand("CU", 0, incoming=0).on_hand("OIL", 0, "L", incoming=30).on_hand("ODD", 0, incoming=99)
    f.order("P/MO/1", date(2026, 12, 21), ("CU", 30)).order("P/MO/2", date(2026, 12, 10), ("OIL", 9, "L"))
    f.order("P/MO/3", date(2027, 1, 12), ("CU", 5), ("ODD", 1)).order("P/MO/4", None, ("TAPE", 1))
    f.receipt("OIL", 10, date(2026, 11, 20), "L", po="PO-1", ref="IN/1", country="Germany")
    f.receipt("OIL", 20, date(2026, 11, 25), "L", po="PO-2", ref="IN/2", country="Saudi Arabia")
    batch, _, _ = seed(owner, f)
    body = get(viewer, "plan/overview")
    top = body["critical"][0]
    assert (top["code"], top["action"], float(top["quantity"]), top["uom"]) == ("CU", "purchase", 35, "KG")
    assert next(c for c in body["critical"] if c["code"] == "ODD")["quantity"] is None  # nothing certain to act on
    assert body["suppliers"] == [{"supplier": "Test Vendor", "receipts": 2, "max_days": 11, "orders": 1}]
    assert body["exposure"] == [{"origin": "Local", "late": 1, "expedite": 0}, {"origin": "Import", "late": 1, "expedite": 0},
                                {"origin": "Unknown", "late": 0, "expedite": 0}]
    assert sum(body["months"][0]["counts"].values()) == 3  # includes the order without a Start date

    exclusions.add(owner, batch, ["CU"], "code", "CU", "Bulk")
    after = get(viewer, "plan/overview")
    assert after["material_counts"]["purchase"] == 0 and "CU" not in {c["code"] for c in after["critical"]}


def test_overview_refuses_stale_and_missing_data(owner, viewer):
    assert viewer.get("/api/v1/plan/overview", {"revision": 0}).json()["code"] == "no_data"
    seed(owner)
    assert viewer.get("/api/v1/plan/overview", {"revision": 0}).json()["code"] == "stale_revision"
    assert APIClient().get("/api/v1/plan/overview", {"revision": 1}).status_code == 401


# ------------------------------------------------------------------ notifications


def inbox(client):
    return client.get("/api/v1/notifications/").json()


def test_task_notifications_reach_the_right_people(db):
    a, b, c = (make_user(n) for n in ("anna", "bob", "cyd"))
    ca, cb, cc = (signed_in(n) for n in ("anna", "bob", "cyd"))
    task = ca.post("/api/v1/tasks/", {"title": "Call vendor", "assignee": b.pk}, format="json").json()
    assert inbox(ca)["results"] == [] and inbox(cb)["unread"] == 1
    n = inbox(cb)["results"][0]
    assert (n["kind"], n["title"], n["task_id"]) == ("task_assigned", "Anna assigned you a task: Call vendor", task["id"])

    cc.post(f"/api/v1/tasks/{task['id']}/comment", {"body": "Any news?"}, format="json")
    assert inbox(cb)["results"][0]["body"] == "Any news?" == inbox(ca)["results"][0]["body"]
    assert inbox(cc)["results"] == []
    cb.post(f"/api/v1/tasks/{task['id']}/comment", {"body": "Tomorrow"}, format="json")
    assert (inbox(cb)["unread"], inbox(ca)["unread"]) == (2, 2)

    cb.post(f"/api/v1/tasks/{task['id']}/assign", {"holder": b.pk, "assignee": b.pk}, format="json")
    assert inbox(cb)["unread"] == 2  # same person: nothing happened
    cb.post(f"/api/v1/tasks/{task['id']}/assign", {"holder": b.pk, "assignee": c.pk, "note": "Yours"}, format="json")
    assert inbox(cc)["results"][0]["body"] == "Yours"

    own = ca.post("/api/v1/tasks/", {"title": "Mine", "assignee": a.pk}, format="json").json()
    ca.post(f"/api/v1/tasks/{own['id']}/comment", {"body": "note"}, format="json")
    assert inbox(ca)["unread"] == 2


def test_reading_is_personal_and_keeps_later_ones_unread(db):
    b = make_user("bob")
    make_user("anna")
    ca, cb = signed_in("anna"), signed_in("bob")
    first, second, third = (Notification.objects.create(user=b, kind="task_comment", title=t) for t in "123")
    assert ca.post("/api/v1/notifications/read", {"id": first.pk}, format="json").json()["unread"] == 0
    assert inbox(cb)["unread"] == 3
    assert cb.post("/api/v1/notifications/read", {"up_to": second.pk}, format="json").json()["unread"] == 1
    assert [n["read"] for n in inbox(cb)["results"]] == [False, True, True]
    assert cb.post("/api/v1/notifications/read", {}, format="json").status_code == 400
    assert cb.post("/api/v1/notifications/read", {"id": third.pk}, format="json").json()["unread"] == 0
    assert APIClient().get("/api/v1/notifications/").status_code == 401


def test_restore_tells_every_other_active_user(owner):
    other, gone = make_user("bob"), make_user("gone", is_active=False)
    first, _, _ = seed(owner)
    seed(owner)
    Activation.objects.all().delete()
    snapshots.restore(first.pk, owner, SnapshotPointer.get().revision)
    row = Notification.objects.get()
    assert row.user_id == other.pk != gone.pk and row.revision == 3
    assert row.title == "Earlier planning data was restored: snapshot 01 Dec 2026"
