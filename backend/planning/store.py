"""Between the calculation and the database: writes a whole plan at once, and reads the parts a page shows."""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from functools import lru_cache
from typing import Any

from django.db import connection

from engine.advice import Advice, Condition, Totals, advise, totals
from engine.model import Plan
from engine.months import ledger
from engine.rules import MAX_MONTHS, ask_for, origin

from .models import BATCH_TABLES, Batch, Finding, Material, Need, Order, Receipt, Take

DEFAULT_MONTHS = 6


# ------------------------------------------------------------------ writing


def save(batch: Batch, plan: Plan) -> None:
    """Replaces whatever an attempt before this one left behind. The caller holds the transaction."""
    for table in BATCH_TABLES:
        table.objects.filter(batch=batch).delete()
    places = {key: n for n, key in enumerate(sorted(plan.pools), start=1)}
    pools = sorted(plan.pools.items())

    _copy(
        Material,
        (
            (
                batch.pk,
                places[key],
                p.code,
                p.uom,
                p.name,
                p.category,
                p.fault or "",
                p.unread,
                p.stock.on_hand if p.stock else None,
                p.stock.held if p.stock else None,
                p.opening,
                p.stock.incoming if p.stock else None,
                p.received,
                json.dumps([_month_out(t) for t in totals(ledger(p, plan.cutoff, MAX_MONTHS))]),
            )
            for key, p in pools
        ),
    )
    _copy(
        Order,
        (
            (
                batch.pk,
                r.order.row,
                r.order.ref,
                r.order.start,
                r.order.state,
                r.order.category,
                r.order.product,
                r.order.qty,
                r.order.uom,
                r.order.so_line,
                r.order.source,
                r.sec,
                r.sec_from,
                r.group,
                r.status.value,
                json.dumps(r.reasons),
                r.ready,
                r.late_days,
            )
            for r in plan.orders
        ),
    )
    _copy(
        Need,
        (
            (
                batch.pk,
                n.component.row,
                places[key],
                n.order.row,
                place,
                n.qty,
                n.from_stock,
                n.from_overdue,
                n.from_dated,
                n.late,
                n.uncovered,
                n.status.value,
                n.reason,
                n.last_usable,
            )
            for key, p in pools
            for place, n in enumerate(p.needs, start=1)
        ),
    )
    _copy(
        Receipt,
        (
            (
                batch.pk,
                r.row,
                places.get((r.code, r.uom)),
                r.ref,
                r.po,
                r.supplier,
                r.country,
                r.destination,
                r.status,
                r.scheduled,
                r.usable,
                r.overdue,
                r.counted,
                r.why_not,
                r.code,
                r.name,
                r.uom,
                r.qty,
                r.left,
            )
            for r in plan.receipts
        ),
    )
    takes = (
        (places[key], need.component.row, receipt.row, q)
        for key, p in pools
        for need in p.needs
        for receipt, q in [*need.overdue, *need.dated]
    )
    _copy(Take, ((batch.pk, n, *t) for n, t in enumerate(takes, start=1)))
    _copy(
        Finding,
        (
            (batch.pk, n, str(f.kind), f.role, f.row, f.ref, f.code, f.detail)
            for n, f in enumerate(plan.findings, start=1)
        ),
    )


def _copy(table: type, rows: Iterable[tuple]) -> None:
    names = ", ".join(connection.ops.quote_name(f.column) for f in table._meta.local_concrete_fields)
    with (
        connection.cursor() as cursor,
        cursor.copy(f"COPY {connection.ops.quote_name(table._meta.db_table)} ({names}) FROM STDIN") as out,
    ):
        for row in rows:
            out.write_row(row)


_QUANTITIES = ("demand", "backlog", "dated", "credit", "closing", "gap", "buy", "advance", "credit_used", "next_month")
_COUNTS = ("disputed", "waiting")


def _month_out(t: Totals) -> dict[str, Any]:
    return {
        "first": t.first.isoformat(),
        **{k: None if (v := getattr(t, k)) is None else str(v) for k in _QUANTITIES},
        **{k: getattr(t, k) for k in _COUNTS},
    }


