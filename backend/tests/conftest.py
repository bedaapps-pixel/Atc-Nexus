"""The tests that write for good empty every table when they end. In the databases of the tests alone, the activity and
the history of the tasks let that happen; everything else is refused there as it is everywhere (D024)."""

import pytest
from django.db import connection

STAY = ("planning_event", "team_taskline")


@pytest.fixture(scope="session")
def django_db_setup(django_db_setup, django_db_blocker):
    with django_db_blocker.unblock(), connection.cursor() as c:
        for table in STAY:
            c.execute(f"ALTER TABLE {table} DISABLE TRIGGER lines_stay")
