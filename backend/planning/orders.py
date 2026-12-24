"""The list of open orders: what a row shows, and what the filters of the page need. One answer for the whole page; it
reads what was worked out with the plan and works out nothing again (R014, R015, R020, R028)."""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Collection, Iterable
from datetime import date
from typing import Any

from engine.rules import DEFAULT_MONTHS, MAX_MONTHS, months_from, rank
from engine.steps import Kind, Step, still_needed

from . import notes, steps
from .models import Batch, Finding, Material, Need, Note, Order, Part, Receipt, Site, Wait
from .store import number
from .web import Stop, active, call, whole

# What holds an order, in the order of the steps (R020): the first one is what the row says to do.
TURN = {kind.value: i for i, kind in enumerate((Kind.CHECK, Kind.BUY, Kind.CONFIRM, Kind.ADVANCE, Kind.START))}
# A component that could not be read has no need. That it is there is said by what was found in the file.
UNREAD = ("no_category", "no_code", "no_quantity", "no_unit")


@call("GET")
def orders(request):
    site = with_steps(request.GET.get("revision"))
    months = whole(request.GET.get("months", DEFAULT_MONTHS), "months", 1, MAX_MONTHS)
    rows = order_rows(site.active, months, request.GET.get("material", "").strip())
    count = Counter(r["step"] for r in rows)
    return {
        "revision": site.revision,
        "months": months_from(site.active.cutoff, months),
        "steps": {step.value: count[step] for step in Step},
        "rows": rows,
    }


def with_steps(revision: Any) -> Site:
    """The plan in use, when it is known what its orders wait for. Else the page is told why there is nothing yet."""
    site = active(revision)
    standing = steps.standing(site.active)
    if standing == "pending":
        raise Stop(409, "steps_pending", "Nexus is working out what each order waits for. It takes a minute or two.")
    if standing == "never":
        raise Stop(
            409,
            "steps_never",
            "What the orders of this plan wait for could not be worked out from its files. Upload new files.",
        )
    return site


# ------------------------------------------------------------------ the rows


def order_rows(batch: Batch, months: int, material: str = "") -> list[dict[str, Any]]:
    """The earliest start first, then by number (R004); an order without a start stands last."""
    found = steps.in_period(batch, months)
    if material:
        found = found.filter(n__in=asking(batch, material))
    found = sorted(found, key=lambda o: (o.start or date.max, rank(o.ref) or (0, 0), o.ref))
    held = _held(batch)
    parents = dict(Part.objects.filter(batch=batch).values_list("child_n", "parent_n"))
    reasons = notes.standing(Note.Kind.REASON, Order.objects.filter(batch=batch).values("ref"))
    zero = asks_for_zero(batch, {o.n for o in found if o.step == Step.NONE})
    return [
        head(o, batch.cutoff, next((w["key"] for w in held.get(o.n, ())), ""), zero)
        | {
            "parentN": parents.get(o.n),
            "held": held.get(o.n, []),
            "note": notes.shown(reasons[o.ref]) if o.ref in reasons else None,
        }
        for o in found
    ]


def head(o: Order, cutoff: date, first: str, zero: Collection[int]) -> dict[str, Any]:
    """What the list and the panel both say of an order. What is not known is empty (R014). `first`: the key of the
    first thing that holds it. `zero`: the orders that ask for 0 of what they need."""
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
        "step": o.step,
        "status": o.status,
        "why": _why(o, first, zero),
        "ready": o.ready,
        "lateDays": o.late_days,
        "alone": o.alone,
    }


def _why(o: Order, first: str, zero: Collection[int]) -> str:
    """Why there is no day on which it can start, or no step: the first fault in the files, or what has no day."""
    if o.step == Step.NONE:
        return "zero" if o.n in zero else "no_material"
    if o.step == Step.CHECK:
        return cause(first)
    return {Step.BUY: "uncovered", Step.CONFIRM: "date_unconfirmed"}.get(o.step, "")


def cause(key: str) -> str:
    """The fault in the key of who has to put it right: `data:no_start:P/MO/1`."""
    return key.split(":", 2)[1]


def _held(batch: Batch) -> dict[int, list[dict[str, Any]]]:
    """By order: one entry for each thing it waits for. Who answers for more than one has one key."""
    materials = {m.n: m for m in Material.objects.filter(batch=batch).only("code", "name", "uom")}
    receipts = {r.n: r for r in Receipt.objects.filter(batch=batch).only("scheduled", "overdue")}
    out: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for w in sorted(Wait.objects.filter(batch=batch), key=lambda w: (TURN[w.kind], w.n)):
        m, r = materials.get(w.material_n), receipts.get(w.receipt_n)
        out[w.order_n].append(
            {
                "key": w.key,
                "kind": w.kind,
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


def asking(batch: Batch, code: str) -> set[int]:
    """The orders that ask for this code, in whatever unit, and those they make a part for (p18). Blanks at the ends
    and capitals do not matter."""
    materials = Material.objects.filter(batch=batch, code__iexact=code).values("n")
    out = set(Need.objects.filter(batch=batch, material_n__in=materials, qty__gt=0).values_list("order_n", flat=True))
    unread = Finding.objects.filter(batch=batch, kind__in=UNREAD, code__iexact=code).values("ref")
    out |= set(Order.objects.filter(batch=batch, ref__in=unread).values_list("n", flat=True))
    return above(out, Part.objects.filter(batch=batch).values_list("parent_n", "child_n"))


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
