"""The reply of a supplier: it comes in as words or as a file, the assistant's container reads it (`reading.py`), and a
person keeps what is right. A kept promise stands beside its delivery. The plan does not count with it: it goes on with
the files until they have the new day themselves (the owner, 25 December 2026)."""

from __future__ import annotations

import uuid
from collections import defaultdict
from collections.abc import Mapping, Sequence
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from django.db import IntegrityError, transaction
from django.http import HttpRequest
from django.utils import timezone

from ai import money
from ai.models import Setting
from ai.unnamed import Unnamed
from ai.views import CLOSED, why_closed
from engine.hands import Change, Promised, come_on
from engine.model import Status
from planning.buying import quantity
from planning.hands import sheet
from planning.models import Batch, Order, User
from planning.store import number
from planning.web import UNREADABLE, Stop, active, body, call, note, readable, speaks_of, with_steps
from team import left_out
from team.accounts import key_of
from team.rights import may

from .letter import BYTES_MOST, KINDS, LETTERS_MOST, Unreadable, words_of
from .models import Promise, Reply
from .promised import Open, Standing, open_of, other_part, standing, to_come
from .said import PIECES_MOST, newest, pieces

ROWS_MOST = 500
UNREAD = {
    "broken": "This file could not be read. Copy its words and paste them.",
    "empty": "There are no words in this file.",
    "locked": "This PDF is locked with a password. Copy its words and paste them.",
    "picture": "This PDF holds pictures of its pages and no words. Copy the words and paste them.",
}
KIND = "Nexus reads an e-mail (.eml), a workbook, a PDF and a text file. From Outlook, copy the words and paste them."
OTHER_REPLY = "Somebody else kept the promises of this reply meanwhile."
CHANGED = "The plan has another delivery by now, so this line cannot be kept. Look at the reply once more."
SHOWN_REPLIES = 5


@call("POST", right="assistant", most=BYTES_MOST + 128 * 1024, too_much="A reply has 5 MB at most.")
def send(request: HttpRequest) -> dict[str, Any]:
    """As a form: the words, or one file."""
    given, user = request.POST, request.user
    key, supplier, file = key_of(given), given.get("supplier", ""), request.FILES.get("file")
    if not readable(supplier) or not supplier:
        raise Stop(400, "bad_request", UNREADABLE)
    if there := Reply.objects.filter(key=key, user=user).first():
        return _told(there)  # the second press of the same reply
    if why := why_closed(user):
        raise Stop(409, why, CLOSED[why])
    if not open_of(active().active, supplier):
        raise Stop(404, "gone", "The plan in use has no open delivery of this supplier.")
    words, left_out, source = given.get("text", ""), [], ""
    if file:
        source = file.name[:200]
        kind = source.rpartition(".")[2].lower()
        if kind not in KINDS:
            raise Stop(400, "kind", KIND)
        try:
            words, left_out = words_of(kind, file.read())
        except Unreadable as e:
            raise Stop(400, "file", UNREAD[e.why]) from None
        words = "".join(c for c in words if readable(c))
    if not readable(words) or not words.strip():
        raise Stop(400, "words", "Paste what the supplier wrote, or choose a file.")
    words, older = newest(words)
    said = pieces(words)
    if len(words) > LETTERS_MOST:
        raise Stop(400, "words", f"A reply has {LETTERS_MOST:,} letters at most. Keep only what is about deliveries.")
    if len(said) > PIECES_MOST:
        raise Stop(400, "words", f"A reply has {PIECES_MOST} lines at most. Keep only what is about deliveries.")
    try:
        with transaction.atomic():
            User.objects.select_for_update(no_key=True).get(pk=user.pk)
            if Reply.objects.filter(user=user, state__in=("waiting", "working")).exists():
                raise Stop(409, "busy", "Your last reply is still being read.")
            reply = Reply.objects.create(
                key=key, user=user, supplier=supplier, source=source, left_out=[x[:200] for x in left_out[:20]],
                pieces=said, older=older,
            )  # fmt: skip
            money.add(user, asks=1)
    except IntegrityError:  # the key of somebody else, or the same press twice at once
        reply = Reply.objects.filter(key=key, user=user).first()
        if reply is None:
            raise Stop(400, "bad_request", UNREADABLE) from None
    return _told(reply)


