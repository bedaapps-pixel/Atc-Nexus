import pytest
from rest_framework.test import APIClient

from apps.accounts.models import UserSession
from apps.audit.models import AuditEvent

from .conftest import PASSWORD, make_user, signed_in

pytestmark = pytest.mark.django_db


def test_sign_in_returns_profile_and_stores_only_session_digest():
    make_user("eng1")
    client = APIClient()
    r = client.post("/api/v1/auth/login", {"username": "  ENG1 ", "password": PASSWORD}, format="json")
    assert r.status_code == 200
    assert r.json()["username"] == "eng1"
    assert "view_plan" in r.json()["capabilities"]
    cookie = client.cookies["nexus_session"].value
    row = UserSession.objects.get()
    assert row.session_key != cookie and len(row.session_key) == 64
    assert row.user.username == "eng1"
    assert client.get("/api/v1/auth/me").status_code == 200
    event = AuditEvent.objects.get(action="auth.sign_in")
    assert event.result == "success" and event.actor.username == "eng1"


def test_wrong_password_is_rejected_and_audited_without_secret():
    make_user("eng1")
    r = APIClient().post("/api/v1/auth/login", {"username": "eng1", "password": "nope-nope-nope"}, format="json")
    assert r.status_code == 401
    assert r.json()["code"] == "invalid_credentials"
    event = AuditEvent.objects.get(action="auth.sign_in")
    assert event.result == "failure" and event.actor is None and event.actor_name == "eng1"
    assert "nope" not in str(event.detail)


def test_unknown_and_inactive_accounts_cannot_sign_in():
    make_user("gone", is_active=False)
    for name in ("gone", "ghost"):
        r = APIClient().post("/api/v1/auth/login", {"username": name, "password": PASSWORD}, format="json")
        assert r.status_code == 401


def test_repeated_failures_lock_the_username(settings):
    settings.NEXUS_LOGIN_MAX_FAILURES = 3
    make_user("eng1")
    client = APIClient()
    for _ in range(3):
        client.post("/api/v1/auth/login", {"username": "eng1", "password": "wrong-wrong-1"}, format="json")
    r = client.post("/api/v1/auth/login", {"username": "eng1", "password": PASSWORD}, format="json")
    assert r.status_code == 429
    assert AuditEvent.objects.filter(action="auth.sign_in", result="denied").count() == 1
    # a stranger cannot lock the person out: another address still signs in
    r = client.post("/api/v1/auth/login", {"username": "eng1", "password": PASSWORD}, format="json",
                    REMOTE_ADDR="10.0.0.9")
    assert r.status_code == 200


def test_failures_from_many_addresses_lock_the_username_for_everyone(settings):
    settings.NEXUS_LOGIN_MAX_FAILURES, settings.NEXUS_LOGIN_MAX_FAILURES_ALL = 3, 4
    make_user("eng1")
    client = APIClient()
    for i in range(4):
        client.post("/api/v1/auth/login", {"username": "eng1", "password": "wrong-wrong-1"}, format="json",
                    REMOTE_ADDR=f"10.0.0.{i}")
    r = client.post("/api/v1/auth/login", {"username": "eng1", "password": PASSWORD}, format="json",
                    REMOTE_ADDR="10.0.0.99")
    assert r.status_code == 429


def test_guessing_the_current_password_is_logged_and_limited(settings):
    settings.NEXUS_LOGIN_MAX_FAILURES = 2
    make_user("eng1")
    client = signed_in("eng1")
    body = {"current_password": "wrong-wrong-1", "new_password": "Another-Pass-2026"}
    for _ in range(2):
        assert client.post("/api/v1/auth/password", body, format="json").json()["code"] == "wrong_password"
    assert AuditEvent.objects.filter(action="auth.password_change", result="failure").count() == 2
    right = {**body, "current_password": PASSWORD}
    assert client.post("/api/v1/auth/password", right, format="json").status_code == 429


