"""What looks ahead, and what it learns from. Only the last ten plans are kept (`jobs.PUBLICATIONS_KEPT`), so what a
delivery did over the months stands here, tied to no plan: one that is deleted takes nothing of it along."""

from django.db import models
from django.db.models import Q
from django.utils import timezone

from planning.models import Batch, quantity
from team.models import account


class Learned(models.Model):
    """A plan whose deliveries were read. By its number: the plan itself may be gone."""

    batch = models.PositiveBigIntegerField(primary_key=True)
    cutoff = models.DateField()
    at = models.DateTimeField(default=timezone.now)
    passed_by = models.BooleanField(default=False)  # its files are older than those already read: nothing was taken
    # How many orders of the plan before are not in this one. Empty: there was none to compare it with.
    orders_left = models.PositiveIntegerField(null=True)


class Line(models.Model):
    """One line of a delivery, from the first files that had it to the first without it."""

    ref = models.TextField()  # the transfer
    po = models.TextField(blank=True)
    supplier = models.TextField(blank=True)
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


class Reply(models.Model):
    """What a supplier wrote, until it is read and somebody has held it against their words. It goes after 30 days; what
    was kept of it stays (`Promise`)."""

    class State(models.TextChoices):
        WAITING = "waiting"
        WORKING = "working"
        DONE = "done"
        FAILED = "failed"

    key = models.UUIDField(unique=True)  # of the press that sent it: two of them are one reply
    user = account()
    supplier = models.TextField()  # the key of who answers, as Procurement has it
    source = models.TextField(blank=True)  # the name of the file. Empty: pasted
    left_out = models.JSONField(default=list)  # what of the file was not read
    pieces = models.JSONField()  # its sentences
    older = models.BooleanField(default=False)  # e-mails from before stood below it, and were left out
    at = models.DateTimeField(default=timezone.now, db_index=True)
    state = models.CharField(max_length=7, choices=State, default=State.WAITING)
    began_at = models.DateTimeField(null=True)
    why = models.CharField(max_length=20, blank=True, default="")  # it failed
    found = models.JSONField(default=list)  # what was read (`reading.Found`)
    kept_by = account(null=True)
    kept_at = models.DateTimeField(null=True)

    class Meta:
        indexes = [  # noqa: RUF012
            models.Index(fields=["at"], condition=Q(state__in=("waiting", "working")), name="reply_open")
        ]


def delivery_of(po: str, ref: str, code: str, uom: str) -> str:
    """The name of what is still to come of one purchase order, or of one transfer that has none."""
    return "|".join((po or ref, code, uom))


class Promise(models.Model):
    """What a supplier promised for a delivery, as a person confirmed it. The plan goes on counting with the files until
    these say so themselves. For one purchase order and material the last reply holds; the ones before stay as they
    were."""

    set = models.UUIDField()  # the promises of one reply: its key
    supplier = models.TextField(db_index=True)
    po = models.TextField(blank=True)
    ref = models.TextField(blank=True)  # the transfer, where there is no purchase order
    code = models.TextField()
    uom = models.TextField()
    name = models.TextField(blank=True)
    qty = quantity()
    day = models.DateField()
    words = models.TextField()  # the sentence it was read in
    open = quantity()  # of the delivery, when it was kept
    had = models.JSONField(default=list)  # the transfers that had this day already, when it was another part of it
    by = account()
    at = models.DateTimeField(default=timezone.now)
    back_by = account(null=True)  # taken back
    back_at = models.DateTimeField(null=True)

    @property
    def delivery(self) -> str:
        return delivery_of(self.po, self.ref, self.code, self.uom)


class Right(models.Model):
    """“It is right”, of something that looked odd in files that wait to be published (`odd.py`)."""

    # Not tied in the database, or the version before could not delete a plan that has one.
    batch = models.ForeignKey(Batch, on_delete=models.CASCADE, related_name="+", db_constraint=False)
    key = models.TextField()  # of the line, as `odd.py` names it
    by = account()
    at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["batch", "key"], name="right_once")]  # noqa: RUF012
