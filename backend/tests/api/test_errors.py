"""Error monitoring: what is collected, how it is grouped, who is told and who may look."""

import logging
from datetime import timedelta

import pytest
from django.db import OperationalError
from django.utils import timezone

from apps.audit.models import AuditEvent
from apps.core import housekeeping, monitoring
from apps.core.models import ErrorReport
from apps.notifications.models import Notification

from .conftest import make_user, signed_in

pytestmark = pytest.mark.django_db
log = logging.getLogger("apps.somewhere")


def fail(text="lot 12 is wrong\x00"):
    try:
        raise ValueError(text)
    except ValueError:
        log.exception("Step %s failed", 4)


def test_a_failed_request_is_recorded_without_its_query(admin_client, monkeypatch):
    admin_client.raise_request_exception = False

    text = "duplicate key\nDETAIL:  Key (code)=(secret-code\nsecret second line) already exists."

    def broken(*_):
        raise RuntimeError(text)

    monkeypatch.setattr("apps.core.views._check_cache", broken)
    assert admin_client.get("/api/v1/system?search=secret-term").status_code == 500
    row = ErrorReport.objects.get()
    assert (row.source, row.kind, row.message) == ("server", "RuntimeError", "duplicate key")
    assert row.context["path"] == "/api/v1/system" and row.context["user"] == "owner"
    assert "test_errors.py" in row.location and "RuntimeError" in row.trace
    assert "secret" not in row.trace + str(row.context) + row.message


def test_equal_failures_share_a_report_and_one_that_returns_opens_it_again(admin_client):
    make_user("eng1")
    fail()
    fail("lot 13 is wrong")
    row = ErrorReport.objects.get()
    assert row.count == 2 and row.message == "lot 13 is wrong" and row.context["log"] == "Step 4 failed"
    assert list(Notification.objects.filter(kind="error").values_list("user__username", flat=True)) == ["owner"]

    url = f"/api/v1/errors/{row.pk}"
    assert admin_client.patch(url, {"status": "resolved"}, format="json").json()["resolved_by"] == "Owner"
    assert admin_client.get("/api/v1/errors/").json()["open"] == 0
    assert admin_client.get("/api/v1/errors/?status=resolved").json()["count"] == 1
    Notification.objects.update(read_at=timezone.now())
    fail()
    body = admin_client.get(url).json()
    assert (body["status"], body["count"], body["resolved_by"]) == ("open", 3, None) and "ValueError" in body["trace"]
    assert Notification.objects.filter(kind="error", title="An error came back").count() == 1
    assert admin_client.get("/api/v1/system").json()["open_errors"] == 1
    assert AuditEvent.objects.filter(action="error.resolve").count() == 1


def test_an_unread_notice_is_not_repeated(admin):
    fail()
    log.error("Something else")
    assert ErrorReport.objects.count() == 2 and Notification.objects.count() == 1


def test_warnings_and_refused_hosts_are_not_errors(admin):
    log.warning("careful")
    logging.getLogger("django.security.DisallowedHost").error("Invalid HTTP_HOST header")
    assert not ErrorReport.objects.exists()


def test_a_failing_database_pauses_the_collection_and_never_reaches_the_caller(admin, monkeypatch, capsys):
    calls = []

    def down(**_):
        calls.append(1)
        raise OperationalError("down")

    monkeypatch.setattr(monitoring, "report", down)
    fail()
    fail()
    assert len(calls) == 1


def test_only_administrators_look(admin):
    make_user("eng1")
    fail()
    client = signed_in("eng1")
    assert client.get("/api/v1/errors/").status_code == 403
    assert client.get(f"/api/v1/errors/{ErrorReport.objects.get().pk}").status_code == 403


def test_browser_errors(admin, client):
    make_user("eng1")
    eng = signed_in("eng1")
    body = {"kind": "TypeError", "message": "row 5 is undefined", "trace": "at x", "path": "/shortages?search=secret"}
    assert client.post("/api/v1/errors/browser", body, content_type="application/json").status_code == 401
    assert eng.post("/api/v1/errors/browser", body, format="json").status_code == 204
    eng.post("/api/v1/errors/browser", {**body, "message": "row 6 is undefined"}, format="json")
    row = ErrorReport.objects.get()
    assert (row.source, row.count, row.location, row.context["user"]) == ("browser", 2, "/shortages", "eng1")
    assert eng.post("/api/v1/errors/browser", {**body, "message": "x" * 1001}, format="json").status_code == 400
    for code in (130, 185):
        text = f"Minified React error #{code}; visit https://react.dev/errors/{code}"
        eng.post("/api/v1/errors/browser", {**body, "message": text}, format="json")
    assert ErrorReport.objects.count() == 3
    codes = [eng.post("/api/v1/errors/browser", body, format="json").status_code for _ in range(10)]
    assert codes[-1] == 429


def test_old_reports_are_removed(admin):
    fail()
    log.error("Something else")
    first, second = ErrorReport.objects.order_by("id")
    now = timezone.now()
    ErrorReport.objects.filter(pk=first.pk).update(status="resolved", last_seen=now - timedelta(days=31))
    ErrorReport.objects.filter(pk=second.pk).update(last_seen=now - timedelta(days=31))
    assert housekeeping.run()["errors removed"] == 1
    ErrorReport.objects.update(last_seen=now - timedelta(days=91))
    assert housekeeping.run()["errors removed"] == 1


def test_the_worker_collects_too(admin):
    from config.celery import _collect_errors

    logger = logging.Logger("worker-root")
    _collect_errors(logger)
    logger.error("Job lost", extra={"data": {"name": "reports.build", "args": "['private']"}})
    row = ErrorReport.objects.get()
    assert row.source == "worker" and row.context == {"job": "reports.build"}
