"""What the team is and has: rights, profiles, tasks, notices, and the errors that happened (T116).

Nothing here is tied to a plan: one that is published, brought back or deleted cannot reach it (I07). An account is
never deleted, so no tie to a person can break. What a plan holds is asked of `planning`, and never written from here
(D022).
"""

import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

KEEPS = models.PROTECT


def account(**more) -> models.ForeignKey:
    return models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=KEEPS, related_name="+", **more)


class Grant(models.Model):
    """A right that was given to a person by name (R053). Which rights there are, and what comes with a role, stands in
    `rights.py`. When it is taken away the row goes; who gave and who took it stands in `Event`."""

    user = account()
    right = models.CharField(max_length=20)
    by = account(null=True)  # empty: nobody gave it, the account could do that before there were rights (R057)
    at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "right"], name="one_grant")]  # noqa: RUF012


class OfPerson(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=KEEPS, primary_key=True, related_name="+")

    class Meta:
        abstract = True


class Profile(OfPerson):
    """What may be said of a person beside their name. Everything may stay empty."""

    position = models.CharField(max_length=100, blank=True)
    department = models.CharField(max_length=100, blank=True)
    email = models.CharField(max_length=254, blank=True)  # Nexus sends nothing to it
    version = models.PositiveIntegerField(default=1)


class Photo(OfPerson):
    """In a table of its own, so that a list of people does not carry pictures (D026)."""

    class Kind(models.TextChoices):
        PNG = "png"
        JPEG = "jpeg"
        WEBP = "webp"

    picture = models.BinaryField()
    kind = models.CharField(max_length=4, choices=Kind)
    at = models.DateTimeField(default=timezone.now)


class Setting(models.Model):
    """One thing that a person set for themselves, by the name that the pages have for it (`own.py`)."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    name = models.CharField(max_length=80)
    value = models.JSONField()
    at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "name"], name="one_setting")]  # noqa: RUF012


class Task(models.Model):
    """Given to one person at a time. It changes no figure and is never deleted (R061)."""

    class About(models.TextChoices):
        ORDER = "order"
        MATERIAL = "material"
        SUPPLIER = "supplier"
        DELIVERY = "delivery"
        REPORT = "report"

    key = models.UUIDField(unique=True, default=uuid.uuid4)  # of the press that made it: two of them give one task
    title = models.TextField()
    words = models.TextField(blank=True)
    about_kind = models.CharField(max_length=8, choices=About, blank=True)
    about = models.TextField(blank=True)  # its own name (number, code and unit), and no row of a plan (D028)
    then = models.JSONField(default=dict)  # what the plan said of it when the task was given
    by = account()
    at = models.DateTimeField(default=timezone.now)
    due = models.DateField(null=True)
    done_at = models.DateTimeField(null=True)
    done_by = account(null=True)
    touched_at = models.DateTimeField(default=timezone.now)
    version = models.PositiveIntegerField(default=1)  # grows with every change: whoever writes says which one they read

    class Meta:
        # The last one is asked for every minute, and a panel asks what is open about its thing.
        indexes = [models.Index(fields=["touched_at"]), models.Index(fields=["about_kind", "about"])]  # noqa: RUF012
        constraints = [  # noqa: RUF012
            models.CheckConstraint(
                condition=models.Q(done_at=None, done_by=None) | models.Q(done_at__isnull=False, done_by__isnull=False),
                name="task_done_by_somebody",
            )
        ]


class Turn(models.Model):
    """The time in which one person had a task: the second clock (R059, R060)."""

    task = models.ForeignKey(Task, on_delete=KEEPS, related_name="turns")
    person = account()
    given_by = account()
    since = models.DateTimeField(default=timezone.now)
    until = models.DateTimeField(null=True)

    class Meta:
        constraints = [  # noqa: RUF012
            models.UniqueConstraint(fields=["task"], condition=models.Q(until=None), name="one_open_turn")
        ]


class TaskLine(models.Model):
    """One line of a task's history. The database refuses to change or to delete one (D024, R064)."""

    class Kind(models.TextChoices):
        MADE = "made"
        SAID = "said"
        HANDED = "handed"
        CHANGED = "changed"
        DONE = "done"

    task = models.ForeignKey(Task, on_delete=KEEPS, related_name="lines")
    kind = models.CharField(max_length=7, choices=Kind)
    by = account()
    at = models.DateTimeField(default=timezone.now)
    words = models.TextField(blank=True)
    # What changed: of a handing over the two persons, of a change what stood there before and after.
    detail = models.JSONField(default=dict, db_default={})
    key = models.UUIDField(null=True, unique=True)  # of the press that wrote a comment: two of them write one


