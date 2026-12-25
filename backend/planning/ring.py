"""The action ring of a person: which actions stand in it, in which place, and the macros they made. It is theirs alone,
like a kept view, and it does nothing by itself: a macro is a list of addresses of Nexus, at one of which it can also
take the list as Excel, and each page asks for its own rights when it is opened. Which actions there are is known by the
page (frontend/src/ring): one it does not know, such as that of a later version, is left out there."""

from __future__ import annotations

import re
from typing import Any

from django.db import transaction
from django.http import HttpRequest
from django.utils import timezone

from .kept import mine
from .models import Ring, User
from .web import CHOSEN_MOST, Stop, body, call, one_address, readable, whole

PLACES = 7  # those that can be chosen: the eighth always holds the macros
MACROS_MOST = 3  # of one's own: with the ready ones they fill one ring
STEPS_MOST = 6
LABEL_MOST = 24  # letters: it stands on a piece of the ring
SAID_MOST = 120  # what a step is called
HREF_MOST = CHOSEN_MOST  # as long as a page with several choices in its filters can be
TAKES = "excel"  # what a step can do besides opening its page: the button of that page is pressed
_ID = re.compile(r"[a-z][a-z0-9-]{0,39}")
# A page of Nexus and what was chosen there: never another site, and nothing that a browser would run.
_HREF = re.compile(r"/[a-z][a-z0-9/-]*(\?[^\s#\\]*)?")


def of(user: User) -> dict[str, Any]:
    """`places` empty: as Nexus begins. `version` 0: nothing was kept yet."""
    row = Ring.objects.filter(user=user).values("places", "macros", "version").first()
    return row or {"places": [], "macros": [], "version": 0}


def keep(user: User, places: list[str], macros: list[dict[str, Any]], version: int) -> None:
    """The whole ring at once. `version`: the one the page had read, so no window writes over another."""
    with transaction.atomic():
        mine(user)
        now = of(user)
        if now["version"] != version:
            words = "Your ring was changed in another window, so nothing was saved. You see it as it is now."
            stop = Stop(409, "changed", words)
            stop.body["ring"] = now
            raise stop
        said = {"places": places, "macros": macros, "version": version + 1, "at": timezone.now()}
        Ring.objects.update_or_create(user=user, defaults=said)


# ------------------------------------------------------------------ what is sent


def _is_id(x: Any) -> bool:
    return isinstance(x, str) and bool(_ID.fullmatch(x))


def _is_said(x: Any, most: int) -> bool:
    return isinstance(x, str) and bool(x.strip()) and len(x) <= most and readable(x)


def _is_step(x: Any) -> bool:
    return (
        isinstance(x, dict)
        and {"label", "href"} <= x.keys() <= {"label", "href", "do"}
        and x.get("do", TAKES) == TAKES
        and _is_said(x["label"], SAID_MOST)
        and _is_said(x["href"], HREF_MOST)
        and bool(_HREF.fullmatch(x["href"]))
    )


def _is_macro(x: Any) -> bool:
    return (
        isinstance(x, dict)
        and x.keys() == {"id", "label", "steps"}
        and _is_id(x["id"])
        and _is_said(x["label"], LABEL_MOST)
        and isinstance(x["steps"], list)
        and 0 < len(x["steps"]) <= STEPS_MOST
        and all(map(_is_step, x["steps"]))
    )


def _are_places(x: Any) -> bool:
    return isinstance(x, list) and len(x) in (0, PLACES) and all(map(_is_id, x)) and len(set(x)) == len(x)


def _are_macros(x: Any) -> bool:
    if not isinstance(x, list) or not all(map(_is_macro, x)):
        return False
    return len({m["id"] for m in x}) == len(x)


# ------------------------------------------------------------------ the address


# It is personal: whoever may look has a ring of their own, and nobody sees that of others.
@call("GET", right="read")
def _read(request: HttpRequest) -> dict[str, Any]:
    return of(request.user)


@call("POST", right="read")
def _keep(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    places, macros, version = data.get("places"), data.get("macros"), data.get("version")
    if not _are_places(places) or not _are_macros(macros) or type(version) is not int:
        raise Stop(400, "bad_request", "This ring could not be read, so it was not saved.")
    if len(macros) > MACROS_MOST:
        raise Stop(400, "too_many", f"A ring keeps {MACROS_MOST} macros of your own at most. Delete one first.")
    keep(request.user, places, macros, whole(version, "version", 0, 2**31 - 2))
    return of(request.user)


either = one_address(_read, _keep)
