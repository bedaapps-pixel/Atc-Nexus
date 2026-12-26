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
from engine.model import Fault, Status
from engine.rules import ask_for
from engine.steps import Kind, still_coming, supplier_key
from engine.workbooks import ORDERS

from . import deductions, notes
from .models import Batch, Finding, Material, Need, Note, Order, Part, Receipt, Take, Wait
from .orders import UNREAD, asks_for_zero, cause, head, turn
from .store import number
from .web import Stop, call, with_steps

DIFFER = "incoming_differs"
AGAIN = "then upload the files again."
LAST = (9,)  # the turn of a line that holds nothing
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


@call("GET", right="read")
def order(request, n: int):
    site = with_steps(request.GET.get("revision"))
    detail = order_detail(site.active, n, timezone.localdate())
    if detail is None:
        raise Stop(404, "gone", "This order is not in the plan.")
    return detail | {"revision": site.revision}


@call("GET", right="read")
def order_map(request, n: int):
    """The same answer with what the drawing of an order needs beside it: what each delivery gives, and which order a
    part is made for."""
    site = with_steps(request.GET.get("revision"))
    x = _read(site.active, n)
    if x is None:
        raise Stop(404, "gone", "This order is not in the plan.")
    gives = {"gives": _gives(x), "ties": [{"ref": o.ref, "to": x.above[o.n].ref} for o in x.family[1:]]}
    return _detail(x, timezone.localdate()) | gives | {"revision": site.revision}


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
    turns: dict[int, tuple[int, int, int]] = field(init=False)  # by the `n` of a wait, which stand in this order
    found: dict[tuple[str, str], Finding] = field(default_factory=dict)  # faults of a material, by kind and code
    # By the row of the component: what it lacks. It cannot be read, so it is no need.
    unread: dict[int, list[Finding]] = field(default_factory=lambda: defaultdict(list))

    def __post_init__(self) -> None:
        lines = {need.n: need.status for need in self.needs}
        self.turns = {w.n: turn(w.kind, lines.get(w.need_n), w.n) for w in self.waits}
        self.waits.sort(key=lambda w: self.turns[w.n])


def order_detail(batch: Batch, n: int, today: date) -> dict[str, Any] | None:
    x = _read(batch, n)
    return _detail(x, today) if x else None


def _detail(x: Read, today: date) -> dict[str, Any]:
    batch, n = x.batch, x.order.n
    o, above = x.order, x.above.get(n)
    zero = asks_for_zero(batch, {n} if o.status == Status.NONE else set())
    beside = [p.n for p in (*x.family, above) if p]
    undated = set(
        Wait.objects.filter(batch=batch, kind=Kind.CONFIRM, order_n__in=beside).values_list("order_n", flat=True)
    )
    note = notes.standing(Note.Kind.REASON, [o.ref]).get(o.ref)
    return {
        "order": head(
            o, batch.cutoff, [{"key": w.key, "kind": w.kind} for w in x.waits], zero, deductions.with_whom(batch)
        ),
        "todo": _todo(x, today),
        "lines": _lines(x),
        # The order itself or parts of it: what they ask for is not kept with the plan, so no line of them is there.
        "noStart": [m.ref for m in x.family if _no_start(m)],
        "parts": [_named(p, undated) for p in x.family[1:]],
        "partOf": _named(above, undated) if above else None,
        "note": notes.shown(note) if note else None,
    }


def _named(o: Order, undated: Collection[int]) -> dict[str, Any]:
    """`undated`: those that wait for the new date of a late delivery, as the list says it (`orders.head`)."""
    unconfirmed = o.status == Status.DATA and o.n in undated
    return {"n": o.n, "ref": o.ref, "sec": o.sec, "status": o.status, "unconfirmed": unconfirmed}


def _no_start(o: Order) -> bool:
    """It has components, and nobody knows when they are needed. The lines that cannot be read are known all the same,
    and alone they would look like all it asks for."""
    return o.start is None and "no_start" in o.reasons


# ------------------------------------------------------------------ reading


def _read(batch: Batch, n: int) -> Read | None:
    orders = Order.objects.filter(batch=batch)
    if not orders.filter(n=n).exists():
        return None
    children, parents = defaultdict(list), {}
    for parent, child in Part.objects.filter(batch=batch).order_by("n").values_list("parent_n", "child_n"):
        children[parent].append(child)
        parents[child] = parent
    family = below(n, children)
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
    codes, refs = {m.code for m in out.materials.values()}, [o.ref for o in out.family if not _no_start(o)]
    of_materials = Q(kind__in=[*Fault, DIFFER], code__in=codes)
    for f in Finding.shown.filter(of_materials | Q(kind__in=UNREAD, ref__in=refs), batch=batch).order_by("n"):
        if f.kind in UNREAD:
            out.unread[f.row].append(f)
        else:
            out.found[f.kind, f.code] = f
    return out


def below(n: int, children: Mapping[int, Iterable[int]]) -> list[int]:
    """The order and every one that makes a part for it, each once even when the ties go round."""
    out = [n]
    for member in out:
        out += [child for child in children.get(member, ()) if child not in out]
    return out


# ------------------------------------------------------------------ the components


