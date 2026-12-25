"""Between the calculation and the database: writes a whole plan at once, and reads the parts a page shows."""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from collections.abc import Collection, Iterable, Iterator
from dataclasses import asdict, dataclass, replace
from datetime import date
from decimal import Decimal
from functools import lru_cache
from typing import Any

from django.db import connection
from django.db.models import Count, F, Min, Q

from engine import model
from engine.advice import Action, Advice, Condition, advice_of, advise, freed
from engine.model import ZERO, Plan, Stock
from engine.months import WAITING, Cut, Month, View, counted_in, gap_at_start, ledger, overdue_demand
from engine.readiness import disagree
from engine.rules import DEFAULT_MONTHS, MAX_MONTHS, ask_for, month_end, months_from, next_month
from engine.steps import is_late, material_key

from . import bulk, deductions, periods
from .models import BATCH_TABLES, Batch, Finding, Idle, Material, Need, Order, Receipt, Take
from .search import wanted
from .steps import LATE, Found

# ------------------------------------------------------------------ writing


def save(batch: Batch, plan: Plan, stock: Iterable[Stock], excluded: frozenset[tuple[str, str]] = frozenset()) -> None:
    """Replaces whatever an attempt before this one left behind. The caller holds the transaction. `stock` is the whole
    file: the plan knows only what is asked for. `excluded`: the list that the plan was judged with, for what no order
    asks for."""
    for table in BATCH_TABLES:
        table.objects.filter(batch=batch).delete()
    places = _places(plan)
    pools = sorted(plan.pools.items())
    found = Found(plan, stock, places, excluded)

    bulk.copy(
        Material,
        (
            (
                batch.pk,
                places[key],
                p.code,
                p.uom,
                p.name,
                p.category,
                p.fault or "",
                p.unread,
                p.on_hand,
                p.held,
                p.opening,
                p.control,
                p.received,
                json.dumps([_month_out(t) for t in ledger(p, plan.cutoff, MAX_MONTHS)]),
                p.excluded,
            )
            for key, p in pools
        ),
    )
    bulk.copy(Order, _orders(batch, plan, found))
    bulk.copy(Need, _needs(batch, plan, places))
    bulk.copy(
        Receipt,
        (
            (
                batch.pk,
                r.row,
                places.get((r.code, r.uom)),
                r.ref,
                r.po,
                r.supplier,
                r.country,
                r.destination,
                r.status,
                r.scheduled,
                r.usable,
                r.overdue,
                r.counted,
                r.why_not,
                r.code,
                r.name,
                r.uom,
                r.qty,
                r.left,
                r.excluded,
                r.category,
            )
            for r in plan.receipts
        ),
    )
    takes = (
        (places[key], need.component.row, receipt.row, q)
        for key, p in pools
        for need in p.needs
        for receipt, q in [*need.overdue, *need.dated]
    )
    bulk.copy(Take, ((batch.pk, n, *t) for n, t in enumerate(takes, start=1)))
    bulk.copy(
        Finding,
        (
            (batch.pk, n, str(f.kind), f.role, f.row, f.ref, f.code, f.detail, f.uom, f.excluded)
            for n, f in enumerate(plan.findings, start=1)
        ),
    )
    found.write(batch)


def add_steps(
    batch: Batch, plan: Plan, stock: Iterable[Stock], excluded: frozenset[tuple[str, str]] = frozenset()
) -> dict[str, int] | None:
    """The steps and the judgement of a plan that is published, worked out from its own files. Its figures stay as they
    are (D004): only the state of an order is put right by R021, R022 and R033, and follows the list of excluded
    materials (D018). The caller holds the transaction. Gives how many orders went from which state to which, as
    `ready → late`.

    None, and nothing is written: the files give other figures today than those that were published. Steps that speak
    of one plan do not stand beside the figures of another.
    """
    places = _places(plan)
    found = Found(plan, stock, places, excluded)
    materials = bulk.Beside(Material, ((n, *key) for key, n in places.items()), ("n", "code", "uom"))
    orders = bulk.Beside(Order, _orders(batch, plan, found))
    needs = bulk.Beside(Need, _needs(batch, plan, places))
    if not (
        materials.same(batch.pk, ("n", "code", "uom"))
        and orders.same(batch.pk, ("n", "ref", "start"))
        and needs.same(batch.pk, FIGURES)
    ):
        return None
    changed = _other_states(batch, plan)
    orders.put(batch.pk, ("status", "reasons", "ready", "late_days", "step", "alone", "held", "left_out"))
    _mark(batch, plan, places)
    found.write(batch)
    return changed


FIGURES = ("n", "material_n", "order_n", "qty", "off", "from_stock", "from_overdue", "from_dated", "uncovered")


