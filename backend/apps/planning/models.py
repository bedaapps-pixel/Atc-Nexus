"""Per-batch source rows and engine results.

Everything here belongs to exactly one ImportBatch and is immutable once written.
Rows are bulk-loaded with COPY (see persist.py); screens and reports read them
for the active batch only. Text columns keep source values exactly as exported.
"""

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.snapshots.models import ImportBatch

QTY = {"max_digits": 28, "decimal_places": 10}


def _qty(**kw):
    return models.DecimalField(**QTY, **kw)


class _BatchRow(models.Model):
    batch = models.ForeignKey(ImportBatch, on_delete=models.CASCADE, related_name="+", db_index=False)

    class Meta:
        abstract = True


# ------------------------------------------------------------------ sources


class MoOrder(_BatchRow):
    ref = models.TextField()
    row = models.PositiveIntegerField()
    product = models.TextField(blank=True)
    product_code = models.TextField(null=True)
    product_category = models.TextField(blank=True)
    start = models.DateField(null=True)
    end = models.DateField(null=True)
    state = models.TextField(blank=True)
    qty_to_produce = _qty(null=True)
    product_uom = models.TextField(null=True)
    so_line = models.TextField(null=True)
    so_line_manual = models.TextField(null=True)
    source = models.TextField(null=True)
    bom = models.TextField(null=True)
    lot = models.TextField(null=True)
    component_rows = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["batch", "ref"], name="mo_order_batch_ref")]


class MoComponent(_BatchRow):
    line_id = models.TextField()
    order_ref = models.TextField()
    row = models.PositiveIntegerField()
    category = models.TextField(null=True)
    code = models.TextField(null=True)
    name = models.TextField(null=True)
    uom = models.TextField(null=True)
    qty = _qty(null=True)
    bom_line = models.TextField(null=True)
    bom_component = models.TextField(null=True)

    class Meta:
        indexes = [models.Index(fields=["batch", "order_ref"]), models.Index(fields=["batch", "code"])]


class InventoryRow(_BatchRow):
    kind = models.CharField(max_length=6)  # "stock" | "hold"
    row = models.PositiveIntegerField()
    code = models.TextField(null=True)
    uom = models.TextField(null=True)
    name = models.TextField(null=True)
    category = models.TextField(null=True)
    on_hand = _qty()
    incoming = _qty(null=True)

    class Meta:
        indexes = [models.Index(fields=["batch", "kind", "code"])]


class ReceiptRow(_BatchRow):
    line_id = models.TextField()
    row = models.PositiveIntegerField()
    transfer_ref = models.TextField()
    po = models.TextField(null=True)
    scheduled = models.DateField(null=True)
    status = models.TextField(null=True)
    source_location = models.TextField(null=True)
    dest_location = models.TextField(null=True)
    supplier = models.TextField(null=True)
    country = models.TextField(null=True)
    city = models.TextField(null=True)
    category = models.TextField(null=True)
    code = models.TextField(null=True)
    name = models.TextField(null=True)
    uom = models.TextField(null=True)
    qty = _qty(null=True)

    class Meta:
        indexes = [models.Index(fields=["batch", "code"]), models.Index(fields=["batch", "po"])]


class ClassificationRow(_BatchRow):
    code = models.TextField()
    odoo_category = models.TextField(null=True)
    description = models.TextField(null=True)
    main_product = models.TextField(null=True)
    product_type = models.TextField(null=True)
    product_category = models.TextField(null=True)
    kva = models.TextField(null=True)
    sec_item = models.TextField(null=True)
    single_dual = models.TextField(null=True)
    kv = models.TextField(null=True)

    class Meta:
        indexes = [models.Index(fields=["batch", "code"])]


# ------------------------------------------------------------------ results


