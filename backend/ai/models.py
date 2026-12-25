"""What the assistant keeps: its settings, what was asked and answered, and what that cost.

Nothing here is tied to a plan, and nothing of a plan is written from here. The words of the questions go after 30 days
(`KEPT_FOR`); what they cost stays, by day and by person, since the limit of a month is counted from it.
"""

from __future__ import annotations

import uuid
from datetime import timedelta

from django.db import models
from django.db.models.functions import Now
from django.utils import timezone

from team.models import account

KEPT_FOR = timedelta(days=30)
LEFT_ALONE = timedelta(minutes=12)  # longer than any question can take: whoever had it is gone
SEEN_WITHIN = timedelta(minutes=2)


class Setting(models.Model):
    """One row. The key itself never stands in the database: only whether the assistant's own container has one."""

    month_most = models.DecimalField(max_digits=8, decimal_places=2, null=True, default=50)  # dollars; empty: no limit
    day_most = models.PositiveIntegerField(null=True, default=20)  # questions of one person in a day; empty: no limit
    # Speaking to it: the browser's maker turns the sound into words, so nobody can until a Super Admin opens it.
    voice = models.BooleanField(default=False)
    version = models.PositiveIntegerField(default=1)  # whoever writes says which one they read
    seen_at = models.DateTimeField(null=True)  # the assistant's container, by itself
    has_key = models.BooleanField(default=False)
    # Why the provider takes no question of ours: `key`, `credit`; empty: it does. Taken back by the next that it takes.
    trouble = models.CharField(max_length=10, blank=True, default="")

    @classmethod
    def now(cls) -> Setting:
        return cls.objects.get_or_create(pk=1)[0]

    @classmethod
    def listens(cls) -> bool:
        return cls.objects.filter(pk=1, voice=True).exists()

    @property
    def seen(self) -> bool:
        """Its container runs, with a key or without one."""
        return bool(self.seen_at and self.seen_at > timezone.now() - SEEN_WITHIN)

    @property
    def there(self) -> bool:
        return self.has_key and self.seen


class Talk(models.Model):
    """The questions of one person that belong together. Nobody else sees them, apart from an answer that was shared
    (`Share`). They go after 30 days, and one that is pinned stays until it is let go."""

    class TitleBy(models.TextChoices):
        QUESTION = "question"  # the beginning of its first question, until there is a better one
        ANSWER = "answer"  # the assistant named it
        PERSON = "person"  # and this one nobody else changes

    key = models.UUIDField(unique=True, default=uuid.uuid4)
    user = account()
    at = models.DateTimeField(default=timezone.now)
    # Each new column has its value in the database too: the version before writes conversations without them.
    last_at = models.DateTimeField(default=timezone.now, db_default=Now())  # of its last question
    title = models.CharField(max_length=120, blank=True, default="", db_default="")
    title_by = models.CharField(max_length=8, choices=TitleBy, default=TitleBy.QUESTION, db_default=TitleBy.QUESTION)
    says = models.CharField(max_length=200, blank=True, default="", db_default="")  # the first line of its last answer
    pinned_at = models.DateTimeField(null=True)
    let_go_at = models.DateTimeField(null=True)  # no longer pinned: the 30 days begin here
    # The orders, materials and suppliers it speaks of, as the pages name them.
    about = models.JSONField(default=list, db_default=models.Value([], models.JSONField()))
    # What it is found by: its questions, and the names in its answers.
    words = models.TextField(blank=True, default="", db_default="")
    revision = models.PositiveIntegerField(default=0)  # of the plan that `said` and `ledger` speak of
    said = models.JSONField(default=list)  # what went to the provider and came back, as it was: with symbols, no names
    ledger = models.JSONField(default=dict)  # which figure and which name each symbol stands for (`ledger.py`)

    class Meta:
        indexes = [models.Index(fields=["user", "-last_at"], name="talks_of_one")]  # noqa: RUF012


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
    detailed = models.BooleanField(
        default=False, db_default=False
    )  # as the person chose: it can change between two questions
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
    did = models.JSONField(default=dict)  # what became of the proposals in its answer, by their symbols
    good = models.BooleanField(null=True)  # what the person says of the answer; empty: nothing

    class Meta:
        indexes = [  # noqa: RUF012
            models.Index(fields=["at"], condition=models.Q(state__in=("waiting", "working")), name="ask_open")
        ]


class Share(models.Model):
    """An answer that somebody showed to a colleague. It goes with the answer. The database does not hold it to
    that: the version before knows nothing of these, and has to be able to delete a question."""

    ask = models.ForeignKey(Ask, on_delete=models.CASCADE, related_name="shares", db_constraint=False)
    to = account()
    at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["ask", "to"], name="shared_once")]  # noqa: RUF012


class Paper(models.Model):
    """A file that was made for one person. Nobody else can fetch it, and it goes after 30 days: a further one is made
    from the plan in use."""

    key = models.UUIDField(unique=True, default=uuid.uuid4)
    user = account()
    title = models.CharField(max_length=100)
    recipe = models.JSONField()  # its set-up (`papers.py`), so that it can be made again, changed or not
    at = models.DateTimeField(default=timezone.now, db_index=True)
    revision = models.PositiveIntegerField()
    cutoff = models.DateField()
    rows = models.PositiveIntegerField()
    excel = models.BinaryField(null=True)
    pdf = models.BinaryField(null=True)
    powerpoint = models.BinaryField(null=True)


class Regular(models.Model):
    """What Nexus does by itself for one person, without the provider and without its cost: a report on some days at an
    hour, or after every new plan; or an alert, looked at after every new plan. Its figures are asked for anew each
    time."""

    class Kind(models.TextChoices):
        REPORT = "report"
        ALERT = "alert"

    key = models.UUIDField(unique=True)  # of the press that made it
    user = account()
    kind = models.CharField(max_length=6, choices=Kind)
    title = models.CharField(max_length=100)
    recipe = models.JSONField()  # of a report as in `papers.py`; of an alert its query, and what has to hold of a row
    days = models.JSONField(default=list)  # 0 is Monday. None of them: after every new plan
    hour = models.TimeField(null=True)  # in Riyadh
    asked = models.BooleanField(default=False)  # a report that is only kept: made when its person asks for it
    on = models.BooleanField(default=True)
    version = models.PositiveIntegerField(default=1)
    made_at = models.DateTimeField(default=timezone.now)
    next_at = models.DateTimeField(null=True)
    revision = models.PositiveIntegerField(default=0)  # the plan it was done for last
    last_at = models.DateTimeField(null=True)
    last = models.CharField(max_length=12, blank=True, default="")  # what came of it: `regular.py`
    seen = models.JSONField(default=list)  # of an alert: the rows it has told of

    class Meta:
        indexes = [models.Index(fields=["next_at"], condition=models.Q(on=True), name="regular_due")]  # noqa: RUF012


class Spent(models.Model):
    """What the questions of one person cost on one day. It stays when their words are gone."""

    day = models.DateField()
    user = account()
    asks = models.PositiveIntegerField(default=0)
    cost = models.DecimalField(max_digits=10, decimal_places=6, default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["day", "user"], name="one_day_spent")]  # noqa: RUF012