def write_again(
    batch: Batch, plan: Plan, stock: Iterable[Stock], excluded: frozenset[tuple[str, str]] = frozenset()
) -> dict[str, int] | None:
    """The whole plan once more, after something was taken off it or given back (D019). Only the materials of the rows
    that are reduced may get other figures by it, now or before. None, and nothing is written: something else would
    change too, so the files give other figures today than those that were published. Else as `add_steps`."""
    places = _places(plan)
    touched = set(Need.objects.filter(batch=batch, off__gt=0).values_list("material_n", flat=True))
    touched |= {places[key] for key, p in plan.pools.items() if any(n.component.off for n in p.needs)}
    materials = bulk.Beside(Material, ((n, *key) for key, n in places.items()), ("n", "code", "uom"))
    orders = bulk.Beside(Order, _orders(batch, plan, Found(plan, stock, places, excluded)))
    needs = bulk.Beside(Need, _needs(batch, plan, places))
    if not (
        materials.same(batch.pk, ("n", "code", "uom"))
        and orders.same(batch.pk, ("n", "ref", "start"))
        and needs.same(batch.pk, ("n", "material_n", "order_n"), added=("qty", "off"))
        and needs.same(batch.pk, FIGURES, without=("material_n", touched))
    ):
        return None
    changed = _other_states(batch, plan)
    save(batch, plan, stock, excluded)
    return changed


def _other_states(batch: Batch, plan: Plan) -> dict[str, int]:
    was = dict(Order.objects.filter(batch=batch).values_list("n", "status"))
    changed = Counter((was[r.order.row], r.status.value) for r in plan.orders if was[r.order.row] != r.status.value)
    return {f"{a} → {b}": n for (a, b), n in sorted(changed.items())}


def _mark(batch: Batch, plan: Plan, places: dict[tuple[str, str], int]) -> None:
    """Which rows of the plan are about an excluded material now."""
    for table, now in (
        (Material, {places[key] for key, p in plan.pools.items() if p.excluded}),
        (Receipt, {r.row for r in plan.receipts if r.excluded}),
        (Finding, _found_about(batch, plan)),
    ):
        rows = table.objects.filter(batch=batch)
        rows.filter(excluded=True).exclude(n__in=now).update(excluded=False)
        rows.filter(excluded=False, n__in=now).update(excluded=True)


def _found_about(batch: Batch, plan: Plan) -> set[int]:
    """Which rows of `Finding` are about an excluded material. By all they say: they may be of the version before."""
    says: dict[tuple, set[str | None]] = defaultdict(set)
    for f in plan.findings:
        if f.excluded:
            says[str(f.kind), f.role, f.row, f.ref, f.code, f.detail].add(f.uom)
    if not says:
        return set()
    rows = Finding.objects.filter(batch=batch).values_list("n", "kind", "role", "row", "ref", "code", "detail", "uom")
    return {n for n, *said, uom in rows if (units := says.get(tuple(said))) and (uom is None or uom in units)}


def _places(plan: Plan) -> dict[tuple[str, str], int]:
    """The `n` of each material."""
    return {key: n for n, key in enumerate(sorted(plan.pools), start=1)}


def _orders(batch: Batch, plan: Plan, found: Found) -> Iterator[tuple]:
    for r in plan.orders:
        yield (
            batch.pk,
            r.order.row,
            r.order.ref,
            r.order.start,
            r.order.state,
            r.order.category,
            r.order.product,
            r.order.qty,
            r.order.uom,
            r.order.so_line,
            r.order.source,
            r.sec,
            r.sec_from,
            r.group,
            r.status.value,
            json.dumps(r.reasons),
            r.ready,
            r.late_days,
            *found.of(r),
            r.left_out,
        )


def _needs(batch: Batch, plan: Plan, places: dict[tuple[str, str], int]) -> Iterator[tuple]:
    for key, p in sorted(plan.pools.items()):
        for place, n in enumerate(p.needs, start=1):
            yield (
                batch.pk,
                n.component.row,
                places[key],
                n.order.row,
                place,
                n.qty,
                n.from_stock,
                n.from_overdue,
                n.from_dated,
                n.late,
                n.uncovered,
                n.status.value,
                n.reason,
                n.last_usable,
                n.component.off,
            )


UNSTORED = ("last", "unconfirmed", "missed")  # the version before could not read a plan that has them


def _month_out(m: Month) -> dict[str, Any]:
    return {k: str(v) if isinstance(v, date | Decimal) else v for k, v in asdict(m).items() if k not in UNSTORED}


def _month_in(m: dict[str, Any]) -> Month:
    counts = ("disputed", "waiting")
    return Month(
        **{
            k: date.fromisoformat(v) if k == "first" else v if v is None or k in counts else Decimal(v)
            for k, v in m.items()
        }
    )