class MaterialPool(_BatchRow):
    code = models.TextField()
    uom = models.TextField()
    name = models.TextField(null=True)
    category = models.TextField(null=True)
    on_hand = _qty(null=True)
    hold = _qty()
    opening = _qty(null=True)
    incoming_control = _qty(null=True)
    transfer_total = _qty()
    overdue_total = _qty()
    stock_left = _qty()
    status = models.CharField(max_length=24)
    reasons = models.JSONField(default=list)
    supply_flags = models.JSONField(default=list)
    supply_risk = models.JSONField(default=list)
    demand_total = _qty()
    uncovered_total = _qty()
    line_count = models.PositiveIntegerField()
    zero_line_count = models.PositiveIntegerField()
    order_count = models.PositiveIntegerField()
    earliest_start = models.DateField(null=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["batch", "code", "uom"], name="pool_batch_key")]
        indexes = [models.Index(fields=["batch", "status"])]


class DemandLine(_BatchRow):
    line_id = models.TextField()
    order_ref = models.TextField()
    code = models.TextField()
    uom = models.TextField()
    start = models.DateField()
    bucket_month = models.DateField()
    backlog = models.BooleanField()
    original_qty = _qty()
    required = _qty()
    fifo_rank = models.PositiveIntegerField()
    resolved = models.BooleanField()
    stock = _qty()
    overdue = _qty()
    dated = _qty()
    uncovered = _qty()
    gap_at_start = _qty(null=True)
    last_usable = models.DateField(null=True)
    status = models.CharField(max_length=24)
    reasons = models.JSONField(default=list)
    ready_date = models.DateField(null=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["batch", "line_id"], name="demand_batch_line")]
        indexes = [models.Index(fields=["batch", "code", "uom"]), models.Index(fields=["batch", "order_ref"])]


class SupplyLot(_BatchRow):
    """One eligible receipt line as supply for a pool (C19–C27)."""

    receipt_line_id = models.TextField()
    code = models.TextField()
    uom = models.TextField()
    overdue = models.BooleanField()
    usable = models.DateField(null=True)
    qty = _qty()
    allocated = _qty()

    class Meta:
        indexes = [models.Index(fields=["batch", "code", "uom"])]


class LedgerEntry(_BatchRow):
    """Allocation of supply to a demand line: stock, overdue credit or a dated receipt."""

    line_id = models.TextField()
    kind = models.CharField(max_length=8)
    qty = _qty()
    receipt_line_id = models.TextField(null=True)
    usable = models.DateField(null=True)

    class Meta:
        indexes = [models.Index(fields=["batch", "line_id"]), models.Index(fields=["batch", "receipt_line_id"])]


class PoolPeriod(_BatchRow):
    """Monthly projection, 12 months from the snapshot month."""

    code = models.TextField()
    uom = models.TextField()
    index = models.PositiveSmallIntegerField()
    month = models.DateField()
    opening = _qty(null=True)
    demand = _qty()
    backlog = _qty()
    incoming_dated = _qty()
    incoming_conditional = _qty()
    closing = _qty(null=True)
    shortage = _qty(null=True)
    deferred_out = _qty()

    class Meta:
        indexes = [models.Index(fields=["batch", "code", "uom"])]


