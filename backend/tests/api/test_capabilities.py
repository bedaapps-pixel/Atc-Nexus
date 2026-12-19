"""Role × capability matrix from the handover (p.21) and owner decision Q7."""

import pytest

from apps.accounts.capabilities import Capability as C
from apps.accounts.capabilities import effective_capabilities

MATRIX = [
    # capability, super_admin, engineer, viewer, engineer-with-grant, viewer-with-grant
    (C.VIEW_PLAN, True, True, True, True, True),
    (C.PARTICIPATE_TASKS, True, True, True, True, True),
    (C.EXPORT_REPORTS, True, True, False, True, True),
    (C.PUBLISH_DATA, True, False, False, True, False),
    (C.MANAGE_EXCLUSIONS, True, False, False, True, False),
    (C.RESTORE_SNAPSHOTS, True, False, False, False, False),
    (C.MANAGE_USERS, True, False, False, False, False),
    (C.MANAGE_SETTINGS, True, False, False, False, False),
    (C.VIEW_AUDIT, True, False, False, False, False),
    (C.TASK_MANAGER, True, False, False, True, True),
]
ALL_GRANTS = {"publish_data", "manage_exclusions", "export_reports", "task_manager"}


@pytest.mark.parametrize("cap,admin,eng,viewer,eng_g,viewer_g", MATRIX)
def test_matrix(cap, admin, eng, viewer, eng_g, viewer_g):
    assert (cap in effective_capabilities("super_admin", set())) is admin
    assert (cap in effective_capabilities("engineer", set())) is eng
    assert (cap in effective_capabilities("viewer", set())) is viewer
    assert (cap in effective_capabilities("engineer", ALL_GRANTS)) is eng_g
    assert (cap in effective_capabilities("viewer", ALL_GRANTS)) is viewer_g


def test_nobody_can_edit_calculation_rules():
    for role in ("super_admin", "engineer", "viewer"):
        assert "edit_rules" not in effective_capabilities(role, ALL_GRANTS)
