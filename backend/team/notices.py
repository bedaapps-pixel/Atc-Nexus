"""What concerns one person, said to that person inside Nexus and nowhere else (T124, R063). A notice is written in the
same transaction as what it speaks of, and goes after 90 days. Never to whoever did it, but for what a new plan says of
what they follow: that they do not know. Nothing hangs on one: the
history of a task and the activity say all of it for good.

Read and marked in `bell.py`. What another plan changed about the tasks of a person: `changed.py`.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date, datetime, timedelta
from typing import Any

from django.db.models import Count, F, Func, JSONField, Max, Q, QuerySet
from django.utils import timezone

from planning.models import User

from . import left_out
from .models import Notice, Task

KEPT_FOR = timedelta(days=90)
WORDS_MOST = 200  # of a comment: all of it stands at the task

# The kinds, and what stands in `detail` beside `by`, the number of whoever did it.
GIVEN = "given"  # to whoever gets it: `due`
HANDED = "handed"  # the same, from somebody who had it: `due`
TAKEN = "taken"  # to whoever had it: `to`, the number of whoever has it now
SAID = "said"  # to whoever has it and whoever gave it: `words`
DONE = "done"  # the same
RIGHTS = "rights"  # to whose they are: `role`, `given`
FOLLOWED = "followed"  # `did`, `cutoff`, `followed`: what this person follows, each as it stood and as it stands
SHOWN = "shown"  # to whom somebody shows the dashboard they made
PLAN = "plan"  # `did`, `cutoff`, `things`: all that changed for this person, each with how many tasks speak of it
# From Nexus itself, to whoever asked for it (ai/regular.py).
PAPER = "paper"  # a report that was asked for is there: `title`, `paper`, `files`, `rows`, `cutoff`
SHARED = "shared"  # a colleague showed an answer of Ask AI (ai/talks.py): `title`, `ask`
ALERT = "alert"  # what somebody waits to hear of: `title`, `new`, `all`, `names`, `table`, `cutoff`
# After a version is taken back there may be some that only the later one knew: they are not counted and not shown.
KINDS = (GIVEN, HANDED, TAKEN, SAID, DONE, RIGHTS, SHOWN, PLAN, FOLLOWED, SHARED, PAPER, ALERT)


def tell(to: Iterable[User], by: User, kind: str, at: datetime, task: Task | None = None, /, **detail: Any) -> None:
    """One for each of them, and none for whoever did it. The caller holds the transaction."""
    for pk in sorted({user.pk for user in to} - {by.pk}):
        write(pk, by, kind, at, task, **detail)


def write(to: int, by: User, kind: str, at: datetime, task: Task | None = None, /, **detail: Any) -> None:
    """Also to whoever did it, where they do not know what came of it: what a new plan says of what they follow."""
    Notice.objects.create(to_id=to, kind=kind, task=task, at=at, detail={"by": by.pk} | detail)


def from_nexus(to: User, kind: str, at: datetime, /, **detail: Any) -> None:
    """Nobody did it: the person asked for it before."""
    Notice.objects.create(to=to, kind=kind, at=at, detail={"by": to.pk} | detail)


def day(of: date | None) -> str | None:
    return of and of.isoformat()


def short(words: str, most: int = WORDS_MOST) -> str:
    text = " ".join(words.split())
    return text if len(text) <= most else f"{text[: most - 1].rstrip()}…"


def unread(user: User) -> dict[str, int | None]:
    """For the question of every minute. `newest`: by it a page knows that they are others, though as many. An index of
    the unread alone holds both, so what was read long ago costs nothing."""
    return theirs(user).filter(seen_at=None).aggregate(unread=Count("pk"), newest=Max("pk"))


def theirs(user: User) -> QuerySet[Notice]:
    """Those of a person, without the ones about a task that speaks of an excluded material, and without an alert
    of which nothing new is left."""
    json = {"output_field": JSONField()}
    named = Func(Func(F("detail__names"), function="jsonb_array_length", **json), function="to_jsonb", **json)
    alone = Q(kind=ALERT, detail__names__contained_by=left_out.code_list(), detail__new=named)
    return left_out.shown(Notice.objects.filter(to=user, kind__in=KINDS)).exclude(alone)


def clean_up() -> None:
    Notice.objects.filter(at__lt=timezone.now() - KEPT_FOR).delete()
