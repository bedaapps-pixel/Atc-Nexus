"""Procurement, from the server: every action of page 14, each in a row of its own (p19), the suppliers to call, and
the panels of a supplier and of a material (T055). Who waits is counted by `steps.answers`, a quantity to buy is the
one of Material Explorer (`store.lines`), and what goes to a supplier or to purchasing is written here, so that the
page and the Excel file say the same."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Iterable, Mapping, Sequence
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from enum import StrEnum
from typing import Any

from django.utils import timezone

from engine.advice import Action, freed, release
from engine.model import ZERO
from engine.rules import STILL_COMING, ask_for
from engine.steps import is_late, material_key, still_coming, supplier_key

from .models import Batch, Material, Need, Note, Order, Receipt, Take, Wait
from .periods import range_of
from .steps import AFFECTED, Answer, answers, in_period
from .store import Line, by_affected, lines, number
from .views import _day
from .web import Stop, call, with_steps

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
    if r.excluded:
        return "other"  # nobody is asked about it, however late it is (R042)
    if r.overdue:
        return "still" if still_coming(r, cutoff) else "date"
    return "earlier" if r.n in a.deliveries else "other"


def _passed(kind: str, r: Receipt, today: date) -> bool:
    """To bring forward by the day of the files, and its own day has come since: nobody can ask for an earlier one."""
    return kind == "earlier" and r.scheduled <= today


def _in_turn(lots: Iterable[Receipt], a: Answer, cutoff: date) -> list[tuple[str, Receipt]]:
    """By what is asked. In each, first what orders wait for, then the earliest day. One whose day has passed with
    nothing left open stands at its material alone: there is nothing to ask, and it is not on its way."""
    asked = [(_kind(r, a, cutoff), r) for r in lots if r.counted and (is_late(r) or not r.overdue)]
    return sorted(asked, key=lambda x: (KINDS.index(x[0]), x[1].n not in a.waited, x[1].scheduled, x[1].n))


def calls(batch: Batch, found: Mapping[str, Answer]) -> list[dict[str, Any]]:
    """Every supplier with a late delivery or one to bring forward (R027), in the order of page 17."""
    asked = {key: a for key, a in found.items() if a.deliveries}
    lots: dict[str, list[Receipt]] = defaultdict(list)
    for r in Receipt.objects.filter(batch=batch, supplier__in={a.supplier for a in asked.values()}).order_by("n"):
        lots[supplier_key(r)].append(r)
    marks = {
        note.about: {"at": note.at, "by": note.by.shown, "version": note.version}
        for note in Note.objects.filter(kind=Note.Kind.MESSAGE, about__in=asked).select_related("by")
    }
    out = []
    for key, a in asked.items():
        starts = [s for s in a.orders.values() if s]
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
                # Who waits for a delivery of his, late or to come earlier; those who wait for a late one, the number of
                # Overview; those who wait only with a component of a part; and those that nothing else holds.
                "orders": len(a.orders),
                "ordersForLate": len(a.unsure),
                "throughParts": len(a.orders.keys() - a.own),
                "frees": len(a.frees),
                "first": min(starts, default=None),
                "copied": marks.get(key),
                "pos": list(dict.fromkeys(r.po for r in rows if r.po)),
                "materials": [
                    {"code": code, "uom": uom, "name": name}
                    for (code, uom), name in {(r.code, r.uom): r.name for r in rows}.items()
                ],
            }
        )
    return sorted(out, key=_most_late)


def _most_late(row: Mapping[str, Any]) -> tuple:
    """R036. Those who only have something to bring forward stand after them, the first need first."""
    first = date.max if row["dates"] else row["first"] or date.max
    return (-row["dates"], -(row["oldest"] or 0), first, row["supplier"].casefold(), row["key"])


# ------------------------------------------------------------------ every action in a row of its own


def actions(
    batch: Batch,
    months: int,
    found: Mapping[str, Answer],
    suppliers: Iterable[Mapping[str, Any]],
    skip: int = 0,
) -> list[dict[str, Any]]:
    """The rows of Procurement (p14, p19): one for each delivery that is late or comes too late, supplier by supplier
    in the order of `calls`; then one for each material to buy, to ask quality about and to check.

    `qty` is the part that the orders of these months need, the same as on Material Explorer, and exact here; of a hold
    it is what the hold would cover, of totals to verify there is none. `orders` and `first` are those whose component
    it is, as there: an order that waits only through its part is not among them. `skip`: as in `steps.in_period`."""
    today = timezone.localdate()
    return [
        *_on_deliveries(batch, months, skip, found, suppliers, today),
        *(
            _row(Do.PURCHASE, material_key(x), _material(x), qty, len(a.own), needed)
            | {
                "supplier": UNASSIGNED,
                "target": (target := ask_for(needed, today)),
                "request": _request(x, qty, target),
            }
            | ({"off": number(x.off)} if x.off else {})
            for x, qty, a, needed in _buys(batch, months, skip, found)
        ),
        *sorted(_to_review(batch, months, skip), key=_first_need),
        *sorted(_to_verify(batch, found), key=_first_need),
    ]


def _first_need(row: Mapping[str, Any]) -> tuple:
    return (row["first"], row["code"], row["uom"])


def _buys(
    batch: Batch, months: int, skip: int, found: Mapping[str, Answer]
) -> list[tuple[Line, Decimal, Answer, date]]:
    """What Material Explorer says to buy, in its quantity, who waits for it, and the first Start of those whose
    component it is. What has to arrive first stands first."""
    out = []
    for x in lines(batch.pk, months, skip):
        qty = dict(x.advice.actions).get(Action.BUY)
        if qty is not None:
            a = found[f"buy:{material_key(x)}"]
            first = min(start for n in a.own if (start := a.orders[n]))  # each of them has one
            out.append((x, qty, a, first))
    return sorted(out, key=lambda x: (x[3], x[0].code, x[0].uom))


def _material(x: Line | Material) -> dict[str, Any]:
    return {"n": x.n, "code": x.code, "uom": x.uom, "name": x.name}


def _figures(m: Material) -> dict[str, float | None]:
    return {"deliveries": number(m.received), "stockReport": number(m.control)}


def _row(
    do: Do, key: object, material: Mapping[str, Any], qty: Decimal | None, orders: int | None, first: date | None
) -> dict[str, Any]:
    """The fields every row has. What an action does not know stays empty."""
    return {
        "key": f"{do}:{key}",
        "action": do.value,
        **material,
        "qty": qty,
        "orders": orders,
        "first": first,
        **dict.fromkeys(("supplier", "supplierKey", "country", "origin", "po", "transfer", "row", "open")),
        **dict.fromkeys(("due", "usable", "target", "daysEarlier", "days", "request")),
        "still": False,
        "passed": False,
        "hold": None,
        "check": None,
    }


def _on_deliveries(
    batch: Batch,
    months: int,
    skip: int,
    found: Mapping[str, Answer],
    suppliers: Iterable[Mapping[str, Any]],
    today: date,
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
    given = _given(batch, months, skip, [r for *_, r in asked])
    faulty = {x.n for x in lines(batch.pk, months, skip) if x.fault}
    out = []
    for s, kind, r in asked:
        to = given.get(r.n, {})
        if not r.overdue and not to:
            continue  # only a part that starts outside these months needs it earlier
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


def _given(batch: Batch, months: int, skip: int, lots: Sequence[Receipt]) -> dict[int, dict[int, tuple[date, Decimal]]]:
    """By delivery, what the orders of these months take of it, with their Start: of a late one everything, since it
    has no day; else what can be used only after the Start (p14)."""
    usable = {r.n: r.usable for r in lots}
    takes = Take.objects.filter(batch=batch, receipt_n__in=usable)
    takes = list(takes.values_list("receipt_n", "need_n", "qty"))
    order_of = dict(Need.objects.filter(batch=batch, n__in={n for _, n, _ in takes}).values_list("n", "order_n"))
    inside = in_period(batch, months, skip).filter(n__in=set(order_of.values()))
    starts = dict(inside.values_list("n", "start"))
    out: dict[int, dict[int, tuple[date, Decimal]]] = defaultdict(dict)
    for lot, need, qty in takes:
        order = order_of[need]
        start = starts.get(order)
        if start and (usable[lot] is None or usable[lot] > start):
            _, before = out[lot].get(order, (start, ZERO))  # an order can ask for one material in two lines
            out[lot][order] = (start, before + qty)
    return out


def _to_review(batch: Batch, months: int, skip: int) -> list[dict[str, Any]]:
    """“Review hold” of Material Explorer: what is short at the end of the worst month, and what of it the hold would
    cover. It never counts as supply. Who is counted misses some of the material, or hangs on a late delivery or on
    one that comes too late (p14). `adds` is what a release would add: more can be on hold than there is."""
    holds = {
        x.n: (x, a[Action.HOLD]) for x in lines(batch.pk, months, skip) if Action.HOLD in (a := dict(x.advice.actions))
    }
    exposed = Need.objects.filter(AFFECTED, batch=batch, material_n__in=holds)
    exposed = list(exposed.values_list("material_n", "order_n"))
    starts = dict(in_period(batch, months, skip).filter(n__in={n for _, n in exposed}).values_list("n", "start"))
    own: dict[int, dict[int, date]] = defaultdict(dict)
    for n, order in exposed:
        if start := starts.get(order):
            own[n][order] = start
    out = []
    for n, (x, relief) in holds.items():
        adds = freed(x.on_hand, x.opening)
        short, _, rest = release(x.advice.lowest, adds)
        worst = next(m.first for m in x.advice.months if m.closing == x.advice.lowest)
        out.append(
            _row(Do.HOLD, material_key(x), _material(x), relief, len(own[n]), min(own[n].values()))
            | {
                "hold": {
                    "held": number(x.held),
                    "adds": number(adds),
                    "month": worst if short else None,
                    "short": number(short),
                    "relief": number(relief),
                    "rest": number(rest),
                }
            }
        )
    return out


def _to_verify(batch: Batch, found: Mapping[str, Answer]) -> list[dict[str, Any]]:
    """Both totals and what they are made of. Neither buying nor an earlier day is advised for it (C43, R033)."""
    touched = {a.material_n: a for key, a in found.items() if key.startswith(DIFFERS) and a.own}
    named = _named(batch, {n for a in touched.values() for n in a.own})
    lots: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for r in Receipt.objects.filter(batch=batch, counted=True, material_n__in=touched).order_by("scheduled", "n"):
        lots[r.material_n].append(
            {"transfer": r.ref, "po": r.po, "row": r.n, "open": number(r.qty), "due": r.scheduled}
        )
    out = []
    for m in Material.objects.filter(batch=batch, n__in=touched).only("code", "uom", "name", "received", "control"):
        a = touched[m.n]
        orders = sorted((a.orders[n], n) for n in a.own)
        out.append(
            _row(Do.VERIFY, material_key(m), _material(m), None, len(orders), orders[0][0])
            | {
                "check": {
                    **_figures(m),
                    "difference": number(m.received - m.control),
                    "orders": [{"n": n, **named[n], "start": start} for start, n in orders],
                    "receipts": lots[m.n],
                }
            }
        )
    return out


def _named(batch: Batch, orders: Collection[int]) -> dict[int, dict[str, str]]:
    """By its row, what an order is called in a list: its SEC item, blank where it has none, and its number (p18)."""
    return {o.pop("n"): o for o in Order.objects.filter(batch=batch, n__in=orders).values("n", "ref", "sec")}


def materials(batch: Batch, months: int, rows: Iterable[Mapping[str, Any]], skip: int = 0) -> list[dict[str, Any]]:
    """The materials of the rows, for By Material: who affects the most orders first, then the earliest need, then the
    code (R035). A row counts the orders of one action; here each order counts once (`Line.waiting`)."""
    known = {(x.code, x.uom): x for x in lines(batch.pk, months, skip)}
    out = []
    for pair, name in {(x["code"], x["uom"]): x["name"] for x in rows}.items():
        x = known.get(pair)  # None: no open order asks for it, and a delivery of it is late
        head = {"n": x and x.n, "code": pair[0], "uom": pair[1], "name": name}
        out.append(head | {"orders": x.waiting if x else 0, "first": x and x.first})
    return sorted(out, key=lambda x: by_affected(x["orders"], x["first"], x["code"], x["uom"]))


def counts(rows: Sequence[Mapping[str, Any]]) -> dict[str, dict[str, int]]:
    """For each action its rows, and its pairs of material and unit, in which Overview counts (p14, p17). A pair can
    stand under several actions, so those of `all` are fewer than the others together."""
    of = {do.value: [x for x in rows if x["action"] == do] for do in Do} | {"all": rows}
    return {k: {"rows": len(some), "pairs": len({(x["code"], x["uom"]) for x in some})} for k, some in of.items()}


@call("GET", right="read")
def buying(request):
    batch = with_steps(request.GET.get("revision")).active
    months, skip = range_of(request.GET, batch.cutoff)
    found = answers(batch, months, skip)
    suppliers = calls(batch, found)
    rows = actions(batch, months, found, suppliers, skip)
    return {
        "actions": [x | {"qty": number(x["qty"])} for x in rows],
        "counts": counts(rows),
        "materials": materials(batch, months, rows, skip),
        "calls": suppliers,
    }


# ------------------------------------------------------------------ one supplier


@call("GET", right="read")
def one_call(request):
    """The line of one supplier in the list of suppliers, for the card over a name. None when nothing is asked of it."""
    batch = with_steps(request.GET.get("revision")).active
    months, skip = range_of(request.GET, batch.cutoff)
    key = request.GET.get("key", "")
    return {"calls": calls(batch, {k: a for k, a in answers(batch, months, skip).items() if k == key})}


@call("GET", right="read")
def supplier(request):
    batch = with_steps(request.GET.get("revision")).active
    months, skip = range_of(request.GET, batch.cutoff)
    key = request.GET.get("key", "")
    found = answers(batch, months, skip)
    a = found.get(key)
    if a is None or not a.deliveries:
        raise Stop(404, "gone", "There is nothing to ask this supplier for in the plan in use.")
    materials = {x.n: x for x in lines(batch.pk, months, skip)}
    rows = _deliveries(batch, months, skip, a, found, materials)
    return {
        "message": message(a.supplier, rows),
        "deliveries": [_out(x) for x in rows],
        "orders": _waiting(batch, a, materials),
    }


def _deliveries(
    batch: Batch, months: int, skip: int, a: Answer, found: Mapping[str, Answer], materials: Mapping[int, Line]
) -> list[dict[str, Any]]:
    """Every delivery of the supplier that counts. Quantities are still exact here."""
    lots = [r for r in Receipt.objects.filter(batch=batch, supplier=a.supplier) if supplier_key(r) == a.key]
    serves = _serves(batch, months, skip, a, lots)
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
                "excluded": r.excluded,
                "passed": _passed(kind, r, today),
                "check": differ.get(r.material_n),
                "serves": to,
            }
        )
    return out


def _serves(
    batch: Batch, months: int, skip: int, a: Answer, lots: Iterable[Receipt]
) -> dict[int, list[dict[str, Any]]]:
    """The orders each delivery goes to, in their turn, with the quantity of each: those of these months, as on
    Material Explorer, and a part that starts later when an order of these months waits for it. `waits`: it comes too
    late for this one, or nobody knows when."""
    by_material = {r.material_n for r in lots if r.material_n}
    takes = Take.objects.filter(batch=batch, material_n__in=by_material, receipt_n__in=[r.n for r in lots])
    given = list(takes.values_list("receipt_n", "need_n", "qty"))
    wait = Wait.objects.filter(batch=batch, key=a.key, order_n__in=list(a.orders))
    late = set(wait.values_list("receipt_n", "need_n"))
    needs = Need.objects.filter(batch=batch, n__in={need for _, need, _ in given})
    order_of = {n: (place, order) for n, order, place in needs.values_list("n", "order_n", "place")}
    named = Order.objects.filter(batch=batch, n__in={order for _, order in order_of.values()})
    orders = {o.pop("n"): o for o in named.values("n", "ref", "sec", "start")}
    inside = set(in_period(batch, months, skip).filter(n__in=orders).values_list("n", flat=True))
    out: dict[int, dict[int, dict[str, Any]]] = defaultdict(dict)
    for lot, need, qty in sorted(given, key=lambda x: order_of[x[1]][0]):
        order, waits = order_of[need][1], (lot, need) in late
        if order not in inside and not waits:
            continue
        x = out[lot].setdefault(order, {**orders[order], "qty": ZERO, "waits": waits})
        x["qty"] += qty  # an order can ask for one material in two lines
    return {lot: list(x.values()) for lot, x in out.items()}


def _out(x: dict[str, Any]) -> dict[str, Any]:
    serves = [{"ref": s["ref"], "sec": s["sec"], "qty": number(s["qty"]), "waits": s["waits"]} for s in x["serves"]]
    return x | {"open": number(x["open"]), "needed": number(x["needed"]), "serves": serves}


def _waiting(batch: Batch, a: Answer, materials: Mapping[int, Line]) -> list[dict[str, Any]]:
    """The orders that wait for this answer, the earliest start first, and what else holds each of them."""
    order_ns = list(a.orders)
    named = _named(batch, order_ns)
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
            **named[n],
            "start": start,
            "through": n not in a.own,
            "also": [{"key": key, "name": name} for key, name in also[n].items()],
        }
        for n, start in sorted(a.orders.items(), key=lambda x: (x[1] or date.max, x[0]))
    ]


# ------------------------------------------------------------------ one material to buy


@call("GET", right="read")
def to_buy(request, n: int):
    batch = with_steps(request.GET.get("revision")).active
    months, skip = range_of(request.GET, batch.cutoff)
    found = answers(batch, months, skip)
    row = next((row for row in _buys(batch, months, skip, found) if row[0].n == n), None)
    if row is None:
        raise Stop(404, "gone", "There is nothing to buy of this material in these months.")
    x, qty, a, needed = row
    by = ask_for(needed, timezone.localdate())
    materials = {x.n: x for x in lines(batch.pk, months, skip)}
    each: dict[int, Decimal] = defaultdict(Decimal)
    for order, some in Wait.objects.filter(batch=batch, key=a.key).values_list("order_n", "qty"):
        each[order] += some
    return {
        "request": _request(x, qty, by),
        "qty": number(qty),
        "by": by,
        "held": number(freed(x.on_hand, x.opening)),  # what a release would add, as at an order
        "orders": [o | {"qty": number(each[o["n"]])} for o in _waiting(batch, a, materials)],
    } | ({"off": number(x.off)} if x.off else {})


# ------------------------------------------------------------------ the words that are sent


def quantity(q: Decimal) -> str:
    """As the page writes it (frontend/src/quantity.ts): up to two decimals, and never nothing for a little."""
    if 0 < q < Decimal("0.005"):
        return "< 0.01"
    text = f"{q.quantize(Decimal('0.01'), ROUND_HALF_UP):,f}"
    return text.rstrip("0").rstrip(".")


def _by(day: date | None) -> str:
    return f"by {_day(day)}" if day else "as soon as possible"


def _request(x: Line, qty: Decimal, by: date | None) -> str:
    """What is handed over to be bought, of one material. The day is the target, not the Start of the row."""
    return f"{x.code}  {x.name}\nQuantity: {quantity(qty)} {x.uom}\nDeliver {_by(by)}"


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
    return f"{what}, due {_day(x['due'])}, {part}to deliver {_by(x['target'])}"
