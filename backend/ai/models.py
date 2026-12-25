"""What the assistant keeps: its settings, what was asked and answered, and what that cost.

Nothing here is tied to a plan, and nothing of a plan is written from here. The words of the questions go after 30 days
(`KEPT_FOR`); what they cost stays, by day and by person, since the limit of a month is counted from it.
"""

from __future__ import annotations

import uuid
from datetime import timedelta

from django.db import models
from django.utils import timezone

from team.models import account

KEPT_FOR = timedelta(days=30)
SEEN_WITHIN = timedelta(minutes=2)


class Setting(models.Model):
    """One row. The key itself never stands in the database: only whether the assistant's own container has one."""

    month_most = models.DecimalField(max_digits=8, decimal_places=2, null=True, default=50)  # dollars; empty: no limit
    day_most = models.PositiveIntegerField(null=True, default=20)  # questions of one person in a day; empty: no limit
    version = models.PositiveIntegerField(default=1)  # whoever writes says which one they read
    seen_at = models.DateTimeField(null=True)  # the assistant's container, by itself
    has_key = models.BooleanField(default=False)
    # Why the provider takes no question of ours: `key`, `credit`; empty: it does. Taken back by the next that it takes.
    trouble = models.CharField(max_length=10, blank=True, default="")

    @classmethod
    def now(cls) -> Setting:
        return cls.objects.get_or_create(pk=1)[0]

    @property
    def there(self) -> bool:
        return self.has_key and bool(self.seen_at and self.seen_at > timezone.now() - SEEN_WITHIN)


class Talk(models.Model):
    """The questions of one person that belong together. Nobody else sees them."""

    key = models.UUIDField(unique=True, default=uuid.uuid4)
    user = account()
    at = models.DateTimeField(default=timezone.now)
    revision = models.PositiveIntegerField(default=0)  # of the plan that `said` and `ledger` speak of
    said = models.JSONField(default=list)  # what went to the provider and came back, as it was: with symbols, no names
    ledger = models.JSONField(default=dict)  # which figure and which name each symbol stands for (`ledger.py`)


class Ask(models.Model):
    class State(models.TextChoices):
        WAITING = "waiting"
        WORKING = "working"
        DONE = "done"
        FAILED = "failed"
        STOPPED = "stopped"

    OPEN = (State.WAITING, State.WORKING)

    talk = models.ForeignKey(Talk, on_delete=models.CASCADE, related_name="asks")
    key = models.UUIDField(unique=True)  # of the press that sent it: two of them are one question
    question = models.TextField()
    place = models.JSONField(default=dict)  # the page it was asked on, and the thing that was open there
    at = models.DateTimeField(default=timezone.now)
    state = models.CharField(max_length=7, choices=State, default=State.WAITING)
    began_at = models.DateTimeField(null=True)
    done_at = models.DateTimeField(null=True)
    doing = models.CharField(max_length=80, blank=True, default="")  # what the person reads while it works
    answer = models.JSONField(null=True)  # the words, and what stands in the place of each symbol
    why = models.CharField(max_length=20, blank=True, default="")  # it failed
    model = models.CharField(max_length=40, blank=True, default="")
    cost = models.DecimalField(max_digits=10, decimal_places=6, default=0)
    steps = models.PositiveSmallIntegerField(default=0)  # how often the provider was asked for it
    good = models.BooleanField(null=True)  # what the person says of the answer; empty: nothing

    class Meta:
        indexes = [  # noqa: RUF012
            models.Index(fields=["at"], condition=models.Q(state__in=("waiting", "working")), name="ask_open")
        ]


class Spent(models.Model):
    """What the questions of one person cost on one day. It stays when their words are gone."""

    day = models.DateField()
    user = account()
    asks = models.PositiveIntegerField(default=0)
    cost = models.DecimalField(max_digits=10, decimal_places=6, default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["day", "user"], name="one_day_spent")]  # noqa: RUF012
