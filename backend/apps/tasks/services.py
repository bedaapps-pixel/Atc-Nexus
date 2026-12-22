"""Task rules (MASTER §28): only the holder or a Task Manager hands over or completes; comments never reset clocks."""

from __future__ import annotations

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.accounts.capabilities import Capability
from apps.accounts.models import User
from apps.audit.services import record
from apps.core.exceptions import BusinessRuleError, Conflict
from apps.notifications import services as notify

from .models import Task, TaskAssignment, TaskComment


def people():
    return [u for u in User.objects.filter(is_active=True).prefetch_related("grants").order_by("full_name")
            if u.has_capability(Capability.PARTICIPATE_TASKS)]


def _assignee(user_id: int) -> User:
    user = User.objects.filter(pk=user_id).first()
    if user is None or not user.has_capability(Capability.PARTICIPATE_TASKS):
        raise BusinessRuleError("Choose an active user who takes part in tasks.", code="invalid_assignee")
    return user


def can_manage(user, task: Task) -> bool:
    return task.completed_at is None and (task.assignee_id == user.pk or user.has_capability(Capability.TASK_MANAGER))


def _open(user, task_id: int, holder_id: int) -> Task:
    """Lock an open task this user may change, as they last saw it."""
    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise BusinessRuleError("This task no longer exists.", code="not_found")
    if task.completed_at is not None:
        raise Conflict("This task was already completed.", code="already_completed")
    if task.assignee_id != holder_id:
        raise Conflict("This task was handed over meanwhile. Refresh and try again.", code="stale_record")
    if not can_manage(user, task):
        raise BusinessRuleError("Only the person holding the task or a Task Manager can do this.", code="not_holder")
    return task


def create(user, *, assignee_id: int, request=None, **fields) -> Task:
    holder, now = _assignee(assignee_id), timezone.now()
    try:
        with transaction.atomic():
            task = Task.objects.create(**fields, created_by=user, assignee=holder, created_at=now, assigned_at=now,
                                       updated_at=now)
            TaskAssignment.objects.create(task=task, assignee=holder, assigned_by=user, at=now)
            record("task.create", request=request, actor=user, target=task, detail={"assignee": holder.username})
            notify.task_assigned(user, task)
    except IntegrityError as exc:
        if "task_one_open_per_action" not in str(exc):
            raise
        raise Conflict("Someone already opened a task for this action.", code="task_exists") from exc
    return task


def comment(user, task: Task, body: str) -> None:
    with transaction.atomic():
        TaskComment.objects.create(task=task, author=user, body=body)
        Task.objects.filter(pk=task.pk).update(updated_at=timezone.now())
        notify.task_comment(user, task, body)


def assign(user, task_id: int, *, holder_id: int, assignee_id: int, note: str = "", request=None) -> None:
    holder = _assignee(assignee_id)
    with transaction.atomic():
        task = _open(user, task_id, holder_id)
        if task.assignee_id == holder.pk:
            return  # same person: the pending clock keeps running
        previous, now = task.assignee.username, timezone.now()
        task.assignee, task.assigned_at, task.updated_at = holder, now, now
        task.save(update_fields=["assignee", "assigned_at", "updated_at"])
        TaskAssignment.objects.create(task=task, assignee=holder, assigned_by=user, at=now, note=note)
        record("task.assign", request=request, actor=user, target=task,
               detail={"from": previous, "to": holder.username, "note": note})
        notify.task_assigned(user, task, note)


def complete(user, task_id: int, *, holder_id: int, note: str = "", request=None) -> None:
    with transaction.atomic():
        task = _open(user, task_id, holder_id)
        now = timezone.now()
        if note:
            TaskComment.objects.create(task=task, author=user, body=note, at=now)
            notify.task_comment(user, task, note)
        task.completed_by, task.completed_at, task.updated_at = user, now, now
        task.save(update_fields=["completed_by", "completed_at", "updated_at"])
        record("task.complete", request=request, actor=user, target=task)
