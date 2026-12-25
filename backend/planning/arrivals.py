"""What stands on the strips of MO Readiness (T140): for each order what it waits for, with the day on which each thing
can be used. It reads the shares that were given out with the plan, and works out nothing (R022, R023)."""

from __future__ import annotations

from collections import defaultdict
from datetime import date
from typing import Any

from django.db.models import OuterRef, Subquery

from engine.steps import Kind

from .models import Batch, Material, Need, Order, Part, Receipt, Take, Wait
from .once import once
from .order import below as family_of
from .orders import turn
from .store import number
from .web import call, with_steps

COMES = "comes"  # beside the kinds of `Kind`: a delivery that serves the order and holds nothing


@call("GET", right="read")
@once()
def arrivals(request):
    """Of the whole plan at once: in blocks each would read most of it again. An order without a mark is left out."""
    site = with_steps(request.GET.get("revision"))
    return {"revision": site.revision, "rows": [{"n": n, "marks": some} for n, some in marks(site.active).items()]}


def marks(batch: Batch) -> dict[int, list[dict[str, Any]]]:
    """What holds an order stands there as MO Readiness has it (`Wait`), and beside it every dated delivery that serves
    a line of the order or of its parts. Of a line whose figures are to be checked no delivery is said: no day can be
    promised on them (R033). An excluded material is nowhere (R042)."""
    line = Need.objects.filter(batch=batch, n=OuterRef("need_n")).values("status")
    waits = Wait.objects.filter(batch=batch).annotate(line=Subquery(line))
    waits = sorted(waits, key=lambda w: turn(w.kind, w.line, w.n))
    checked = {(w.order_n, w.need_n) for w in waits if w.kind == Kind.CHECK and w.need_n}
    said = {(w.order_n, w.need_n, w.receipt_n) for w in waits if w.receipt_n}
    materials = {m.n: m for m in Material.shown.filter(batch=batch).only("n", "code", "name", "uom")}
    receipts = Receipt.shown.filter(batch=batch).only("n", "scheduled", "usable", "overdue", "supplier")
    receipts = {r.n: r for r in receipts}
    starts = dict(Order.objects.filter(batch=batch).values_list("n", "start"))
    out: dict[int, list[dict[str, Any]]] = defaultdict(list)

    def add(order: int, kind: str, material: int | None, receipt: int | None, qty: Any) -> None:
        out[order].append(_mark(kind, starts[order], materials.get(material), receipts.get(receipt), qty))

    for w in waits:
        add(w.order_n, w.kind, w.material_n, w.receipt_n, w.qty)
    for order, some in _takes(batch, starts).items():
        # One delivery stands there once, however many lines it serves.
        serves: dict[tuple[int, int], Any] = defaultdict(int)
        for t in some:
            known = (order, t.need_n, t.receipt_n) in said or (order, t.need_n) in checked
            if t.material_n in materials and not (known or receipts[t.receipt_n].overdue):
                serves[t.material_n, t.receipt_n] += t.qty
        for (material, receipt), qty in serves.items():
            add(order, COMES, material, receipt, qty)
    for of in out.values():  # sorted keeps the turn of what has no day: what holds the order most comes first
        of.sort(key=lambda x: x["day"] or date.max)
    return dict(out)


def _takes(batch: Batch, orders: dict[int, date | None]) -> dict[int, list[Take]]:
    """By order: what its lines, and those of the orders that make its parts, have of the deliveries."""
    children = defaultdict(list)
    for parent, child in Part.objects.filter(batch=batch).order_by("n").values_list("parent_n", "child_n"):
        children[parent].append(child)
    whose = dict(Need.objects.filter(batch=batch, from_dated__gt=0).values_list("n", "order_n"))
    by_order: dict[int, list[Take]] = defaultdict(list)
    for t in Take.objects.filter(batch=batch).order_by("n"):
        if t.need_n in whose:  # else only an overdue delivery serves it
            by_order[whose[t.need_n]].append(t)
    of = {n: [t for member in family_of(n, children) for t in by_order.get(member, ())] for n in orders}
    return {n: some for n, some in of.items() if some}


def _mark(kind: str, start: date | None, m: Material | None, r: Receipt | None, qty: Any) -> dict[str, Any]:
    day = None if r is None or r.overdue else r.usable
    return {
        "kind": kind,
        "code": m.code if m else "",
        "name": m.name if m else "",
        "uom": m.uom if m else "",
        "qty": number(qty),
        # The first day on which it can be used. None: nobody knows one.
        "day": day,
        # After the Start of the order (R022), or of the part that waits for it (R023).
        "late": kind == Kind.ADVANCE or bool(day and start and day > start),
        # The day the supplier named, also when it has passed.
        "due": r and r.scheduled,
        "supplier": r.supplier if r else "",
    }
