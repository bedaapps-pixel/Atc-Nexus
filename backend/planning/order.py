"""One order: what holds it, what to do and until when, and each component with its shares, also those of the orders
that make its parts (R012, R014, R023). It reads what was worked out with the plan and gives nothing out again."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Any

from django.db.models import Q
from django.utils import timezone

from engine.advice import freed
from engine.model import Fault
from engine.rules import ask_for
from engine.steps import Kind, Step, still_coming
from engine.workbooks import ORDERS

from . import notes
from .models import Batch, Finding, Material, Need, Note, Order, Part, Receipt, Wait
from .orders import TURN, UNREAD, asks_for_zero, cause, head
from .store import number
from .web import Stop, call, with_steps

DIFFER = "incoming_differs"
AGAIN = "then upload the files again."
# What to do in Odoo about a fault (A011). `ref` is the order it stands at, `above` the one that it is made for, `uom`
# the unit the orders ask in, `found` what was found in the file.
NEXT = {
    "no_components": "Add the components of {ref} in Odoo,",
    "no_start": "Give {ref} a start day in Odoo,",
    "start": "{ref} starts after {above}, the order it is made for. Put the two starts right in Odoo,",
    DIFFER: "See in Odoo which of the two quantities is right and correct the other,",
    Fault.NO_STOCK: "It is not in the stock file. See in Odoo why the export leaves it out,",
    Fault.UNIT: "The orders ask for it in {uom}, the stock counts it in another unit, and Nexus converts nothing. "
    "Give both one unit in Odoo,",
    Fault.STOCK_VALUE: "Its line in the file has no quantity or no unit. Fill them in in Odoo,",
    Fault.SAME_RANK: "{ref} has the {found}. Give one of the two another start day in Odoo,",
    Fault.NO_RANK: "{ref} has no number at its end, so its turn is not known. Correct its reference in Odoo,",
}
MISSING = {"no_category": "category", "no_code": "code", "no_quantity": "quantity", "no_unit": "unit"}


@call("GET")
def order(request, n: int):
    site = with_steps(request.GET.get("revision"))
    detail = order_detail(site.active, n, timezone.localdate())
    if detail is None:
        raise Stop(404, "gone", "This order is not in the plan.")
    return detail | {"revision": site.revision}


@dataclass(slots=True)
class Read:
    """The rows of one order and of those that make its parts, each kind asked for once."""

    batch: Batch
    order: Order
    family: list[Order]  # the order, then every order below it
    above: dict[int, Order]  # by a parts order: the one it is made for
    waits: list[Wait]
    needs: list[Need]
    materials: dict[int, Material]
    receipts: dict[int, Receipt]
    found: dict[tuple[str, str], Finding] = field(default_factory=dict)  # faults of a material, by kind and code
    # By the row of the component: what it lacks. It cannot be read, so it is no need.
    unread: dict[int, list[Finding]] = field(default_factory=lambda: defaultdict(list))


def order_detail(batch: Batch, n: int, today: date) -> dict[str, Any] | None:
    x = _read(batch, n)
    if x is None:
        return None
    o, above = x.order, x.above.get(n)
    zero = asks_for_zero(batch, {n} if o.step == Step.NONE else set())
    first = min(x.waits, key=lambda w: (TURN[w.kind], w.n), default=None)
    note = notes.standing(Note.Kind.REASON, [o.ref]).get(o.ref)
    return {
        "order": head(o, batch.cutoff, first.key if first else "", zero),
        "step": o.step,
        "todo": _todo(x, today),
        "lines": _lines(x),
        "parts": [_named(p) for p in x.family[1:]],
        "partOf": _named(above) if above else None,
        "note": notes.shown(note) if note else None,
    }


def _named(o: Order) -> dict[str, Any]:
    return {"n": o.n, "ref": o.ref, "step": o.step}


# ------------------------------------------------------------------ reading


def _read(batch: Batch, n: int) -> Read | None:
    orders = Order.objects.filter(batch=batch)
    if not orders.filter(n=n).exists():
        return None
    children, parents = defaultdict(list), {}
    for parent, child in Part.objects.filter(batch=batch).order_by("n").values_list("parent_n", "child_n"):
        children[parent].append(child)
        parents[child] = parent
    family = _below(n, children)
    there = orders.in_bulk([(batch.pk, x) for x in {*family, *(parents[x] for x in family if x in parents)}])
    by_n = {o.n: o for o in there.values()}
    waits = list(Wait.objects.filter(batch=batch, order_n=n).order_by("n"))
    needs = list(Need.objects.filter(batch=batch, order_n__in=family).order_by("n"))
    asked = {x.material_n for x in needs} | {w.material_n for w in waits if w.material_n}
    out = Read(
        batch,
        by_n[n],
        [by_n[x] for x in family],
        {x: by_n[parents[x]] for x in family if x in parents},
        waits,
        needs,
        {m.n: m for m in Material.objects.filter(batch=batch, n__in=asked).defer("months")},
        {r.n: r for r in Receipt.objects.filter(batch=batch, n__in={w.receipt_n for w in waits if w.receipt_n})},
    )
    codes, refs = {m.code for m in out.materials.values()}, [o.ref for o in out.family]
    of_materials = Q(kind__in=[*Fault, DIFFER], code__in=codes)
    for f in Finding.objects.filter(of_materials | Q(kind__in=UNREAD, ref__in=refs), batch=batch).order_by("n"):
        if f.kind in UNREAD:
            out.unread[f.row].append(f)
        else:
            out.found[f.kind, f.code] = f
    return out


def _below(n: int, children: Mapping[int, Iterable[int]]) -> list[int]:
    """The order and every one that makes a part for it, each once even when the ties go round."""
    out = [n]
    for member in out:
        out += [child for child in children.get(member, ()) if child not in out]
    return out


# ------------------------------------------------------------------ the components


def _lines(x: Read) -> list[dict[str, Any]]:
    """The order's own first, then those of its parts orders, each in the order of the file. Two equal lines of one
    order are two lines (A13)."""
    to_check = {w.need_n: cause(w.key) for w in x.waits if w.kind == Kind.CHECK and w.need_n}
    by_order: dict[str, list[tuple[int, dict[str, Any]]]] = defaultdict(list)
    ref = {o.n: o.ref for o in x.family}
    for need in x.needs:
        m = x.materials[need.material_n]
        why = to_check.get(need.n)
        # Nothing was given out for a material with a fault: that is not known, and not zero.
        known = (lambda q: None) if m.fault else number
        line = {
            "code": m.code,
            "name": m.name,
            "uom": m.uom,
            "via": _via(x, ref[need.order_n]),
            "need": number(need.qty),
            "stock": known(need.from_stock),
            "overdue": known(need.from_overdue),
            "dated": known(need.from_dated),
            "late": known(need.late),
            "missing": known(need.uncovered),
            "last": need.last_usable,
            # Nobody can say when all of it is there, so the order has no day either (p12).
            "noDay": bool(why or need.from_overdue > 0 or need.uncovered > 0),
            "check": _check_material(x, why, m) if why else None,
        }
        by_order[ref[need.order_n]].append((need.n, line))
    for row, lacks in x.unread.items():
        line = {
            "code": lacks[0].code,
            "name": lacks[0].detail,
            "uom": "",
            "via": _via(x, lacks[0].ref),
            **dict.fromkeys(("need", "stock", "overdue", "dated", "late", "missing", "last")),
            "noDay": True,
            "check": _check_unread(lacks),
        }
        by_order[lacks[0].ref].append((row, line))
    return [line for o in x.family for _, line in sorted(by_order[o.ref], key=lambda pair: pair[0])]


def _via(x: Read, ref: str) -> str:
    """The parts order whose component it is; blank for the order's own."""
    return "" if ref == x.order.ref else ref


