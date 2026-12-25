"""What was taken off because it is written twice, as it is kept with its plan (R046): what the worker works the plan
out with, what stands in its figures, what became of a change that is on its way (D019), and what of it is carried to
the next upload (D020). What a person sees and decides stands in `pairs`."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any, NamedTuple

from django.db import transaction
from django.db.models import Q, QuerySet

from engine import pairs as engine_pairs
from engine.model import Off
from engine.pairs import Row
from engine.rules import product_code

from .models import Batch, Deduction, Material, Need, Order, Pair, Part, Site

OFF, BOTH, LOOK = Pair.Decision.OFF, Pair.Decision.BOTH, Pair.Decision.LOOK
DUE, FAILED = Pair.Work.DUE, Pair.Work.FAILED


def approved(batch: Batch) -> tuple[Off, ...]:
    """What the plan has to be worked out with. One that is being undone is none any more, though its row is there until
    the figures are without it."""
    rows = Deduction.objects.filter(batch=batch, pair__decision=OFF).order_by("pk")
    return tuple(Off(*row) for row in rows.values_list("keep_n", "reduce_n", "qty"))


def counted(batch: Batch | int) -> QuerySet[Deduction]:
    """Those that are in the figures of the plan as it stands."""
    in_figures = (Q(pair__decision=OFF) & ~Q(pair__work=DUE)) | (~Q(pair__decision=OFF) & Q(pair__work=DUE))
    return Deduction.objects.filter(in_figures, batch=batch).order_by("pk")


# ------------------------------------------------------------------ what the pages say of them


class Told(NamedTuple):
    """One deduction with the names of its rows."""

    pair: int
    n: int  # the row that is reduced
    code: str
    uom: str
    qty: Decimal
    order_n: int  # the order of that row
    order: str
    keep_n: int  # the order that keeps
    keep: str
    proof: str
    by: str
    at: datetime
    excluded: bool  # its material


def told(batch: Batch | int, some: QuerySet[Deduction] | None = None) -> list[Told]:
    """`some` of the deductions of the plan, or those that are in its figures. None of an excluded material (R042)."""
    return [x for x in _every(batch, some) if not x.excluded]


def _every(batch: Batch | int, some: QuerySet[Deduction] | None = None) -> list[Told]:
    rows = list((counted(batch) if some is None else some).select_related("by"))
    if not rows:
        return []
    named = {n for x in rows for n in (x.keep_n, x.reduce_n)}
    needs = {n.n: n for n in Need.objects.filter(batch=batch, n__in=named).only("material_n", "order_n")}
    materials = Material.objects.filter(batch=batch, n__in={n.material_n for n in needs.values()})
    materials = {m.n: m for m in materials.only("code", "uom", "excluded")}
    refs = dict(Order.objects.filter(batch=batch, n__in={n.order_n for n in needs.values()}).values_list("n", "ref"))
    out = []
    for x in rows:
        keep, less = needs[x.keep_n], needs[x.reduce_n]
        m = materials[less.material_n]
        out.append(
            Told(
                x.pair_id, x.reduce_n, m.code, m.uom, x.qty, less.order_n, refs[less.order_n], keep.order_n,
                refs[keep.order_n], x.proof, x.by.shown, x.at, m.excluded,
            )
        )  # fmt: skip
    return out


def shown(x: Told) -> dict[str, Any]:
    """In the panel of its material and in that of its pair: which two orders, the proof, and who approved it."""
    return {
        "qty": float(x.qty),
        "order": x.order,
        "keep": x.keep,
        "proof": x.proof,
        "by": x.by,
        "at": x.at,
    }


def by_row(batch: Batch | int) -> dict[int, list[Told]]:
    out: dict[int, list[Told]] = defaultdict(list)
    for x in told(batch):
        out[x.n].append(x)
    return dict(out)


def with_whom(batch: Batch) -> dict[int, list[str]]:
    """By order, its own rows and those of its parts: the orders with which something of it is written twice. Also of an
    excluded material, which it does not name: it can be all there is to say of the order (R043)."""
    out: dict[int, dict[str, None]] = defaultdict(dict)
    of = _every(batch)
    if not of:
        return {}
    parents: dict[int, list[int]] = defaultdict(list)
    for parent, child in Part.objects.filter(batch=batch).values_list("parent_n", "child_n"):
        parents[child].append(parent)
    for x in of:
        above = [x.order_n]
        for n in above:
            out[n][x.keep] = None
            above += [p for p in parents[n] if p not in above]
    return {n: list(refs) for n, refs in out.items()}


# ------------------------------------------------------------------ a change that is on its way


def settle(batch: Batch) -> None:
    """The figures hold every change by now. The caller holds `Site` and writes the figures in the same transaction."""
    Deduction.objects.filter(batch=batch).exclude(pair__decision=OFF).delete()
    for pair in Pair.objects.filter(batch=batch, work=DUE):
        pair.work = ""
        if pair.decision == OFF:  # it takes the place of what was offered, but for what nobody saw
            pair.again = _still_offered(pair)
        pair.save(update_fields=["work", "again"])


def offered(pair: Pair) -> list[dict[str, Any]]:
    """What was taken off in the plan before and waits to be confirmed. Of a pair that is decided only what nobody saw
    then, since its material was excluded (`unseen`)."""
    return [o for o in (pair.again or {"off": []})["off"] if pair.decision == LOOK or o.get("unseen")]


def _still_offered(pair: Pair) -> dict[str, Any] | None:
    left = offered(pair)
    return pair.again | {"off": left} if left else None


def unseen(batch: Batch, again: dict[str, Any]) -> dict[str, Any]:
    """What was taken off in the plan before, with a mark on what is of an excluded material by now. No page shows that
    (R042), so whoever decides about the pair does not decide about it: it is offered again when the material is back.
    """
    rows = {o["reduce"] for o in again["off"]}
    needs = dict(Need.objects.filter(batch=batch, n__in=rows).values_list("n", "material_n"))
    hidden = set(Material.objects.filter(batch=batch, n__in=needs.values(), excluded=True).values_list("n", flat=True))
    return again | {"off": [o | {"unseen": needs.get(o["reduce"]) in hidden} for o in again["off"]]}


def kept_unseen(batch: Batch, pair: Pair) -> dict[str, Any] | None:
    """The pair is undone. When something of it was never seen by whoever decided or undoes it, all of it is offered
    again as in a new plan, with its proof. Else nothing is: they know what they undo."""
    all_of_it = unseen(batch, as_before(pair, pair.deductions.order_by("pk").select_related("by")))
    return all_of_it if pair.again or any(o["unseen"] for o in all_of_it["off"]) else None


def as_before(pair: Pair, off: Iterable[Deduction]) -> dict[str, Any]:
    """What a pair has taken off, as it is offered again; and what of the plan before nobody saw when it was decided.
    Each with its own proof: the two may be of two people."""
    own = [
        {"keep": d.keep_n, "reduce": d.reduce_n, "qty": str(d.qty), **_said_by(d.proof, d.by.shown, d.at.isoformat())}
        for d in off
    ]
    there = {o["reduce"] for o in own}
    more = [_said_by(*said_by(pair.again, o)) | o for o in offered(pair) if o["reduce"] not in there]
    return {"off": [*own, *more], **_said_by(*said_by({}, own[0]))}


def _said_by(proof: str, by: str, at: str) -> dict[str, str]:
    return {"proof": proof, "by": by, "at": at}


def said_by(again: Mapping[str, Any], o: Mapping[str, Any]) -> tuple[str, str, str]:
    """The proof of one of these, who approved it and when. What the version before wrote has one for all of them."""
    proof, by, at = (o.get(k, again.get(k)) for k in ("proof", "by", "at"))
    return proof, by, at


def take_back(batch_id: int) -> list[Pair]:
    """The plan could not be worked out with the change, so its figures stay, and the change is taken back (D019)."""
    with transaction.atomic():
        Site.objects.select_for_update().get(pk=1)
        pairs = list(Pair.objects.filter(batch=batch_id, work=DUE))
        for pair in pairs:
            if pair.decision == OFF:
                pair.deductions.all().delete()
                pair.decision = LOOK
            else:
                first = pair.deductions.order_by("pk").first()
                there = set(pair.deductions.values_list("reduce_n", flat=True))
                left = [o | {"unseen": True} for o in (pair.again or {"off": []})["off"] if o["reduce"] not in there]
                pair.again = pair.again | {"off": left} if left else None
                pair.decision, pair.by_id, pair.at = OFF, first and first.by_id, first and first.at
            pair.work, pair.version = FAILED, pair.version + 1
            pair.save()
        Batch.objects.filter(pk=batch_id).update(due=False, begun=0)
    return pairs


# ------------------------------------------------------------------ the pairs, and the rows of the files


type Two = tuple[int, int]  # the rows of the MO and of the PCON among the orders of the plan
type Lines = Mapping[int, Sequence[tuple[Need, Material]]]


@dataclass(slots=True)
class Both:
    """A pair of the plan. `kept`: what was decided about it; there is no row before somebody touches it."""

    order: Order
    reservation: Order
    kept: Pair | None

    @property
    def two(self) -> Two:
        return self.order.n, self.reservation.n


def pairs_of(batch: Batch, two: Two | None = None) -> list[Both]:
    """In the order of the list; or the one with these rows."""
    orders = Order.objects.filter(batch=batch).order_by("n").only("ref", "sec", "start", "product", "so_line", "qty")
    if two:
        orders = orders.filter(n__in=two)
    kept = {(p.order_ref, p.reservation_ref): p for p in Pair.objects.filter(batch=batch).select_related("by")}
    found = [Both(mo, pcon, kept.get((mo.ref, pcon.ref))) for mo, pcon in engine_pairs.found(orders)]
    return [x for x in found if two in (None, x.two)]


def rows_of(lines: Iterable[tuple[Need, Material]]) -> list[Row]:
    return [Row(need.n, m.code, m.uom, need.qty + need.off) for need, m in lines]


def as_in_the_files(batch: Batch, orders: Collection[int]) -> dict[int, list[tuple[Need, Material]]]:
    """By order, every line of it that asks for a material, in the order of the file; also of an excluded one."""
    needs = list(Need.objects.filter(batch=batch, order_n__in=orders).order_by("n"))
    materials = Material.objects.filter(batch=batch, n__in={n.material_n for n in needs}).defer("months")
    by_n = {m.n: m for m in materials}
    out: dict[int, list[tuple[Need, Material]]] = {n: [] for n in orders}
    for n in needs:
        out[n.order_n].append((n, by_n[n.material_n]))
    return out


# ------------------------------------------------------------------ the next upload


def carry_on(before: Batch | None, after: Batch) -> None:
    """What was decided in the plan before, for the same two orders with the same quantities (T085, D020). “Two real
    needs” stays so. What was taken off is only shown again: the new plan has everything in full until a person confirms
    it. The caller holds `Site`."""
    if before is None:
        return
    decided = Pair.objects.filter(Q(decision=BOTH) | Q(decision=OFF) | Q(again__isnull=False), batch=before)
    if not (decided := list(decided.select_related("by"))):
        return
    was = {(x.order.ref, x.reservation.ref): x for x in pairs_of(before)}
    now = {(x.order.ref, x.reservation.ref): x for x in pairs_of(after)}
    both = [(p, was[key], now[key]) for p in decided if (key := (p.order_ref, p.reservation_ref)) in was and key in now]
    old = as_in_the_files(before, {n for _, x, _ in both for n in x.two})
    new = as_in_the_files(after, {n for _, _, x in both for n in x.two})
    off: dict[int, list[Deduction]] = {p.pk: [] for p in decided}
    for d in Deduction.objects.filter(batch=before, pair__in=decided).order_by("pk").select_related("by"):
        off[d.pair_id].append(d)
    for p, x, y in both:
        if (x.order.so_line, product_code(x.order.product)) != (y.order.so_line, product_code(y.order.product)):
            continue
        rows = _same_rows(x, y, old, new)
        if rows is None:
            continue
        again = as_before(p, off[p.pk]) if p.decision == OFF else _still_offered(p)
        if again:
            again = again | {"off": [o | {"keep": rows[o["keep"]], "reduce": rows[o["reduce"]]} for o in again["off"]]}
        Pair.objects.create(
            batch=after,
            so_line=p.so_line,
            product=p.product,
            order_ref=p.order_ref,
            reservation_ref=p.reservation_ref,
            decision=BOTH if p.decision == BOTH else LOOK,
            by=p.by if p.decision == BOTH else None,
            at=p.at if p.decision == BOTH else None,
            again=again,
        )


def _same_rows(x: Both, y: Both, old: Lines, new: Lines) -> dict[int, int] | None:
    """Every line of the two orders of the plan before with its line in the new one; or None when a quantity of them is
    another one. A line is the same when it asks for as much of the same material. The Start may be another day."""
    out: dict[int, int] = {}
    for a, b in ((x.order, y.order), (x.reservation, y.reservation)):
        if a.qty != b.qty or a.start is None or b.start is None:  # without a Start nobody read what it asks for
            return None
        rows = [sorted(rows_of(lines), key=lambda r: (r.code, r.uom, r.qty, r.n)) for lines in (old[a.n], new[b.n])]
        if [r[1:] for r in rows[0]] != [r[1:] for r in rows[1]]:
            return None
        out |= {r.n: s.n for r, s in zip(*rows, strict=True)}
    return out
