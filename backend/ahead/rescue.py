"""What brings one order to its planned day: which material another order could hand over, whom to call, and what to
buy, each with its last day. Nexus works it out by itself, from the plan in use (R024 to R026, R028) and the rule of
`engine.hands.gather`. Nothing is written, here or in Odoo."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Mapping, Sequence
from datetime import date
from decimal import Decimal
from typing import Any

from django.utils import timezone

from engine.hands import Change, Gathered, Handed, gather
from engine.model import ZERO, Pool, Status
from engine.rules import DEFAULT_MONTHS, MAX_MONTHS, ask_for
from engine.steps import Kind, Wait, still_coming
from planning import models as db
from planning.hands import sheet
from planning.models import Batch
from planning.order import order_detail
from planning.store import number
from planning.web import Stop, call, with_steps

from .models import delivery_of
from .morning import months_between
from .promised import standing

FAULTS = (Kind.CHECK, Kind.START)  # they have to be put right in the files, and nobody knows what is held after that
CALLS = {Kind.CONFIRM: "call", Kind.ADVANCE: "earlier"}


@call("GET", right="read")
def rescue(request, n: int):
    site = with_steps(request.GET.get("revision"))
    found = plan_for(site.active, n, timezone.localdate())
    if found is None:
        raise Stop(404, "gone", "This order is not in the plan.")
    return found | {"revision": site.revision}


def plan_for(batch: Batch, n: int, today: date) -> dict[str, Any] | None:
    detail = order_detail(batch, n, today)
    if detail is None:
        return None
    o = detail["order"]
    of = sheet(batch)
    a = gather(of, n)
    left = [w for w in a.order.after.waits if w.kind not in FAULTS]
    checks = [
        {
            "do": "check",
            "kind": t["kind"],
            "code": t["material"],
            "uom": t["uom"],
            "name": t["name"],
            "check": t["check"],
        }
        for t in detail["todo"]
        if t["kind"] in FAULTS
    ]
    others = _others(batch, n, left)
    # Stock on quality hold that would do is asked about before anything is bought.
    hold = {(t["material"], t["uom"]): t["held"] or 0 for t in detail["todo"] if t["kind"] == Kind.BUY}
    steps = [
        *checks,
        *(_move(m, a.givers[m.giver.row], a.pools[m.material]) for m in a.moves),
        *sorted(
            _asked(left, others, hold, _promised(batch, left), batch.cutoff, today),
            key=lambda s: ("call", "earlier", "buy").index(s["do"]),
        ),
    ]
    return {
        "order": {k: o[k] for k in ("n", "ref", "sec", "product", "start", "status", "ready")},
        "months": _months(batch.cutoff, o["start"]),
        "held": len({(w.kind, w.key, w.need and w.need.component.row) for w in a.order.before.waits}),
        "steps": steps,
        "then": _then(a, steps, today),
    }


def _months(cutoff: date, start: date | None) -> int:
    """How far Procurement has to look, so that this order is among those that wait there."""
    return min(MAX_MONTHS, max(DEFAULT_MONTHS, months_between(cutoff, start) + 1)) if start else DEFAULT_MONTHS


def _promised(batch: Batch, left: Collection[Wait]) -> dict[str, list[date]]:
    """By delivery the days that its supplier promised and that the files do not have yet."""
    out: dict[str, list[date]] = defaultdict(list)
    for key in {w.key for w in left if w.receipt}:
        for x in standing(batch, key):
            out[x.promise.delivery].append(x.promise.day)
    return out


def _then(a: Gathered, steps: Sequence[Mapping[str, Any]], today: date) -> dict[str, Any]:
    """When the order could start if every step comes through. `why` there is no day: a fault has to be put right
    first, or something is needed sooner than it can be asked for."""
    start, asked = a.order.order.start, [s for s in steps if s["do"] in ("call", "earlier", "buy")]
    if any(s["do"] == "check" for s in steps) or start is None:
        return {"day": None, "by": None, "why": "check"}
    if not asked:
        ready = a.order.after.ready
        day = max(start, today) if a.order.after.status is Status.READY else ready and max(ready, start)
        return {"day": day, "by": None, "why": ""}
    if any(s["by"] is None for s in asked):
        return {"day": None, "by": None, "why": "late"}
    return {"day": start, "by": min(s["by"] for s in asked), "why": ""}


# ------------------------------------------------------------------ what another order hands over


def _move(m: Handed, giver: Change, pool: Pool) -> dict[str, Any]:
    """With what the giver waits for in any case, and how it gets the material back."""
    code, uom = m.material
    own = [n for n in pool.needs if n.order.row == m.giver.row]
    other = {w.need.component.code for w in giver.before.waits if w.need and w.need.component.code != code}
    last = [n.last_usable for n in own if n.last_usable]
    return {
        "do": "move", "code": code, "uom": uom, "name": pool.name, "qty": number(m.qty),
        "to": m.receiver.row, "via": m.receiver.ref, "giver": {
            "n": m.giver.row, "ref": m.giver.ref, "status": giver.after.status.value,
            "waits": sorted(other),
            # Of what it needs of this material then: what a delivery with a day brings and by when, what hangs on a
            # late one, and what has to be bought for it.
            "back": max(last, default=None),
            "late": number(sum((n.from_overdue for n in own), ZERO)),
            "buy": number(sum((n.uncovered for n in own), ZERO)),
        },
    }  # fmt: skip


# ------------------------------------------------------------------ what is asked for


def _asked(
    left: Collection[Wait],
    others: Mapping[tuple[str, str], int],
    hold: Mapping[tuple[str, str], float],
    promised: Mapping[str, list[date]],
    cutoff: date,
    today: date,
) -> list[dict[str, Any]]:
    """One step for each thing to ask, as in the panel of the order: what one answer settles stands together."""
    same: dict[tuple, list[Wait]] = defaultdict(list)
    for w in left:
        c = w.need.component
        same[w.kind, w.key, c.code, c.uom, w.receipt and w.receipt.row].append(w)
    out = []
    for (kind, key, code, uom, lot), waits in same.items():
        w, r = waits[0], waits[0].receipt
        starts = [x.via.start for x in waits if x.via.start]
        come = kind is Kind.ADVANCE and r.scheduled <= today
        out.append(
            {
                "do": CALLS.get(kind, "buy"), "key": key, "code": code, "uom": uom, "name": w.need.component.name,
                "qty": number(sum((x.qty for x in waits), Decimal(0))),
                "by": ask_for(min(starts), today) if starts else None,
                "supplier": r.supplier if r else "", "po": (r.po or r.ref) if r else "", "due": r and r.scheduled,
                "days": (cutoff - r.scheduled).days if r and r.overdue else None,
                "still": bool(r) and still_coming(r, cutoff),
                "promised": promised.get(delivery_of(r.po, "" if r.po else r.ref, code, uom), []) if r else [],
                "come": come,  # its day has come since the files were made: it is asked where it is
                "held": hold.get((code, uom), 0) if kind is Kind.BUY else 0,
                "others": others.get((kind.value, str(lot or key)), 0),
            }
        )  # fmt: skip
    return out


def _others(batch: Batch, n: int, left: Collection[Wait]) -> dict[tuple[str, str], int]:
    """How many other orders the same call or the same purchase helps."""
    waits = db.Wait.objects.filter(batch=batch).exclude(order_n=n)
    lots = {w.receipt.row for w in left if w.receipt}
    keys = {w.key for w in left if not w.receipt}
    found: dict[tuple[str, str], set[int]] = defaultdict(set)
    for order, kind, lot in waits.filter(receipt_n__in=lots).values_list("order_n", "kind", "receipt_n"):
        found[kind, str(lot)].add(order)
    for order, kind, key in waits.filter(key__in=keys, receipt_n=None).values_list("order_n", "kind", "key"):
        found[kind, key].add(order)
    return {k: len(v) for k, v in found.items()}