def _month_in(m: dict[str, Any]) -> Totals:
    return Totals(
        first=date.fromisoformat(m["first"]),
        **{k: None if m[k] is None else Decimal(m[k]) for k in _QUANTITIES},
        **{k: m[k] for k in _COUNTS},
    )


# ------------------------------------------------------------------ reading


@dataclass(slots=True)
class Line:
    """One material as the page and the Excel file show it, over the months that were asked for."""

    n: int
    code: str
    uom: str
    name: str
    category: str
    fault: str
    unread: int
    on_hand: Decimal | None
    held: Decimal | None
    opening: Decimal | None
    advice: Advice


@lru_cache(maxsize=8)
def lines(batch_id: int, months: int) -> tuple[Line, ...]:
    """A batch never changes once it is ready, so what was worked out for it stays good.

    First what runs short first, then what holds back the most orders. Never by a raw quantity: metres and pieces
    cannot be compared.
    """
    out = []
    for m in Material.objects.filter(batch_id=batch_id):
        series = [_month_in(x) for x in m.months[:months]]
        advice = advise(series, fault=m.fault, unread=m.unread, held=m.held)
        out.append(
            Line(m.n, m.code, m.uom, m.name, m.category, m.fault, m.unread, m.on_hand, m.held, m.opening, advice)
        )
    out.sort(key=lambda x: (x.advice.short_from or date.max, -x.advice.waiting, x.code, x.uom))
    return tuple(out)


def counts(batch_id: int, months: int) -> dict[str, int]:
    found = Counter(c for x in lines(batch_id, months) for c in x.advice.conditions)
    return {c.value: found[c] for c in Condition}


def number(q: Decimal | None) -> float | None:
    return None if q is None else float(q)


def material_rows(batch_id: int, months: int) -> list[dict[str, Any]]:
    return [
        {
            "n": x.n,
            "code": x.code,
            "uom": x.uom,
            "name": x.name,
            "category": x.category,
            "fault": x.fault,
            "conditions": x.advice.conditions,
            "actions": [{"kind": a, "qty": number(q)} for a, q in x.advice.actions],
            "shortFrom": x.advice.short_from,
            "waiting": x.advice.waiting,
            "onHand": number(x.on_hand),
            "held": number(x.held),
            "opening": number(x.opening),
            "balances": [number(m.closing) for m in x.advice.months],
        }
        for x in lines(batch_id, months)
    ]


def material_detail(batch: Batch, n: int, months: int) -> dict[str, Any] | None:
    m = Material.objects.filter(batch=batch, n=n).first()
    if m is None:
        return None
    series = [_month_in(x) for x in m.months[:months]]
    advice = advise(series, fault=m.fault, unread=m.unread, held=m.held)
    until = _month_in(m.months[months]).first if months < len(m.months) else _after(series[-1].first)
    needs = list(Need.objects.filter(batch=batch, material_n=n).order_by("place"))
    orders = {o.n: o for o in Order.objects.filter(batch=batch, n__in={x.order_n for x in needs})}
    shown = [x for x in needs if (s := orders[x.order_n].start) and s < until and x.qty > 0]
    receipts = {r.n: r for r in Receipt.objects.filter(batch=batch, material_n=n)}
    takes: dict[int, list[Take]] = {}
    for t in Take.objects.filter(batch=batch, material_n=n):
        takes.setdefault(t.need_n, []).append(t)
    serves: dict[int, list[tuple[Order, Decimal]]] = {}
    for x in shown:  # only the orders of these months, like the action above the steps
        for t in takes.get(x.n, ()):
            serves.setdefault(t.receipt_n, []).append((orders[x.order_n], t.qty))
    return {
        "n": m.n,
        "code": m.code,
        "uom": m.uom,
        "name": m.name,
        "category": m.category,
        "fault": m.fault,
        "unread": m.unread,
        "onHand": number(m.on_hand),
        "held": number(m.held),
        "opening": number(m.opening),
        "control": number(m.control),
        "received": number(m.received),
        "conditions": advice.conditions,
        "actions": [{"kind": a, "qty": number(q)} for a, q in advice.actions],
        "shortFrom": advice.short_from,
        "lowest": number(advice.lowest),
        "disputed": advice.disputed,
        "waiting": advice.waiting,
        "months": _months(m.opening, series),
        "needs": [
            {
                "n": x.n,
                "order": (o := orders[x.order_n]).ref,
                "state": o.state,
                "start": o.start,
                "sec": o.sec,
                "secFrom": o.sec_from,
                "group": o.group,
                "product": o.product,
                "qty": number(x.qty),
                "fromStock": number(x.from_stock),
                "fromOverdue": number(x.from_overdue),
                "fromDated": number(x.from_dated),
                "late": number(x.late),
                "uncovered": number(x.uncovered),
                "status": x.status,
                "reason": x.reason,
                "lastUsable": x.last_usable,
            }
            for x in shown
        ],
        "laterNeeds": sum(1 for x in needs if x.qty > 0) - len(shown),
        "receipts": [_receipt(r, serves.get(r.n, []), batch.cutoff) for r in sorted(receipts.values(), key=_turn)],
    }