def _months_in(stored: list[dict[str, Any]], skip: int, count: int) -> list[Month]:
    """`count` months after the first `skip`. What hangs on overdue deliveries is carried from the months before too."""
    out, so_far = [_month_in(m) for m in stored[: skip + count]], ZERO
    for m in out:
        so_far = None if so_far is None or m.credit is None else so_far + m.credit
        m.last, m.unconfirmed = month_end(m.first), so_far
    return out[skip:]


# ------------------------------------------------------------------ reading


IDLE_SHOWN = 200  # of what nobody asks for: the page says how many there are and asks for another word


@dataclass(slots=True)
class Line:
    """One material as the page and the Excel file show it, over the months that were asked for."""

    n: int
    code: str
    uom: str
    name: str
    category: str
    fault: str
    unread: int
    on_hand: Decimal | None
    held: Decimal | None
    opening: Decimal | None
    advice: Advice
    from_stock: list[Decimal] | None  # month by month: what of the usable stock its orders have
    first: date | None  # the earliest Start that is affected: the first of the orders `waiting` counts
    excluded: bool  # by a person: no page has it (`lines`), and the calculation has its figures as before (R042)
    # What was taken off the orders of these months, written twice (R046). It is in no figure: with it they would need
    # what the files say.
    off: Decimal = ZERO

    @property
    def blind(self) -> bool:
        """No line that asks for it can be read, so its need, its balance and who waits are not known, and not zero."""
        return bool(self.unread) and self.advice.months[0].demand is None

    @property
    def hangs(self) -> list[bool]:
        """Month by month: not below zero, but only if a late delivery without a new date still comes."""
        return [m.hangs for m in self.advice.months]

    @property
    def unconfirmed(self) -> Decimal | None:
        """What the balance holds of late deliveries without a new date, also of those due before these months."""
        return self.advice.months[-1].unconfirmed

    @property
    def waiting(self) -> int | None:
        """The orders it affects, each once: the one number of every page (R035). Some of it is missing, comes after the
        Start or has no confirmed day, or it cannot be judged: it has a fault, or its two totals differ. Of an
        excluded one: how many it would hold if it counted."""
        return None if self.blind else sum(m.waiting for m in self.advice.months)

    @property
    def older(self) -> Decimal | None:
        """The part of the demand of the first month that is from before it (C33)."""
        return None if self.blind else self.advice.months[0].backlog

    def total(self, name: str) -> Decimal | None:
        """Of the whole period. Never of a balance: that is carried from month to month (p11)."""
        each = [getattr(m, name) for m in self.advice.months]
        return None if None in each else sum(each, ZERO)


def lines(batch_id: int, months: int, skip: int = 0) -> tuple[Line, ...]:
    """The materials as every page has them, without those that are excluded (R042). First what runs short first, then
    what holds back the most orders. Never by a raw quantity: metres and pieces cannot be compared.

    `skip`: so many months lie before the first one that is looked at. What was left or missing there is carried in."""
    return _now(batch_id, months, skip)[0]


def conditions(batch_id: int, months: int, codes: Collection[str] | None = None) -> Iterator[tuple[Material, Advice]]:
    """What is said of each material that is shown, and none of its figures: for a plan that is looked at beside the
    one in use, whose lines would push that one out. `codes`: of these alone."""
    rows = Material.shown.filter(batch_id=batch_id)
    for m in (rows if codes is None else rows.filter(code__in=codes)).iterator():
        yield m, _advice(m, _months_in(m.months, 0, months))


def every_line(batch_id: int, months: int) -> tuple[Line, ...]:
    """With the excluded ones, for the list of them alone (`excluded.py`)."""
    shown, left_out = _now(batch_id, months)
    return shown + left_out


def _now(batch_id: int, months: int, skip: int = 0) -> tuple[tuple[Line, ...], tuple[Line, ...]]:
    return _lines(batch_id, months, skip, Batch.objects.values_list("written", flat=True).get(pk=batch_id))


@lru_cache(maxsize=2)
def _lines(batch_id: int, months: int, skip: int, written: int) -> tuple[tuple[Line, ...], tuple[Line, ...]]:
    """Those that are shown, and the excluded ones. The rows of a batch stay as they are until it is `written` again, so
    what was worked out for it stays good. Only the last two are kept: one of twelve months is about 50 MB, and is made
    again in less than a second."""
    every = _of_materials(batch_id, months, skip)
    return tuple(x for x in every if not x.excluded), tuple(x for x in every if x.excluded)


lines.cache_clear = _lines.cache_clear


