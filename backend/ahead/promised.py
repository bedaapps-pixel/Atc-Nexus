"""What a supplier still owes in the plan, and what they promised for it as a person confirmed it. Read by the reply of
a supplier, by the rescue plan of an order and by the first step under an answer."""

from __future__ import annotations

import uuid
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
        last, *more = replies.values()
        before = more[0] if more and len(last) == 1 else []
        again = sorted({p.day for p in before if not _in_files(p, there[key])})
        out += [(p, again) for p in last if not _in_files(p, there[key])]
    return sorted(out, key=lambda x: (x[0].day, x[0].pk))


def _in_files(p: Promise, of: Open) -> bool:
    """The files have the day for all that is open, or for as much as was promised. What had this day before the promise
    was kept is another part of the delivery."""
    on = [(ref, qty) for ref, day, qty in of.lines if day == p.day]
    return len(on) == len(of.lines) or sum((q for ref, q in on if ref not in p.had), Decimal(0)) >= p.qty
