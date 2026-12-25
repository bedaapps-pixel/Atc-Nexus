"""What a person set for themselves: the widths and columns of each list, the size of the letters, the narrow menu, and
that they have seen the tour. It hangs on the account, so it is the same on every computer. It is theirs alone, holds no
figure and says nothing of a plan. The pages know what the names mean (frontend/src/own.ts); here only what could do
harm is refused: too many of them, too long, or not to be written."""

from __future__ import annotations

import json
import re
from typing import Any

from django.db import transaction
from django.http import HttpRequest
from django.utils import timezone

from planning.models import User
from planning.web import UNREADABLE, Stop, body, call, readable

from .models import Setting

NAMES_MOST = 120  # of one person: Nexus has some thirty lists
SAID_MOST = 20_000  # letters of one of them: a year by week has some fifty columns
_NAME = re.compile(r"[a-z][A-Za-z0-9._-]{0,79}")


def of(user: User) -> dict[str, Any]:
    return dict(Setting.objects.filter(user=user).values_list("name", "value"))


def keep(user: User, said: dict[str, Any]) -> None:
    """Each by itself, so that two windows only meet where they set the same thing: then the later one holds. `None`:
    it is as Nexus begins again."""
    with transaction.atomic():
        User.objects.select_for_update(no_key=True).get(pk=user.pk)  # one window after the other: they are counted
        Setting.objects.filter(user=user, name__in=[n for n, v in said.items() if v is None]).delete()
        there = Setting.objects.filter(user=user).exclude(name__in=said).count()
        now = [Setting(user=user, name=n, value=v, at=timezone.now()) for n, v in said.items() if v is not None]
        if there + len(now) > NAMES_MOST:
            raise Stop(400, "too_many", "Nexus keeps no more settings for one account.")
        Setting.objects.bulk_create(
            now, update_conflicts=True, unique_fields=["user", "name"], update_fields=["value", "at"]
        )


def _is_setting(name: str, value: Any) -> bool:
    if not _NAME.fullmatch(name):
        return False
    try:
        text = json.dumps(value, ensure_ascii=False, allow_nan=False)
    except ValueError:  # neither JSON nor the database has a sign for it
        return False
    return len(text) <= SAID_MOST and "\\u0000" not in text and readable(text)


@call("POST", right="read")
def write(request: HttpRequest) -> dict[str, Any]:
    said = body(request).get("own")
    if not isinstance(said, dict) or not 0 < len(said) <= NAMES_MOST:
        raise Stop(400, "bad_request", UNREADABLE)
    if not all(_is_setting(n, v) for n, v in said.items()):
        raise Stop(400, "bad_request", UNREADABLE)
    keep(request.user, said)
    return {"kept": len(said)}
