"""The bell (T124): the notices of whoever asks, the newest first, and which of them were read. How many are unread
comes with the question of every minute (`notices.unread`)."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from django.http import HttpRequest
from django.utils import timezone

from ai.unnamed import Unnamed
from planning.models import User
from planning.web import UNREADABLE, Stop, body, call, whole

from . import left_out
from .accounts import ROLE_WORDS, ROLES, photos
from .models import Notice
from .notices import theirs, unread
from .rights import RIGHT_WORDS

PAGE = 100
OWN = ("key", "tasks")  # of a thing, for what stands below alone
NAMED_MOST = 3  # things that a notice names; of the others it says how many


def _things(says: Mapping[str, Any], excluded: left_out.Unnamed) -> dict[str, Any]:
    """What it names, and of how many more it only says that they are there: without what is excluded by now. One that
    the version before wrote has the first ones alone, and how many tasks and things there were in all."""
    there = left_out.unnamed(says["things"], excluded)
    gone = [] if len(there) == len(says["things"]) else [x for x in says["things"] if x not in there]
    return {
        "things": [{k: v for k, v in x.items() if k not in OWN} for x in there[:NAMED_MOST]],
        "more": says.get("more", 0) + max(0, len(there) - NAMED_MOST),
    } | ({"tasks": max(0, says["tasks"] - sum(x.get("tasks", 1) for x in gone))} if "tasks" in says else {})


def _row(
    n: Notice,
    people: dict[int, User],
    pictures: dict[int, int | None],
    excluded: left_out.Unnamed,
    words: Unnamed,
) -> dict[str, Any]:
    says = {k: v for k, v in n.detail.items() if k != "by"}
    if "to" in says:
        says["to"] = people[says["to"]].shown
    if "role" in says:
        given = [RIGHT_WORDS[r] for r in says["given"] if r in RIGHT_WORDS]
        says = {"role": ROLE_WORDS[ROLES.index(says["role"])], "given": given}
    if "followed" in says:
        named = _things({"things": says["followed"]}, excluded)
        # A page that was opened before this version reads `things`, `tasks` and `more`, and knows no such change.
        says |= {"followed": named["things"], "others": named["more"], "things": [], "tasks": 0, "more": 0}
    elif "things" in says:
        says |= _things(says, excluded)
    if "title" in says:  # of a report or an alert that the person named, before that material was excluded
        says["title"] = words.of(says["title"])
    if "names" in says:  # an alert
        there = [x for x in says["names"] if x not in excluded.codes]
        gone = len(says["names"]) - len(there)
        says |= {"names": there, "new": says["new"] - gone, "all": says["all"] - gone}
    by = people[n.detail["by"]]
    return {
        "id": n.pk,
        "kind": n.kind,
        "at": n.at,
        "read": n.seen_at is not None,
        "by": {"id": by.pk, "fullName": by.shown, "photo": pictures.get(by.pk)},
        "task": n.task and {"id": n.task.pk, "title": n.task.title},
        "of": says,
    }


@call("GET", right="read")
def listed(request: HttpRequest) -> dict[str, Any]:
    """`next` is sent back as `before` for those that follow."""
    rows = theirs(request.user).select_related("task").order_by("-pk")
    if before := request.GET.get("before"):
        rows = rows.filter(pk__lt=whole(before, "before", 1, 2**63 - 1))
    some = [*rows[: PAGE + 1]]
    shown = some[:PAGE]
    people = User.objects.in_bulk({n.detail[k] for n in shown for k in ("by", "to") if k in n.detail})
    pictures, excluded, words = photos(user__in=people), left_out.now(), Unnamed()
    return {
        "rows": [_row(n, people, pictures, excluded, words) for n in shown],
        "next": shown[-1].pk if len(some) > PAGE else None,
        **unread(request.user),
    }


@call("POST", right="read")
def read(request: HttpRequest) -> dict[str, Any]:
    """`until`: the newest that the person has seen, so that one that came meanwhile stays unread. `one`: that one
    alone, which was opened. When it was first read stays."""
    data = body(request)
    given = [data[k] for k in ("until", "one") if k in data]
    if len(given) != 1 or type(given[0]) is not int:
        raise Stop(400, "bad_request", UNREADABLE)
    pk = whole(given[0], "until", 1, 2**63 - 1)
    which = {"pk__lte": pk} if "until" in data else {"pk": pk}
    theirs(request.user).filter(seen_at=None, **which).update(seen_at=timezone.now())
    return unread(request.user)
