"""Whole-application checks: every address refuses strangers, simultaneous changes, query counts and clean-up."""

import os
import threading
import time
from datetime import timedelta
from uuid import uuid4

import pytest
from django.core.cache import cache
from django.db import connection, connections
from django.db.models import F
from django.test.utils import CaptureQueriesContext
from django.urls import URLPattern, URLResolver, get_resolver
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.capabilities import Grant, Role
from apps.accounts.models import User, UserSession
from apps.core import housekeeping
from apps.core.exceptions import BusinessRuleError
from apps.core.tasks import heartbeat
from apps.planning import refresh
from apps.planning.models import DemandLine, ExclusionState
from apps.reporting.models import ReportExport
from apps.snapshots import intake, services
from apps.snapshots.models import Activation, ImportBatch, SnapshotPointer
from apps.tasks.models import Task

from .conftest import PASSWORD, make_user, signed_in
from .test_data_center import preview, upload
from .test_planning import random_fixture, seed

pytestmark = pytest.mark.django_db(transaction=True)
S = ImportBatch.Status
METHODS = ("get", "post", "put", "patch", "delete")
PUBLIC = {"health", "auth-csrf", "auth-login"}


@pytest.fixture(autouse=True)
def private(settings, tmp_path):
    settings.PRIVATE_STORAGE_ROOT = tmp_path / "private"
    settings.CELERY_TASK_ALWAYS_EAGER = True


def addresses() -> list[tuple[str, str, list[str]]]:
    """(name, address, methods it has) of everything the server answers."""
    out = []

    def walk(patterns, prefix):
        for p in patterns:
            route = prefix + str(p.pattern)
            if isinstance(p, URLResolver):
                walk(p.url_patterns, route)
            elif isinstance(p, URLPattern):
                for kind, value in (("<int:pk>", "1"), ("<uuid:pk>", str(uuid4())), ("<slug:report_id>", "shortages"),
                                    ("<slug:key>", "abc")):
                    route = route.replace(kind, value)
                assert "<" not in route
                out.append((p.name, "/" + route, [m for m in METHODS if hasattr(p.callback.view_class, m)]))
    walk(get_resolver().url_patterns, "")
    return out


# ------------------------------------------------------------------ access


def test_every_address_refuses_strangers_and_temporary_passwords():
    make_user("temp1", Role.SUPER_ADMIN, must_change=True)
    stranger, pending = APIClient(), signed_in("temp1")
    listed = addresses()
    assert len(listed) > 40
    for name, url, methods in listed:
        if name in PUBLIC:
            continue
        for method in methods:
            assert getattr(stranger, method)(url, {}, format=None if method == "get" else "json").status_code == 401, (method, url)
            if not name.startswith("auth-"):
                r = getattr(pending, method)(url, {}, format=None if method == "get" else "json")
                assert (r.status_code, r.json()["code"]) == (403, "password_change_required"), (method, url)


def test_a_viewer_can_change_nothing_shared():
    make_user("view1", Role.VIEWER)
    client = signed_in("view1")
    own = {"auth-", "notifications", "favorites", "saved-report", "task", "error-browser"}  # personal records, task participation
    refused = 0
    for name, url, methods in addresses():
        if name in PUBLIC or any(name.startswith(x) for x in own):
            continue
        for method in set(methods) - {"get"}:
            if name == "report-preview":
                continue  # reads through POST; it needs the export permission, checked with the reports
            assert getattr(client, method)(url, {}, format="json").status_code == 403, (method, url)
            refused += 1
    assert refused >= 9


def test_writes_need_the_csrf_token():
    make_user("eng1", Role.ENGINEER)
    client = APIClient(enforce_csrf_checks=True)
    token = client.get("/api/v1/auth/csrf") and client.cookies["nexus_csrf"].value
    assert client.post("/api/v1/auth/login", {"username": "eng1", "password": PASSWORD}, format="json",
                       HTTP_X_CSRFTOKEN=token).status_code == 200
    for name, url, methods in addresses():
        for method in set(methods) - {"get"}:
            if name not in PUBLIC:
                form = "multipart" if url == "/api/v1/imports/" else "json"
                r = getattr(client, method)(url, {}, format=form)
                assert r.status_code == 403 and "CSRF" in r.content.decode(), (method, url, r.content)


# ------------------------------------------------------------------ simultaneous changes


