"""What looks ahead, and what it learns from. Only the last ten plans are kept (`jobs.PUBLICATIONS_KEPT`), so what a
delivery did over the months stands here, tied to no plan: one that is deleted takes nothing of it along."""

from django.db import models
from django.db.models import Q
from django.utils import timezone

from planning.models import quantity


class Learned(models.Model):
    """A plan whose deliveries were read. By its number: the plan itself may be gone."""

    batch = models.PositiveBigIntegerField(primary_key=True)
    cutoff = models.DateField(db_index=True)
    at = models.DateTimeField(default=timezone.now)
    passed_by = models.BooleanField(default=False)  # its files are older than those already read: nothing was taken
    # How many orders of the plan before are not in this one. Empty: there was none to compare it with.
    orders_left = models.PositiveIntegerField(null=True)


class Line(models.Model):
    """One line of a delivery, from the first files that had it to the first without it."""

    ref = models.TextField()  # the transfer
    po = models.TextField(blank=True)
    supplier = models.TextField(blank=True, db_index=True)
    code = models.TextField()
    uom = models.TextField()
    name = models.TextField(blank=True)
    qty = quantity(null=True)  # as last seen
    first_seen = models.DateField()  # the day of those files
    last_seen = models.DateField()
    first_due = models.DateField()  # the first day that Nexus was told
    due = models.DateField()  # the one of the last files
    moves = models.JSONField(default=list)  # each other day after the first: [the day of the files, the new day]
    left = models.DateField(null=True)  # the day of the first files without it
    cancelled = models.BooleanField(default=False)  # its files said so: it never came

    class Meta:
        indexes = [  # noqa: RUF012
            models.Index(fields=["ref", "po", "code", "uom"], name="line_by_name"),
            models.Index(fields=["left"], condition=Q(left=None), name="line_still_open"),
        ]
