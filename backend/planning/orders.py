"""The list of open orders: what a row shows, and what the filters of the page need. One answer for the whole page; it
reads what was worked out with the plan and works out nothing again (R014, R015, R020, R028)."""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Collection, Iterable, Mapping, Sequence
from datetime import date
from typing import Any

from django.db.models import OuterRef, Subquery

from engine import allocate
from engine.model import SEVERITY, Status
from engine.steps import Kind, still_needed

from . import deductions, notes, steps
from .models import Batch, Finding, Material, Need, Note, Order, Part, Receipt, Wait
from .once import once
from .periods import firsts_of, range_of
from .search import LEAST, typed, wanted
from .store import number
from .web import call, with_steps

# What holds an order with lines that are equally severe: what is to be put right first, then what is to be bought.
TURN = {kind.value: i for i, kind in enumerate((Kind.CHECK, Kind.BUY, Kind.CONFIRM, Kind.ADVANCE, Kind.START))}
# What an entry of `_held` says of the thing itself: all but how much of it, and the row that asks.
THING = ("key", "kind", "cause", "material", "name", "supplier", "uom", "due", "days")
# A component that could not be read has no need. That it is there is said by what was found in the file.
UNREAD = ("no_category", "no_code", "no_quantity", "no_unit")


@call("GET", right="read")
@once("notes", "names", "twice")
def orders(request):
    site = with_steps(request.GET.get("revision"))
    months, skip = range_of(request.GET, site.active.cutoff)
    material = request.GET.get("material", "").strip()
    rows = order_rows(site.active, months, material, skip, request.GET.get("ref", "").strip())
    count = Counter(r["status"] for r in rows)
    return {
        "revision": site.revision,
        "months": firsts_of(site.active.cutoff, months, skip),
        "states": {state.value: count[state] for state in Status},
        "unconfirmed": sum(r["unconfirmed"] for r in rows),
        "notSearched": _not_searched(site.active, rows) if material else 0,
    } | (packed(rows) if request.GET.get("packed") == "1" else {"rows": rows})


def packed(rows: Iterable[Mapping[str, Any]]) -> dict[str, Any]:
    """The same rows on the line: what holds hundreds of orders is said once, in `things`, and each order has the
    places there with its own quantity after each. Half as much is sent. Pages that were opened before a release go on
    asking without `packed` and get the rows whole."""
    things: dict[tuple, int] = {}
    out = []
    for row in rows:
        held = []
        for h in row["held"]:
            of = tuple(h[k] for k in THING)
            held += things.setdefault(of, len(things)), h["qty"]
        out.append({**row, "held": held})
    return {"things": [dict(zip(THING, of, strict=True)) for of in things], "rows": out}


# ------------------------------------------------------------------ the rows


def order_rows(
    batch: Batch, months: int, material: str = "", skip: int = 0, ref: str = "", refs: Collection[str] | None = None
) -> list[dict[str, Any]]:
    """The earliest start first, then by number (R004); an order without a start stands last. `ref`: this one alone.
    `refs`: these alone, whenever they start."""
    found = steps.in_period(batch, months, skip) if refs is None else Order.objects.filter(batch=batch, ref__in=refs)
    if ref:
        found = found.filter(ref=ref)
    if material:
        found = found.filter(n__in=asking(batch, material))
    return rows_of(batch, sorted(found, key=allocate.turn))


def rows_of(batch: Batch, found: Collection[Order]) -> list[dict[str, Any]]:
    """The rows of these orders, in the turn they come in."""
    held = _held(batch, [o.n for o in found])
    parents = dict(Part.objects.filter(batch=batch).values_list("child_n", "parent_n"))
    reasons = notes.standing(Note.Kind.REASON, Order.objects.filter(batch=batch).values("ref"))
    zero = asks_for_zero(batch, {o.n for o in found if o.status == Status.NONE})
    twice = deductions.with_whom(batch)
    return [
        head(o, batch.cutoff, waits := held.get(o.n, []), zero, twice)
        | {
            "parentN": parents.get(o.n),
            "held": waits,
            "note": notes.shown(reasons[o.ref]) if o.ref in reasons else None,
        }
        for o in found
    ]


def head(
    o: Order,
    cutoff: date,
    held: Sequence[Mapping[str, Any]],
    zero: Collection[int],
    twice: Mapping[int, Sequence[str]],
) -> dict[str, Any]:
    """What the list and the panel both say of an order. What is not known is empty (R014). `held`: what holds it, in
    turn, with its `kind` and its `key`. `zero`: the orders that ask for 0 of what they need. `twice`: with which others
    something of an order is written twice and was taken off it (R046); said only where that is so."""
    return {
        "n": o.n,
        "ref": o.ref,
        "start": o.start,
        # Days since the Start on the day of the files; 0 on the day itself, empty before it.
        "passed": (cutoff - o.start).days if o.start and o.start <= cutoff else None,
        "old": still_needed(o.start, cutoff),
        "product": o.product,
        "sec": o.sec,
        "secFrom": o.sec_from,
        "group": o.group,
        "qty": number(o.qty),
        "uom": o.uom,
        "state": o.state,
        "soLine": o.so_line,
        "status": o.status,
        # Inside Data Issue: it waits for the new date of a late delivery (C24, p17), alone or beside a fault.
        "unconfirmed": o.status == Status.DATA and any(w["kind"] == Kind.CONFIRM for w in held),
        "why": _why(o, held, zero),
        # How many of its materials, and of those of its parts, are excluded (R043).
        "leftOut": o.left_out or 0,
        "ready": o.ready,
        "lateDays": o.late_days,
        "alone": o.alone,
    } | ({"twiceWith": twice[o.n]} if o.n in twice else {})


