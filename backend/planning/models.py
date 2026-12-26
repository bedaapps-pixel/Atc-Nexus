"""What is kept. A batch is one upload with everything worked out from it; no figure of it changes after it is ready.

The rows of a batch are found by (batch, n). `n` is the row's place in its own list, given by the calculation, so the
whole batch is written in one go and points to itself without looking anything up.
"""

from datetime import timedelta

from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models.functions import Greatest, Least
from django.utils import timezone


class User(AbstractUser):
    first_name = models.CharField("full name", max_length=150, blank=True)
    must_change = models.BooleanField(default=True)  # a temporary password, good for one thing only
    # The role between the other two (R053). A Super Admin is `is_superuser`, and who is neither is a Viewer (D023).
    engineer = models.BooleanField(default=False, db_default=False)

    @property
    def shown(self) -> str:
        return self.get_full_name() or self.username

    @property
    def may_publish(self) -> bool:
        from team.rights import may  # it needs the tables, and they need this one

        return may(self, "publish")


class SignInTry(models.Model):
    name = models.CharField(max_length=150)
    address = models.CharField(max_length=45)
    at = models.DateTimeField(auto_now_add=True, db_index=True)


class Batch(models.Model):
    class State(models.TextChoices):
        WAITING = "waiting"
        WORKING = "working"
        REFUSED = "refused"  # the files have to be put right
        FAILED = "failed"  # the fault is ours
        READY = "ready"  # worked out, and waiting for a person to look
        PUBLISHED = "published"

    DROPPABLE = (State.READY, State.REFUSED, State.FAILED)  # not published, and nobody is working on it

    state = models.CharField(max_length=10, choices=State, default=State.WAITING)
    cutoff = models.DateField()
    uploaded_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    uploaded_at = models.DateTimeField(auto_now_add=True)
    ready_at = models.DateTimeField(null=True)
    compared_with = models.PositiveIntegerField(null=True)  # the revision its summary speaks of
    published_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+", null=True)
    published_at = models.DateTimeField(null=True, db_index=True)
    tries = models.PositiveSmallIntegerField(default=0)
    # The version of the calculation its steps were worked out with (planning/steps.py). 0: before there was one.
    # −1: the files kept with it cannot be worked out again.
    rules = models.SmallIntegerField(default=0, db_default=0)
    begun = models.PositiveSmallIntegerField(default=0, db_default=0)  # how often that was begun and not finished
    # Grows each time its rows are written, since the rows of a published plan can change in place (D021): the key of
    # what the server keeps in memory, and what a page says it was read at.
    written = models.PositiveIntegerField(default=0, db_default=0)
    # The state of the list of excluded materials (`Site.exclusions`) its rows were judged with. −1: it cannot be
    # judged again from its files.
    judged = models.IntegerField(default=0, db_default=0)
    due = models.BooleanField(default=False, db_default=False)  # a deduction is not in its figures yet (D019)
    problems = models.JSONField(default=list)
    summary = models.JSONField(default=dict)

    class Meta:
        constraints = [  # noqa: RUF012
            # One upload at a time. Two would each be compared with the same plan, and the second would hide the first.
            models.UniqueConstraint(models.Value(1), condition=~models.Q(state="published"), name="one_upload")
        ]


class SourceFile(models.Model):
    batch = models.ForeignKey(Batch, on_delete=models.CASCADE, related_name="files")
    role = models.CharField(max_length=10, blank=True)
    name = models.CharField(max_length=255)
    digest = models.CharField(max_length=64)
    rows = models.PositiveIntegerField(null=True)
    data = models.BinaryField()
    kept = models.BooleanField(default=False)  # the classification of the batch before, not a file of this upload


class Site(models.Model):
    """One row. `active` is the plan everyone sees, and the revision grows with every change of it."""

    active = models.ForeignKey(Batch, on_delete=models.PROTECT, null=True, related_name="+")
    revision = models.PositiveIntegerField(default=0)
    worker_seen = models.DateTimeField(null=True)
    exclusions = models.PositiveIntegerField(default=0, db_default=0)  # grows with every change of `Excluded`

    @property
    def worker_alive(self) -> bool:
        return bool(self.worker_seen and self.worker_seen > timezone.now() - timedelta(minutes=5))


