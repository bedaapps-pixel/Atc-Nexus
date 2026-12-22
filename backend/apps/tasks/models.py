"""Team tasks. Permanent, independent of snapshots, and never an input to planning."""

from django.conf import settings
from django.db import models
from django.utils import timezone

PERSON = {"to": settings.AUTH_USER_MODEL, "on_delete": models.PROTECT, "related_name": "+"}


class Task(models.Model):
    title = models.CharField(max_length=200)
    description = models.TextField(max_length=4000, blank=True)
    created_by = models.ForeignKey(**PERSON)
    created_at = models.DateTimeField(default=timezone.now)
    # Current holder; the full trail is in TaskAssignment.
    assignee = models.ForeignKey(**PERSON)
    assigned_at = models.DateTimeField(default=timezone.now)
    completed_by = models.ForeignKey(**PERSON, null=True)
    completed_at = models.DateTimeField(null=True, db_index=True)
    updated_at = models.DateTimeField(default=timezone.now)
    # References are text: they stay readable after the snapshot they came from is purged.
    material_code = models.TextField(blank=True)
    material_uom = models.TextField(blank=True)
    order_ref = models.TextField(blank=True)
    po = models.TextField(blank=True)
    action = models.CharField(max_length=20, blank=True)
    source_key = models.TextField(blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(
            fields=["source_key"], condition=models.Q(completed_at__isnull=True) & ~models.Q(source_key=""),
            name="task_one_open_per_action")]

    def __str__(self):
        return self.title


class TaskAssignment(models.Model):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="assignments")
    assignee = models.ForeignKey(**PERSON)
    assigned_by = models.ForeignKey(**PERSON)
    at = models.DateTimeField(default=timezone.now)
    note = models.CharField(max_length=500, blank=True)

    class Meta:
        ordering = ["at", "id"]


class TaskComment(models.Model):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(**PERSON)
    at = models.DateTimeField(default=timezone.now)
    body = models.TextField(max_length=4000)

    class Meta:
        ordering = ["at", "id"]
