"""What somebody follows (R072): the stars of one person, for orders and materials. For everybody else they are not
there. Who hears of a new plan by them stands in `changed.py`, and the page with all of them in `marks.py`."""

from __future__ import annotations

from collections.abc import Collection
from typing import Any

from django.db import transaction
from django.http import HttpRequest

from planning.kept import mine
from planning.models import User
from planning.web import UNREADABLE, Stop, active, body, call

from . import things
from .models import Follow

MOST = 300  # of one person: more than that is a list, and no attention
FULL = f"You follow {MOST} orders and materials, and that is the most. Take the star off some of them first."


def of(user: User, kind: str) -> list[str]:
    """The last one first."""
    keys = Follow.objects.filter(user=user, kind=kind).order_by("-at", "-pk").values_list("key", flat=True)
    return things.shown(kind, keys)


def follow(user: User, kind: str, keys: Collection[str], on: bool) -> None:
    """Said twice is as good as once. A star comes off also what no plan has any more."""
    if not on:
        Follow.objects.filter(user=user, kind=kind, key__in=keys).delete()
        return
    things.needs(active().active, kind, keys)
    with transaction.atomic():
        mine(user)
        there = {k: set(of(user, k)) for k in (things.ORDER, things.MATERIAL)}
        new = [key for key in keys if key not in there[kind]]
        if sum(map(len, there.values())) + len(new) > MOST:
            raise Stop(409, "too_many", FULL)
        Follow.objects.bulk_create(Follow(user=user, kind=kind, key=key) for key in new)


@call("POST", right="read")
def write(request: HttpRequest) -> dict[str, Any]:
    """`keys`: one, or all that are ticked in a list. Answers with every one of this kind."""
    data = body(request)
    kind, keys, on = things.kind_of(data.get("kind")), data.get("keys"), data.get("on")
    if type(on) is not bool or not isinstance(keys, list) or not 0 < len(keys) <= MOST:
        raise Stop(400, "bad_request", UNREADABLE if not isinstance(keys, list) or len(keys) <= MOST else FULL)
    wanted = dict.fromkeys(things.thing_of({"kind": kind, "key": key})[1] for key in keys)
    follow(request.user, kind, [*wanted], on)
    return {"follows": of(request.user, kind)}
