"""Role × capability matrix (handover p.21) plus individual grants (owner decision Q7).

The server checks these on every request. Calculation rules are never editable by anyone.
"""

from django.db import models


class Role(models.TextChoices):
    SUPER_ADMIN = "super_admin", "Super Admin"
    ENGINEER = "engineer", "Engineer"
    VIEWER = "viewer", "Viewer"


class Grant(models.TextChoices):
    PUBLISH_DATA = "publish_data", "Review and publish data"
    MANAGE_EXCLUSIONS = "manage_exclusions", "Manage Global exclusions"
    APPROVE_OVERLAP = "approve_overlap", "Approve demand overlap"
    EXPORT_REPORTS = "export_reports", "Export Excel"
    TASK_MANAGER = "task_manager", "Task Manager"


class Capability:
    VIEW_PLAN = "view_plan"
    PARTICIPATE_TASKS = "participate_tasks"
    EXPORT_REPORTS = "export_reports"
    PUBLISH_DATA = "publish_data"
    MANAGE_EXCLUSIONS = "manage_exclusions"
    APPROVE_OVERLAP = "approve_overlap"
    RESTORE_SNAPSHOTS = "restore_snapshots"
    MANAGE_USERS = "manage_users"
    MANAGE_SETTINGS = "manage_settings"
    VIEW_AUDIT = "view_audit"
    TASK_MANAGER = "task_manager"


ALL_CAPABILITIES = [v for k, v in vars(Capability).items() if k.isupper()]

# Capabilities a role always has.
ROLE_BASE: dict[str, set[str]] = {
    Role.SUPER_ADMIN: set(ALL_CAPABILITIES),
    Role.ENGINEER: {Capability.VIEW_PLAN, Capability.PARTICIPATE_TASKS, Capability.EXPORT_REPORTS},
    Role.VIEWER: {Capability.VIEW_PLAN, Capability.PARTICIPATE_TASKS},
}

# Grants a role may hold. A grant outside this list is refused, so administration
# can never be reached through grants or task ownership.
GRANTABLE: dict[str, set[str]] = {
    Role.SUPER_ADMIN: set(),
    Role.ENGINEER: {Grant.PUBLISH_DATA, Grant.MANAGE_EXCLUSIONS, Grant.APPROVE_OVERLAP, Grant.TASK_MANAGER},
    Role.VIEWER: {Grant.EXPORT_REPORTS, Grant.TASK_MANAGER},
}

GRANT_TO_CAPABILITY = {
    Grant.PUBLISH_DATA: Capability.PUBLISH_DATA,
    Grant.MANAGE_EXCLUSIONS: Capability.MANAGE_EXCLUSIONS,
    Grant.APPROVE_OVERLAP: Capability.APPROVE_OVERLAP,
    Grant.EXPORT_REPORTS: Capability.EXPORT_REPORTS,
    Grant.TASK_MANAGER: Capability.TASK_MANAGER,
}


def effective_capabilities(role: str, grants: set[str]) -> list[str]:
    caps = set(ROLE_BASE.get(role, set()))
    for grant in grants:
        if grant in GRANTABLE.get(role, set()):
            caps.add(GRANT_TO_CAPABILITY[grant])
    return sorted(caps)


def has_capability(role: str, grants: set[str], capability: str) -> bool:
    return capability in effective_capabilities(role, grants)


def invalid_grants(role: str, grants: set[str]) -> set[str]:
    return set(grants) - GRANTABLE.get(role, set())