def _why(o: Order, held: Sequence[Mapping[str, Any]], zero: Collection[int]) -> str:
    """Why there is no day on which it can start: what holds it first, a fault in the files by its name. Empty where
    there is a day."""
    if o.status == Status.NONE:
        if twice := next((x for x in ("written_twice", "twice_left_out") if x in o.reasons), ""):
            return twice
        return "left_out" if o.left_out else "zero" if o.n in zero else "no_material"
    if o.status not in (Status.DATA, Status.SHORT):
        return ""
    return cause(held[0]["key"]) or ("date_unconfirmed" if o.status == Status.DATA else "uncovered")


def cause(key: str) -> str:
    """The fault in the key of who has to put it right, `data:no_start:P/MO/1`. Empty for every other key."""
    what, _, rest = key.partition(":")
    return rest.partition(":")[0] if what == "data" else ""


def turn(kind: str, line: str | None, n: int) -> tuple[int, int, int]:
    """What holds an order most stands first: by the state of the line it is about (p12), so that the first thing is
    always one that gives the order its state. `line`: that state, none for what is about a whole order. `n`: of the
    wait."""
    if kind == Kind.START:
        state = Status.LATE
    elif kind == Kind.CHECK and line != Status.SHORT:  # figures that differ can stand at a line that is in time
        state = Status.DATA
    else:
        state = line
    return SEVERITY[state], TURN[kind], n


def _held(batch: Batch, orders: Collection[int]) -> dict[int, list[dict[str, Any]]]:
    """By order: one entry for each thing it waits for. Who answers for more than one has one key."""
    out: dict[int, list[dict[str, Any]]] = defaultdict(list)
    line = Need.objects.filter(batch=batch, n=OuterRef("need_n")).values("status")
    waits = Wait.objects.filter(batch=batch, order_n__in=orders).annotate(line=Subquery(line))
    rows = list(
        waits.values_list(
            "order_n", "n", "kind", "key", "material_n", "receipt_n", "supplier", "qty", "line", "need_n", named=True
        )
    )
    # Only those that are named: a page asks for five orders too.
    asked = Material.objects.filter(batch=batch, n__in={w.material_n for w in rows})
    materials = {m.n: m for m in asked.only("code", "name", "uom")}
    late = Receipt.objects.filter(batch=batch, n__in={w.receipt_n for w in rows})
    receipts = {r.n: r for r in late.only("scheduled", "overdue")}
    for w in sorted(rows, key=lambda w: turn(w.kind, w.line, w.n)):
        m, r = materials.get(w.material_n), receipts.get(w.receipt_n)
        out[w.order_n].append(
            {
                "key": w.key,
                "kind": w.kind,
                "cause": cause(w.key),
                "row": w.need_n,  # of the component in the file (C4). None: it is about an order
                "material": m.code if m else "",
                "name": m.name if m else "",
                "supplier": w.supplier,
                "qty": number(w.qty),
                "uom": m.uom if m else "",
                "due": r and r.scheduled,
                "days": (batch.cutoff - r.scheduled).days if r and r.overdue else None,
            }
        )
    return out


def asks_for_zero(batch: Batch, none: Collection[int]) -> set[int]:
    """Those of them that have a raw material or a consumable, and ask for 0 of it."""
    return set(Need.objects.filter(batch=batch, order_n__in=none).values_list("order_n", flat=True)) if none else set()


# ------------------------------------------------------------------ the search by component


def asking(batch: Batch, text: str) -> set[int]:
    """The orders that ask for a component with this in its code, in whatever unit, and those they make a part for
    (p18). One letter alone is looked for as a whole code. What an order without a Start asks for is not kept with the
    plan: `_not_searched`."""
    whole, words = typed(text), wanted(text)

    def fits(code: str) -> bool:
        return words(code) if len(whole) >= LEAST else typed(code) == whole

    materials = Material.shown.filter(batch=batch).values_list("n", "code")
    materials = [n for n, code in materials if fits(code)]
    out = set(Need.objects.filter(batch=batch, material_n__in=materials, qty__gt=0).values_list("order_n", flat=True))
    unread = Finding.shown.filter(batch=batch, kind__in=UNREAD).exclude(code="").values_list("ref", "code")
    unread = {ref for ref, code in unread if fits(code)}
    out |= set(Order.objects.filter(batch=batch, ref__in=unread, start__isnull=False).values_list("n", flat=True))
    return above(out, Part.objects.filter(batch=batch).values_list("parent_n", "child_n"))


def _not_searched(batch: Batch, rows: Iterable[Mapping[str, Any]]) -> int:
    """How many orders have components that nobody looked at, because they have no Start. They are in every period."""
    unknown = Order.objects.filter(batch=batch).filter(start=None, reasons__contains=["no_start"])
    return len(set(unknown.values_list("n", flat=True)) - {r["n"] for r in rows})


def above(orders: Iterable[int], pairs: Iterable[tuple[int, int]]) -> set[int]:
    """These orders and every one they are a part of, on every level."""
    parents = defaultdict(list)
    for parent, child in pairs:
        parents[child].append(parent)
    out = set(orders)
    look = list(out)
    for n in look:
        for parent in parents[n]:
            if parent not in out:
                out.add(parent)
                look.append(parent)
    return out