def _after(first: date) -> date:
    return (first + timedelta(days=32)).replace(day=1)


def _turn(r: Receipt) -> tuple:
    return (not r.counted, not r.overdue, (r.scheduled if r.overdue else r.usable) or date.max, r.n)


def _months(opening: Decimal | None, series: list[Totals]) -> list[dict[str, Any]]:
    out, before = [], opening
    for t in series:
        out.append({"first": t.first, "opening": number(before), **{k: number(getattr(t, k)) for k in _QUANTITIES}})
        before = t.closing
    return out


def _receipt(r: Receipt, serves: list[tuple[Order, Decimal]], cutoff: date) -> dict[str, Any]:
    late = [(o, q) for o, q in serves if r.usable and o.start and r.usable > o.start]
    ask = ask_for(min(o.start for o, _ in late if o.start)) if late else None
    return {
        "n": r.n,
        "ref": r.ref,
        "po": r.po,
        "supplier": r.supplier,
        "origin": origin(r.country),
        "scheduled": r.scheduled,
        "usable": r.usable,
        "overdue": r.overdue,
        "daysOverdue": (cutoff - r.scheduled).days if r.overdue and r.scheduled else None,
        "counted": r.counted,
        "whyNot": r.why_not,
        "status": r.status,
        "qty": number(r.qty),
        "spare": number(r.left) if r.counted else None,
        "serves": len({o.n for o, _ in serves}),
        "used": number(sum((q for _, q in serves), Decimal(0))),
        "late": number(sum((q for _, q in late), Decimal(0))),
        "askFor": ask,
    }


# ------------------------------------------------------------------ the summary of an upload


def summarise(batch: Batch, plan: Plan, before: Batch | None) -> dict[str, Any]:
    now = {(x.code, x.uom): x for x in lines(batch.pk, DEFAULT_MONTHS)}
    out: dict[str, Any] = {
        "orders": len(plan.orders),
        "materials": len(plan.pools),
        "receipts": sum(r.counted for r in plan.receipts),
        "overdue": sum(r.overdue for r in plan.receipts),
        "conditions": counts(batch.pk, DEFAULT_MONTHS),
        "findings": dict(Counter(str(f.kind) for f in plan.findings).most_common()),
        "against": None,
    }
    if before:
        then = {(x.code, x.uom): x for x in lines(before.pk, DEFAULT_MONTHS)}
        short = {k for k, x in now.items() if x.advice.short_from}
        was = {k for k, x in then.items() if x.advice.short_from}
        out["against"] = {
            "batch": before.pk,
            "cutoff": before.cutoff.isoformat(),
            "conditions": counts(before.pk, DEFAULT_MONTHS),
            "newlyShort": len(short - was),
            "noLongerShort": len(was - short),
            "newMaterials": len(now.keys() - then.keys()),
            "goneMaterials": len(then.keys() - now.keys()),
        }
    return out