def _of_materials(
    batch_id: int, months: int, skip: int = 0, excluded: Collection[tuple[str, str]] | None = None
) -> tuple[Line, ...]:
    """`excluded`: by this list, and not by the one that the plan was judged with."""
    out = []
    served = _served(batch_id)
    for m in Material.objects.filter(batch_id=batch_id):
        series = _months_in(m.months, skip, months)
        here = [x for x in served[m.n] if not skip or x[0] >= series[0].first]
        left_out = m.excluded if excluded is None else (m.code, m.uom) in excluded
        advice = _advice(m, series, left_out)
        until = next_month(series[-1].first)
        blind = _blind(m)
        if blind:
            unknown = [replace(x, demand=None, closing=None, gap=None) for x in series]
            advice = replace(advice, months=unknown, lowest=None)
        out.append(
            Line(
                *(m.n, m.code, m.uom, m.name, m.category, m.fault, m.unread, m.on_hand, m.held, m.opening, advice),
                from_stock=None if m.fault or blind else _by_month(here, [x.first for x in series]),
                first=min((first for _, _, first, _ in here if first and first < until), default=None),
                excluded=left_out,
                off=sum((off for month, _, _, off in here if month < until), ZERO),
            )
        )
    out.sort(key=lambda x: (x.advice.short_from or date.max, -x.advice.waiting, x.code, x.uom))
    return tuple(out)


def _advice(m: Material, series: list[Month], excluded: bool = False) -> Advice:
    return advise(
        series,
        fault=m.fault,
        unread=m.unread,
        freed=freed(m.on_hand, m.opening),
        differ=disagree(m),
        excluded=excluded,
    )


def by_affected(orders: int | None, first: date | None, code: str, uom: str) -> tuple:
    """R035: what affects the most orders first, then the earliest need, then the code."""
    return (-(orders or 0), first or date.max, code, uom)


def _by_month(of: Iterable[tuple[date, Decimal, Any, Any]], firsts: list[date]) -> list[Decimal]:
    out = dict.fromkeys(firsts, ZERO)
    for month, q, *_ in of:
        if (at := counted_in(month, firsts[0])) in out:
            out[at] += q
    return list(out.values())


def _served(batch_id: int) -> dict[int, list[tuple[date, Decimal, date | None, Decimal]]]:
    """By material, for the orders that start in each month: what they have from stock, the first of them that is
    affected, and what was taken off them because it is written twice."""
    return _of_needs(
        """SELECT need.material_n, date_trunc('month', orders.start)::date, sum(need.from_stock),
            min(orders.start) FILTER (WHERE need.status = ANY(%s) AND need.qty > 0), sum(need.off) {tables}
        WHERE need.batch_id = %s AND (need.qty > 0 OR need.off > 0) GROUP BY 1, 2""",
        [[x.value for x in WAITING], batch_id],
    )


def _asked(batch_id: int, since: date, until: date) -> dict[int, list[tuple[str, str]]]:
    """By material: the product group and SEC item of the orders that ask for it and start from `since` on and before
    `until`."""
    return _of_needs(
        """SELECT DISTINCT need.material_n, orders."group", orders.sec {tables}
        WHERE need.batch_id = %s AND need.qty > 0 AND orders.start >= %s AND orders.start < %s""",
        [batch_id, since, until],
    )


def _of_needs(ask: str, given: list[Any]) -> dict[int, list[tuple]]:
    """Added up by the database: a plan has more than 100,000 needs, and an order is no key of theirs to Django."""
    tables = """FROM planning_need need
        JOIN planning_order orders ON orders.batch_id = need.batch_id AND orders.n = need.order_n"""
    out: dict[int, list[tuple]] = defaultdict(list)
    with connection.cursor() as cursor:
        cursor.execute(ask.format(tables=tables), given)
        for n, *row in cursor.fetchall():
            out[n].append(tuple(row))
    return out


def late_since(batch_id: int) -> dict[int, date]:
    """By material: the day the oldest of its late deliveries was due."""
    late = Receipt.shown.filter(LATE, batch_id=batch_id).values_list("material_n")
    return dict(late.annotate(Min("scheduled")))


def number(q: Decimal | None) -> float | None:
    return None if q is None else float(q)


def _head(x: Line) -> dict[str, Any]:
    """What the list and the details both say of a material."""
    return {
        "n": x.n,
        "code": x.code,
        "uom": x.uom,
        "name": x.name,
        "conditions": x.advice.conditions,
        "actions": [{"kind": a, "qty": number(q)} for a, q in x.advice.actions],
        "shortFrom": x.advice.short_from,
        "waiting": x.waiting,
        "onHand": number(x.on_hand),
        "held": number(x.held),
        "opening": number(x.opening),
        "older": number(x.older),
        "first": x.first,
    } | ({"off": number(x.off)} if x.off else {})


