"""Personal saved reports and generated workbooks. Neither is an input to planning."""

import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.snapshots.models import ImportBatch


class SavedReport(models.Model):
    """A user's own column, filter, grouping and period choices for one report."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    report = models.CharField(max_length=40)
    name = models.CharField(max_length=80)
    config = models.JSONField()
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["name", "id"]
        constraints = [models.UniqueConstraint(fields=["user", "report", "name"], name="saved_report_name")]

    def __str__(self):
        return self.name


class ReportExport(models.Model):
    """One generated workbook. The file is private to its user and removed after a day."""

    class Status(models.TextChoices):
        QUEUED = "queued", "Waiting"
        RUNNING = "running", "Preparing"
        DONE = "done", "Ready"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    report = models.CharField(max_length=40)
    title = models.CharField(max_length=80)
    config = models.JSONField()
    batch = models.ForeignKey(ImportBatch, on_delete=models.SET_NULL, null=True, related_name="+")
    revision = models.PositiveIntegerField(help_text="Data revision the user was viewing")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.QUEUED)
    filename = models.CharField(max_length=200, blank=True)
    record_count = models.PositiveIntegerField(null=True)
    error = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    finished_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.title