# ------------------------------------------------------------------ the faults


def _check(cause: str, file: str, row: int | None, *, ref: str = "", **said: str) -> dict[str, Any]:
    return {
        "cause": cause,
        "file": file,
        "row": row,
        "ref": ref,
        "deliveries": None,
        "stockReport": None,
        "next": f"{NEXT[cause].format(ref=ref, **said)} {AGAIN}" if cause in NEXT else "",
    }


def _check_material(x: Read, cause: str, m: Material) -> dict[str, Any]:
    f = x.found[cause, m.code]
    out = _check(cause, f.role, f.row, ref=f.ref, uom=m.uom, found=f.detail)
    if cause == DIFFER:
        out |= {"deliveries": number(m.received), "stockReport": number(m.control)}
    return out


def _check_unread(lacks: Collection[Finding]) -> dict[str, Any]:
    """A component without its quantity, unit, code or category: all that is missing in one sentence."""
    first, *_ = lacks
    what = " and its ".join(MISSING[f.kind] for f in lacks)
    said = f"A component of {first.ref} lacks its {what}. Fill in what is missing in Odoo, {AGAIN}"
    return _check(first.kind, first.role, first.row, ref=first.ref) | {"next": said}


# ------------------------------------------------------------------ what to do


def _todo(x: Read, today: date) -> list[dict[str, Any]]:
    """One entry for each thing to ask, and those that one answer settles stand together: first what the step says."""
    same: dict[tuple, list[Wait]] = defaultdict(list)
    for w in x.waits:
        same[w.key, w.kind, w.material_n, w.receipt_n].append(w)
    turn: dict[str, tuple[int, int]] = {}
    for (key, kind, *_), waits in same.items():
        turn[key] = min(turn.get(key, (9, 0)), (TURN[kind], waits[0].n))
    out = []
    for (key, kind, *_), waits in same.items():
        for entry in _asks(x, waits, today):
            due = entry["delivery"] and entry["delivery"]["due"]
            out.append(((turn[key], TURN[kind], due or date.min, waits[0].n), {"key": key, "kind": kind} | entry))
    return [entry for _, entry in sorted(out, key=lambda pair: pair[0])]