def material_rows(batch_id: int, months: int, keys: Collection[str] | None = None) -> list[dict[str, Any]]:
    """What stands month by month is one list for each figure, in the order of the months. `keys`: these alone."""
    return [
        _head(x)
        | {
            "category": x.category,
            "disputed": x.advice.disputed,
            "demand": [number(m.demand) for m in x.advice.months],
            "incoming": [number(m.incoming) for m in x.advice.months],
            "dated": [number(m.dated) for m in x.advice.months],
            "balances": [number(m.closing) for m in x.advice.months],
            "fromStock": [number(q) for q in x.from_stock] if x.from_stock else [None] * months,
            "gaps": [number(m.gap) for m in x.advice.months],
            "hangs": x.hangs,
            "credit": number(x.unconfirmed),
        }
        for x in lines(batch_id, months)
        if keys is None or material_key(x) in keys
    ]


def lines_of(batch: Batch, view: View) -> tuple[Line, ...]:
    """What is judged is judged by whole months, however they are cut: those of the view (T081)."""
    skip = view.skips(batch.cutoff)
    return lines(batch.pk, view.count, skip) if skip else lines(batch.pk, view.count)


def cut(batch: Batch, view: View) -> Iterator[tuple[Line, list[Month]]]:
    """Each material with its periods, by its `n`. Where no line can be read, what it needs and its balance are not
    known."""
    of = {x.n: x for x in lines_of(batch, view)}
    for n, series in periods.series(batch.pk, batch.cutoff, view):
        if n not in of:
            continue  # it is excluded
        yield of[n], _unknown(series) if of[n].blind else series


def _unknown(series: Iterable[Month]) -> list[Month]:
    return [replace(x, demand=None, closing=None, gap=None, missed=None) for x in series]


def period_rows(batch: Batch, view: View) -> dict[str, Any]:
    """`material_rows` by half month or week, or from a later month on. A period without a last day holds what is
    overdue and nothing else."""
    rows = {
        x.n: {
            "category": x.category,
            "disputed": x.advice.disputed,
            "demand": [number(m.demand) for m in series],
            "incoming": [number(m.incoming) for m in series],
            "balances": [number(m.closing) for m in series],
            "hangs": [m.hangs for m in series],
            "missed": [_missed(m) for m in series],
            "carried": number(series[0].before),
            "credit": number(x.unconfirmed),
        }
        for x, series in cut(batch, view)
    }
    return {
        "by": view.by,
        "periods": [{"first": m.first, "last": m.last} for m in Cut(batch.cutoff, view).shown],
        "rows": [_head(x) | rows[x.n] for x in lines_of(batch, view)],
    }


def _missed(m: Month) -> dict[str, Any] | None:
    return m.missed and {"day": m.missed.day, "qty": number(m.missed.qty)}


# The actions of a material as Procurement names them (`buying.Do`), in the order of page 14.
DO = {Action.BUY: "purchase", Action.ADVANCE: "expedite", Action.CONFIRM: "late", Action.HOLD: "hold"}


def to_do(x: Line, late: bool) -> dict[str, Decimal | None]:
    """How much is to be done about a material under each action of page 14: what its rows in Procurement say together.
    None: not known, and never zero. `verify`: its two totals differ. `data`: something of it cannot be read.

    `late`: a delivery of it is overdue. That is asked about also when nobody needs it, which is 0, and when a fault
    hides how much is needed (R027)."""
    done = dict(x.advice.actions)
    out = {}
    for action, name in DO.items():
        if action in done:
            out[name] = done[action]
        elif action == Action.CONFIRM and late:
            out[name] = None if x.fault else ZERO
    if x.advice.disputed:
        out["verify"] = None
    if Action.CHECK in done and (x.fault or x.unread):
        out["data"] = None
    return out


def shortages(batch_id: int, months: int, skip: int = 0) -> dict[str, Any]:
    """One row for each code and unit, over the whole period (p18): what affects the most orders first, then the
    earliest need (R035). What a page filters by group or SEC item are the rows: `asks` names the orders that ask, by
    their place in the list of all. No quantity follows a filter.

    `skip`: as in `lines`. Who asks is then among the orders that start in these months."""
    rows = sorted(lines(batch_id, months, skip), key=lambda x: by_affected(x.waiting, x.first, x.code, x.uom))
    asked = {}
    if rows:
        period = rows[0].advice.months
        asked = _asked(batch_id, period[0].first if skip else date.min, next_month(period[-1].first))
    asks = {pair: i for i, pair in enumerate(sorted({pair for of in asked.values() for pair in of}))}
    since = late_since(batch_id)
    unasked = Receipt.shown.filter(LATE, batch_id=batch_id, material_n=None)
    return {
        "asks": [{"group": group, "sec": sec} for group, sec in asks],
        # Procurement asks about these too. No open order asks for them, so they have no row here.
        "lateUnasked": unasked.values("code", "uom").distinct().count(),
        "rows": [
            _head(x)
            | {
                "actions": [{"kind": kind, "qty": number(q)} for kind, q in to_do(x, x.n in since).items()],
                "category": x.category,
                "fault": x.fault,
                "demand": number(x.total("demand")),
                "incoming": number(x.total("incoming")),
                "credit": number(x.advice.months[0].credit),
                "shortage": number(x.total("gap")),
                "closing": number(x.advice.months[-1].closing),
                "asks": sorted(asks[pair] for pair in asked.get(x.n, ())),
            }
            for x in rows
        ],
    }