def test_sign_in_requires_csrf_token():
    make_user("eng1")
    client = APIClient(enforce_csrf_checks=True)
    body = {"username": "eng1", "password": PASSWORD}
    assert client.post("/api/v1/auth/login", body, format="json").status_code == 403
    client.get("/api/v1/auth/csrf")
    token = client.cookies["nexus_csrf"].value
    assert client.post("/api/v1/auth/login", body, format="json", HTTP_X_CSRFTOKEN=token).status_code == 200
    # state-changing calls after sign-in also need the token
    assert client.post("/api/v1/auth/logout").status_code == 403


def test_anonymous_requests_get_401():
    client = APIClient()
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/users/").status_code == 401


def test_logout_kills_the_session():
    make_user("eng1")
    client = signed_in("eng1")
    cookie = client.cookies["nexus_session"].value
    assert client.post("/api/v1/auth/logout").status_code == 204
    replay = APIClient()
    replay.cookies["nexus_session"] = cookie
    assert replay.get("/api/v1/auth/me").status_code == 401
    assert UserSession.objects.count() == 0


def test_forced_password_change_blocks_everything_else():
    make_user("owner2", role="super_admin", must_change=True)
    client = signed_in("owner2")
    r = client.get("/api/v1/users/")
    assert r.status_code == 403 and r.json()["code"] == "password_change_required"
    assert client.get("/api/v1/auth/me").json()["must_change_password"] is True

    weak = client.post("/api/v1/auth/password", {"current_password": PASSWORD, "new_password": "12345678"},
                       format="json")
    assert weak.status_code == 400
    same = client.post("/api/v1/auth/password", {"current_password": PASSWORD, "new_password": PASSWORD},
                       format="json")
    assert same.status_code == 422
    ok = client.post("/api/v1/auth/password",
                     {"current_password": PASSWORD, "new_password": "Another-Good-Pass-9"}, format="json")
    assert ok.status_code == 200 and ok.json()["must_change_password"] is False
    assert client.get("/api/v1/users/").status_code == 200


def test_password_change_keeps_this_session_and_revokes_others():
    make_user("eng1")
    first, second = signed_in("eng1"), signed_in("eng1")
    r = first.post("/api/v1/auth/password",
                   {"current_password": PASSWORD, "new_password": "Brand-New-Pass-77"}, format="json")
    assert r.status_code == 200
    assert first.get("/api/v1/auth/me").status_code == 200
    assert second.get("/api/v1/auth/me").status_code == 401
    wrong = first.post("/api/v1/auth/password",
                       {"current_password": "not-it-at-all", "new_password": "Brand-New-Pass-88"}, format="json")
    assert wrong.status_code == 422 and wrong.json()["code"] == "wrong_password"


def test_preferences_are_personal_and_validated():
    make_user("eng1")
    client = signed_in("eng1")
    r = client.patch("/api/v1/auth/me/preferences", {"theme": "dark", "sidebar_collapsed": True}, format="json")
    assert r.status_code == 200 and r.json()["preferences"] == {"theme": "dark", "sidebar_collapsed": True}
    assert client.patch("/api/v1/auth/me/preferences", {"theme": "pink"}, format="json").status_code == 400


def test_health_is_public():
    r = APIClient().get("/api/v1/health")
    assert r.status_code == 200 and r.json()["database"] == "ok"


def test_rules_are_readable_by_any_signed_in_user_and_not_writable():
    make_user("view1", role="viewer")
    client = signed_in("view1")
    r = client.get("/api/v1/rules")
    assert r.status_code == 200 and r.json()["rule_version"]
    assert client.post("/api/v1/rules", {}, format="json").status_code == 405
    assert APIClient().get("/api/v1/rules").status_code == 401


def test_audit_address_trusts_forwarding_only_as_configured(settings):
    from django.test import RequestFactory

    from apps.audit.services import client_ip

    request = RequestFactory().get("/", HTTP_X_FORWARDED_FOR="6.6.6.6, 10.0.0.9", REMOTE_ADDR="172.18.0.5")
    settings.NEXUS_PROXY_COUNT = 0
    assert client_ip(request) == "172.18.0.5"
    settings.NEXUS_PROXY_COUNT = 1
    assert client_ip(request) == "10.0.0.9"
    settings.NEXUS_PROXY_COUNT = 2
    assert client_ip(request) == "6.6.6.6"