class Thing(models.Model):
    """What somebody follows or writes about. It goes by its own name (`says.py`), and by no row of a plan (D028)."""

    class Kind(models.TextChoices):
        ORDER = "order"
        MATERIAL = "material"

    kind = models.CharField(max_length=8, choices=Kind)
    key = models.TextField()
    at = models.DateTimeField(default=timezone.now)

    class Meta:
        abstract = True


class Follow(Thing):
    """A star: this person hears when another plan says otherwise of it (R072). It is theirs alone."""

    user = account()

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "kind", "key"], name="one_star")]  # noqa: RUF012


class Remark(Thing):
    """A note of the team on an order or a material (R073). It is never written over: whoever wrote it takes it back,
    and then no page has it and the row stays."""

    words = models.TextField()
    by = account()
    press = models.UUIDField(unique=True, default=uuid.uuid4)  # two presses of one button write one
    taken_at = models.DateTimeField(null=True)
    taken_by = account(null=True)

    class Meta:
        indexes = [models.Index(fields=["kind", "key"], condition=models.Q(taken_at=None), name="remark_there")]  # noqa: RUF012
        constraints = [  # noqa: RUF012
            models.CheckConstraint(
                condition=models.Q(taken_at=None, taken_by=None)
                | models.Q(taken_at__isnull=False, taken_by__isnull=False),
                name="remark_taken_by_somebody",
            )
        ]


class Notice(models.Model):
    """What concerns one person, said to that person inside Nexus and nowhere else (R063)."""

    to = account()
    kind = models.CharField(max_length=20)
    task = models.ForeignKey(Task, on_delete=KEEPS, related_name="+", null=True)
    detail = models.JSONField(default=dict)
    at = models.DateTimeField(default=timezone.now)
    seen_at = models.DateTimeField(null=True)

    class Meta:
        # Asked every minute by every open page.
        indexes = [models.Index(fields=["to", "id"], condition=models.Q(seen_at=None), name="notice_unread")]  # noqa: RUF012


class Dashboard(OfPerson):
    """The dashboard one person made (T132): which cards stand where, and which slicers stand over them. It holds no
    figure and no plan: each card is worked out afresh, with the rights of whoever looks."""

    rows = models.JSONField(default=list)
    slicers = models.JSONField(default=list)
    version = models.PositiveIntegerField(default=1)
    at = models.DateTimeField(default=timezone.now)
    # What stood there before each of the last changes of Ask AI, the newest last, so that Undo has it whenever its
    # person comes to the page. Empty again as soon as they change something there.
    past = models.JSONField(default=list)
    # Cards that were taken off, or ask something else by now, and that the page cannot bring back by itself (R042).
    aside = models.JSONField(default=list)


class DashboardShown(models.Model):
    """Its owner shows it to this person, who only looks. When it is shown no more the row goes."""

    dashboard = models.ForeignKey(Dashboard, on_delete=models.CASCADE, related_name="shown")
    to = account()
    at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["dashboard", "to"], name="one_showing")]  # noqa: RUF012


class MyReports(OfPerson):
    """How one person changed the reports with Ask AI (T152, `my_reports.py`): for them alone, and never a figure in
    it. A report that they took off their list stands in `removed`, and can come back at any time."""

    looks = models.JSONField(default=dict)  # by the id of a report, also of those that they had built (T153)
    removed = models.JSONField(default=list)
    kept = models.JSONField(default=list, db_default=[])  # brought back, although it is off the list for everyone
    version = models.PositiveIntegerField(default=1)
    at = models.DateTimeField(default=timezone.now)
    # What stood there before each of the last requests, the newest last, by the reports that it touched: for Undo.
    past = models.JSONField(default=list)


class SharedReports(models.Model):
    """One row (T153): how the reports look to everyone who did not change them for themselves, and which are off the
    list. A Super Admin alone writes it, with a press."""

    looks = models.JSONField(default=dict)  # by the id of a report
    removed = models.JSONField(default=list)
    who = models.JSONField(default=dict)  # by the id: whose press it was, and when
    version = models.PositiveIntegerField(default=0)


class Fault(models.Model):
    """A fault of Nexus itself, counted (R065). Its number is what the person is told."""

    place = models.CharField(max_length=200)
    kind = models.CharField(max_length=100)
    version = models.CharField(max_length=64)
    first = models.DateTimeField(default=timezone.now)
    last = models.DateTimeField(default=timezone.now)
    count = models.PositiveIntegerField(default=1)
    seen_at = models.DateTimeField(null=True)
    seen_by = account(null=True)

    class Meta:
        constraints = [  # noqa: RUF012
            models.UniqueConstraint(fields=["place", "kind", "version"], name="one_fault")
        ]