def not_requested(batch_id: int, text: str) -> list[dict[str, Any]]:
    """What the stock file holds and no open order asks for, by code: with every word of the text in its code or
    name."""
    fits = wanted(text)
    rows = Idle.shown.filter(batch_id=batch_id).order_by("code", "uom")
    return [
        r | {"onHand": number(r["onHand"]), "held": number(r["held"])}
        for r in rows.values("code", "uom", "name", "held", onHand=F("on_hand"))
        if fits(r["code"], r["name"])
    ]


ASKED = Q(qty__gt=0) | Q(off__gt=0)  # a line of which all was taken off stays in sight, with 0


def _blind(m: Material) -> bool:
    """`Line.blind`, of the row that is stored: whatever months are looked at."""
    return bool(m.unread) and not any(Decimal(x["demand"]) for x in m.months)


def _need(x: Need, order: Order, m: Material) -> model.Need:
    """The row that is kept, as the calculation reads it."""
    return model.Need(order, model.Component(x.n, m.code, m.name, "", m.uom, x.qty), x.from_stock)


def material_near(batch: Batch, n: int, view: View) -> list[dict[str, Any]] | None:
    """The periods of `material_detail` alone, in any cut. A chart asks for them step by step, so the lists of all
    materials are not worked out for each range."""
    m = Material.shown.filter(batch=batch, n=n).first()
    if m is None:
        return None
    until = next_month(months_from(view.first, view.count)[-1])
    rows = {x.n: x for x in Need.objects.filter(ASKED, batch=batch, material_n=n).order_by("place")}
    starts = Order.objects.filter(batch=batch, n__in={x.order_n for x in rows.values()}, start__lt=until)
    orders = {o.n: o for o in starts.only("ref", "start", "sec", "product")}
    needed = {x.n: _need(x, orders[x.order_n], m) for x in rows.values() if x.order_n in orders}
    receipts = {r.n: r for r in Receipt.objects.filter(batch=batch, material_n=n)}
    for t in Take.objects.filter(batch=batch, material_n=n).order_by("n"):
        if need := needed.get(t.need_n):
            r = receipts[t.receipt_n]
            (need.overdue if r.overdue else need.dated).append((r, t.qty))
    series, used = periods.of_one(m, batch.cutoff, view, list(needed.values()), receipts.values())
    blind = _blind(m)
    return _in_periods(not m.fault and not blind, _unknown(series) if blind else series, used)


