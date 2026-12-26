"""The notes of the team on an order or a material (R073): everybody reads them, and whoever may write reasons writes
them. A note stays from plan to plan and is never changed: it is taken back and written anew."""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

from django.db import transaction
from django.http import HttpRequest
from django.utils import timezone

from planning.kept import mine
from planning.models import User
from planning.web import UNREADABLE, Stop, active, body, call, note, one_address, speaks_of

from . import things
from .accounts import key_of, photos
from .models import Remark
from .rights import SUPER_ADMIN, role
from .tasks import person_of, text_of

WORDS_MOST = 1000
THING_MOST = 200  # that stand at one order or material: all of them are read at once
HOUR_MOST = 200  # of one person: a stolen session cannot fill what everybody reads
GONE = "This note is not there any more."
NOT_YOURS = "Only whoever wrote a note can take it back, or a Super Admin."


def may_take_back(user: User, one: Remark) -> bool:
    return one.by_id == user.pk or role(user) == SUPER_ADMIN


def of(user: User, kind: str, key: str) -> dict[str, Any]:
    """The oldest first, as people talk. `last`: what the row beside them says. `there`: whether the plan in use has
    it, so that one more can be written."""
    rows = Remark.objects.filter(kind=kind, key__in=things.shown(kind, [key]), taken_at=None)
    rows = [*rows.select_related("by").order_by("pk")]
    pictures = photos(user__in={x.by_id for x in rows})
    return {
        "notes": [
            {
                "id": x.pk,
                "by": person_of(x.by, pictures),
                "at": x.at,
                "words": x.words,
                "mayTakeBack": may_take_back(user, x),
            }
            for x in rows
        ],
        "last": things.told(rows[-1], len(rows)) if rows else None,
        "there": bool(things.there(active().active, kind, [key])),
    }


def write(by: User, kind: str, key: str, words: str, press: uuid.UUID) -> None:
    things.needs(active().active, kind, [key])
    with transaction.atomic():
        mine(by)
        since = timezone.now() - timedelta(hours=1)
        if Remark.objects.filter(by=by, at__gt=since).exclude(press=press).count() >= HOUR_MOST:
            raise Stop(429, "too_many", f"{HOUR_MOST} notes in an hour are the most. Try again later.")
        if Remark.objects.filter(kind=kind, key=key, taken_at=None).exclude(press=press).count() >= THING_MOST:
            raise Stop(409, "too_many", f"{THING_MOST} notes stand here, and that is the most. Take some back first.")
        one, new = Remark.objects.get_or_create(
            press=press, defaults={"kind": kind, "key": key, "words": words, "by": by}
        )
        if (one.kind, one.key, one.by_id) != (kind, key, by.pk):
            raise Stop(400, "bad_request", UNREADABLE)
        if new:
            note(by.username, "note_written", key, ref=one.pk)


def take_back(by: User, pk: int) -> Remark:
    """Pressed twice, or by two at once: it is taken back once."""
    with transaction.atomic():
        one = Remark.objects.select_for_update().filter(pk=pk).first()
        if one is None or not things.shown(one.kind, [one.key]):
            raise Stop(404, "gone", GONE)
        if not may_take_back(by, one):
            raise Stop(403, "not_allowed", NOT_YOURS)
        if one.taken_at is None:
            one.taken_at, one.taken_by = timezone.now(), by
            one.save(update_fields=["taken_at", "taken_by"])
            note(by.username, "note_taken_back", one.key, ref=pk)
    return one


# ------------------------------------------------------------------ the addresses


@call("GET", right="read")
def _read(request: HttpRequest) -> dict[str, Any]:
    return of(request.user, *things.thing_of(request.GET))


@call("POST", right="reasons", act="note_written")
def _write(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    kind, key = things.thing_of(data.get("about"))
    speaks_of(request, key)
    write(request.user, kind, key, text_of(data, "words", WORDS_MOST, needed="Write something first."), key_of(data))
    return of(request.user, kind, key)


either = one_address(_read, _write)


@call("POST", right="reasons", act="note_taken_back")
def back(request: HttpRequest, pk: int) -> dict[str, Any]:
    one = take_back(request.user, pk)
    return of(request.user, one.kind, one.key)