class Event(models.Model):
    """Who did what, and with which result (R062). The database refuses to change or to delete a line (D024)."""

    class Result(models.TextChoices):
        DONE = "done"
        REFUSED = "refused"

    at = models.DateTimeField(auto_now_add=True, db_index=True)
    who = models.CharField(max_length=150)
    what = models.CharField(max_length=40)
    target = models.CharField(max_length=200, blank=True)
    detail = models.JSONField(default=dict)
    # The three have their default in the database: the version before writes lines without them.
    kind = models.CharField(max_length=20, blank=True, default="", db_default="")
    ref = models.CharField(max_length=40, blank=True, default="", db_default="")  # the number of what it speaks of
    result = models.CharField(max_length=7, choices=Result, default=Result.DONE, db_default=Result.DONE)


class Note(models.Model):
    """A reason why an order did not start, or the mark that a message was copied. It belongs to no plan and outlives
    it: the number of the order, or the supplier, is all that ties it."""

    class Kind(models.TextChoices):
        REASON = "reason"
        MESSAGE = "message"

    kind = models.CharField(max_length=8, choices=Kind)
    about = models.TextField()
    choice = models.CharField(max_length=20, blank=True)
    words = models.TextField(blank=True)
    by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    at = models.DateTimeField(default=timezone.now)
    version = models.PositiveIntegerField(default=1)  # grows with every change: whoever writes says which one they read

    class Meta:
        constraints = [models.UniqueConstraint(fields=["kind", "about"], name="one_note")]  # noqa: RUF012


class Excluded(models.Model):
    """A material that raises no alert, holds no order and asks for no purchase (R042). One list for all, of whole codes
    that somebody ticked (R044). It belongs to no plan. Who took one back, and when, stands in `Event`."""

    code = models.TextField()
    uom = models.TextField()
    why = models.TextField()
    by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    at = models.DateTimeField(default=timezone.now)
    version = models.PositiveIntegerField()  # the state of the list (`Site.exclusions`) that it came with

    class Meta:
        constraints = [models.UniqueConstraint(fields=["code", "uom"], name="one_exclusion")]  # noqa: RUF012


def quantity(**more) -> models.DecimalField:
    return models.DecimalField(max_digits=40, decimal_places=20, **more)


def plan_of() -> models.ForeignKey:
    """The plan of a row that was added after the first release. The database does not hold the tie: the version before
    knows nothing of these rows, and must still be able to delete a plan. What it leaves behind is swept away
    (`jobs.clean_up`)."""
    return models.ForeignKey(Batch, on_delete=models.CASCADE, related_name="+", db_constraint=False)


class Pair(models.Model):
    """An open MO and an open PCON that may be one need (R045), and what was decided about them. It goes with its plan,
    and stays when the rows of that plan are written again."""

    class Decision(models.TextChoices):
        LOOK = "look"  # nobody has decided yet
        BOTH = "both"  # two real needs
        OFF = "off"  # one need: something is taken off

    class Work(models.TextChoices):
        """Where the last change of its deductions stands: they are in the figures, or not in them yet."""

        DUE = "due"  # the worker has to put them in, or to take them out again (`Batch.due`)
        FAILED = "fail"  # the plan could not be worked out with that change, so it was taken back

    batch = plan_of()
    so_line = models.TextField()
    product = models.TextField()
    order_ref = models.TextField()  # the MO
    reservation_ref = models.TextField()  # the PCON
    decision = models.CharField(max_length=4, choices=Decision, default=Decision.LOOK)
    by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+", null=True)
    at = models.DateTimeField(null=True)
    version = models.PositiveIntegerField(default=1)
    work = models.CharField(max_length=4, choices=Work, blank=True, default="", db_default="")
    # What was taken off in the plan before, where both rows are the same in this one. It counts here only when somebody
    # confirms it again (D020).
    again = models.JSONField(null=True)

    class Meta:
        constraints = [  # noqa: RUF012
            models.UniqueConstraint(
                fields=["batch", "so_line", "product", "order_ref", "reservation_ref"], name="one_pair"
            )
        ]


