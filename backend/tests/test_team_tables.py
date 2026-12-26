"""The tables of the team (T116), one test for each line of its “Done when”. That the version before works on them, and
this one again after it, is `scripts/try-back.sh`; that every account can do what it could before, `test_rights.py`."""

import ast
import uuid
from datetime import timedelta
from importlib import import_module
from pathlib import Path

import pytest
from django.apps import apps
from django.db import IntegrityError, connection, transaction
from django.utils import timezone

from planning import jobs
from planning.models import Batch, Event, Site, User
from team.models import (
    Dashboard,
    DashboardShown,
    Fault,
    Follow,
    Grant,
    MyReports,
    Notice,
    Photo,
    Profile,
    Remark,
    Setting,
    SharedReports,
    Task,
    TaskLine,
    Turn,
)
from team.rights import rights_of
from tests.test_server import fresh, more, person, post, publish, send, work  # noqa: F401

pytestmark = pytest.mark.django_db
BACKEND = Path(__file__).resolve().parent.parent


def sql(text, *values):
    with connection.cursor() as c:
        c.execute(text, values)
        return c.fetchall() if c.description else None


def refused(what):
    with pytest.raises(IntegrityError) as e, transaction.atomic():
        what()
    return str(e.value)


def ada(name="ada", **more_):
    return User.objects.create(username=name, **more_)


def given(who, **more_):
    """A task with its turn and its history, as T121 will write one."""
    task = Task.objects.create(title="Ask for a day", by=who, about_kind="order", about="P/MO/00001", **more_)
    Turn.objects.create(task=task, person=who, given_by=who)
    TaskLine.objects.create(task=task, kind="made", by=who)
    return task


# ------------------------------------------------------------ what the version before writes


def test_t116_the_version_before_writes_accounts_and_lines_without_the_new_columns():
    sql(
        "insert into planning_user (username, password, first_name, last_name, email, is_superuser, is_staff, is_active,"
        " date_joined, must_change) values ('ada', '', '', '', '', false, false, true, now(), true)"
    )
    sql("insert into planning_event (at, who, what, target, detail) values (now(), 'ada', 'signed_in', '', '{}')")
    assert User.objects.get(username="ada").engineer is False
    line = Event.objects.get(who="ada")
    assert (line.kind, line.ref, line.result) == ("", "", "done")


# ------------------------------------------------------------ what stays for good (D024)


@pytest.mark.parametrize("table", ["planning_event", "team_taskline"])
def test_t116_nobody_changes_or_deletes_a_line_also_not_straight_in_the_database(table):
    """As the application is signed in there. `restrict_violation` is what the database calls it."""
    given(ada())
    Event.objects.create(who="ada", what="signed_in")
    model = {"planning_event": Event, "team_taskline": TaskLine}[table]
    was = [*model.objects.order_by("pk").values()]
    assert was
    words = "stays as it was written"
    line = model.objects.first()
    assert words in refused(lambda: model.objects.update(at=timezone.now()))
    assert words in refused(line.save)
    assert words in refused(line.delete)
    assert words in refused(lambda: model.objects.all().delete())
    assert words in refused(lambda: model.objects.bulk_update([line], ["at"]))
    for text in (
        f"update {table} set at = now()",
        f"update {table} set at = at",
        f"delete from {table}",
        f"insert into {table} select * from {table} on conflict (id) do update set at = now()",
    ):
        assert words in refused(lambda text=text: sql(text)), text
    assert [*model.objects.order_by("pk").values()] == was


@pytest.mark.parametrize("what", ["planning_event", "team_taskline", "planning_user cascade"])
def test_t116_nobody_empties_the_tables_that_stay(what):
    """In the databases of the tests this one refusal is off (conftest.py); here it is as everywhere."""
    given(ada())
    sql("set constraints all immediate")  # what this test wrote is looked at now, or its tables cannot be altered
    for table in ("planning_event", "team_taskline"):
        sql(f"alter table {table} enable trigger lines_stay")
    assert "stays as it was written" in refused(lambda: sql(f"truncate {what}"))
    assert TaskLine.objects.count() == 1


# ------------------------------------------------------------ what else the database holds


def test_t116_what_the_database_itself_holds():
    a, b = ada(), ada("ben")
    Grant.objects.create(user=a, right="export")
    assert "one_grant" in refused(lambda: Grant.objects.create(user=a, right="export", by=b))
    Grant.objects.create(user=b, right="export", by=a)

    task = given(a)
    assert "one_open_turn" in refused(lambda: Turn.objects.create(task=task, person=b, given_by=a))
    Turn.objects.filter(task=task).update(until=timezone.now())
    Turn.objects.create(task=task, person=b, given_by=a)  # the one before has ended
    given(a)  # another task has a turn of its own

    now = timezone.now()
    for half in ({"done_at": now}, {"done_by": a}):
        assert "task_done_by_somebody" in refused(
            lambda half=half: Task.objects.filter(pk=task.pk).update(done_at=None, done_by=None) and Task.objects.filter(pk=task.pk).update(**half)
        )  # fmt: skip
    Task.objects.filter(pk=task.pk).update(done_at=now, done_by=a)

    press = uuid.uuid4()
    Task.objects.create(key=press, title="Once", by=a)
    assert "key" in refused(lambda: Task.objects.create(key=press, title="Twice", by=a))
    fault = dict(place="planning/excel.py:80", kind="OSError", version="1")
    Fault.objects.create(**fault)
    assert "one_fault" in refused(lambda: Fault.objects.create(**fault))


# ------------------------------------------------------------ what is so today (R057)


