"""Team tasks (MASTER §28): who may change them, and how the two clocks run."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from rest_framework.test import APIClient

from apps.accounts.capabilities import Role
from apps.audit.models import AuditEvent
from apps.tasks.models import Task, TaskAssignment

from .conftest import make_user, signed_in

pytestmark = pytest.mark.django_db
RIYADH = ZoneInfo("Asia/Riyadh")


@pytest.fixture
def team(db):
    users = {"a": make_user("anna.a"), "b": make_user("bo.b", Role.VIEWER),
             "m": make_user("mgr.m", grants=("task_manager",))}
    return users, {k: signed_in(u.username) for k, u in users.items()}


def create(client, assignee, **extra):
    r = client.post("/api/v1/tasks/", {"title": "Call supplier", "assignee": assignee.pk, **extra}, format="json")
    assert r.status_code == 201, r.content
    return r.json()


def post(client, task, what, **body):
    return client.post(f"/api/v1/tasks/{task['id']}/{what}", body, format="json")


def test_only_holder_or_manager_hands_over_and_completes(team):
    users, clients = team
    task = create(clients["a"], users["b"], description="Ask for a date")
    assert task["can_manage"] is False  # creating a task does not keep control of it
    refused = post(clients["a"], task, "complete", holder=users["b"].pk)
    assert refused.status_code == 422 and refused.json()["code"] == "not_holder"
    assert post(clients["b"], task, "assign", holder=users["b"].pk, assignee=users["a"].pk, note="Your vendor").status_code == 200
    late = post(clients["b"], task, "complete", holder=users["b"].pk)
    assert late.status_code == 409 and late.json()["code"] == "stale_record"
    done = post(clients["m"], task, "complete", holder=users["a"].pk, note="Confirmed").json()
    assert done["status"] == "completed" and done["completed_by"]["full_name"] == "Mgr.M" and not done["can_manage"]
    assert [h["kind"] for h in done["history"]] == ["created", "assigned", "assigned", "comment", "completed"]
    assert done["history"][2]["text"] == "Your vendor"
    assert post(clients["m"], task, "complete", holder=users["a"].pk).json()["code"] == "already_completed"
    assert list(AuditEvent.objects.filter(action__startswith="task.").order_by("id").values_list("action", flat=True)) == [
        "task.create", "task.assign", "task.complete"]


def test_clocks_use_riyadh_dates_and_freeze(team, monkeypatch):
    users, clients = team
    task = create(clients["a"], users["a"])
    row = Task.objects.get(pk=task["id"])
    now = datetime(2026, 12, 20, 0, 30, tzinfo=RIYADH)  # 19 Dec 21:30 UTC
    monkeypatch.setattr("django.utils.timezone.now", lambda: now)
    Task.objects.filter(pk=row.pk).update(created_at=now - timedelta(days=9), assigned_at=now - timedelta(hours=1))
    read = lambda: clients["m"].get(f"/api/v1/tasks/{row.pk}").json()  # noqa: E731
    assert (read()["total_age"], read()["pending_days"]) == (9, 1)  # assigned at 23:30 the day before

    Task.objects.filter(pk=row.pk).update(assigned_at=now - timedelta(days=4))
    assert post(clients["b"], task, "comment", body="Any news?").status_code == 201
    assert post(clients["a"], task, "assign", holder=users["a"].pk, assignee=users["a"].pk).status_code == 200
    assert read()["pending_days"] == 4 and TaskAssignment.objects.filter(task=row).count() == 1
    post(clients["a"], task, "assign", holder=users["a"].pk, assignee=users["b"].pk)
    assert (read()["total_age"], read()["pending_days"]) == (9, 0)

    post(clients["b"], task, "complete", holder=users["b"].pk)
    done = Task.objects.get(pk=row.pk).completed_at
    monkeypatch.setattr("django.utils.timezone.now", lambda: done + timedelta(minutes=5))
    Task.objects.filter(pk=row.pk).update(created_at=done - timedelta(days=30), assigned_at=done - timedelta(days=20),
                                          completed_at=done - timedelta(days=10))
    assert (read()["total_age"], read()["pending_days"]) == (20, 10)


def test_lists_counts_search_and_people(team):
    users, clients = team
    create(clients["a"], users["a"], title="First", po="PO-1")
    second = create(clients["a"], users["b"], title="Second")
    make_user("gone.g", is_active=False)
    ask = lambda c, **q: clients[c].get("/api/v1/tasks/", q).json()  # noqa: E731
    assert [t["title"] for t in ask("a", view="mine")["results"]] == ["First"]
    assert ask("a", view="team")["counts"] == {"mine": 1, "team": 2}
    assert [t["title"] for t in ask("a", view="team", search="po-1")["results"]] == ["First"]
    post(clients["b"], second, "complete", holder=users["b"].pk)
    assert [t["title"] for t in ask("a", view="completed")["results"]] == ["Second"]
    names = [p["full_name"] for p in clients["a"].get("/api/v1/tasks/people").json()["results"]]
    assert names == ["Anna.A", "Bo.B", "Mgr.M"]


def test_invalid_assignee_and_anonymous(team):
    users, clients = team
    gone = make_user("gone.g", is_active=False)
    r = clients["a"].post("/api/v1/tasks/", {"title": "x", "assignee": gone.pk}, format="json")
    assert r.status_code == 422 and r.json()["code"] == "invalid_assignee"
    assert clients["a"].post("/api/v1/tasks/", {"title": "", "assignee": users["a"].pk}, format="json").status_code == 400
    assert APIClient().get("/api/v1/tasks/").status_code == 401
    assert clients["a"].get("/api/v1/tasks/999").status_code == 404
