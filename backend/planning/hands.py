"""If material changed hands, in the panel of an order (T065): what `engine.hands` answers (R025, R026), asked for one
order at a time. Only what is touched is read from the plan in use. Nothing is written, here or in Odoo."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import replace
from decimal import Decimal, InvalidOperation
from typing import Any

from engine import allocate, model
from engine.hands import Change, Key, Refused, Sheet, Stand, Why, givers, let_go, move
from engine.model import ZERO, Fault, Pool, Status
from engine.readiness import Line, family_of
from engine.steps import Kind

from .buying import quantity
from .models import Batch, Material, Need, Order, Part, Receipt, Take, Wait
from .orders import cause, turn
from .store import number
from .web import UNREADABLE, Stop, call, with_steps

# Why a move is refused. `most`: what could be moved.
REFUSED = {
    Why.SAME_ORDER: "An order cannot take material from itself.",
    Why.QUANTITY: "Type a quantity above 0.",
    Why.UNIT: "The two orders ask for this material in different units, and Nexus converts nothing.",
    Why.NOT_ASKED: "The order does not ask for this material.",
    Why.FAULT: "Something in the files of this material has to be put right first, so nothing of it is given out.",
    Why.HOLDS: "That is more than the other order has from stock. At most {most} can change hands.",
    Why.LACKS: "That is more than the order still needs. At most {most} can change hands.",
}
NO_START = "This order has no start date. Nothing is given out to it until it has one, so it holds only itself."
NOTHING_LEFT = "None of it can change hands: the other order has none from stock, or this one has all it needs."


@call("GET", right="read")
def letting_go(request, n: int):
    """What the order and its parts orders have from stock, who could start if they let it go, and from whom each
    material that holds them could come."""
    site = with_steps(request.GET.get("revision"))
    of = sheet(site.active)
    _there(of, n)
    a, secs = let_go(of, n), secs_of(site.active)
    return {
        "revision": site.revision,
        "order": _change(a.order, secs),
        "holds": [
            {"code": p.code, "uom": p.uom, "name": p.name, "qty": number(qty)}
            for key, qty in a.holds.items()
            for p in [_pool(a.pools, key)]
            if not p.excluded
        ],
        "starts": [_change(c, secs) for c in a.starts],
        "others": in_turn([*a.others, *a.same_step], secs),
        "takes": _takes(site.active, of, n, secs),
    }


@call("GET", right="read")
def handing_over(request, n: int, giver: int):
    """What becomes of everyone when the order gets this quantity of what another one has from stock. Without a
    quantity it is as much as can change hands."""
    site = with_steps(request.GET.get("revision"))
    of = sheet(site.active)
    _there(of, n, giver)
    code, _, uom = request.GET.get("material", "").rpartition("|")
    if not Material.shown.filter(batch=site.active, code=code, uom=uom).exists():
        raise Stop(404, "gone", "This material is not in the plan.")
    a, qty = _moved(of, giver, n, (code, uom), _quantity(request.GET.get("qty", "")))
    secs = secs_of(site.active)
    return {
        "revision": site.revision,
        "code": code,
        "uom": uom,
        "name": _pool(a.pools, (code, uom)).name,
        "qty": number(qty),
        "receiver": _change(a.receiver, secs),
        "giver": _change(a.giver, secs),
        "others": in_turn([*a.others, *a.same_step], secs),
    }


def _there(of: Sheet, *orders: int) -> None:
    if any(n not in of.orders for n in orders):
        raise Stop(404, "gone", "This order is not in the plan.")


def _quantity(text: str) -> Decimal | None:
    if not text.strip():
        return None
    try:
        return Decimal(text)
    except InvalidOperation:
        raise Stop(400, "bad_request", UNREADABLE) from None


MORE = Decimal("1e30")  # than any order has


def _most(of: Sheet, giver: int, receiver: int, material: Key) -> Decimal | None:
    try:
        move(of, giver, receiver, material, MORE)
    except Refused as e:
        return e.most
    return None


def _moved(of: Sheet, giver: int, receiver: int, material: Key, asked: Decimal | None):
    """The answer, and the quantity it is for. All that can change hands is known here to its last digit, and the page
    knows it as it is written there, a little more or a little less: both are the same quantity."""
    most = _most(of, giver, receiver, material)
    if most and (asked is None or (asked.is_finite() and number(asked) == number(most))):
        asked = most
    try:
        return move(of, giver, receiver, material, MORE if asked is None else asked), asked
    except Refused as e:
        left = f"{quantity(e.most)} {material[1]}" if e.most else ""
        if e.why == Why.NOT_ASKED and of.orders[receiver].start is None:
            said = NO_START
        else:
            said = NOTHING_LEFT if e.most == 0 else REFUSED[e.why].format(most=left)
        raise Stop(400, e.why.value, said) from None


# ------------------------------------------------------------------ the answer


def secs_of(batch: Batch) -> dict[int, str]:
    """By the row of the order: its SEC item, by which people know it (p18). No calculation asks for it."""
    return dict(Order.objects.filter(batch=batch).values_list("n", "sec"))


def _named(o: model.Order, secs: Mapping[int, str]) -> dict[str, Any]:
    return {"n": o.row, "ref": o.ref, "sec": secs[o.row]}


def _change(c: Change, secs: Mapping[int, str]) -> dict[str, Any]:
    return _named(c.order, secs) | {"start": c.order.start, "before": _stand(c.before), "after": _stand(c.after)}


def in_turn(changes: Iterable[Change], secs: Mapping[int, str]) -> list[dict[str, Any]]:
    """In the turn of the orders (R004), whatever it is that changes for them."""
    return [_change(c, secs) for c in sorted(changes, key=lambda c: allocate.turn(c.order))]


def _stand(s: Stand) -> dict[str, Any]:
    """By its state of page 12, with the day it can start and what holds it, that what holds it most first."""
    held: dict[tuple, dict[str, Any]] = {}
    waits = sorted(enumerate(s.waits), key=lambda x: turn(x[1].kind, x[1].need and x[1].need.status, x[0]))
    for _, w in waits:
        c, why = w.need and w.need.component, "start" if w.kind == Kind.START else cause(w.key)
        one = held.setdefault(
            (w.kind, why, *((c.code, c.uom) if c else (w.via.ref,))),
            {
                "kind": w.kind.value,
                "cause": why,
                "about": "" if c else w.via.ref,
                "material": c.code if c else "",
                "name": c.name if c else "",
                "uom": c.uom if c else "",
                "qty": None if w.qty is None else ZERO,
            },
        )
        if w.qty is not None:
            one["qty"] += w.qty
    return {
        "status": s.status.value,
        "ready": s.ready,
        "lateDays": s.late_days,
        "held": [x | {"qty": number(x["qty"])} for x in held.values()],
    }


def _pool(pools: Iterable[Pool], key: Key) -> Pool:
    return next(p for p in pools if (p.code, p.uom) == key)


def _takes(batch: Batch, of: Sheet, n: int, secs: Mapping[int, str]) -> list[dict[str, Any]]:
    """What the order or a parts order of it waits for, and who has it from stock and waits for something else. What
    holds the order most stands first, as in its panel."""
    lines = dict(Need.objects.filter(batch=batch, n__in=_held_by(batch, n)).values_list("n", "status"))
    waits = Wait.objects.filter(batch=batch, order_n=n, need_n__in=lines)
    rows = waits.exclude(kind=Kind.START).values_list("via_n", "need_n", "material_n", "kind", "n")
    asked = dict.fromkeys((via, m) for via, _, m, *_ in sorted(rows, key=lambda w: turn(w[3], lines[w[1]], w[4])))
    materials = Material.objects.filter(batch=batch, n__in={m for _, m in asked}, fault="")
    materials = {m.n: m for m in materials.only("code", "uom", "name")}
    # All that is asked below is read here in one go: whoever has some of it, with their parts orders.
    pools = of.pools([(m.code, m.uom) for m in materials.values()])
    have = {need.order.row for pool in pools for need in pool.needs if need.from_stock > 0}
    of.lines({x.row for row in have for x in family_of(of.orders[row], of.children)})
    out = []
    for via, material in asked:
        if not (m := materials.get(material)):
            continue
        key = m.code, m.uom
        needs = [need for pool, need in of.lines([via]).get(via, ()) if (pool.code, pool.uom) == key]
        out.append(
            {
                **_named(of.orders[via], secs),
                "code": m.code,
                "uom": m.uom,
                "name": m.name,
                "lacks": number(sum((x.qty - x.from_stock for x in needs), ZERO)),
                "givers": [
                    {
                        **_named(g.order, secs),
                        "start": g.order.start,
                        "holds": number(g.holds),
                        "could": number(g.could_give),
                    }
                    for g in givers(of, via, key)
                ],
            }
        )
    return out


def _held_by(batch: Batch, n: int) -> Collection[int]:
    return set(Wait.objects.filter(batch=batch, order_n=n, need_n__isnull=False).values_list("need_n", flat=True))


# ------------------------------------------------------------------ the plan, as far as it is touched


def sheet(batch: Batch) -> Sheet:
    """What `engine.hands` asks of a plan, from the kept rows. Every row is read once for one question."""
    rows = Order.objects.filter(batch=batch).values_list("n", "ref", "start")
    orders = {n: model.Order(n, ref, "", "", start, "", None, "", "", "") for n, ref, start in rows}
    children: dict[int, list[model.Order]] = defaultdict(list)
    for parent, child in Part.objects.filter(batch=batch).order_by("n").values_list("parent_n", "child_n"):
        children[parent].append(orders[child])
    faults: dict[int, tuple[str, ...]] = {}
    own = Wait.objects.filter(batch=batch, kind=Kind.CHECK, need_n=None).order_by("n")
    for order, via, key in own.values_list("order_n", "via_n", "key"):
        if order == via:
            faults.setdefault(order, (cause(key),))
    kept = Kept(batch, orders)
    return Sheet(batch.cutoff, orders, children, faults, kept.pools, kept.lines)


NEED = ("n", "order_n", "material_n", "qty", "from_stock", "uncovered", "status", "reason")


class Kept:
    """The needs of a plan with their materials, deliveries and shares, read when they are asked for."""

    def __init__(self, batch: Batch, orders: Mapping[int, model.Order]):
        self.batch, self.orders = batch, orders
        self.materials: dict[int, Pool] = {}  # without its needs: with its stock and every delivery that counts
        self.lots: dict[int, model.Receipt] = {}
        self.of_order: dict[int, list[Line]] = {}
        self.whole: dict[Key, Pool] = {}

    def pools(self, keys: Collection[Key]) -> list[Pool]:
        """Whole: with everyone who asks."""
        if new := {code for code, uom in keys if (code, uom) not in self.whole}:
            wanted = list(Material.objects.filter(batch=self.batch, code__in=new).values_list("n", flat=True))
            needs: dict[int, list[model.Need]] = {n: [] for n in wanted}
            for n, need in self._needs(wanted, material_n__in=wanted):
                needs[n].append(need)
            for n in wanted:
                m = self.materials[n]
                self.whole[m.code, m.uom] = replace(m, needs=needs[n])
        return [self.whole[key] for key in keys]

    def lines(self, orders: Collection[int]) -> dict[int, Sequence[Line]]:
        new = [n for n in orders if n not in self.of_order]
        if new:
            self.of_order |= {n: [] for n in new}
            found = Need.objects.filter(batch=self.batch, order_n__in=new)
            for n, need in self._needs(set(found.values_list("material_n", flat=True)), order_n__in=new):
                self.of_order[need.order.row].append((self.materials[n], need))
        return {n: own for n in orders if (own := self.of_order[n])}

    def _needs(self, materials: Collection[int], **which: Any) -> list[tuple[int, model.Need]]:
        """With what each has of every delivery. By their row in the file."""
        self._read(materials)
        rows = list(Need.objects.filter(batch=self.batch, **which).order_by("n").values_list(*NEED))
        served = [n for n, _, _, qty, stock, uncovered, *_ in rows if stock + uncovered < qty]
        shares: dict[int, list[tuple[model.Receipt, Decimal]]] = defaultdict(list)
        takes = Take.objects.filter(batch=self.batch, material_n__in=materials, need_n__in=served).order_by("n")
        for need, lot, qty in takes.values_list("need_n", "receipt_n", "qty"):
            shares[need].append((self.lots[lot], qty))
        out = []
        for n, order, material, qty, stock, uncovered, status, reason in rows:
            m, given = self.materials[material], shares.get(n, ())
            need = model.Need(
                self.orders[order],
                model.Component(n, m.code, m.name, "", m.uom, qty),
                stock,
                [x for x in given if x[0].overdue],
                [x for x in given if not x[0].overdue],
                uncovered,
                Status(status),
                reason,
            )
            out.append((material, need))
        return out

    def _read(self, materials: Collection[int]) -> None:
        new = [n for n in materials if n not in self.materials]
        if not new:
            return
        for m in Material.objects.filter(batch=self.batch, n__in=new).defer("months"):
            stock = model.Stock(0, m.code, "", "", m.uom, m.on_hand, m.control, m.held)
            fault = Fault(m.fault) if m.fault else None
            self.materials[m.n] = Pool(
                m.code, m.uom, m.name, stock=stock, fault=fault, unread=m.unread, excluded=m.excluded
            )
        for r in Receipt.objects.filter(batch=self.batch, material_n__in=new, counted=True).order_by("n"):
            self.lots[r.n] = lot = model.Receipt(
                row=r.n,
                ref=r.ref,
                source="",
                destination="",
                po=r.po,
                scheduled=r.scheduled,
                status="",
                supplier=r.supplier,
                country="",
                category="",
                code=r.code,
                name="",
                qty=r.qty,
                uom=r.uom,
                usable=r.usable,
                overdue=r.overdue,
            )
            self.materials[r.material_n].receipts.append(lot)
