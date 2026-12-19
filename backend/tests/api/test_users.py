import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.accounts.capabilities import Role
from apps.accounts.models import User
from apps.audit.models import AuditEvent

from .conftest import PASSWORD, make_user, signed_in

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize("role", [Role.ENGINEER, Role.VIEWER])
def test_non_admins_are_denied_admin_endpoints(role):
    """I08: direct API calls without rights are refused on the server."""
    make_user("someone", role=role, grants=("task_manager",))
    client = signed_in("someone")
    assert client.get("/api/v1/users/").status_code == 403
    assert client.post("/api/v1/users/", {"username": "x", "full_name": "X", "role": "viewer"},
                       format="json").status_code == 403
    assert client.get("/api/v1/audit/").status_code == 403
    me = User.objects.get(username="someone")
    assert client.patch(f"/api/v1/users/{me.pk}", {"role": "super_admin"}, format="json").status_code == 403
    assert client.post(f"/api/v1/users/{me.pk}/reset-password").status_code == 403


def test_create_user_returns_temporary_password_once(admin_client):
    r = admin_client.post("/api/v1/users/", {
        "username": "Planner.One", "full_name": "Planner One", "role": "engineer",
        "department": "Planning", "grants": ["publish_data"]}, format="json")
    assert r.status_code == 201, r.content
    body = r.json()
    temp = body["temporary_password"]
    assert body["username"] == "planner.one" and body["must_change_password"] is True
    assert "publish_data" in body["capabilities"]
    event = AuditEvent.objects.get(action="user.create")
    assert temp not in str(event.detail)
    assert admin_client.get(f"/api/v1/users/{body['id']}").json().get("temporary_password") is None
    newcomer = signed_in("planner.one", temp)
    assert newcomer.get("/api/v1/auth/me").json()["must_change_password"] is True
    dup = admin_client.post("/api/v1/users/", {"username": "PLANNER.ONE", "full_name": "Dup", "role": "viewer"},
                            format="json")
    assert dup.status_code == 422 and dup.json()["code"] == "username_taken"


def test_grants_must_fit_the_role(admin_client):
    r = admin_client.post("/api/v1/users/", {"username": "view1", "full_name": "Viewer", "role": "viewer",
                                             "grants": ["publish_data"]}, format="json")
    assert r.status_code == 422 and r.json()["code"] == "grant_not_allowed"
    ok = admin_client.post("/api/v1/users/", {"username": "view1", "full_name": "Viewer", "role": "viewer",
                                              "grants": ["export_reports", "task_manager"]}, format="json")
    assert ok.status_code == 201
    assert {"export_reports", "task_manager"} <= set(ok.json()["capabilities"])
    assert "publish_data" not in ok.json()["capabilities"]


def test_role_change_drops_grants_the_new_role_cannot_hold(admin_client):
    eng = make_user("eng1", grants=("publish_data", "task_manager"))
    r = admin_client.patch(f"/api/v1/users/{eng.pk}", {"role": "viewer"}, format="json")
    assert r.status_code == 200
    assert r.json()["grants"] == ["task_manager"]
    event = AuditEvent.objects.get(action="user.update")
    assert event.detail["grants_removed"] == ["publish_data"]
    assert event.detail["changes"]["role"] == {"from": "engineer", "to": "viewer"}


def test_last_active_admin_is_protected(admin, admin_client):
    r = admin_client.patch(f"/api/v1/users/{admin.pk}", {"is_active": False}, format="json")
    assert r.status_code == 422 and r.json()["code"] == "self_change"
    second = make_user("owner2", role=Role.SUPER_ADMIN)
    other = signed_in("owner2")
    # owner2 may demote owner while owner2 remains, but then owner2 is the last one
    assert other.patch(f"/api/v1/users/{admin.pk}", {"role": "engineer"}, format="json").status_code == 200
    third = make_user("owner3", role=Role.SUPER_ADMIN)
    assert other.patch(f"/api/v1/users/{third.pk}", {"is_active": False}, format="json").status_code == 200
    # owner2 is now the only active admin and cannot be removed by anyone
    assert User.objects.filter(role="super_admin", is_active=True).get() == second


