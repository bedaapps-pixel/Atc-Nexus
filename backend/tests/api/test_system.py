"""Settings > System: version, dependency state and last backup, for administrators only."""

import pytest
from django.core.management import call_command

from apps.audit.models import AuditEvent

from .conftest import make_user, signed_in

pytestmark = pytest.mark.django_db


def test_system_is_for_administrators(admin_client):
    make_user("eng1")
    assert signed_in("eng1").get("/api/v1/system").status_code == 403
    body = admin_client.get("/api/v1/system").json()
    assert body["version"] and body["rule_version"] and body["database"] == body["cache"] == "ok"
    assert body["last_backup"] is None


def test_a_finished_backup_is_recorded(admin_client):
    call_command("record_backup", "nexus-20261221-043000", "--bytes", "10")
    call_command("record_backup", "nexus-20261222-043000", "--bytes", "20480")
    last = admin_client.get("/api/v1/system").json()["last_backup"]
    assert (last["name"], last["bytes"]) == ("nexus-20261222-043000", 20480) and last["at"]
    assert AuditEvent.objects.filter(action="system.backup", actor_name="server").count() == 2