class Deduction(models.Model):
    """What of a row was proven to be needed once and not twice (R046). The rows are named by their `n` in the plan."""

    batch = plan_of()
    pair = models.ForeignKey(Pair, on_delete=models.CASCADE, related_name="deductions")
    keep_n = models.PositiveIntegerField()
    reduce_n = models.PositiveIntegerField()
    qty = quantity()
    proof = models.TextField()
    by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="+")
    at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [  # noqa: RUF012
            models.CheckConstraint(condition=models.Q(qty__gt=0), name="deduction_above_0"),
            models.CheckConstraint(condition=~models.Q(keep_n=models.F("reduce_n")), name="deduction_of_two_rows"),
            models.UniqueConstraint(
                "batch", Least("keep_n", "reduce_n"), Greatest("keep_n", "reduce_n"), name="one_deduction"
            ),
        ]


class KeptView(models.Model):
    """How somebody set a page up, under a name (R047). It holds no row and no plan, and it is theirs alone."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")
    page = models.CharField(max_length=20)
    name = models.TextField()
    state = models.JSONField()  # held against the columns of the page when it is read
    opens = models.BooleanField(default=False)  # the one the page opens with
    version = models.PositiveIntegerField(default=1)
    at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [  # noqa: RUF012
            models.UniqueConstraint(fields=["user", "page"], condition=models.Q(opens=True), name="one_view_opens")
        ]


class Ring(models.Model):
    """The action ring of one person: the actions in its places and the macros they made. Theirs alone, of no plan."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, primary_key=True, related_name="+")
    places = models.JSONField(default=list)  # empty: as Nexus begins
    macros = models.JSONField(default=list)
    version = models.PositiveIntegerField(default=1)
    at = models.DateTimeField(default=timezone.now)


KEPT_WITH_PLAN = (Deduction, Pair)  # in the order in which they are deleted: not in `BATCH_TABLES`, which are emptied


class Row(models.Model):
    pk = models.CompositePrimaryKey("batch_id", "n")
    batch = models.ForeignKey(Batch, on_delete=models.CASCADE, related_name="+", db_index=False)
    n = models.PositiveIntegerField()

    class Meta:
        abstract = True


class Loose(Row):
    """Added after the first release, and tied to its plan as `plan_of` says."""

    batch = models.ForeignKey(Batch, on_delete=models.CASCADE, related_name="+", db_index=False, db_constraint=False)
    n = models.PositiveIntegerField()

    class Meta:
        abstract = True


class Shown(models.Manager):
    """The rows as every page, report, file and search has them: without those of excluded materials (R042). `objects`
    has them all: for the calculation, for whoever writes, and for the list of what is excluded."""

    def get_queryset(self) -> models.QuerySet:
        return super().get_queryset().filter(excluded=False)


class Material(Row):
    """One code in one unit, with its twelve months."""

    code = models.TextField()
    uom = models.TextField()
    name = models.TextField()
    category = models.TextField()
    fault = models.CharField(max_length=12, blank=True)
    unread = models.PositiveIntegerField()
    on_hand = quantity(null=True)
    held = quantity(null=True)
    opening = quantity(null=True)
    control = quantity(null=True)
    received = quantity()
    months = models.JSONField()
    excluded = models.BooleanField(default=False, db_default=False)  # when the plan was judged (`Batch.judged`)

    objects = models.Manager()
    shown = Shown()


class Order(Row):
    """`n` is the row of the order in the workbook. `status` is its state by page 12, `step` what it waits for (R020).

    What was added later has its default in the database too, so that the version before can still write a plan."""

    ref = models.TextField()
    start = models.DateField(null=True)
    state = models.TextField()
    category = models.TextField()
    product = models.TextField()
    qty = quantity(null=True)
    uom = models.TextField()
    so_line = models.TextField()
    source = models.TextField()
    sec = models.TextField()
    sec_from = models.CharField(max_length=12)
    group = models.TextField()
    status = models.CharField(max_length=8)
    reasons = models.JSONField()
    ready = models.DateField(null=True)
    late_days = models.IntegerField(null=True)
    step = models.CharField(max_length=8, default="", db_default="")  # empty: not worked out yet
    alone = models.TextField(default="", db_default="")  # the one answer that frees it (R024); empty: there is none
    held = models.PositiveIntegerField(default=0, db_default=0)  # how many different answers it waits for
    # How many of its materials, and of those of its parts, are excluded (R043). Empty: written by the version before,
    # which knows no exclusions (`steps.behind`).
    left_out = models.PositiveIntegerField(null=True)

    class Meta:
        # Looked at every second by the worker, and by each open page every minute: no row of a finished plan is in it.
        indexes = [  # noqa: RUF012
            models.Index(fields=["batch"], condition=models.Q(step=""), name="order_without_step"),
            models.Index(fields=["batch"], condition=models.Q(left_out=None), name="order_not_judged"),
        ]