def _asks(x: Read, waits: list[Wait], today: date) -> list[dict[str, Any]]:
    """What is asked with these waits, which are one and the same thing for more than one line."""
    w, via = waits[0], {o.n: o for o in x.family}
    m, r = x.materials.get(w.material_n), x.receipts.get(w.receipt_n)
    blank = {
        "material": m.code if m else "",
        "name": m.name if m else "",
        "qty": number(sum((y.qty for y in waits), Decimal(0))) if w.qty is not None else None,
        "uom": m.uom if m else "",
        # What its release would add. More can be on hold than there is.
        "held": number(freed(m.on_hand, m.opening)) if m else None,
        # The last day it may arrive on; empty when that has passed: as soon as possible.
        "by": None,
        "supplier": w.supplier,
        "delivery": r and {"transfer": r.ref, "po": r.po, "row": r.n, "due": r.scheduled, "usable": r.usable},
        "days": (x.batch.cutoff - r.scheduled).days if r and r.overdue else None,
        "still": bool(r) and still_coming(r, x.batch.cutoff),
        "check": None,
    }
    o = via[w.via_n]
    if w.kind == Kind.START:
        return [blank | {"check": _check("start", ORDERS, o.n, ref=o.ref, above=x.above[o.n].ref)}]
    if w.kind != Kind.CHECK:
        return [blank | {"by": ask_for(min(s for y in waits if (s := via[y.via_n].start)), today)}]
    why = cause(w.key)
    if m:
        return [blank | {"check": _check_material(x, why, m)}]
    if why == "line_unread":
        lines = [lacks for lacks in x.unread.values() if lacks[0].ref == o.ref]
        return [blank | {"material": y[0].code, "name": y[0].detail, "check": _check_unread(y)} for y in lines]
    return [blank | {"check": _check(why, ORDERS, o.n, ref=o.ref)}]
