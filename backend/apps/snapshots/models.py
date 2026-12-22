"""Import batches and the active-snapshot pointer.

A batch is one submission of Odoo workbooks. It is validated and calculated in
isolation (status `preview`), then published atomically: the pointer moves and
the data revision increments in one transaction. Readers bind every request to
the pointer revision, so a publish or restore makes older requests stale.
"""

from django.conf import settings
from django.db import models
from django.utils import timezone


class ImportBatch(models.Model):
    class Status(models.TextChoices):
        PROCESSING = "processing", "Processing"
        PREVIEW = "preview", "Preview ready"
        FAILED = "failed", "Failed validation"
        ERROR = "error", "Processing error"
        STALE = "stale", "Stale (newer data published)"
        EXPIRED = "expired", "Expired"
        DISCARDED = "discarded", "Discarded"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived (beyond retention)"

    class Stage(models.TextChoices):
        QUEUED = "queued", "Queued"
        VALIDATING = "validating", "Validating workbooks"
        CALCULATING = "calculating", "Calculating plan"
        SAVING = "saving", "Saving results"
        DONE = "done", "Done"

    snapshot_date = models.DateField()
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PROCESSING, db_index=True)
    stage = models.CharField(max_length=12, choices=Stage.choices, default=Stage.QUEUED)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    digest = models.CharField(max_length=64, db_index=True, help_text="SHA-256 over the sorted file digests")
    rule_version = models.CharField(max_length=20, blank=True)
    base_revision = models.PositiveIntegerField(null=True, blank=True, help_text="Active revision the preview compares with")
    base_batch = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    classification_source = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL,
                                              related_name="+", help_text="Earlier batch whose reference was reused")
    preview_expires_at = models.DateTimeField(null=True, blank=True)
    revision = models.PositiveIntegerField(null=True, blank=True, unique=True, help_text="Revision at publication")
    published_at = models.DateTimeField(null=True, blank=True)
    published_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT,
                                     related_name="+")
    summary = models.JSONField(default=dict, blank=True)
    changes = models.JSONField(default=dict, blank=True)
    durations = models.JSONField(default=dict, blank=True)
    error = models.TextField(blank=True)
    data_purged = models.BooleanField(default=False)
    exclusion_revision = models.PositiveIntegerField(default=0, help_text="Exclusion revision of the readiness rows")
    # Approved overlap reductions belong to one batch: every change raises `wanted`; the worker recalculates and
    # stores which one the results stand for.
    overlap_wanted = models.PositiveIntegerField(default=0)
    overlap_applied = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"Batch {self.pk} ({self.snapshot_date})"

    @property
    def has_data(self) -> bool:
        return self.status in (self.Status.PREVIEW, self.Status.PUBLISHED) and not self.data_purged


class ImportFile(models.Model):
    batch = models.ForeignKey(ImportBatch, on_delete=models.CASCADE, related_name="files")
    role = models.CharField(max_length=20, blank=True)
    filename = models.CharField(max_length=255)
    sha256 = models.CharField(max_length=64)
    size = models.PositiveBigIntegerField()
    row_count = models.PositiveIntegerField(null=True, blank=True)
    storage_name = models.CharField(max_length=255, help_text="Path under the private storage root")

    class Meta:
        ordering = ["id"]


class DataIssue(models.Model):
    """Validation findings (stage `validation`) and engine findings (stage `engine`) for one batch."""

    class Severity(models.TextChoices):
        CRITICAL = "critical", "Critical"
        WARNING = "warning", "Warning"

    batch = models.ForeignKey(ImportBatch, on_delete=models.CASCADE, related_name="issues")
    stage = models.CharField(max_length=12)
    severity = models.CharField(max_length=10, choices=Severity.choices)
    role = models.CharField(max_length=20, blank=True)
    row = models.PositiveIntegerField(null=True, blank=True)
    column = models.CharField(max_length=80, blank=True)
    code = models.CharField(max_length=40, db_index=True)
    message = models.TextField()
    material_code = models.CharField(max_length=120, blank=True)
    material_uom = models.CharField(max_length=60, blank=True)
    order_ref = models.CharField(max_length=80, blank=True)

    class Meta:
        ordering = ["id"]
        indexes = [models.Index(fields=["batch", "severity", "code"])]


class SnapshotPointer(models.Model):
    """Single row (id=1). Locked with SELECT … FOR UPDATE on publish and restore."""

    active = models.ForeignKey(ImportBatch, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    revision = models.PositiveIntegerField(default=0)
    changed_at = models.DateTimeField(null=True, blank=True)

    @classmethod
    def get(cls, lock: bool = False) -> "SnapshotPointer":
        cls.objects.get_or_create(pk=1)
        qs = cls.objects.select_related("active")
        return (qs.select_for_update(of=("self",)) if lock else qs).get(pk=1)

    def activate(self, batch: ImportBatch, actor, kind: str) -> None:
        """Move the locked pointer to this batch as a new data revision."""
        self.revision += 1
        self.active = batch
        self.changed_at = timezone.now()
        self.save()
        Activation.objects.create(revision=self.revision, batch=batch, kind=kind, actor=actor)


class Activation(models.Model):
    """History of the pointer: everything that changes the active numbers gets a new data revision."""

    class Kind(models.TextChoices):
        PUBLISH = "publish", "Published"
        RESTORE = "restore", "Restored"
        OVERLAP = "overlap", "Overlap approval changed"

    revision = models.PositiveIntegerField(unique=True)
    batch = models.ForeignKey(ImportBatch, on_delete=models.PROTECT, related_name="activations")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-revision"]
