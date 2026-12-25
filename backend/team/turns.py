"""Who has a task, and since when (R059, R060). A task lies with one person at a time; each of them has a turn with a
beginning and an end. Handing over ends one and begins the next, and nothing else does.

Whoever writes a turn has locked the person who gets it first and the task after that, always in this order. An account
that is closed at the same moment waits for it, or is found closed: so no open task lies with somebody who is gone
(R056).
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import datetime
from typing import Any

from django.db.models import Exists, Max, OuterRef, QuerySet
from django.utils import timezone

from planning.models import User
from planning.web import Stop, note

from . import left_out, notices
from .models import Task, TaskLine, Turn


def days(since: datetime, until: datetime) -> int:
    """Of the calendar in Riyadh: from ten to midnight until ten past it is one day."""
    return (timezone.localdate(until) - timezone.localdate(since)).days


def last_turns() -> QuerySet[Turn]:
    """One for each task: that of the person who has it, or who had it when it was completed."""
    later = Turn.objects.filter(task=OuterRef("task"), pk__gt=OuterRef("pk"))
    return Turn.objects.filter(~Exists(later))


def receiver(pk: int) -> User:
    """Held until the turn is written, and somebody who can sign in."""
    user = User.objects.select_for_update(no_key=True).filter(pk=pk, is_active=True).first()
    if user is None:
        raise Stop(409, "who", "Choose somebody who can sign in, so that the task lies with a person who sees it.")
    return user


def wrote(task: Task, kind: str, by: User, now: datetime, words: str = "", **more: Any) -> None:
    TaskLine.objects.create(task=task, kind=kind, by=by, at=now, words=words, **more)


def begin(task: Task, person: User, by: User, now: datetime) -> None:
    Turn.objects.create(task=task, person=person, given_by=by, since=now)


def end(task: Task, now: datetime) -> Turn:
    turn = Turn.objects.select_related("person").get(task=task, until=None)
    turn.until = now
    turn.save(update_fields=["until"])
    return turn


def hand_over(task: Task, to: User, by: User) -> None:
    """The task is locked, and lies with somebody else."""
    now = timezone.now()
    before = end(task, now).person
    begin(task, to, by, now)
    wrote(task, TaskLine.Kind.HANDED, by, now, detail={"from": before.pk, "to": to.pk})
    notices.tell([to], by, notices.HANDED, now, task, due=notices.day(task.due))
    notices.tell([before], by, notices.TAKEN, now, task, to=to.pk)
    task.touched_at, task.version = now, task.version + 1
    task.save(update_fields=["touched_at", "version"])
    note(by.username, "task_handed", task.title, ref=task.pk, before=before.shown, after=to.shown)


def held_by(user: User) -> Iterable[Task]:
    """Their open tasks, locked. Nobody gives them another one while their account is locked."""
    ids = Turn.objects.filter(person=user, until=None).values_list("task_id", flat=True)
    return Task.objects.select_for_update(no_key=True).filter(pk__in=[*ids]).order_by("pk")


def glance(user: User) -> dict[str, Any]:
    """For the question of every minute: how many are mine, when anything about any task was last written, and which
    notices are unread."""
    mine = Turn.objects.filter(person=user, until=None).exclude(task__in=left_out.tasks()).count()
    touched = Task.objects.aggregate(last=Max("touched_at"))["last"]
    return {"mine": mine, "touched": touched, **notices.unread(user)}