def material_detail(batch: Batch, n: int, months: int, today: date, view: View | None = None) -> dict[str, Any] | None:
    """`view`: other periods than the `months` from that of the files on."""
    line = next((x for x in (lines_of(batch, view) if view else lines(batch.pk, months)) if x.n == n), None)
    if line is None:
        return None
    m = Material.objects.defer("months").get(batch=batch, n=n)
    until = next_month(line.advice.months[-1].first)
    needs = list(Need.objects.filter(ASKED, batch=batch, material_n=n).order_by("place"))
    orders = {
        o.n: o
        for o in Order.objects.filter(batch=batch, n__in={x.order_n for x in needs}).only(
            "ref", "start", "sec", "product"
        )
    }
    inside = {x.n: x for x in needs if (start := orders[x.order_n].start) and start < until}
    # A view that begins later has what came before it in the balance that is carried in.
    since = view.first if view and view.skips(batch.cutoff) else date.min
    shown = {k: x for k, x in inside.items() if orders[x.order_n].start >= since}
    twice = deductions.by_row(batch) if any(x.off > 0 for x in shown.values()) else {}
    receipts = list(Receipt.objects.filter(batch=batch, material_n=n))
    by_n = {r.n: r for r in receipts}
    serves: dict[int, list[tuple[Order, Decimal]]] = defaultdict(list)
    later: dict[int, Decimal] = defaultdict(Decimal)
    earlier: dict[int, Decimal] = defaultdict(Decimal)
    needed = {x.n: _need(x, orders[x.order_n], m) for x in inside.values()}
    for t in Take.objects.filter(batch=batch, material_n=n).order_by("n"):
        if x := inside.get(t.need_n):
            need, r = needed[x.n], by_n[t.receipt_n]
            (need.overdue if r.overdue else need.dated).append((r, t.qty))
        if x := shown.get(t.need_n):  # only the orders of these months, like the action above the steps
            serves[t.receipt_n].append((orders[x.order_n], t.qty))
        else:
            (earlier if t.need_n in inside else later)[t.receipt_n] += t.qty
    known = (lambda q: None) if line.fault else number
    older = overdue_demand(needed.values(), [m.first for m in line.advice.months]) if since == date.min else ()
    in_months = _months(line)
    if view:
        series, used = periods.of_one(m, batch.cutoff, view, list(needed.values()), receipts)
        in_months = _in_periods(line.from_stock is not None, _unknown(series) if line.blind else series, used)
    for r in Receipt.shown.filter(batch=batch, code=line.code).exclude(uom=line.uom):
        # Of this code in another unit: it does not count here, and is shown, or somebody buys what is ordered already.
        r.counted, r.why_not = False, r.why_not or "unit"
        receipts.append(r)
    receipts.sort(key=_turn)
    return (
        _head(line)
        | {
            "fault": line.fault,
            "unread": line.unread,
            "disputed": line.advice.disputed,
            "control": number(m.control),
            "received": number(m.received),
            "lowest": number(line.advice.lowest),
            "months": in_months,
            "olderDemand": [
                {"month": x.month, "demand": number(x.demand), "left": [known(q) for q in x.left]} for x in older
            ],
            "needs": [
                {
                    "n": x.n,
                    "order": (o := orders[x.order_n]).ref,
                    "orderN": o.n,
                    "start": o.start,
                    "sec": o.sec,
                    "product": o.product,
                    "qty": number(x.qty),
                    # Nothing was given out for a material with a fault: that is not known, and not zero.
                    "fromStock": known(x.from_stock),
                    "fromOverdue": known(x.from_overdue),
                    "fromDated": known(x.from_dated),
                    "uncovered": known(x.uncovered),
                    "gapAtStart": known(gap_at_start(x, o.start, batch.cutoff)),
                    "status": x.status,
                    "reason": x.reason,
                    "lastUsable": x.last_usable,
                }
                | ({"off": number(x.off)} if x.off else {})
                for x in shown.values()
            ],
            "laterNeeds": sum(1 for x in needs if x.n not in inside and x.qty > 0),
            "receipts": [
                _receipt(r, serves[r.n], batch.cutoff, today)
                | {"later": known(later[r.n])}
                | ({"earlier": known(earlier[r.n])} if view else {})
                for r in receipts
            ],
        }
        | (
            {"by": view.by, "earlierNeeds": sum(1 for n, x in inside.items() if n not in shown and x.qty > 0)}
            if view
            else {}
        )
        | ({"twice": [deductions.shown(t) for x in shown.values() for t in twice.get(x.n, ())]} if twice else {})
    )


def _turn(r: Receipt) -> tuple:
    return (not r.counted, not r.overdue, (r.scheduled if r.overdue else r.usable) or date.max, r.n)


def _months(line: Line) -> list[dict[str, Any]]:
    out, before = [], line.opening
    stock = line.from_stock or [None] * len(line.advice.months)
    for m, used in zip(line.advice.months, stock, strict=True):
        out.append(_month(m, before, used))
        before = m.closing
    return out


def _in_periods(given: bool, series: Iterable[Month], used: Iterable[Decimal]) -> list[dict[str, Any]]:
    """`given`: something was given out for the material, so what its orders have is known."""
    return [
        _month(m, m.before, q if given else None) | {"last": m.last, "missed": _missed(m)}
        for m, q in zip(series, used, strict=True)
    ]


def _month(m: Month, before: Decimal | None, used: Decimal | None) -> dict[str, Any]:
    return {
        "first": m.first,
        "opening": number(before),
        "demand": number(m.demand),
        "backlog": number(m.backlog),
        "fromStock": number(used),
        "incoming": number(m.incoming),
        "dated": number(m.dated),
        "credit": number(m.credit),
        "nextMonth": number(m.next_month),
        "gap": number(m.gap),
        "closing": number(m.closing),
        "hangs": m.hangs,
    }


def _receipt(r: Receipt, serves: list[tuple[Order, Decimal]], cutoff: date, today: date) -> dict[str, Any]:
    late = [(o, q) for o, q in serves if r.usable and o.start and r.usable > o.start]
    first = min((o.start for o, _ in late if o.start), default=None)
    to: dict[int, dict[str, Any]] = {}
    for o, q in serves:  # an order can ask for one material in two lines
        waits = r.overdue or bool(r.usable and o.start and r.usable > o.start)
        row = to.setdefault(o.n, {"n": o.n, "ref": o.ref, "sec": o.sec, "start": o.start, "qty": ZERO, "waits": waits})
        row["qty"] += q
    return {
        "n": r.n,
        "ref": r.ref,
        "po": r.po,
        "supplier": r.supplier,
        "scheduled": r.scheduled,
        "usable": r.usable,
        "overdue": is_late(r),
        "daysOverdue": (cutoff - r.scheduled).days if is_late(r) and r.scheduled else None,
        "counted": r.counted,
        "whyNot": r.why_not,
        "qty": number(r.qty),
        "uom": r.uom,
        "spare": number(r.left) if r.counted else None,
        "serves": len(to),
        "orders": [x | {"qty": number(x["qty"])} for x in to.values()],
        "used": number(sum((q for _, q in serves), Decimal(0))),
        "late": number(sum((q for _, q in late), Decimal(0))),
        "lateFor": first,
        "askFor": ask_for(first, today) if first else None,
    }