def together(*jobs) -> list:
    """Run the jobs at the same moment, each on its own database connection."""
    gate, results = threading.Barrier(len(jobs)), [None] * len(jobs)

    def run(i, job):
        try:
            gate.wait(5)
            results[i] = job()
        finally:
            connections.close_all()
    threads = [threading.Thread(target=run, args=(i, j)) for i, j in enumerate(jobs)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(30)
    return results


def test_two_publications_at_once_activate_only_one(tmp_path):
    clients = []
    for name in ("pub1", "pub2"):
        make_user(name, Role.ENGINEER, grants=(Grant.PUBLISH_DATA,))
        clients.append(signed_in(name))
    batches = [preview(c, tmp_path, snapshot_date=f"2026-12-0{i}")["id"] for i, c in enumerate(clients, start=1)]

    def publishing(c, pk):
        return lambda: c.post(f"/api/v1/imports/{pk}/publish", {"expected_revision": 0}, format="json").status_code
    assert sorted(together(*(publishing(c, b) for c, b in zip(clients, batches, strict=True)))) == [200, 409]
    assert SnapshotPointer.get().revision == 1 and Activation.objects.count() == 1
    assert ImportBatch.objects.filter(status=S.PUBLISHED).count() == 1


def test_one_person_double_clicking_publish(tmp_path):
    make_user("pub1", Role.ENGINEER, grants=(Grant.PUBLISH_DATA,))
    client = signed_in("pub1")
    pk = preview(client, tmp_path)["id"]
    codes = together(*[lambda: signed_in("pub1").post(f"/api/v1/imports/{pk}/publish", {"expected_revision": 0},
                                                      format="json").status_code] * 3)
    assert codes.count(200) == 1 and SnapshotPointer.get().revision == 1


def test_a_task_is_completed_once():
    boss = make_user("boss1", Role.ENGINEER, grants=(Grant.TASK_MANAGER,))
    holder = make_user("hold1", Role.ENGINEER)
    clients = [signed_in(u) for u in ("boss1", "hold1")]
    task = Task.objects.create(title="Call vendor", created_by=boss, assignee=holder)
    codes = together(*[lambda c=c: c.post(f"/api/v1/tasks/{task.pk}/complete", {"holder": holder.pk},
                                          format="json").status_code for c in clients])
    assert sorted(codes) == [200, 409]


# ------------------------------------------------------------------ number of queries


def queries(client, path, **params) -> int:
    revision = SnapshotPointer.get().revision
    client.get(f"/api/v1/{path}", {"revision": revision, **params})  # fill the action cache
    with CaptureQueriesContext(connection) as seen:
        r = client.get(f"/api/v1/{path}", {"revision": revision, **params})
    assert r.status_code == 200, r.content
    return len(seen)


@pytest.mark.parametrize("path,params", [
    ("plan/materials", {}), ("plan/orders", {}), ("plan/orders", {"one_blocker": 1}), ("plan/shortages", {}),
    ("procurement/actions", {}), ("plan/overview", {}), ("plan/search", {"q": "MO"}),
])
def test_queries_do_not_grow_with_the_number_of_rows(path, params):
    owner = make_user("owner", Role.SUPER_ADMIN)
    client = signed_in("owner")
    seed(owner, random_fixture(2))
    few = queries(client, path, **params, page_size=2)
    many = queries(client, path, **params, page_size=100)
    assert many <= few + 1 and many < 40


# ------------------------------------------------------------------ clean-up and health


def test_housekeeping_removes_only_what_nobody_can_reach(tmp_path):
    user = make_user("pub1", Role.ENGINEER, grants=(Grant.PUBLISH_DATA,))
    client = signed_in("pub1")
    active = preview(client, tmp_path)["id"]
    client.post(f"/api/v1/imports/{active}/publish", {"expected_revision": 0}, format="json")
    old = preview(client, tmp_path, snapshot_date="2026-12-02", variant=1)["id"]
    assert not any(housekeeping.run().values())  # nothing to do yet

    long_ago = timezone.now() - timedelta(days=2)
    ImportBatch.objects.filter(pk=old).update(preview_expires_at=long_ago)
    busy = ImportBatch.objects.create(snapshot_date="2026-12-03", uploaded_by=user, digest="x", status=S.PROCESSING)
    lost = ImportBatch.objects.create(snapshot_date="2026-12-03", uploaded_by=user, digest="y", status=S.PROCESSING,
                                      created_at=long_ago)
    orphan, fresh = intake.storage_root() / "orphan", intake.storage_root() / "fresh"
    for folder in (orphan, fresh):
        folder.mkdir()
    os.utime(orphan, (time.time() - 2 * 86400,) * 2)
    export = ReportExport.objects.create(user=user, report="shortages", title="x", config={}, revision=1, created_at=long_ago)
    UserSession.objects.create(session_key="old", session_data="", expire_date=long_ago)
    housekeeping.run()

    status = dict(ImportBatch.objects.values_list("pk", "status"))
    assert (status[active], status[old], status[busy.pk], status[lost.pk]) == (S.PUBLISHED, S.EXPIRED, S.PROCESSING, S.ERROR)
    assert DemandLine.objects.filter(batch_id=active).exists() and not DemandLine.objects.filter(batch_id=old).exists()
    folders = {f.name for f in intake.storage_root().iterdir()}
    kept = {f.storage_name.split("/")[0] for f in ImportBatch.objects.get(pk=active).files.all()}
    assert folders == kept | {"fresh"}
    assert not ReportExport.objects.filter(pk=export.pk).exists()
    assert not UserSession.objects.filter(session_key="old").exists()
    assert client.get("/api/v1/auth/me").status_code == 200  # live sessions stay


def test_a_batch_given_up_during_its_calculation_never_becomes_a_preview(tmp_path, monkeypatch):
    make_user("pub1", Role.ENGINEER, grants=(Grant.PUBLISH_DATA,))
    client = signed_in("pub1")
    allocate = refresh.allocate

    def slow(snapshot):
        ImportBatch.objects.update(created_at=timezone.now() - timedelta(hours=2))
        assert housekeeping.stop_lost_batches() == 1
        return allocate(snapshot)
    monkeypatch.setattr(refresh, "allocate", slow)
    pk = upload(client, tmp_path).json()["id"]
    assert client.get(f"/api/v1/imports/{pk}").json()["status"] == "error"
    assert not DemandLine.objects.filter(batch_id=pk).exists()


def test_expiring_never_overrides_a_publication(tmp_path):
    make_user("pub1", Role.ENGINEER, grants=(Grant.PUBLISH_DATA,))
    client = signed_in("pub1")
    pk = preview(client, tmp_path)["id"]
    seen = ImportBatch.objects.get(pk=pk)  # read just before the publication below
    assert client.post(f"/api/v1/imports/{pk}/publish", {"expected_revision": 0}, format="json").status_code == 200
    seen.preview_expires_at = timezone.now()
    assert services.refresh_state(seen).status == S.PUBLISHED
    assert ImportBatch.objects.get(pk=pk).status == S.PUBLISHED


def test_one_failing_step_does_not_stop_the_others(monkeypatch):
    def broken():
        raise RuntimeError("disk")
    monkeypatch.setitem(housekeeping.STEPS, "previews expired", broken)
    done = housekeeping.run()
    assert "previews expired" not in done and "sessions removed" in done


def test_health_reports_a_silent_worker(settings):
    settings.CELERY_TASK_ALWAYS_EAGER = False
    cache.clear()
    health = lambda: APIClient().get("/api/v1/health")  # noqa: E731
    assert health().status_code == 200 and health().json()["worker"] == "unavailable"
    heartbeat()
    assert health().json()["worker"] == "ok"


def test_two_administrators_cannot_remove_each_other():
    a, b = make_user("admin1", Role.SUPER_ADMIN), make_user("admin2", Role.SUPER_ADMIN)
    for _ in range(3):
        clients = {u.pk: signed_in(u.username) for u in (a, b)}

        def demote(client, pk):
            return lambda: client.patch(f"/api/v1/users/{pk}", {"role": "viewer"}, format="json").status_code
        codes = together(demote(clients[a.pk], b.pk), demote(clients[b.pk], a.pk))
        assert sorted(codes)[0] == 200 and sorted(codes)[1] in (403, 422)
        assert User.objects.filter(role=Role.SUPER_ADMIN, is_active=True).count() == 1
        User.objects.update(role=Role.SUPER_ADMIN)


def test_discarding_never_overrides_a_publication(tmp_path, monkeypatch):
    user = make_user("pub1", Role.ENGINEER, grants=(Grant.PUBLISH_DATA,))
    client = signed_in("pub1")
    pk = preview(client, tmp_path)["id"]
    retention, results = services.apply_retention, []

    def discard():
        try:
            services.discard(pk, user)
        except BusinessRuleError as error:
            results.append(str(error.detail))
        finally:
            connections.close_all()
    other = threading.Thread(target=discard)

    def slow(pointer):  # the discard arrives while the publication is not committed yet
        other.start()
        time.sleep(0.3)
        return retention(pointer)
    monkeypatch.setattr(services, "apply_retention", slow)
    assert client.post(f"/api/v1/imports/{pk}/publish", {"expected_revision": 0}, format="json").status_code == 200
    other.join(10)
    assert results == ["This batch cannot be discarded."] and ImportBatch.objects.get(pk=pk).status == S.PUBLISHED


def test_housekeeping_finishes_a_lost_readiness_refresh(tmp_path):
    batch, _, _ = seed(make_user("owner", Role.SUPER_ADMIN))
    assert housekeeping.finish_readiness_refresh() == 0
    ExclusionState.objects.update(revision=F("revision") + 1)  # the queued refresh never ran
    assert housekeeping.finish_readiness_refresh() == 1
    batch.refresh_from_db()
    assert batch.exclusion_revision == ExclusionState.get().revision and housekeeping.finish_readiness_refresh() == 0