class OrderReadiness(_BatchRow):
    """Order status under one Global exclusion revision. Order fields are copied so lists filter without joins."""

    exclusion_revision = models.PositiveIntegerField(default=0)
    order_ref = models.TextField()
    product = models.TextField(blank=True, default="")
    product_code = models.TextField(null=True)
    so_line = models.TextField(null=True)
    order_qty = _qty(null=True)
    product_uom = models.TextField(null=True)
    state = models.TextField(blank=True, default="")
    start = models.DateField(null=True)
    bucket_month = models.DateField(null=True)
    # Distinct code + unit combinations that are uncovered, late or uncertain (linked child orders included)
    blockers = models.JSONField(default=list)
    blocker_count = models.PositiveIntegerField(default=0)
    excluded_codes = models.JSONField(default=list)
    status = models.CharField(max_length=24)
    reasons = models.JSONField(default=list)
    warnings = models.JSONField(default=list)
    ready_date = models.DateField(null=True)
    days_late = models.IntegerField(null=True)
    sec_item = models.TextField(null=True)
    sec_source = models.CharField(max_length=20)
    product_group = models.TextField(null=True)
    overlap_review = models.BooleanField()
    awaiting_confirmation = models.BooleanField()
    children = models.JSONField(default=list)
    parent = models.TextField(null=True)
    line_count = models.PositiveIntegerField()
    blocking_count = models.PositiveIntegerField()
    issue_count = models.PositiveIntegerField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=["batch", "exclusion_revision", "order_ref"],
                                               name="readiness_batch_order")]
        indexes = [models.Index(fields=["batch", "exclusion_revision", "status"]),
                   models.Index(fields=["batch", "exclusion_revision", "start"])]


# ------------------------------------------------------------------ Global exclusions (shared, kept across snapshots)


class ExclusionState(models.Model):
    """Single row (id=1): bumped by every exclusion change. Starts at 1 so batches saved before
    exclusions existed (revision 0) are recognised as needing a readiness refresh."""

    revision = models.PositiveIntegerField(default=1)
    changed_at = models.DateTimeField(null=True)

    @classmethod
    def get(cls, lock: bool = False) -> "ExclusionState":
        cls.objects.get_or_create(pk=1)
        return (cls.objects.select_for_update() if lock else cls.objects).get(pk=1)


class MaterialExclusion(models.Model):
    """One reviewed material code. Removal closes the row; history is never deleted."""

    class Method(models.TextChoices):
        CODE = "code", "Exact code"
        PREFIX = "prefix", "Code prefix"
        CATEGORY = "category", "Component category"

    code = models.TextField()
    name = models.TextField(blank=True)
    category = models.TextField(blank=True)
    method = models.CharField(max_length=10, choices=Method.choices)
    method_value = models.TextField(help_text="What was searched when the code was reviewed")
    reason = models.TextField()
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    removed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT, related_name="+")
    removed_at = models.DateTimeField(null=True)
    removed_reason = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at", "code"]
        constraints = [models.UniqueConstraint(fields=["code"], condition=models.Q(removed_at__isnull=True),
                                               name="exclusion_one_active_per_code")]


# ------------------------------------------------------------------ approved MO and PCON overlap (C7, one snapshot only)


class OverlapApproval(models.Model):
    """Documented quantity that two lines of the active data ask for twice. Removal closes the row; history stays.

    `since` and `until` are values of `ImportBatch.overlap_wanted`, so it is known which results include the row.
    """

    batch = models.ForeignKey(ImportBatch, on_delete=models.PROTECT, related_name="overlap_approvals")
    keep_line_id = models.TextField()
    reduce_line_id = models.TextField()
    # Text copies: they stay readable after the snapshot's rows are purged.
    keep_ref = models.TextField()
    reduce_ref = models.TextField()
    keep_row = models.PositiveIntegerField()
    reduce_row = models.PositiveIntegerField()
    code = models.TextField()
    uom = models.TextField()
    qty = _qty()
    evidence = models.TextField()
    since = models.PositiveIntegerField()
    until = models.PositiveIntegerField(null=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    removed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT, related_name="+")
    removed_at = models.DateTimeField(null=True)
    removed_reason = models.TextField(blank=True)

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(fields=["batch", "keep_line_id", "reduce_line_id"],
                                    condition=models.Q(removed_at__isnull=True), name="overlap_one_active_per_link"),
            models.CheckConstraint(condition=models.Q(qty__gt=0), name="overlap_qty_positive")]


SOURCE_MODELS = [MoOrder, MoComponent, InventoryRow, ReceiptRow, ClassificationRow]
RESULT_MODELS = [MaterialPool, DemandLine, SupplyLot, LedgerEntry, PoolPeriod, OrderReadiness]
