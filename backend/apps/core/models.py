"""Unexpected failures, kept in the application's own database. Nothing is sent to an outside service."""

from django.conf import settings
from django.db import models
from django.utils import timezone


class ErrorReport(models.Model):
    """One kind of failure, however often it happened. See monitoring.py for what is collected and what is not."""

    class Source(models.TextChoices):
        SERVER = "server", "Server"
        WORKER = "worker", "Background work"
        BROWSER = "browser", "Browser"

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        RESOLVED = "resolved", "Resolved"

    fingerprint = models.CharField(max_length=64, unique=True)
    source = models.CharField(max_length=10, choices=Source.choices)
    kind = models.CharField(max_length=100)
    location = models.CharField(max_length=300, blank=True)
    # The latest occurrence.
    message = models.CharField(max_length=1000, blank=True)
    trace = models.TextField(blank=True)
    context = models.JSONField(default=dict)
    version = models.CharField(max_length=40, blank=True)
    count = models.PositiveIntegerField(default=1)
    first_seen = models.DateTimeField(default=timezone.now)
    last_seen = models.DateTimeField(default=timezone.now)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT, related_name="+")
    resolved_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ["-last_seen", "-id"]
        indexes = [models.Index(fields=["status", "-last_seen"])]

    def __str__(self):
        return f"{self.kind} in {self.location}" if self.location else self.kind
