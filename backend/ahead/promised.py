"""What a supplier still owes in the plan, and what they promised for it as a person confirmed it. Read by the reply of
a supplier, by the rescue plan of an order and by the first step under an answer."""

from __future__ import annotations

import uuid
from collections import defaultdict
from collections.abc import Iterable, Sequence
from datetime import date
from decimal import Decimal
from typing import NamedTuple

from engine.steps import supplier_key
from planning.models import Batch, Receipt

from .models import Promise, delivery_of


class Open(NamedTuple):
    """One purchase order of one material that is still to come: all its lines together."""

    po: str
    ref: str  # the transfer, where there is no purchase order
    code: str
    uom: str
    name: str
    qty: Decimal
    due: date  # the first of them
    receipts: tuple[int, ...]
    lines: tuple[tuple[str, date, Decimal], ...]  # of each of them the transfer, its day and its quantity

    @property
    def key(self) -> str:
        return delivery_of(self.po, self.ref, self.code, self.uom)


def open_of(batch: Batch, key: str) -> dict[str, Open]:
    """What this supplier still owes in the plan, by its name in the answers, the earliest first."""
    there = Receipt.objects.filter(batch=batch, counted=True, qty__gt=0).order_by("scheduled", "n")
    of, _, name = key.partition(":")
    if of == "supplier":
        there = there.filter(supplier=name)
    out: dict[str, Open] = {}
    for r in there:
        if supplier_key(r) != key:
            continue
        x = Open(
            r.po, "" if r.po else r.ref, r.code, r.uom, r.name, r.qty, r.scheduled, (r.n,),
            ((r.ref, r.scheduled, r.qty),),
        )  # fmt: skip
        had = out.get(x.key)
        if had:
            x = had._replace(qty=had.qty + x.qty, receipts=(*had.receipts, r.n), lines=had.lines + x.lines)
        out[x.key] = x
    return out


class Standing(NamedTuple):
    promise: Promise
    qty: Decimal  # of it that is still to come
    again: list[date]  # the days that stand again when it is taken back: of the reply before


def standing(batch: Batch, supplier: str) -> list[Standing]:
    """Of each delivery what was promised last, while the files do not have that day themselves."""
    there = open_of(batch, supplier)
    rows = Promise.objects.filter(supplier=supplier, back_at=None).select_related("by").order_by("-pk")
    kept: dict[str, dict[uuid.UUID, list[Promise]]] = {}  # by delivery and by reply, the last one first
    for p in rows:
        if p.delivery in there:
            kept.setdefault(p.delivery, {}).setdefault(p.set, []).append(p)
    out = []
    for key, replies in kept.items():
        last, *more = (_news(x, there[key], batch.cutoff) for x in replies.values())
        again = sorted({p.day for p, _ in more[0]}) if more and len(next(iter(replies.values()))) == 1 else []
        out += [Standing(p, qty, again) for p, qty in last]
    return sorted(out, key=lambda x: (x.promise.day, x.promise.pk))


def to_come(some: Sequence[Promise], of: Open, today: date) -> list[tuple[Promise, Decimal]]:
    """What of one reply is still to come, the earliest first. Nobody says which part has come since: it is taken from a
    promise whose day is here; then from one of just that quantity, unless a line of it still stands in the files;
    then from what nobody promised; and only then from the others. So never more is promised than is open."""
    turn = sorted(some, key=lambda p: (p.day, p.pk))
    left = {p.pk: p.qty for p in turn}
    come = max(turn[0].open - of.qty, Decimal(0))
    free = max(turn[0].open - sum(left.values()), Decimal(0))
    lines = {q for _, _, q in of.lines}

    def take(those: Iterable[Promise]) -> None:
        nonlocal come
        for p in those:
            part = min(come, left[p.pk])
            left[p.pk] -= part
            come -= part

    take(p for p in turn if p.day <= today)
    take([p for p in turn if left[p.pk] == come and p.qty not in lines][:1])
    come -= min(come, free)
    take(turn)
    return [(p, left[p.pk]) for p in turn if left[p.pk]]


def _news(some: Sequence[Promise], of: Open, today: date) -> list[tuple[Promise, Decimal]]:
    """What is still to come of it and does not stand in the files already."""
    there, days = to_come(some, of, today), defaultdict(Decimal)
    for p, qty in there:
        days[p.day] += qty
    return [(p, qty) for p, qty in there if not _in_files(p, days[p.day], of)]


def _in_files(p: Promise, qty: Decimal, of: Open) -> bool:
    """The files have the day for all that is open, or for as much as was promised for it."""
    on = [(ref, there) for ref, day, there in of.lines if day == p.day]
    return len(on) == len(of.lines) or sum((q for ref, q in on if ref not in p.had), Decimal(0)) >= qty


def other_part(of: Open, day: date, qty: Decimal) -> list[str]:
    """What has this day in the files already, where the promise speaks of another part of the delivery: it is as much
    as stands there on other days, and not as much as stands on this one. Empty: it says what the files say."""
    on = [(ref, q) for ref, at, q in of.lines if at == day]
    off = [q for _, at, q in of.lines if at != day]
    same = {q for _, q in on} | {sum((q for _, q in on), Decimal(0))}
    return [ref for ref, _ in on] if qty not in same and qty in {*off, sum(off, Decimal(0))} else []