@call("GET", right="assistant")
def one(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    return _told(_there(key))


def _stands(some: Sequence[Reply]) -> list[Reply]:
    """Nobody comes for one that waits while the assistant's container is away, and the page says that at once."""
    waits = [r for r in some if r.state == Reply.State.WAITING]
    if waits and not Setting.now().there:
        for r in waits:
            r.state, r.why = Reply.State.FAILED, "off"
    return [*some]


def _there(key: uuid.UUID, *, lock: bool = False) -> Reply:
    there = Reply.objects.select_related("user", "kept_by")
    if reply := (there.select_for_update(of=("self",)) if lock else there).filter(key=key).first():
        return reply
    raise Stop(404, "gone", "This reply is not there any more. What was kept of it stands beside the deliveries.")


def _told(r: Reply) -> dict[str, Any]:
    """`found`: each with its place among all that was read. A line of a material that is excluded by now is left out
    (R042), and the others keep their place. The words do not name it either."""
    _stands([r])
    out, unnamed = left_out.now(), Unnamed()
    found = [x | {"n": n} for n, x in enumerate(r.found) if not out.delivers(x["code"], x["uom"])]

    def of_file(name: str) -> str:
        """“RM-01.pdf” is the code with the kind of the file, and not a longer code."""
        stem, dot, kind = name.rpartition(".")
        return f"{unnamed.of(stem)}{dot}{kind}" if dot else unnamed.of(name)

    return {
        "key": r.key, "supplier": r.supplier, "by": r.user.shown, "at": r.at,
        "source": of_file(r.source), "leftOut": [of_file(x) for x in r.left_out], "older": r.older,
        "pieces": unnamed.of(r.pieces),
        "state": r.state, "why": r.why, "found": found,
        "kept": {"by": r.kept_by.shown, "at": r.kept_at} if r.kept_at else None,
    }  # fmt: skip


# ------------------------------------------------------------------ what a person ticked


def _rows(data: Mapping[str, Any], reply: Reply, there: Mapping[str, Open], cutoff: date) -> list[tuple[Any, ...]]:
    """Each as the person has it now: the line that was read, its delivery, the quantity and the day."""
    rows = data.get("rows")
    if not isinstance(rows, list) or len(rows) > ROWS_MOST or not all(isinstance(x, dict) for x in rows):
        raise Stop(400, "bad_request", UNREADABLE)
    out, seen, total = [], set(), {}
    for x in rows:
        n = x.get("n")
        if type(n) is not int or not 0 <= n < len(reply.found) or n in seen:
            raise Stop(400, "bad_request", UNREADABLE)
        seen.add(n)
        read = reply.found[n]
        of = there.get(read["delivery"])
        if of is None:
            raise Stop(409, "stale", CHANGED)
        try:
            day = date.fromisoformat(x.get("day"))
            qty = Decimal(str(x.get("qty")))
        except (TypeError, ValueError, InvalidOperation):
            raise Stop(400, "row", f"{read['code']}: choose a day and a quantity, or take off the tick.") from None
        if day < cutoff:
            raise Stop(400, "row", f"{read['code']}: this day has passed. If it has come, the next files say so.")
        if day.year > cutoff.year + 5:
            raise Stop(400, "row", f"{read['code']}: this day is too far away.")
        if not qty.is_finite() or qty <= 0:
            raise Stop(400, "row", f"{read['code']}: type a quantity above 0.")
        total[of.key] = total.get(of.key, Decimal(0)) + qty
        # The page knows the open quantity as it is written there, a last digit more or less.
        if number(total[of.key]) > number(of.qty):
            raise Stop(
                400, "row", f"{read['code']}: together this is more than the {quantity(of.qty)} {of.uom} that are open."
            )
        out.append((read, of, min(qty, of.qty), day))
    return out


@call("POST", right="assistant", reads=True)
def effect(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    """Which orders would get a day to start if the supplier kept these days."""
    data, reply = body(request), _there(key)
    site = with_steps(data.get("revision"))
    there, cutoff = open_of(site.active, reply.supplier), site.active.cutoff
    rows = _still(site.active, reply, there, cutoff) if reply.kept_at else _rows(data, reply, there, cutoff)
    promised = [Promised((of.code, of.uom), of.receipts, qty, day) for _, of, qty, day in rows]
    changes = come_on(sheet(site.active), promised) if promised else []
    return {"revision": site.revision, "rows": len(rows)} | _effect(site.active, changes)


def _still(batch: Batch, reply: Reply, there: Mapping[str, Open], cutoff: date) -> list[tuple[Any, ...]]:
    """What was kept of it, as far as it still holds and the plan of today still waits for that."""
    of_it: dict[str, list[Promise]] = defaultdict(list)
    holds = {x.promise.delivery for x in standing(batch, reply.supplier) if x.promise.set == reply.key}
    for p in Promise.objects.filter(set=reply.key, back_at=None).order_by("pk"):
        if p.delivery in holds:
            of_it[p.delivery].append(p)
    out = []
    for key, some in of_it.items():
        # With those that the files have already: else their line would be moved to the day of another one.
        parts = to_come(some, there[key], cutoff)
        of = _behind(there[key], sum(qty for p, qty in parts if p.day < cutoff))
        out += [(None, of, qty, p.day) for p, qty in parts if p.day >= cutoff]
    return out


def _behind(of: Open, qty: Decimal) -> Open:
    """Without its first lines of so much: their promise was not kept, so no later one speaks of them."""
    rows = []
    for n, (_, _, there) in zip(of.receipts, of.lines, strict=True):
        if there > qty:
            rows.append(n)
        qty -= min(qty, there)
    return of._replace(receipts=tuple(rows))


def _effect(batch: Batch, changes: Sequence[Change]) -> dict[str, Any]:
    """`gets`: no day before, and one now. `earlier` and `later`: another day than before. The others still wait."""
    today = timezone.localdate()
    gets = [c for c in changes if c.before.ready is None and c.after.ready]
    moved = [c for c in changes if c.before.ready and c.after.ready and c.before.ready != c.after.ready]
    lost = [c for c in changes if c.before.ready and not c.after.ready]
    there = Order.objects.filter(batch=batch, n__in=[c.order.row for c in gets])
    names = {n: {"sec": sec, "product": product} for n, sec, product in there.values_list("n", "sec", "product")}
    still = [c for c in changes if c.before.ready is None and not c.after.ready]
    return {
        "gets": [
            {
                "n": c.order.row, "ref": c.order.ref, **names[c.order.row], "start": c.order.start,
                "ready": max(c.after.ready, today) if c.after.status is Status.READY else c.after.ready,
                "onTime": c.after.ready <= c.order.start,
                "waited": sorted({w.need.component.code for w in c.before.waits if w.need}),
            }
            for c in gets
        ],
        "still": len(still),
        "earlier": sum(c.after.ready < c.before.ready for c in moved),
        "later": sum(c.after.ready > c.before.ready for c in moved) + len(lost),
    }  # fmt: skip


@call("POST", right="reasons", act="promise_kept")
@transaction.atomic
def keep(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    data, reply = body(request), _there(key, lock=True)
    speaks_of(request, reply.supplier)
    if reply.kept_at:
        raise Stop(409, "changed", OTHER_REPLY)
    batch = active(data.get("revision")).active
    rows = _rows(data, reply, open_of(batch, reply.supplier), batch.cutoff)
    if not rows:
        raise Stop(400, "row", "Tick one line at least.")
    at, days = timezone.now(), defaultdict(Decimal)
    for _, of, qty, day in rows:
        days[of.key, day] += qty
    Promise.objects.bulk_create(
        Promise(
            set=reply.key, supplier=reply.supplier, po=of.po, ref=of.ref, code=of.code, uom=of.uom, name=of.name,
            qty=qty, day=day, words=" ".join(reply.pieces[n - 1] for n in read["sentences"]), by=request.user, at=at,
            open=of.qty, had=other_part(of, day, days[of.key, day]),
        )
        for read, of, qty, day in rows
    )  # fmt: skip
    for read, _, qty, day in rows:
        read["kept"] = {"qty": number(qty), "day": day.isoformat()}  # as the person had it, beside what was read
    reply.kept_by, reply.kept_at = request.user, at
    reply.save(update_fields=["kept_by", "kept_at", "found"])
    note(request.user.username, "promise_kept", reply.supplier, rows=len(rows))
    return _told(reply)


# ------------------------------------------------------------------ beside the deliveries


@call("GET", right="read")
def promises(request: HttpRequest) -> dict[str, Any]:
    """What a supplier promised for what is still open, and their last replies for whoever may read them."""
    key, batch, unnamed = request.GET.get("supplier", ""), active().active, Unnamed()
    last = Reply.objects.filter(supplier=key).select_related("user", "kept_by").defer("pieces", "found").order_by("-pk")
    return {
        "promises": [_promise(x, unnamed) for x in standing(batch, key)],
        "replies": [
            {"key": r.key, "by": r.user.shown, "at": r.at, "state": r.state, "kept": bool(r.kept_at)}
            for r in (_stands(last[:SHOWN_REPLIES]) if may(request.user, "assistant") else ())
        ],
    }


def _promise(x: Standing, unnamed: Unnamed) -> dict[str, Any]:
    p = x.promise
    return {
        "id": p.pk, "delivery": p.delivery, "uom": p.uom, "qty": number(x.qty), "day": p.day,
        "words": unnamed.of(p.words), "by": p.by.shown, "at": p.at,
        "passed": p.day < timezone.localdate(), "again": x.again,
    }  # fmt: skip


@call("POST", right="reasons", act="promise_back")
@transaction.atomic
def take_back(request: HttpRequest) -> dict[str, Any]:
    """It was kept by mistake, or it holds no longer. It stays written down who said what."""
    n = body(request).get("id")
    if type(n) is not int or not 0 < n < 2**63:
        raise Stop(400, "bad_request", UNREADABLE)
    p = Promise.objects.select_for_update().filter(pk=n).first()
    if p is None or p.back_at:
        raise Stop(404, "gone", "This promise is not there any more.")
    speaks_of(request, p.supplier)
    p.back_by, p.back_at = request.user, timezone.now()
    p.save(update_fields=["back_by", "back_at"])
    note(request.user.username, "promise_back", p.supplier)
    return {}
