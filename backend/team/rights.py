"""Who may do what (R053): one table, and one question that every address of the server asks (`planning/web.py`).

What comes with a role stands here, what one person was given by name in `Grant`. Nothing of it is kept in a session:
it is looked up for each request, so a right that is taken away ends with the next press (R054).
"""

from __future__ import annotations

from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING

from django.core.exceptions import ImproperlyConfigured
from django.db import transaction

from .models import Grant

if TYPE_CHECKING:
    from planning.models import User

YES, GIVEN, NO = "yes", "given", "no"  # `GIVEN`: only who was given it by name
SUPER_ADMIN, ENGINEER, VIEWER = range(3)  # the columns of the table

# The table of docs/system.md, as the owner agreed to it on 25 December 2026 (R066).
RIGHTS = {
    # right:     Super Admin, Engineer, Viewer
    "read":      (YES, YES, YES),
    "tasks":     (YES, YES, YES),
    "export":    (YES, YES, GIVEN),
    "assistant": (YES, GIVEN, GIVEN),
    "reasons":   (YES, YES, NO),
    "publish":   (YES, GIVEN, NO),
    "leave_out": (YES, GIVEN, NO),
    "deduct":    (YES, GIVEN, NO),
    "tasks_all": (YES, GIVEN, NO),
    "restore":   (YES, NO, NO),
    "accounts":  (YES, NO, NO),
    "activity":  (YES, NO, NO),
    "rules":     (NO, NO, NO),  # nobody changes how Nexus counts, and there is no address for it (R049)
}  # fmt: skip

# As the pages and the activity call them.
RIGHT_WORDS = {
    "read": "Look at every page",
    "tasks": "Take part in tasks",
    "export": "Take Excel files",
    "assistant": "Ask the assistant",
    "reasons": "Write reasons and marks",
    "publish": "Upload and publish",
    "leave_out": "Leave materials out",
    "deduct": "Take off what is written twice",
    "tasks_all": "Manage every task",
    "restore": "Go back to an earlier plan",
    "accounts": "Accounts and settings",
    "activity": "See the activity",
    "rules": "Change how Nexus counts",
}

REFUSED = {
    "read": "Your account cannot look at this.",
    "tasks": "Your account cannot take part in tasks.",
    "export": "Your account cannot take Excel files.",
    "assistant": "The assistant is not open for your account.",
    "reasons": "Your account cannot write reasons.",
    "publish": "Your account cannot change the plan.",
    "leave_out": "Your account cannot change which materials are excluded.",
    "deduct": "Your account cannot decide what is written twice.",
    "tasks_all": "Your account cannot change the tasks of others.",
    "restore": "Your account cannot go back to another plan.",
    "accounts": "Your account cannot change accounts.",
    "activity": "Your account cannot see the activity.",
    "rules": "Nobody changes how Nexus counts.",
}


def known(right: str) -> str:
    if right not in RIGHTS:
        raise ImproperlyConfigured(f"There is no right “{right}”. The table is in team/rights.py.")
    return right


def role(user: User) -> int:
    return SUPER_ADMIN if user.is_superuser else ENGINEER if user.engineer else VIEWER


def may(user: User, right: str) -> bool:
    """Whether this person may do that, now. A right that the role can never have counts for nothing, also when a row
    says that it was given. A closed account keeps its rights for when it is opened again: it does not get past the
    sign-in, and a session of it is nobody's."""
    has = RIGHTS[known(right)][role(user)]
    return has == YES or (has == GIVEN and Grant.objects.filter(user=user, right=right).exists())


def who_may(users: Iterable[User], right: str) -> list[User]:
    """Those of them who may do that, asked for once."""
    roles, given = RIGHTS[known(right)], {*Grant.objects.filter(right=right).values_list("user", flat=True)}
    return [u for u in users if roles[role(u)] == YES or (roles[role(u)] == GIVEN and u.pk in given)]


def rights_of(user: User) -> list[str]:
    """All that this person may do, in the order of the table, for the page. The server asks `may` all the same."""
    given = {*Grant.objects.filter(user=user).values_list("right", flat=True)}
    has = {right: roles[role(user)] for right, roles in RIGHTS.items()}
    return [right for right, how in has.items() if how == YES or (how == GIVEN and right in given)]


@contextmanager
def one_super_admin_stays(refusal: Exception) -> Iterator[None]:
    """Whatever closes an account or lowers a role is written in here. When no open Super Admin is left at the end,
    nothing of it happened and `refusal` is raised (R055).

    The open ones are locked before anything is written, always in one order: of two who close each other in the same
    moment the second waits, and finds itself the last."""
    # A name that does not import `planning` at the top: `planning.web` asks this module what a person may do.
    from planning.models import User

    admins = User.objects.filter(is_superuser=True, is_active=True)
    with transaction.atomic():
        before = [*admins.select_for_update(no_key=True).order_by("pk").values_list("pk", flat=True)]
        yield
        if before and not admins.exists():
            raise refusal