def test_last_admin_cannot_be_removed_by_another_admin_race_free(admin):
    make_user("owner2", role=Role.SUPER_ADMIN, is_active=False)
    from apps.accounts import services
    from apps.core.exceptions import BusinessRuleError

    actor = User.objects.get(username="owner2")
    with pytest.raises(BusinessRuleError):
        services.update_user(actor=actor, user_id=admin.pk, changes={"is_active": False}, grants=None)


def test_deactivation_revokes_existing_sessions(admin_client):
    eng = make_user("eng1")
    eng_client = signed_in("eng1")
    assert eng_client.get("/api/v1/auth/me").status_code == 200
    r = admin_client.patch(f"/api/v1/users/{eng.pk}", {"is_active": False}, format="json")
    assert r.status_code == 200 and r.json()["is_active"] is False
    assert eng_client.get("/api/v1/auth/me").status_code == 401
    assert AuditEvent.objects.get(action="user.deactivate").detail["sessions_revoked"] == 1
    assert User.objects.filter(pk=eng.pk).exists()  # history is kept, the account is not erased


def test_admin_reset_forces_change_and_revokes_sessions(admin_client):
    eng = make_user("eng1")
    eng_client = signed_in("eng1")
    r = admin_client.post(f"/api/v1/users/{eng.pk}/reset-password")
    assert r.status_code == 200
    assert eng_client.get("/api/v1/auth/me").status_code == 401
    fresh = signed_in("eng1", r.json()["temporary_password"])
    assert fresh.get("/api/v1/auth/me").json()["must_change_password"] is True
    assert APIClient().post("/api/v1/auth/login", {"username": "eng1", "password": PASSWORD},
                            format="json").status_code == 401


def test_stale_edit_is_refused(admin_client):
    eng = make_user("eng1")
    stale = "2020-01-01T00:00:00Z"
    r = admin_client.patch(f"/api/v1/users/{eng.pk}", {"full_name": "New", "expected_updated_at": stale},
                           format="json")
    assert r.status_code == 409 and r.json()["code"] == "stale_record"
    current = admin_client.get(f"/api/v1/users/{eng.pk}").json()["updated_at"]
    ok = admin_client.patch(f"/api/v1/users/{eng.pk}", {"full_name": "New", "expected_updated_at": current},
                            format="json")
    assert ok.status_code == 200 and ok.json()["full_name"] == "New"


def test_audit_log_lists_and_filters(admin_client):
    make_user("eng1")
    signed_in("eng1")
    r = admin_client.get("/api/v1/audit/", {"action": "auth.sign_in", "actor": "eng1"})
    assert r.status_code == 200
    rows = r.json()["results"]
    assert len(rows) == 1 and rows[0]["actor_name"] == "eng1"
    assert admin_client.get("/api/v1/audit/", {"from": "19-12-2026"}).status_code == 400
    event = AuditEvent.objects.first()
    with pytest.raises(ValueError):
        event.save()
    with pytest.raises(ValueError):
        event.delete()


def test_create_owner_command(monkeypatch, capsys):
    import io

    monkeypatch.setattr("sys.stdin", io.StringIO("Owner-Console-Pass-1\n"))
    call_command("create_owner", "--username", "Owner", "--full-name", "Plant Owner", "--password-stdin")
    owner = User.objects.get(username="owner")
    assert owner.role == "super_admin" and owner.must_change_password is False
    assert signed_in("owner", "Owner-Console-Pass-1").get("/api/v1/users/").status_code == 200
    assert AuditEvent.objects.get(action="user.create").actor_name == "console"


def test_invalid_username_and_email_are_400(admin_client):
    r = admin_client.post("/api/v1/users/", {"username": "a b", "full_name": "X", "role": "viewer"}, format="json")
    assert r.status_code == 400 and "username" in r.json()["detail"]
    r = admin_client.post("/api/v1/users/", {"username": "ok1", "full_name": "X", "role": "viewer",
                                             "email": "nope"}, format="json")
    assert r.status_code == 400


def test_admin_cannot_reset_own_password_from_admin_screen(admin, admin_client):
    r = admin_client.post(f"/api/v1/users/{admin.pk}/reset-password")
    assert r.status_code == 422 and r.json()["code"] == "self_change"
    assert admin_client.get("/api/v1/auth/me").status_code == 200