class Need(Row):
    """One component line. `n` is its row in the workbook, `place` its turn among those who ask for the material."""

    material_n = models.PositiveIntegerField()
    order_n = models.PositiveIntegerField()
    place = models.PositiveIntegerField()
    qty = quantity()
    from_stock = quantity()
    from_overdue = quantity()
    from_dated = quantity()
    late = quantity()
    uncovered = quantity()
    status = models.CharField(max_length=8)
    reason = models.CharField(max_length=20)
    last_usable = models.DateField(null=True)
    # What was taken off it, written twice (R046): `qty` is what is asked for, and with this what the file says.
    off = quantity(default=0, db_default=0)

    class Meta:
        indexes = [models.Index(fields=["batch", "material_n", "place"])]  # noqa: RUF012


class Receipt(Row):
    """One line of a transfer, counted or not. `n` is its row in the workbook."""

    material_n = models.PositiveIntegerField(null=True)
    ref = models.TextField()
    po = models.TextField()
    supplier = models.TextField()
    country = models.TextField()
    destination = models.TextField()
    status = models.TextField()
    scheduled = models.DateField(null=True)
    usable = models.DateField(null=True)
    overdue = models.BooleanField()
    counted = models.BooleanField()
    why_not = models.CharField(max_length=12, blank=True)
    code = models.TextField()
    name = models.TextField()
    uom = models.TextField()
    qty = quantity(null=True)
    left = quantity()
    excluded = models.BooleanField(default=False, db_default=False)  # its material is: nobody is asked about it
    category = models.TextField(blank=True, default="", db_default="")  # as its file says it; empty: nobody knows it

    objects = models.Manager()
    shown = Shown()

    class Meta:
        indexes = [models.Index(fields=["batch", "material_n"])]  # noqa: RUF012


class Take(Row):
    """How much of a receipt went to a need: the ledger between supply and demand."""

    material_n = models.PositiveIntegerField()
    need_n = models.PositiveIntegerField()
    receipt_n = models.PositiveIntegerField()
    qty = quantity()

    class Meta:
        indexes = [models.Index(fields=["batch", "material_n"])]  # noqa: RUF012


class Finding(Row):
    kind = models.CharField(max_length=24)
    role = models.CharField(max_length=10)
    row = models.PositiveIntegerField(null=True)
    ref = models.TextField()
    code = models.TextField()
    detail = models.TextField()
    uom = models.TextField(null=True)  # None: the code alone is known, or the version before wrote it
    excluded = models.BooleanField(default=False, db_default=False)  # it is about an excluded material

    objects = models.Manager()
    shown = Shown()

    class Meta:
        indexes = [models.Index(fields=["batch", "kind"])]  # noqa: RUF012


class Part(Loose):
    """An order and one that makes a part for it (p13)."""

    parent_n = models.PositiveIntegerField()
    child_n = models.PositiveIntegerField()


class Wait(Loose):
    """One thing that holds an order (R023). What holds a parts order stands once more at each order above it."""

    order_n = models.PositiveIntegerField()
    via_n = models.PositiveIntegerField()  # the order whose component it is
    need_n = models.PositiveIntegerField(null=True)
    kind = models.CharField(max_length=8)
    key = models.TextField()  # who has to answer: one key is one answer
    material_n = models.PositiveIntegerField(null=True)
    receipt_n = models.PositiveIntegerField(null=True)
    supplier = models.TextField(blank=True)
    qty = quantity(null=True)


class Idle(Loose):
    """What the stock file holds and no open order asks for in this unit."""

    code = models.TextField()
    uom = models.TextField()
    name = models.TextField()
    on_hand = quantity(null=True)
    held = quantity(null=True)
    excluded = models.BooleanField(default=False, db_default=False)

    objects = models.Manager()
    shown = Shown()


STEP_TABLES = (Part, Wait, Idle)
BATCH_TABLES = (*STEP_TABLES, Take, Need, Receipt, Material, Order, Finding)
