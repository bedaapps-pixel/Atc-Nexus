"""In-app notifications (owner decision Q8). Never an input to planning."""

from django.conf import settings
from django.db import models
from django.utils import timezone


class Notification(models.Model):
    class Kind(models.TextChoices):
        REVISION = "revision", "New data revision"
        TASK_ASSIGNED = "task_assigned", "Task assigned to me"
        TASK_COMMENT = "task_comment", "Comment on my task"
        ERROR = "error", "New or returned error"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    title = models.CharField(max_length=300)
    body = models.CharField(max_length=300, blank=True)
    # What it opens. Text and a plain number, so it stays readable whatever happens to the record.
    task_id = models.BigIntegerField(null=True)
    revision = models.PositiveIntegerField(null=True)
    created_at = models.DateTimeField(default=timezone.now)
    read_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ["-id"]
        indexes = [models.Index(fields=["user", "-id"]),
                   models.Index(fields=["user"], condition=models.Q(read_at__isnull=True), name="notification_unread")]

    def __str__(self):
        return self.title