def test_t116_whoever_has_an_account_may_go_on_taking_files_and_nobody_gets_more():
    ada("chief", is_superuser=True)
    ada("was-chief", is_superuser=True, is_active=False)
    a, closed = ada(), ada("closed", is_active=False)
    accounts = [*User.objects.order_by("pk").values()]
    lines = Event.objects.count()
    step = import_module("team.migrations.0002_rights_of_today").Migration
    [write] = step.operations
    sql(write.sql)
    assert {(g.user, g.right, g.by) for g in Grant.objects.all()} == {(a, "export", None), (closed, "export", None)}
    assert [*User.objects.order_by("pk").values()] == accounts  # nobody was made, and nobody is an engineer now
    assert not User.objects.filter(engineer=True).exists() and Event.objects.count() == lines


def test_r057_only_the_first_open_account_that_could_publish_stays_a_super_admin():
    """The account of the first day has the lowest number of all and is closed. A later one that could publish goes on
    uploading and publishing, and gets nothing that came with the roles."""
    [write] = import_module("team.migrations.0005_one_super_admin").Migration.operations
    ada("reads", is_superuser=False)
    sql(write.sql)  # nobody who could publish: nothing happens
    assert not Grant.objects.exists() and not Event.objects.exists()

    first_day = ada("first-day", is_superuser=False, is_active=False)
    closed = ada("closed", is_superuser=True, is_active=False)
    owner, second = ada("owner", is_superuser=True), ada("second", is_superuser=True)
    old = {u.pk: u.password for u in User.objects.all()}
    for _ in range(2):  # and once more changes nothing
        sql(write.sql)
        now = {u.username: (u.is_superuser, u.engineer, u.is_active) for u in User.objects.all()}
        assert now == {
            "reads": (False, False, True),
            "first-day": (False, False, False),
            "closed": (False, False, False),
            "owner": (True, False, True),
            "second": (False, True, True),
        }
        assert {(g.user, g.right, g.by) for g in Grant.objects.all()} == {(second, "publish", None)}
        assert [*Event.objects.order_by("pk").values_list("what", "ref", "kind")] == [
            ("rights_changed", str(closed.pk), "rights"),
            ("rights_changed", str(second.pk), "rights"),
        ]
    assert {u.pk: u.password for u in User.objects.all()} == old and first_day.pk < owner.pk
    second = User.objects.get(pk=second.pk)
    assert rights_of(second) == ["read", "tasks", "export", "reasons", "publish"]
    assert "accounts" in rights_of(User.objects.get(pk=owner.pk))


# ------------------------------------------------------------ nothing of a plan reaches them (I07, D022)


def everything():
    """Every row of the team, the accounts and the activity."""
    tables = (*apps.get_app_config("team").get_models(), User, Event)
    return {t.__name__: {r["pk"]: r for r in t.objects.values("pk", *[f.attname for f in t._meta.local_fields])} for t in tables}  # fmt: skip


def test_i07_going_back_dropping_an_upload_and_the_clean_up_leave_every_row_of_the_team(monkeypatch):
    c = person()
    first = publish(c, more(1), cutoff="2026-12-01")
    second = publish(c, more(2), cutoff="2026-12-02")
    who = User.objects.get()
    task = given(who, then={"status": "late"})
    Task.objects.filter(pk=given(who).pk).update(done_at=timezone.now(), done_by=who)
    Grant.objects.create(user=who, right="export")
    Profile.objects.create(user=who, position="Planner")
    Setting.objects.create(user=who, name="tour", value=1)
    Photo.objects.create(user=who, picture=b"\x89PNG", kind="png")
    Notice.objects.create(to=who, kind="given", task=task)
    Fault.objects.create(place="here", kind="OSError", version="1")
    Follow.objects.create(user=who, kind="order", key="WO/1")
    Remark.objects.create(kind="order", key="WO/1", words="Ask on Sunday", by=who, press=uuid.uuid4())
    board = Dashboard.objects.create(user=who, rows=[{"high": 136, "cards": []}])
    DashboardShown.objects.create(dashboard=board, to=ada("ben"))
    MyReports.objects.create(user=who, looks={"expedite": {"name": "Hurry"}}, version=1)
    SharedReports.objects.create(looks={"late": {"name": "Late"}}, removed=["buy"], version=1)
    was = everything()
    assert all(was.values()) and len(was) == 17

    assert post(c, f"/api/plans/{first.pk}/use", revision=2).status_code == 200
    send(c, more(3), cutoff="2026-12-03")
    assert post(c, f"/api/uploads/{work().pk}/withdraw").status_code == 200
    send(c, more(4), cutoff="2026-12-03")
    Batch.objects.filter(pk=work().pk).update(ready_at=timezone.now() - timedelta(days=2))
    monkeypatch.setattr(jobs, "PUBLICATIONS_KEPT", 1)
    publish(c, more(5), cutoff="2026-12-03")
    jobs.clean_up()
    assert not Batch.objects.filter(pk=second.pk).exists() and Batch.objects.count() == 2  # it did its work

    now = everything()
    events = now.pop("Event")
    assert was.pop("Event").items() < events.items()  # lines were added, and none is another
    assert now == was
    assert Site.objects.get().active_id


def test_t116_nothing_of_the_team_is_tied_to_a_plan_and_the_calculation_does_not_know_it():
    for table in apps.get_app_config("team").get_models():
        to = {f.related_model for f in table._meta.local_fields if f.is_relation}
        assert to <= {User, Task, Dashboard}, table

    def imports(file):
        for node in ast.walk(ast.parse(file.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Import):
                yield from (a.name.split(".")[0] for a in node.names)
            elif isinstance(node, ast.ImportFrom) and not node.level:
                yield node.module.split(".")[0]

    for file in (BACKEND / "engine").glob("*.py"):
        assert not {"team", "planning", "django"} & {*imports(file)}, file
