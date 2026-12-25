"""What stands on the strips of MO Readiness (T140): for each order what it waits for, with the day on which each thing
can be used. It reads the shares that were given out with the plan, and works out nothing (R022, R023)."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Mapping
from datetime import date
from typing import Any

from engine.steps import Kind

from .models import Batch, Material, Need, Order, Part, Receipt, Take, Wait
from .order import below as family_of
from .store import number
from .web import Stop, call, whole, with_steps

ROWS_MOST = 400  # orders at once: as many as an address can name
COMES = "comes"  # beside the kinds of `Kind`: it holds nothing, and is there on its day


@call("GET", right="read")
def arrivals(request):
    """By the `n` of each order: `n=7,12`."""
    site = with_steps(request.GET.get("revision"))
    asked = [whole(n, "n", 0, 10**9) for n in request.GET.get("n", "").split(",") if n]
    if len(asked) > ROWS_MOST:
        raise Stop(400, "bad_request", f"Ask for {ROWS_MOST} orders at most.")
    there = set(Order.objects.filter(batch=site.active, n__in=asked).values_list("n", flat=True))
    found = marks(site.active, there)
    return {"revision": site.revision, "rows": [{"n": n, "marks": found.get(n, [])} for n in asked if n in there]}


def marks(batch: Batch, orders: Collection[int]) -> dict[int, list[dict[str, Any]]]:
    """What holds an order stands there as MO Readiness has it (`Wait`), and beside it every dated delivery that serves
    a line of the order or of its parts. Of a line whose figures are to be checked no delivery is said: no day can be
    promised on them (R033)."""
    waits = list(Wait.objects.filter(batch=batch, order_n__in=orders).order_by("n"))
    checked = {(w.order_n, w.need_n) for w in waits if w.kind == Kind.CHECK and w.need_n}
    said = {(w.order_n, w.need_n, w.receipt_n) for w in waits if w.receipt_n}
    takes = _takes(batch, orders)
    materials = Material.objects.filter(
        batch=batch, n__in={w.material_n for w in waits} | {t.material_n for some in takes.values() for t in some}
    )
    materials = {m.n: m for m in materials.only("code", "name", "uom", "excluded")}
    receipts = Receipt.objects.filter(
        batch=batch, n__in={w.receipt_n for w in waits} | {t.receipt_n for some in takes.values() for t in some}
    )
    receipts = {r.n: r for r in receipts.only("scheduled", "usable", "overdue", "supplier")}
    out: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for w in waits:
        out[w.order_n].append(_mark(w.kind, materials.get(w.material_n), receipts.get(w.receipt_n), w.qty))
    for order, some in takes.items():
        for t in some:
            r, m = receipts[t.receipt_n], materials[t.material_n]
            known = (order, t.need_n, t.receipt_n) in said or (order, t.need_n) in checked
            if not (known or r.overdue or m.excluded):
                out[order].append(_mark(COMES, m, r, t.qty))
    for of in out.values():  # sorted keeps the turn of what has no day: what holds the order most comes first
        of.sort(key=lambda x: x["day"] or date.max)
    return out


def _takes(batch: Batch, orders: Collection[int]) -> Mapping[int, list[Take]]:
    """By order: what its lines, and those of the orders that make its parts, have of the deliveries."""
    children = defaultdict(list)
    for parent, child in Part.objects.filter(batch=batch).order_by("n").values_list("parent_n", "child_n"):
        children[parent].append(child)
    families = {n: family_of(n, children) for n in orders}
    every = {member for family in families.values() for member in family}
    lines = Need.objects.filter(batch=batch, order_n__in=every, from_dated__gt=0)
    of = {n: (order, material) for n, order, material in lines.values_list("n", "order_n", "material_n")}
    by_order: dict[int, list[Take]] = defaultdict(list)
    # The material is asked for too since the index begins with it.
    served = Take.objects.filter(batch=batch, material_n__in={m for _, m in of.values()}, need_n__in=of)
    for t in served.order_by("n"):
        by_order[of[t.need_n][0]].append(t)
    return {n: [t for member in family for t in by_order.get(member, ())] for n, family in families.items()}


def _mark(kind: str, m: Material | None, r: Receipt | None, qty: Any) -> dict[str, Any]:
    return {
        "kind": kind,
        "code": m.code if m else "",
        "name": m.name if m else "",
        "uom": m.uom if m else "",
        "qty": number(qty),
        # The first day on which it can be used. None: nobody knows one.
        "day": None if r is None or r.overdue else r.usable,
        # The day the supplier named, also when it has passed.
        "due": r and r.scheduled,
        "supplier": r.supplier if r else "",
    }
