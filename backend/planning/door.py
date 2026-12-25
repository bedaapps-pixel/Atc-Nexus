"""The door: whose turn it is to have a password looked at, and which browsers are known here.

Looking at a password keeps a processor busy for about half a second, on purpose. So it is done one after the other,
and a browser in which this person has signed in before has a turn of its own: whatever strangers send, it comes in.
"""

from __future__ import annotations

import secrets
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import timedelta
from threading import BoundedSemaphore

from django.conf import settings
from django.db import OperationalError, connection, transaction
from django.http import HttpRequest, HttpResponse

from .models import User
from .web import Stop

COOKIE = "nexus_browser"
KNOWN_FOR = timedelta(days=180)
WAIT_AT_MOST = 8  # seconds, and then the person is told
# How many may wait in each of the two processes, of 45 threads: the rest answers everybody else.
_room = {True: BoundedSemaphore(8), False: BoundedSemaphore(8)}
_turn = {True: 7_043_001, False: 7_043_002}  # any two numbers that nothing else in this database locks


def _only_for(user: User) -> str:
    """The mark of a browser holds for one person, and for as long as the password stays the same."""
    return f"nexus.browser.{user.pk}.{user.get_session_auth_hash()}"


def known(request: HttpRequest, user: User | None) -> str:
    """What the tries of this browser are counted under, if this person has signed in with it. Else nothing."""
    mark = user and request.get_signed_cookie(COOKIE, None, salt=_only_for(user), max_age=KNOWN_FOR)
    return f"browser {mark}" if mark else ""


def remember(response: HttpResponse, user: User) -> None:
    """Only after the right password. The mark signs nobody in, and says nothing about the person."""
    response.set_signed_cookie(
        COOKIE,
        secrets.token_hex(12),
        salt=_only_for(user),
        max_age=KNOWN_FOR,
        path="/api/",
        secure=settings.SESSION_COOKIE_SECURE,
        httponly=True,
        samesite="Strict",
    )


@contextmanager
def turn(*, own: bool) -> Iterator[None]:
    """One password at a time in all of Nexus, and one more for those who are known (`own`).

    What is written meanwhile is kept when this ends without a `Stop`: say that a password is wrong after it."""
    busy = Stop(503, "busy", "Many are signing in at this moment. Try again in a few seconds.")
    if not _room[own].acquire(blocking=False):
        raise busy
    try:
        with transaction.atomic():
            try:
                with connection.cursor() as c:
                    c.execute(f"set local lock_timeout = '{WAIT_AT_MOST}s'")
                    c.execute("select pg_advisory_xact_lock(%s)", [_turn[own]])
            except OperationalError:
                raise busy from None
            yield
    finally:
        _room[own].release()
