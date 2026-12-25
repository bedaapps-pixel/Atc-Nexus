"""Why an order did not start, and that the message to a supplier was copied (R032). One note for each order and each
supplier; it belongs to no plan (D015). Whoever may publish writes it, against the version they read; everyone sees it.
"""

from __future__ import annotations

from collections.abc import Collection, Iterable, Mapping
from typing import Any

from django.db import IntegrityError, transaction
from django.db.models import F
from django.utils import timezone

from engine.steps import supplier_key

from .models import Batch, Event, Note, Order, Receipt, User
from .web import UNREADABLE, Stop, active, body, call, line, readable, speaks_of

# Why it did not start. The words stand on the page.
CHOICES = (
    "waits",  # for a part or a machine
    "started",  # and Odoo is not up to date
    "postponed",
    "not_needed",
    "other",  # in the person's own words
    "back",  # the reason was taken back: who did it and when stays
)
ORDERS_MOST = 500  # in one go
WORDS_MOST = 300
NAMED = 5  # orders in a sentence; the answer holds them all
NOTHING = {"choice": "", "words": "", "by": "", "at": None, "version": 0}
WRITTEN = {Note.Kind.REASON: "wrote_reason", Note.Kind.MESSAGE: "copied_message"}  # as `Event` calls it


def shown(note: Note | None) -> dict[str, Any]:
    """What a page is told of a note, and what `Event` keeps of the one before."""
    if note is None:
        return dict(NOTHING)
    return {
        "choice": note.choice,
        "words": note.words,
        "by": note.by.shown,
        "at": note.at,
        "version": note.version,
    }


def standing(kind: str, about: Iterable[str] | Any) -> dict[str, Note]:
    """The notes that are there, by what they are about: numbers of orders, or keys of suppliers. A query will do."""
    return {n.about: n for n in Note.objects.filter(kind=kind, about__in=about).select_related("by")}


# ------------------------------------------------------------------ writing


def write(user: User, kind: str, read: Mapping[str, int], choice: str = "", words: str = "") -> dict[str, Any]:
    """One and the same note for all of them, or for none. `read`: the version of each that the person had before
    them; 0: there was none."""
    try:
        with transaction.atomic():
            return _write(user, kind, read, choice, words)
    except IntegrityError:
        # Somebody else wrote the first note of one of them at this very moment. It is there now, and is told.
        with transaction.atomic():
            return _write(user, kind, read, choice, words)


def _write(user: User, kind: str, read: Mapping[str, int], choice: str, words: str) -> dict[str, Any]:
    rows = Note.objects.filter(kind=kind, about__in=read)
    # Always in one order, so that two who write to the same orders wait for each other and never crosswise. Read
    # after that and not with it: a row that somebody else has just written would be missing (its `by` is another one).
    list(rows.select_for_update().order_by("about").values_list("pk"))
    there = standing(kind, read)
    before = {about: shown(there.get(about)) for about in sorted(read)}
    if changed := [about for about, version in read.items() if before[about]["version"] != version]:
        raise _changed(kind, changed, before)
    now = timezone.now()
    rows.update(choice=choice, words=words, by=user, at=now, version=F("version") + 1)
    Note.objects.bulk_create(
        Note(kind=kind, about=about, choice=choice, words=words, by=user, at=now)
        for about in before
        if about not in there
    )
    after = {
        about: {"choice": choice, "words": words, "by": user.shown, "at": now, "version": was["version"] + 1}
        for about, was in before.items()
    }
    Event.objects.bulk_create(
        line(user.username, WRITTEN[kind], about, before=_kept(before[about]), after=_kept(after[about]))
        for about in after
    )
    return {"notes": [{"about": about} | after[about] for about in read]}


def _kept(note: dict[str, Any]) -> dict[str, Any]:
    return note | {"at": note["at"] and note["at"].isoformat()}


def _changed(kind: str, changed: list[str], now: Mapping[str, dict[str, Any]]) -> Stop:
    if kind == Note.Kind.MESSAGE:
        words = "Somebody copied this message after this page read it, so no new mark was made."
    elif len(changed) == 1:
        words = f"The reason of {changed[0]} changed after this page read it, so nothing was written."
    else:
        words = f"The reasons of {_named(changed)} changed after this page read them, so nothing was written."
    stop = Stop(409, "changed", f"{words} Look at what stands there now.")
    stop.body["notes"] = [{"about": about} | now[about] for about in changed]
    return stop


def _named(orders: Collection[str]) -> str:
    first, more = list(orders)[:NAMED], len(orders) - NAMED
    return ", ".join(first) + (f" and {more} more" if more > 0 else "")


# ------------------------------------------------------------------ the addresses


@call("POST", right="reasons", act="wrote_reason")
def reasons(request):
    data = body(request)
    read = _orders(data.get("orders"))
    speaks_of(request, ", ".join(read))
    choice, words = data.get("choice"), data.get("words", "")
    if choice not in CHOICES:
        raise Stop(400, "choice", "Choose one of the reasons.")
    if not isinstance(words, str) or len(words := words.strip()) > WORDS_MOST:
        raise Stop(400, "words", f"The words of a reason have {WORDS_MOST} letters at most.")
    if choice == "other" and not words:
        raise Stop(400, "words", "Write the reason in your own words.")
    batch = active().active
    known = set(Order.objects.filter(batch=batch, ref__in=read).values_list("ref", flat=True))
    if gone := [ref for ref in read if ref not in known]:
        are = "is" if len(gone) == 1 else "are"
        raise Stop(404, "gone", f"{_named(gone)} {are} not in the plan in use, so nothing was written.")
    return write(request.user, Note.Kind.REASON, read, choice, words)


def _orders(given: Any) -> dict[str, int]:
    """The version of each, by its number."""
    if isinstance(given, list) and len(given) > ORDERS_MOST:
        raise Stop(400, "orders", f"{len(given):,} orders are too many: {ORDERS_MOST} at once at most.")
    if not isinstance(given, list) or not all(
        isinstance(x, dict) and isinstance(x.get("ref"), str) and readable(x["ref"]) and _version(x.get("version"))
        for x in given
    ):
        raise Stop(400, "bad_request", UNREADABLE)
    read = {x["ref"]: x["version"] for x in given}
    if not read or len(read) != len(given):
        raise Stop(400, "orders", "Choose the orders, each of them once.")
    return read


def _version(given: Any) -> bool:
    return type(given) is int and given >= 0


@call("POST", right="reasons", act="copied_message")
def messages(request):
    """Copying needs no right and asks nobody. Only the mark comes here. `supplier` is the key of who answers."""
    data = body(request)
    key, version = data.get("supplier"), data.get("version")
    if not isinstance(key, str) or not _version(version):
        raise Stop(400, "bad_request", UNREADABLE)
    speaks_of(request, key)
    if not _has_delivery(active().active, key):
        raise Stop(404, "gone", "The plan in use has no delivery of this supplier, so no mark was made.")
    return write(request.user, Note.Kind.MESSAGE, {key: version})


def _has_delivery(batch: Batch, key: str) -> bool:
    counted = Receipt.objects.filter(batch=batch, counted=True).only("supplier", "po", "ref")
    return any(supplier_key(r) == key for r in counted)