# ------------------------------------------------------------------ the summary of an upload


def not_shown(batches: Iterable[Batch]) -> dict[int, Counter]:
    """By plan and kind, how much was found about materials that are excluded. One question for all of them."""
    rows = Finding.objects.filter(batch__in=[b.pk for b in batches if b.judged], excluded=True)
    out: dict[int, Counter] = defaultdict(Counter)
    for pk, kind, count in rows.values_list("batch", "kind").annotate(count=Count("*")):
        out[pk][kind] = count
    return out


def shown_summary(batch: Batch, found: Counter) -> dict[str, Any]:
    """What was written when the files were read, without the materials that are excluded by now and what was `found`
    about them (R042)."""
    if "excluded" not in batch.summary and not found:
        return batch.summary
    findings = Counter(batch.summary["findings"])
    findings.subtract(found)
    return batch.summary | {
        "materials": batch.summary["materials"] - batch.summary.get("excluded", 0),
        "findings": {kind: n for kind, n in findings.most_common() if n > 0},
    }


def standing(plan: Plan) -> dict[str, Any]:
    """How many materials stand where, by the list of excluded materials that the plan was judged with."""
    return _counted(advice_of(p, plan.cutoff, DEFAULT_MONTHS) for p in plan.pools.values())


def what_was_found(plan: Plan) -> dict[str, Any]:
    return {"findings": dict(Counter(str(f.kind) for f in plan.findings).most_common())}


def _counted(advice: Iterable[Advice]) -> dict[str, Any]:
    """`excluded` only where there are any: they stand under no other condition."""
    found = Counter(c for a in advice for c in a.conditions)
    out: dict[str, Any] = {"conditions": {c.value: found[c] for c in Condition if c is not Condition.EXCLUDED}}
    return out | ({"excluded": n} if (n := found[Condition.EXCLUDED]) else {})


def months_between(before: date, now: date) -> int:
    return max(0, (now.year - before.year) * 12 + now.month - before.month)


def left_out_of(batch_id: int) -> frozenset[tuple[str, str]]:
    """What the plan was judged without."""
    rows = (t.objects.filter(batch=batch_id, excluded=True).values_list("code", "uom") for t in (Material, Idle))
    return frozenset(x for of in rows for x in of)


def short_before(before: Batch, cutoff: date, excluded: Collection[tuple[str, str]]) -> set[tuple[str, str]]:
    """What ran short in the plan before the one of `cutoff`: up to the last month of that one, or a new month alone
    would look like new shortages, and by the same list."""
    months = DEFAULT_MONTHS + months_between(before.cutoff, cutoff)
    return {(x.code, x.uom) for x in _of_materials(before.pk, months, excluded=excluded) if x.advice.short_from}


def summarise(plan: Plan, before: Batch | None, excluded: frozenset[tuple[str, str]] = frozenset()) -> dict[str, Any]:
    """`excluded`: the list of now. The plan before is held against it too, whichever it was judged with."""
    now = {key: advice_of(p, plan.cutoff, DEFAULT_MONTHS) for key, p in plan.pools.items()}
    out: dict[str, Any] = {
        "orders": len(plan.orders),
        "materials": len(plan.pools),
        **_counted(now.values()),
        **what_was_found(plan),
        "against": None,
    }
    if before:
        short = {key for key, a in now.items() if a.short_from}
        was = short_before(before, plan.cutoff, excluded)
        if not excluded and not before.judged:  # there never was a list: what was said then stands
            conditions = before.summary["conditions"]
        else:
            then = _of_materials(before.pk, DEFAULT_MONTHS, excluded=excluded)
            conditions = _counted(x.advice for x in then)["conditions"]
        later = months_between(before.cutoff, plan.cutoff)
        out["against"] = {
            "cutoff": before.cutoff.isoformat(),
            "conditions": conditions,
            # The month that both are read up to, where the plan before said its own figure up to an earlier one.
            "upTo": months_from(plan.cutoff, DEFAULT_MONTHS)[-1].isoformat() if later else None,
            "newlyShort": len(short - was),
            "noLongerShort": len(was - short),
        }
    return out
