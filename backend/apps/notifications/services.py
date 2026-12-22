"""Who is told about what. Nobody is notified of their own action."""

from __future__ import annotations

from datetime import timedelta

from django.utils import timezone

from apps.accounts.capabilities import Capability
from apps.accounts.models import User

from .models import Notification

KEEP = timedelta(days=90)
K = Notification.Kind


def new_revision(actor, revision: int, title: str) -> None:
    """One per active user who can see planning data. Called inside the activation transaction."""
    Notification.objects.filter(created_at__lt=timezone.now() - KEEP).delete()
    users = User.objects.filter(is_active=True).exclude(pk=actor.pk).prefetch_related("grants")
    Notification.objects.bulk_create(
        Notification(user=u, kind=K.REVISION, title=title, body=f"By {actor.full_name}", revision=revision)
        for u in users if u.has_capability(Capability.VIEW_PLAN))


def task_assigned(actor, task, note: str = "") -> None:
    if task.assignee_id != actor.pk:
        Notification.objects.create(user_id=task.assignee_id, kind=K.TASK_ASSIGNED, task_id=task.pk, body=note[:300],
                                    title=f"{actor.full_name} assigned you a task: {task.title}"[:300])


def task_comment(actor, task, body: str) -> None:
    """The person holding the task and the person who opened it."""
    Notification.objects.bulk_create(
        Notification(user_id=pk, kind=K.TASK_COMMENT, task_id=task.pk, body=body[:300],
                     title=f"{actor.full_name} commented on: {task.title}"[:300])
        for pk in {task.assignee_id, task.created_by_id} - {actor.pk})


def system_error(error, *, returned: bool) -> None:
    """The people who run the application. One unread notice is enough: the page it opens lists every error."""
    waiting = set(Notification.objects.filter(kind=K.ERROR, read_at__isnull=True).values_list("user_id", flat=True))
    users = User.objects.filter(is_active=True).exclude(pk__in=waiting).prefetch_related("grants")
    title = "An error came back" if returned else "A new error was recorded"
    Notification.objects.bulk_create(
        Notification(user=u, kind=K.ERROR, title=title, body=f"{error.kind}: {error.message}"[:300])
        for u in users if u.has_capability(Capability.MANAGE_SETTINGS))
