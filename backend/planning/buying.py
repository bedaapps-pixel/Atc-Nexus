"""Procurement, from the server: every action of page 14, each in a row of its own (p19), the suppliers to call, and
the panels of a supplier and of a material (T055). Who waits is counted by `steps.answers`, a quantity to buy is the
one of Materials (`store.lines`), and what goes to a supplier or to purchasing is written here, so that the page and
the Excel file say the same."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from enum import StrEnum
from typing import Any

from django.db.models import Q
from django.utils import timezone

from engine.advice import Action, freed
from engine.model import ZERO
from engine.rules import STILL_COMING, ask_for
from engine.steps import material_key, still_coming, supplier_key

from .models import Batch, Material, Need, Note, Order, Receipt, Take, Wait
from .steps import Answer, answers, in_period
from .store import Line, lines, number
from .views import _day
from .web import Stop, call, months_of, with_steps

SOON = 30  # days from the day of the files: the orders that can start after an answer, near or later
NOT_NAMED = "Supplier not named"
UNASSIGNED = "Unassigned"  # nobody has ordered it, so it has no supplier (p14)
KINDS = ("still", "date", "earlier", "other")  # what is asked about a delivery, in the order of the message
DIFFERS = "data:incoming_differs:"  # the key of a material whose deliveries and stock report differ (C43)


class Do(StrEnum):
    """The actions of page 14, in its order."""

    PURCHASE = "purchase"
    EXPEDITE = "expedite"
    LATE = "late"
    HOLD = "hold"
    VERIFY = "verify"


def weight(a: Answer, cutoff: date) -> dict[str, Any]:
    """How much hangs on one answer. `throughParts`: who waits only with a component of a part, so that the others are
    the orders Materials counts."""
    starts = [s for s in a.orders.values() if s]
    return {
        "orders": len(a.orders),
        "throughParts": len(a.orders.keys() - a.own),
        "frees": len(a.frees),
        "soon": sum(1 for n in a.frees if (start := a.orders[n]) and (start - cutoff).days <= SOON),
        "first": min(starts, default=None),
    }


def most_first(row: Mapping[str, Any]) -> tuple:
    """Who lets the most orders start soon, then later, then who holds the most, then the earliest start."""
    return (
        -row["soon"],
        row["soon"] - row["frees"],
        -row["orders"],
        row["first"] or date.max,
        row["key"],
    )


# ------------------------------------------------------------------ whom to call


def origin(country: str) -> str:
    """R031. A name without a letter, “-” for one, is none."""
    name = " ".join(country.split()).casefold()
    if name in ("n/a", "unknown") or not any(c.isalpha() for c in name):
        return "unknown"
    return "local" if name == "saudi arabia" else "import"


def _from(lots: Iterable[Receipt]) -> dict[str, str]:
    """What the file says of a supplier, over all its rows. Two countries that do not agree are not decided here."""
    named: dict[str, str] = {}
    for r in lots:
        if origin(name := " ".join(r.country.split())) != "unknown":
            named.setdefault(name.casefold(), name)
    found = {origin(c) for c in named}
    return {"country": ", ".join(sorted(named.values())), "origin": found.pop() if len(found) == 1 else "unknown"}


def _kind(r: Receipt, a: Answer, cutoff: date) -> str:
    if r.overdue:
        return "still" if still_coming(r, cutoff) else "date"
    return "earlier" if r.n in a.deliveries else "other"


def _passed(kind: str, r: Receipt, today: date) -> bool:
    """To bring forward by the day of the files, and its own day has come since: nobody can ask for an earlier one."""
    return kind == "earlier" and r.scheduled <= today


def _in_turn(lots: Iterable[Receipt], a: Answer, cutoff: date) -> list[tuple[str, Receipt]]:
    """By what is asked. In each, first what orders wait for, then the earliest day."""
    asked = [(_kind(r, a, cutoff), r) for r in lots if r.counted]
    return sorted(asked, key=lambda x: (KINDS.index(x[0]), x[1].n not in a.waited, x[1].scheduled, x[1].n))


def calls(batch: Batch, found: Mapping[str, Answer]) -> list[dict[str, Any]]:
    """Every supplier with a late delivery or one to bring forward (R027). Who has the most late ones stands first,
    then who has the oldest (p17)."""
    asked = {key: a for key, a in found.items() if a.deliveries}
    lots: dict[str, list[Receipt]] = defaultdict(list)
    for r in Receipt.objects.filter(batch=batch).order_by("n"):
        lots[supplier_key(r)].append(r)
    marks = {
        note.about: {"at": note.at, "by": note.by.shown, "version": note.version}
        for note in Note.objects.filter(kind=Note.Kind.MESSAGE, about__in=asked).select_related("by")
    }
    out = []
    for key, a in asked.items():
        turn = _in_turn(lots[key], a, batch.cutoff)
        rows = [r for kind, r in turn if kind != "other"]
        kinds = [kind for kind, _ in turn]
        late = [r for r in rows if r.overdue]
        out.append(
            {
                "key": key,
                "supplier": a.supplier or NOT_NAMED,
                **_from(lots[key]),
                "dates": len(late),
                "still": kinds.count("still"),
                "earlier": kinds.count("earlier"),
                "others": kinds.count("other"),
                "oldest": max(((batch.cutoff - r.scheduled).days for r in late), default=None),
                **weight(a, batch.cutoff),
                "copied": marks.get(key),
                "pos": list(dict.fromkeys(r.po for r in rows if r.po)),
                "materials": [
                    {"code": code, "uom": uom, "name": name}
                    for (code, uom), name in {(r.code, r.uom): r.name for r in rows}.items()
                ],
            }
        )
    return sorted(out, key=lambda x: (-x["dates"], -(x["oldest"] or 0), x["first"] or date.max, x["key"]))


# ------------------------------------------------------------------ what to buy, what quality holds, what differs


def _buys(batch: Batch, months: int, found: Mapping[str, Answer]) -> list[tuple[Line, Decimal, Answer, date]]:
    """What Materials says to buy, in its quantity, who waits for it, and the first Start of those whose component it
    is. What has to arrive first stands first.

    Not while the figures differ (R033): Materials still says it when the stock report has an Incoming below zero and
    there is no delivery at all. The orders wait for a check there, and none waits for a purchase."""
    out = []
    for x in lines(batch.pk, months):
        qty = dict(x.advice.actions).get(Action.BUY)
        if qty is not None and (a := found.get(f"buy:{material_key(x)}")):
            out.append((x, qty, a, _first(a)))
    return sorted(out, key=lambda x: (x[3], x[0].code, x[0].uom))


def _first(a: Answer) -> date:
    """The first Start of those that wait with a component of their own. Each of them has one."""
    return min(start for n in a.own if (start := a.orders[n]))


def bought(batch: Batch, months: int, found: Mapping[str, Answer]) -> list[dict[str, Any]]:
    today = timezone.localdate()
    return [
        _material(x)
        | {
            "key": a.key,
            "qty": number(qty),
            "by": ask_for(needed, today),
            "held": number(freed(x.on_hand, x.opening)),  # what a release would add, as at an order
        }
        | weight(a, batch.cutoff)
        for x, qty, a, needed in _buys(batch, months, found)
    ]


def _material(x: Line) -> dict[str, Any]:
    return {"n": x.n, "code": x.code, "uom": x.uom, "name": x.name}


@dataclass(slots=True)
class Hold:
    """“Review hold” of Materials: what is short at the end of the worst month, and what of it the hold would cover."""

    line: Line
    short: Decimal
    relief: Decimal | None  # none: nothing is short at a month's end, and an order still waits
    orders: dict[int, date | None] = field(default_factory=dict)  # who waits for the material, and the Start of each


def _holds(batch: Batch, months: int, found: Mapping[str, Answer]) -> list[Hold]:
    rows = {
        x.n: Hold(x, max(ZERO, -x.advice.lowest), a[Action.HOLD])
        for x in lines(batch.pk, months)
        if Action.HOLD in (a := dict(x.advice.actions))
    }
    starts = {n: start for a in found.values() for n, start in a.orders.items()}
    waits = Wait.objects.filter(batch=batch, material_n__in=rows)
    for n, order in waits.values_list("material_n", "order_n"):
        if order in starts:
            rows[n].orders[order] = starts[order]
    return list(rows.values())


def held_back(holds: Iterable[Hold]) -> list[dict[str, Any]]:
    out = [
        _material(h.line)
        | {
            "held": number(h.line.held),
            "short": number(h.short),
            "relief": number(h.relief),
            "rest": number(h.short - (h.relief or ZERO)),
            "orders": len(h.orders),
            "first": min((s for s in h.orders.values() if s), default=None),
        }
        for h in holds
    ]
    return sorted(out, key=lambda x: (x["first"] or date.max, x["code"], x["uom"]))


def differing(batch: Batch, found: Mapping[str, Answer]) -> list[dict[str, Any]]:
    """What is not to be bought or brought forward until the two figures agree (C43, R033), and who waits for that."""
    wait = {a.material_n: a for key, a in found.items() if key.startswith(DIFFERS)}
    out = [
        {"n": m.n, "code": m.code, "uom": m.uom, "name": m.name, **_figures(m)}
        | {k: v for k, v in weight(wait[m.n], batch.cutoff).items() if k in ("orders", "first")}
        for m in Material.objects.filter(batch=batch, n__in=wait).only("code", "uom", "name", "received", "control")
    ]
    return sorted(out, key=lambda x: (x["first"] or date.max, x["code"], x["uom"]))


def _figures(m: Material) -> dict[str, float | None]:
    return {"deliveries": number(m.received), "stockReport": number(m.control)}


# ------------------------------------------------------------------ every action in a row of its own


def actions(
    batch: Batch,
    months: int,
    found: Mapping[str, Answer],
    suppliers: Iterable[Mapping[str, Any]],
    holds: Iterable[Hold],
) -> list[dict[str, Any]]:
    """The rows of Procurement (p14, p19): one for each delivery that is late or comes too late, supplier by supplier
    in the order of `calls`; then one for each material to buy, to ask quality about and to check.

    `qty` is the part that the orders of these months need, the same as on Materials; of a hold it is what the hold
    would cover, of totals to verify there is none. `orders` and `first` are those whose component it is, as on
    Materials: an order that waits only through its part is not among them."""
    today = timezone.localdate()
    return [
        *_on_deliveries(batch, months, found, suppliers, today),
        *(
            _row(Do.PURCHASE, material_key(x), _material(x), qty, len(a.own), needed)
            | {"supplier": UNASSIGNED, "target": ask_for(needed, today)}
            for x, qty, a, needed in _buys(batch, months, found)
        ),
        *sorted(_to_review(batch, months, holds), key=lambda x: (x["first"], x["code"], x["uom"])),
        *sorted(_to_verify(batch, found), key=lambda x: (x["first"], x["code"], x["uom"])),
    ]


def _row(
    do: Do, key: object, material: Mapping[str, Any], qty: Decimal | None, orders: int | None, first: date | None
) -> dict[str, Any]:
    """The fields every row has. What an action does not know stays empty."""
    return {
        "key": f"{do}:{key}",
        "action": do.value,
        **material,
        "qty": number(qty),
        "orders": orders,
        "first": first,
        **dict.fromkeys(("supplier", "supplierKey", "country", "origin", "po", "transfer", "row", "open")),
        **dict.fromkeys(("due", "usable", "target", "daysEarlier", "days")),
        "still": False,
        "passed": False,
        "hold": None,
        "check": None,
    }


def _on_deliveries(
    batch: Batch, months: int, found: Mapping[str, Answer], suppliers: Iterable[Mapping[str, Any]], today: date
) -> list[dict[str, Any]]:
    """One row for each line of the file. Every late one, also when nobody needs it; one in time for all is none."""
    lots: dict[str, list[Receipt]] = defaultdict(list)
    for r in Receipt.objects.filter(batch=batch, counted=True):
        lots[supplier_key(r)].append(r)
    asked = [
        (s, kind, r)
        for s in suppliers
        for kind, r in _in_turn(lots[s["key"]], found[s["key"]], batch.cutoff)
        if kind != "other"
    ]
    given = _given(batch, months, [r for *_, r in asked])
    faulty = {x.n for x in lines(batch.pk, months) if x.fault}
    out = []
    for s, kind, r in asked:
        to = given.get(r.n, {})
        if not r.overdue and not to:
            continue  # only a part that starts after these months needs it earlier
        first = min((start for start, _ in to.values()), default=None)
        target = None if r.overdue else ask_for(first, today)
        # Nothing is given out of a material with a fault: how much and to whom is not known, and not zero (R014).
        known = r.material_n not in faulty
        qty, orders = (sum((q for _, q in to.values()), ZERO), len(to)) if known else (None, None)
        material = {"n": r.material_n, "code": r.code, "uom": r.uom, "name": r.name}
        out.append(
            _row(Do.LATE if r.overdue else Do.EXPEDITE, r.n, material, qty, orders, first)
            | {"supplier": s["supplier"], "supplierKey": s["key"], "country": s["country"], "origin": s["origin"]}
            | {"po": r.po, "transfer": r.ref, "row": r.n, "open": number(r.qty), "due": r.scheduled}
            | {
                "usable": r.usable,
                "target": target,
                "daysEarlier": (r.scheduled - target).days if target else None,
                "days": (batch.cutoff - r.scheduled).days if r.overdue else None,
                "still": kind == "still",
                "passed": _passed(kind, r, today),
            }
        )
    return out


def _given(batch: Batch, months: int, lots: Sequence[Receipt]) -> dict[int, dict[int, tuple[date, Decimal]]]:
    """By delivery, what the orders of these months take of it, with their Start: of a late one everything, since it
    has no day; else what can be used only after the Start (p14)."""
    usable = {r.n: r.usable for r in lots}
    takes = Take.objects.filter(batch=batch, receipt_n__in=usable)
    takes = list(takes.values_list("receipt_n", "need_n", "qty"))
    order_of = dict(Need.objects.filter(batch=batch, n__in={n for _, n, _ in takes}).values_list("n", "order_n"))
    inside = in_period(batch, months).filter(n__in=set(order_of.values()))
    starts = dict(inside.values_list("n", "start"))
    out: dict[int, dict[int, tuple[date, Decimal]]] = defaultdict(dict)
    for lot, need, qty in takes:
        order = order_of[need]
        start = starts.get(order)
        if start and (usable[lot] is None or usable[lot] > start):
            _, before = out[lot].get(order, (start, ZERO))  # an order can ask for one material in two lines
            out[lot][order] = (start, before + qty)
    return out


def _to_review(batch: Batch, months: int, holds: Iterable[Hold]) -> list[dict[str, Any]]:
    """The hold never counts as supply. Who is counted misses some of the material, or hangs on a late delivery or on
    one that comes too late (p14). `adds` is what a release would add: more can be on hold than there is."""
    holds = {h.line.n: h for h in holds}
    exposed = Need.objects.filter(batch=batch, material_n__in=holds)
    exposed = exposed.filter(Q(uncovered__gt=0) | Q(late__gt=0) | Q(from_overdue__gt=0))
    exposed = list(exposed.values_list("material_n", "order_n"))
    starts = dict(in_period(batch, months).filter(n__in={n for _, n in exposed}).values_list("n", "start"))
    own: dict[int, dict[int, date]] = defaultdict(dict)
    for n, order in exposed:
        if start := starts.get(order):
            own[n][order] = start
    out = []
    for n, h in holds.items():
        x, relief = h.line, h.relief or ZERO
        worst = next(m.first for m in x.advice.months if m.closing == x.advice.lowest)
        out.append(
            _row(Do.HOLD, material_key(x), _material(x), relief, len(own[n]), min(own[n].values()))
            | {
                "hold": {
                    "held": number(x.held),
                    "adds": number(freed(x.on_hand, x.opening)),
                    "month": worst if h.short else None,
                    "short": number(h.short),
                    "relief": number(relief),
                    "rest": number(h.short - relief),
                }
            }
        )
    return out


def _to_verify(batch: Batch, found: Mapping[str, Answer]) -> list[dict[str, Any]]:
    """Both totals and what they are made of. Neither buying nor an earlier day is advised for it (C43, R033)."""
    touched = {a.material_n: a for key, a in found.items() if key.startswith(DIFFERS) and a.own}
    refs = Order.objects.filter(batch=batch, n__in={n for a in touched.values() for n in a.own})
    refs = dict(refs.values_list("n", "ref"))
    lots: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for r in Receipt.objects.filter(batch=batch, counted=True, material_n__in=touched).order_by("scheduled", "n"):
        lots[r.material_n].append(
            {"transfer": r.ref, "po": r.po, "row": r.n, "open": number(r.qty), "due": r.scheduled}
        )
    out = []
    for m in Material.objects.filter(batch=batch, n__in=touched).only("code", "uom", "name", "received", "control"):
        a = touched[m.n]
        material = {"n": m.n, "code": m.code, "uom": m.uom, "name": m.name}
        orders = sorted((a.orders[n], n) for n in a.own)
        out.append(
            _row(Do.VERIFY, material_key(m), material, None, len(orders), orders[0][0])
            | {
                "check": {
                    **_figures(m),
                    "difference": number(m.received - m.control),
                    "orders": [{"n": n, "ref": refs[n], "start": start} for start, n in orders],
                    "receipts": lots[m.n],
                }
            }
        )
    return out


def counts(rows: Sequence[Mapping[str, Any]]) -> dict[str, dict[str, int]]:
    """For each action its rows, and its pairs of material and unit, in which Overview counts (p14, p17). A pair can
    stand under several actions, so those of `all` are fewer than the others together."""
    of = {do.value: [x for x in rows if x["action"] == do] for do in Do} | {"all": rows}
    return {k: {"rows": len(some), "pairs": len({(x["code"], x["uom"]) for x in some})} for k, some in of.items()}


@call("GET")
def buying(request):
    batch, months = with_steps(request.GET.get("revision")).active, months_of(request)
    found = answers(batch, months)
    suppliers, holds = calls(batch, found), _holds(batch, months, found)
    rows = actions(batch, months, found, suppliers, holds)
    return {
        "actions": rows,
        "counts": counts(rows),
        "calls": suppliers,
        "buy": bought(batch, months, found),
        "hold": held_back(holds),
        "check": differing(batch, found),
    }


# ------------------------------------------------------------------ one supplier


@call("GET")
def supplier(request):
    batch, months = with_steps(request.GET.get("revision")).active, months_of(request)
    key = request.GET.get("key", "")
    found = answers(batch, months)
    a = found.get(key)
    if a is None or not a.deliveries:
        raise Stop(404, "gone", "There is nothing to ask this supplier for in the plan in use.")
    materials = {x.n: x for x in lines(batch.pk, months)}
    rows = _deliveries(batch, months, a, found, materials)
    return {
        "message": message(a.supplier, rows),
        "deliveries": [_out(x) for x in rows],
        "orders": _waiting(batch, a, materials),
    }


def _deliveries(
    batch: Batch, months: int, a: Answer, found: Mapping[str, Answer], materials: Mapping[int, Line]
) -> list[dict[str, Any]]:
    """Every delivery of the supplier that counts. Quantities are still exact here."""
    lots = [r for r in Receipt.objects.filter(batch=batch, supplier=a.supplier) if supplier_key(r) == a.key]
    serves = _serves(batch, months, a, lots)
    differ = Material.objects.filter(batch=batch, n__in={r.material_n for r in lots if r.material_n})
    differ = {
        m.n: _figures(m)
        for m in differ.only("code", "uom", "received", "control")
        if DIFFERS + material_key(m) in found
    }
    today, out = timezone.localdate(), []
    for kind, r in _in_turn(lots, a, batch.cutoff):
        to = serves.get(r.n, [])
        first = min((x["start"] for x in to if x["waits"]), default=None)
        target = ask_for(first, today) if first else None
        faulty = r.material_n in materials and materials[r.material_n].fault
        out.append(
            {
                "transfer": r.ref,
                "po": r.po,
                "row": r.n,
                "material": r.code,
                "name": r.name,
                "uom": r.uom,
                "open": r.qty,
                # Nothing is given out of a material with a fault: that is not known, and not zero (R014).
                "needed": None if faulty else sum((x["qty"] for x in to if x["waits"]), ZERO),
                "due": r.scheduled,
                "days": (batch.cutoff - r.scheduled).days if r.overdue else None,
                "usable": r.usable,
                "target": target,
                "daysEarlier": (r.scheduled - target).days if target and not r.overdue else None,
                "kind": kind,
                "passed": _passed(kind, r, today),
                "check": differ.get(r.material_n),
                "serves": to,
            }
        )
    return out


def _serves(batch: Batch, months: int, a: Answer, lots: Iterable[Receipt]) -> dict[int, list[dict[str, Any]]]:
    """The orders each delivery goes to, in their turn, with the quantity of each: those of these months, as on
    Materials, and a part that starts later when an order of these months waits for it. `waits`: it comes too late for
    this one, or nobody knows when."""
    by_material = {r.material_n for r in lots if r.material_n}
    takes = Take.objects.filter(batch=batch, material_n__in=by_material, receipt_n__in=[r.n for r in lots])
    given = list(takes.values_list("receipt_n", "need_n", "qty"))
    wait = Wait.objects.filter(batch=batch, key=a.key, order_n__in=list(a.orders))
    late = set(wait.values_list("receipt_n", "need_n"))
    needs = Need.objects.filter(batch=batch, n__in={need for _, need, _ in given})
    order_of = {n: (place, order) for n, order, place in needs.values_list("n", "order_n", "place")}
    named = Order.objects.filter(batch=batch, n__in={order for _, order in order_of.values()})
    orders = {n: (ref, start) for n, ref, start in named.values_list("n", "ref", "start")}
    inside = set(in_period(batch, months).filter(n__in=orders).values_list("n", flat=True))
    out: dict[int, dict[int, dict[str, Any]]] = defaultdict(dict)
    for lot, need, qty in sorted(given, key=lambda x: order_of[x[1]][0]):
        order, waits = order_of[need][1], (lot, need) in late
        if order not in inside and not waits:
            continue
        ref, start = orders[order]
        x = out[lot].setdefault(order, {"ref": ref, "start": start, "qty": ZERO, "waits": waits})
        x["qty"] += qty  # an order can ask for one material in two lines
    return {lot: list(x.values()) for lot, x in out.items()}


def _out(x: dict[str, Any]) -> dict[str, Any]:
    serves = [{"ref": s["ref"], "qty": number(s["qty"]), "waits": s["waits"]} for s in x["serves"]]
    return x | {"open": number(x["open"]), "needed": number(x["needed"]), "serves": serves}


def _waiting(batch: Batch, a: Answer, materials: Mapping[int, Line]) -> list[dict[str, Any]]:
    """The orders that wait for this answer, the earliest start first, and what else holds each of them."""
    order_ns = list(a.orders)
    refs = dict(Order.objects.filter(batch=batch, n__in=order_ns).values_list("n", "ref"))
    also: dict[int, dict[str, str]] = defaultdict(dict)
    others = Wait.objects.filter(batch=batch, order_n__in=order_ns).exclude(key=a.key).order_by("n")
    parts = set(others.filter(material_n=None).values_list("via_n", flat=True))
    parts = dict(Order.objects.filter(batch=batch, n__in=parts).values_list("n", "ref"))
    for order, via, key, who, material, receipt in others.values_list(
        "order_n", "via_n", "key", "supplier", "material_n", "receipt_n"
    ):
        also[order][key] = (who or NOT_NAMED) if receipt else materials[material].code if material else parts[via]
    return [
        {
            "n": n,
            "ref": refs[n],
            "start": start,
            "through": n not in a.own,
            "also": [{"key": key, "name": name} for key, name in also[n].items()],
        }
        for n, start in sorted(a.orders.items(), key=lambda x: (x[1] or date.max, x[0]))
    ]


# ------------------------------------------------------------------ one material to buy


@call("GET")
def to_buy(request, n: int):
    batch, months = with_steps(request.GET.get("revision")).active, months_of(request)
    found = answers(batch, months)
    row = next((x for x in bought(batch, months, found) if x["n"] == n), None)
    if row is None:
        raise Stop(404, "gone", "There is nothing to buy of this material in these months.")
    materials = {x.n: x for x in lines(batch.pk, months)}
    a = found[row["key"]]
    each: dict[int, Decimal] = defaultdict(Decimal)
    for order, qty in Wait.objects.filter(batch=batch, key=a.key).values_list("order_n", "qty"):
        each[order] += qty
    qty = dict(materials[n].advice.actions)[Action.BUY]
    return {
        "request": f"{row['code']}  {row['name']}\nQuantity: {quantity(qty)} {row['uom']}\nNeeded {_by(row['by'])}",
        "qty": row["qty"],
        "by": row["by"],
        "held": row["held"],
        "orders": [x | {"qty": number(each[x["n"]])} for x in _waiting(batch, a, materials)],
    }


# ------------------------------------------------------------------ the words that are sent


def quantity(q: Decimal) -> str:
    """As the page writes it (frontend/src/quantity.ts): up to two decimals, and never nothing for a little."""
    if 0 < q < Decimal("0.005"):
        return "< 0.01"
    text = f"{q.quantize(Decimal('0.01'), ROUND_HALF_UP):,f}"
    return text.rstrip("0").rstrip(".")


def _by(day: date | None) -> str:
    return f"by {_day(day)}" if day else "as soon as possible"


def message(name: str, rows: Iterable[Mapping[str, Any]]) -> str:
    """What is asked of one supplier. No order number of the plant, no stock and no other supplier (T062)."""
    heads = {
        "still": f"These are more than {STILL_COMING} days late. Are they still coming, and when?",
        "date": "Please give us a new delivery date for:",
        "passed": "These were due by today. Have they left, and when do they arrive?",
        "earlier": "Please deliver earlier than planned:",
    }
    parts = [f"Dear {name or 'supplier'},"]
    for kind, head in heads.items():
        if of := [f"- {_item(x)}" for x in rows if _part(x) == kind]:
            parts.append("\n".join([head, *of]))
    return "\n\n".join([*parts, "Thank you."])


def _part(x: Mapping[str, Any]) -> str:
    return "passed" if x["passed"] else x["kind"]


def _item(x: Mapping[str, Any]) -> str:
    named = ", ".join(filter(None, (x["material"], x["name"])))
    what = f"{x['po'] or x['transfer']}: {named}, {quantity(x['open'])} {x['uom']}"
    if _part(x) != "earlier":
        return f"{what}, was due {_day(x['due'])}"
    part = f"{quantity(x['needed'])} {x['uom']} of it " if x["needed"] < x["open"] else ""
    return f"{what}, due {_day(x['due'])}, {part}needed {_by(x['target'])}"
