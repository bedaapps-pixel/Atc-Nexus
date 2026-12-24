"""Between the calculation and the database: writes a whole plan at once, and reads the parts a page shows."""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Iterable, Iterator
from dataclasses import asdict, dataclass, replace
from datetime import date
from decimal import Decimal
from functools import lru_cache
from typing import Any

from engine.advice import Advice, Condition, advice_of, advise, freed
from engine.model import Plan, Stock
from engine.months import Month, gap_at_start, ledger
from engine.rules import DEFAULT_MONTHS, MAX_MONTHS, ask_for, next_month

from . import bulk
from .models import BATCH_TABLES, Batch, Finding, Material, Need, Order, Receipt, Take
from .steps import Found

# ------------------------------------------------------------------ writing


def save(batch: Batch, plan: Plan, stock: Iterable[Stock]) -> None:
    """Replaces whatever an attempt before this one left behind. The caller holds the transaction. `stock` is the whole
    file: the plan knows only what is asked for."""
    for table in BATCH_TABLES:
        table.objects.filter(batch=batch).delete()
    places = _places(plan)
    pools = sorted(plan.pools.items())
    found = Found(plan, stock, places)

    bulk.copy(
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
                p.on_hand,
                p.held,
                p.opening,
                p.control,
                p.received,
                json.dumps([_month_out(t) for t in ledger(p, plan.cutoff, MAX_MONTHS)]),
            )
            for key, p in pools
        ),
    )
    bulk.copy(Order, _orders(batch, plan, found))
    bulk.copy(Need, _needs(batch, plan, places))
    bulk.copy(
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
    bulk.copy(Take, ((batch.pk, n, *t) for n, t in enumerate(takes, start=1)))
    bulk.copy(
        Finding,
        (
            (batch.pk, n, str(f.kind), f.role, f.row, f.ref, f.code, f.detail)
            for n, f in enumerate(plan.findings, start=1)
        ),
    )
    found.write(batch)


def add_steps(batch: Batch, plan: Plan, stock: Iterable[Stock]) -> dict[str, int] | None:
    """The steps of a plan that is published, worked out from its own files. Its figures stay as they are (D004): only
    the state of an order is put right by R021, R022 and R033. The caller holds the transaction. Gives how many orders
    went from which state to which, as `ready → late`.

    None, and nothing is written: the files give other figures today than those that were published. Steps that speak
    of one plan do not stand beside the figures of another.
    """
    places = _places(plan)
    found = Found(plan, stock, places)
    materials = bulk.Beside(Material, ((n, *key) for key, n in places.items()), ("n", "code", "uom"))
    orders = bulk.Beside(Order, _orders(batch, plan, found))
    needs = bulk.Beside(Need, _needs(batch, plan, places))
    if not (
        materials.same(batch.pk, ("n", "code", "uom"))
        and orders.same(batch.pk, ("n", "ref", "start"))
        and needs.same(
            batch.pk, ("n", "material_n", "order_n", "qty", "from_stock", "from_overdue", "from_dated", "uncovered")
        )
    ):
        return None
    was = dict(Order.objects.filter(batch=batch).values_list("n", "status"))
    changed = Counter((was[r.order.row], r.status.value) for r in plan.orders if was[r.order.row] != r.status.value)
    orders.put(batch.pk, ("status", "reasons", "ready", "late_days", "step", "alone", "held"))
    found.write(batch)
    return {f"{a} → {b}": n for (a, b), n in sorted(changed.items())}


def _places(plan: Plan) -> dict[tuple[str, str], int]:
    """The `n` of each material."""
    return {key: n for n, key in enumerate(sorted(plan.pools), start=1)}


def _orders(batch: Batch, plan: Plan, found: Found) -> Iterator[tuple]:
    for r in plan.orders:
        yield (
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
            *found.of(r),
        )


def _needs(batch: Batch, plan: Plan, places: dict[tuple[str, str], int]) -> Iterator[tuple]:
    for key, p in sorted(plan.pools.items()):
        for place, n in enumerate(p.needs, start=1):
            yield (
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


def _month_out(m: Month) -> dict[str, Any]:
    return {k: str(v) if isinstance(v, date | Decimal) else v for k, v in asdict(m).items()}


def _month_in(m: dict[str, Any]) -> Month:
    counts = ("disputed", "waiting")
    return Month(
        **{
            k: date.fromisoformat(v) if k == "first" else v if v is None or k in counts else Decimal(v)
            for k, v in m.items()
        }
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

    @property
    def blind(self) -> bool:
        """No line that asks for it can be read, so its need, its balance and who waits are not known, and not zero."""
        return bool(self.unread) and self.advice.months[0].demand is None

    @property
    def hangs(self) -> list[bool]:
        """Month by month: not below zero, but only if a late delivery without a new date still comes."""
        credit = self.advice.months[0].credit or 0
        return [m.closing is not None and m.closing >= 0 and m.closing < credit for m in self.advice.months]

    @property
    def waiting(self) -> int | None:
        return None if self.blind else self.advice.waiting


@lru_cache(maxsize=2)
def lines(batch_id: int, months: int) -> tuple[Line, ...]:
    """A batch never changes once it is ready, so what was worked out for it stays good. Only the last two are kept:
    one of them is about 20 MB, and is made again in a tenth of a second.

    First what runs short first, then what holds back the most orders. Never by a raw quantity: metres and pieces
    cannot be compared.
    """
    out = []
    for m in Material.objects.filter(batch_id=batch_id):
        series = [_month_in(x) for x in m.months[:months]]
        advice = advise(series, fault=m.fault, unread=m.unread, freed=freed(m.on_hand, m.opening))
        if m.unread and not any(Decimal(x["demand"]) for x in m.months):
            unknown = [replace(x, demand=None, closing=None, gap=None) for x in series]
            advice = replace(advice, months=unknown, lowest=None)
        out.append(
            Line(m.n, m.code, m.uom, m.name, m.category, m.fault, m.unread, m.on_hand, m.held, m.opening, advice)
        )
    out.sort(key=lambda x: (x.advice.short_from or date.max, -x.advice.waiting, x.code, x.uom))
    return tuple(out)


def number(q: Decimal | None) -> float | None:
    return None if q is None else float(q)


def _head(x: Line) -> dict[str, Any]:
    """What the list and the details both say of a material."""
    return {
        "n": x.n,
        "code": x.code,
        "uom": x.uom,
        "name": x.name,
        "conditions": x.advice.conditions,
        "actions": [{"kind": a, "qty": number(q)} for a, q in x.advice.actions],
        "shortFrom": x.advice.short_from,
        "waiting": x.waiting,
        "opening": number(x.opening),
    }


def material_rows(batch_id: int, months: int) -> list[dict[str, Any]]:
    return [
        _head(x) | {"category": x.category, "balances": [number(m.closing) for m in x.advice.months], "hangs": x.hangs}
        for x in lines(batch_id, months)
    ]


def material_detail(batch: Batch, n: int, months: int, today: date) -> dict[str, Any] | None:
    line = next((x for x in lines(batch.pk, months) if x.n == n), None)
    if line is None:
        return None
    m = Material.objects.only("control", "received").get(batch=batch, n=n)
    until = next_month(line.advice.months[-1].first)
    needs = list(Need.objects.filter(batch=batch, material_n=n, qty__gt=0).order_by("place"))
    orders = {
        o.n: o
        for o in Order.objects.filter(batch=batch, n__in={x.order_n for x in needs}).only(
            "ref", "start", "sec", "product"
        )
    }
    shown = {x.n: x for x in needs if (start := orders[x.order_n].start) and start < until}
    serves: dict[int, list[tuple[Order, Decimal]]] = {}
    for t in Take.objects.filter(batch=batch, material_n=n):
        if x := shown.get(t.need_n):  # only the orders of these months, like the action above the steps
            serves.setdefault(t.receipt_n, []).append((orders[x.order_n], t.qty))
    known = (lambda q: None) if line.fault else number
    receipts = list(Receipt.objects.filter(batch=batch, material_n=n))
    for r in Receipt.objects.filter(batch=batch, code=line.code).exclude(uom=line.uom):
        # Of this code in another unit: it does not count here, and is shown, or somebody buys what is ordered already.
        r.counted, r.why_not = False, r.why_not or "unit"
        receipts.append(r)
    receipts.sort(key=_turn)
    return _head(line) | {
        "fault": line.fault,
        "unread": line.unread,
        "disputed": line.advice.disputed,
        "onHand": number(line.on_hand),
        "held": number(line.held),
        "control": number(m.control),
        "received": number(m.received),
        "lowest": number(line.advice.lowest),
        "months": _months(line),
        "needs": [
            {
                "n": x.n,
                "order": (o := orders[x.order_n]).ref,
                "start": o.start,
                "sec": o.sec,
                "product": o.product,
                "qty": number(x.qty),
                # Nothing was given out for a material with a fault: that is not known, and not zero.
                "fromStock": known(x.from_stock),
                "fromOverdue": known(x.from_overdue),
                "fromDated": known(x.from_dated),
                "uncovered": known(x.uncovered),
                "gapAtStart": known(gap_at_start(x, o.start, batch.cutoff)),
                "status": x.status,
                "reason": x.reason,
                "lastUsable": x.last_usable,
            }
            for x in shown.values()
        ],
        "laterNeeds": len(needs) - len(shown),
        "receipts": [_receipt(r, serves.get(r.n, []), batch.cutoff, today) for r in receipts],
    }


def _turn(r: Receipt) -> tuple:
    return (not r.counted, not r.overdue, (r.scheduled if r.overdue else r.usable) or date.max, r.n)


def _months(line: Line) -> list[dict[str, Any]]:
    out, before = [], line.opening
    for m, hangs in zip(line.advice.months, line.hangs, strict=True):
        out.append(
            {
                "first": m.first,
                "opening": number(before),
                "demand": number(m.demand),
                "backlog": number(m.backlog),
                "incoming": number(m.incoming),
                "dated": number(m.dated),
                "credit": number(m.credit),
                "nextMonth": number(m.next_month),
                "gap": number(m.gap),
                "closing": number(m.closing),
                "hangs": hangs,
            }
        )
        before = m.closing
    return out


def _receipt(r: Receipt, serves: list[tuple[Order, Decimal]], cutoff: date, today: date) -> dict[str, Any]:
    late = [(o, q) for o, q in serves if r.usable and o.start and r.usable > o.start]
    first = min((o.start for o, _ in late if o.start), default=None)
    return {
        "n": r.n,
        "ref": r.ref,
        "po": r.po,
        "supplier": r.supplier,
        "scheduled": r.scheduled,
        "usable": r.usable,
        "overdue": r.overdue,
        "daysOverdue": (cutoff - r.scheduled).days if r.overdue and r.scheduled else None,
        "counted": r.counted,
        "whyNot": r.why_not,
        "qty": number(r.qty),
        "uom": r.uom,
        "spare": number(r.left) if r.counted else None,
        "serves": len({o.n for o, _ in serves}),
        "used": number(sum((q for _, q in serves), Decimal(0))),
        "late": number(sum((q for _, q in late), Decimal(0))),
        "lateFor": first,
        "askFor": ask_for(first, today) if first else None,
    }


# ------------------------------------------------------------------ the summary of an upload


def summarise(plan: Plan, before: Batch | None) -> dict[str, Any]:
    now = {key: advice_of(p, plan.cutoff, DEFAULT_MONTHS) for key, p in plan.pools.items()}
    found = Counter(c for a in now.values() for c in a.conditions)
    out: dict[str, Any] = {
        "orders": len(plan.orders),
        "materials": len(plan.pools),
        "conditions": {c.value: found[c] for c in Condition},
        "findings": dict(Counter(str(f.kind) for f in plan.findings).most_common()),
        "against": None,
    }
    if before:
        short = {key for key, a in now.items() if a.short_from}
        was = {(x.code, x.uom) for x in lines(before.pk, DEFAULT_MONTHS) if x.advice.short_from}
        out["against"] = {
            "cutoff": before.cutoff.isoformat(),
            "conditions": before.summary["conditions"],
            "newlyShort": len(short - was),
            "noLongerShort": len(was - short),
        }
    return out