def _lines(x: Read) -> list[dict[str, Any]]:
    """First what holds the order, in turn (p18). Then the rest: the order's own, then those of its parts orders, each
    in the order of the file. Two equal lines of one order are two lines (A13). None of an excluded material: only how
    many of them there are is said, at the order (`leftOut`, R043)."""
    holds: dict[int, tuple[int, int, int]] = {}
    for w in x.waits:
        if w.need_n:
            holds.setdefault(w.need_n, x.turns[w.n])  # the most severe of a line comes first
    unread = {w.via_n: x.turns[w.n] for w in x.waits if cause(w.key) == "line_unread"}
    to_check = {w.need_n: cause(w.key) for w in x.waits if w.kind == Kind.CHECK and w.need_n}
    place = {o.n: i for i, o in enumerate(x.family)}
    ref, at = {o.n: o.ref for o in x.family}, {o.ref: o.n for o in x.family}
    off = deductions.by_row(x.batch) if any(need.off > 0 for need in x.needs) else {}
    out: list[tuple[tuple, dict[str, Any]]] = []
    for need in x.needs:
        m = x.materials[need.material_n]
        if m.excluded:
            continue
        why = to_check.get(need.n)
        # Nothing was given out for a material with a fault: that is not known, and not zero.
        known = (lambda q: None) if m.fault else number
        line = {
            "row": need.n,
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
            "holds": need.n in holds,
            "status": need.status,
            "check": _check_material(x, why, m) if why else None,
        }
        if need.n in off:
            line["off"] = [{"qty": number(t.qty), "with": t.keep} for t in off[need.n]]
        out.append(((holds.get(need.n, LAST), place[need.order_n], need.n), line))
    for row, lacks in x.unread.items():
        o = at[lacks[0].ref]
        if o not in unread:
            continue  # it holds nothing, whatever it lacks: its material is excluded (R042)
        line = {
            "row": row,
            "code": lacks[0].code,
            "name": lacks[0].detail,
            "uom": "",
            "via": _via(x, lacks[0].ref),
            **dict.fromkeys(("need", "stock", "overdue", "dated", "late", "missing", "last")),
            "noDay": True,
            "holds": True,
            "status": Status.DATA,
            "check": _check_unread(lacks),
        }
        out.append(((unread[o], place[o], row), line))
    return [line for _, line in sorted(out, key=lambda pair: pair[0])]


def _first_start(x: Read, o: Order) -> date:
    """The earliest start from this part up to the order that is read: what is made for it has to be there by then."""
    first, been = o.start or date.max, set[int]()
    while o.n != x.order.n and o.n not in been:  # a file can tie orders in a ring
        been.add(o.n)
        o = x.above[o.n]
        first = min(first, o.start or date.max)
    return first


def _gives(x: Read) -> list[dict[str, Any]]:
    """What a delivery gives to a component of this order or of its parts: the ledger of the plan, in the order of the
    components. `late`: it comes after the start of the part or of an order above it (R022), or nobody knows when.
    `waits`: the order waits for it as well. It does not where the files disagree: nobody is asked for
    an earlier day then. None of an excluded material (R042)."""
    first = {o.n: _first_start(x, o) for o in x.family}
    needs = {need.n: first[need.order_n] for need in x.needs}
    shown = {n for n, m in x.materials.items() if not m.excluded}
    takes = Take.objects.filter(batch=x.batch, material_n__in=shown, need_n__in=needs)
    given = sorted(takes.values_list("need_n", "receipt_n", "qty"))
    others = {receipt for _, receipt, _ in given} - x.receipts.keys()  # those it waits for are read already
    receipts = x.receipts | {r.n: r for r in Receipt.objects.filter(batch=x.batch, n__in=others)}
    waits = {(w.need_n, w.receipt_n) for w in x.waits if w.receipt_n}
    return [
        {
            "row": need,  # of the component, as in `lines`
            "key": supplier_key(r := receipts[receipt]),
            "supplier": r.supplier,
            "transfer": r.ref,
            "po": r.po,
            "due": r.scheduled,
            "usable": r.usable,
            "days": (x.batch.cutoff - r.scheduled).days if r.overdue else None,
            "qty": number(qty),
            "late": r.usable is None or r.usable > needs[need],
            "waits": (need, receipt) in waits,
        }
        for need, receipt, qty in given
    ]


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
    """One entry for each thing to ask, first what holds the order most. Those that one answer settles
    stand together."""
    same: dict[tuple, list[Wait]] = defaultdict(list)
    for w in x.waits:
        same[w.key, w.kind, w.material_n, w.receipt_n].append(w)
    first: dict[str, tuple[int, int, int]] = {}  # the waits stand in turn, so a key begins with its first
    for w in x.waits:
        first.setdefault(w.key, x.turns[w.n])
    out = []
    for (key, kind, *_), waits in same.items():
        severity, kind_turn, n = x.turns[waits[0].n]
        for entry in _asks(x, waits, today):
            due = entry["delivery"] and entry["delivery"]["due"]
            out.append(((first[key], severity, kind_turn, due or date.min, n), {"key": key, "kind": kind} | entry))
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
        # Too late to bring it forward: its day has come since the files were made. Has it left, when does it arrive?
        "come": w.kind == Kind.ADVANCE and r.scheduled <= today,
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
