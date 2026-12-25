"""What a supplier still owes in the plan, and what they promised for it as a person confirmed it. Read by the reply of
a supplier, by the rescue plan of an order and by the first step under an answer."""

from __future__ import annotations

import uuid
from collections import defaultdict
from collections.abc import Sequence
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


def standing(batch: Batch, supplier: str) -> list[tuple[Promise, list[date]]]:
    """Of each delivery what was promised last, while the files do not have that day themselves. Beside it the days that
    stand again when it is taken back: of the reply before."""
    there = open_of(batch, supplier)
    rows = Promise.objects.filter(supplier=supplier, back_at=None).select_related("by").order_by("-pk")
    kept: dict[str, dict[uuid.UUID, list[Promise]]] = {}  # by delivery and by reply, the last one first
    for p in rows:
        if p.delivery in there:
            kept.setdefault(p.delivery, {}).setdefault(p.set, []).append(p)
    out = []
    for key, replies in kept.items():
        last, *more = (_left(x, there[key]) for x in replies.values())
        again = sorted({p.day for p in more[0]}) if more and len(next(iter(replies.values()))) == 1 else []
        out += [(p, again) for p in last]
    return sorted(out, key=lambda x: (x[0].day, x[0].pk))


def _left(some: Sequence[Promise], of: Open) -> list[Promise]:
    """Those of one reply that are still to come and that the files do not say themselves. What has come since is taken
    from the earliest."""
    come, days, out = max(some[0].open - of.qty, Decimal(0)), defaultdict(Decimal), []
    for p in sorted(some, key=lambda p: (p.day, p.pk)):
        if p.qty <= come:
            come -= p.qty
            continue
        come = Decimal(0)
        days[p.day] += p.qty
        out.append(p)
    return [p for p in out if not _in_files(p, days[p.day], of)]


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
