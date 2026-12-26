"""The tests that write for good empty every table when they end. In the databases of the tests alone, the activity and
the history of the tasks let that happen; everything else is refused there as it is everywhere (D024)."""

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from django.db import connection
from django.utils import timezone

from planning import once
from team import tasks, turns

RIYADH = ZoneInfo("Asia/Riyadh")
STAY = ("planning_event", "team_taskline")


@pytest.fixture(scope="session")
def django_db_setup(django_db_setup, django_db_blocker):
    with django_db_blocker.unblock(), connection.cursor() as c:
        for table in STAY:
            c.execute(f"ALTER TABLE {table} DISABLE TRIGGER lines_stay")


class Clock:
    """Stands in the place of `django.utils.timezone` for the tasks alone, so that nobody's session ends."""

    def __init__(self):
        self.at = None

    def __getattr__(self, name):
        return getattr(timezone, name)

    def now(self):
        return self.at or timezone.now()

    def set(self, d, hour=10, minute=0):
        self.at = datetime(2026, 12, d, hour, minute, tzinfo=RIYADH)


@pytest.fixture
def clock(monkeypatch):
    c = Clock()
    for module in (tasks, turns):
        monkeypatch.setattr(module, "timezone", c)
    return c


@pytest.fixture(autouse=True)
def nothing_kept():
    """Each test has a database of its own, and what the lists said is kept beside it (planning/once.py)."""
    once.forget()
