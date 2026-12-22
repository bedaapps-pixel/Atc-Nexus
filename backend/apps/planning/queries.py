"""Read side of the planning screens. Every function reads one published batch; nothing is recalculated here
except period views and action lines, which come from the engine applied to the stored ledger."""

from __future__ import annotations

import logging
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from django.core.cache import cache
from django.db.models import (
    Case,
    Count,
    DateField,
    DecimalField,
    Exists,
    F,
    Min,
    OuterRef,
    Q,
    Subquery,
    Sum,
    Value,
    When,
)
from django.db.models.functions import Coalesce
from django.http import QueryDict

from apps.core.pagination import Pagination
from apps.snapshots.models import DataIssue, ImportBatch
from nexus_engine import RULE_VERSION
from nexus_engine.allocation import AllocationPlan, is_material, stock_position
from nexus_engine.dates import add_months, build_periods
from nexus_engine.model import (
    SEVERITY,
    ZERO,
    MaterialKey,
    Pool,
    PoolStatus,
    Readiness,
    StockRow,
)
from nexus_engine.procurement import ActionLine, material_actions
from nexus_engine.projection import PeriodRow, project
from nexus_engine.rules import DEFAULT_HORIZON_MONTHS

from . import persist
from .causes import ALSO_BLOCKED, CAUSES, LABEL, STEP, with_cause
from .models import (
    DemandLine,
    InventoryRow,
    LedgerEntry,
    MaterialPool,
    MoComponent,
    MoOrder,
    OrderReadiness,
    OverlapApproval,
    PoolPeriod,
    ReceiptRow,
    SupplyLot,
)
from .rehydrate import as_plan, load_pools, source_row

log = logging.getLogger(__name__)
CACHE_SECONDS = 7 * 24 * 3600
PERIODS_SECONDS = 24 * 3600  # for each material and range, so these are many
ACTION_PRIORITY = ("data_issue", "verify", "purchase", "late", "expedite", "qc_review")
QTY = DecimalField(max_digits=38, decimal_places=10)


@dataclass(frozen=True)
class Range:
    """Selected planning months as offsets from the snapshot month."""

    first: int
    last: int
    granularity: str

    def months(self, snapshot: date) -> tuple[date, date]:
        return add_months(snapshot, self.first), add_months(snapshot, self.last)


def periods_for(snapshot: date, rng: Range):
    return build_periods(snapshot, rng.last + 1, rng.granularity)


def period_payload(rows: list[PeriodRow], first_month: date) -> list[dict]:
    """Selected periods only; balances before them are still carried in."""
    return [{
        "start": r.period.start, "opening": r.opening, "demand": r.demand, "backlog": r.backlog,
        "incoming": r.incoming, "incoming_dated": r.incoming_dated, "incoming_conditional": r.incoming_conditional,
        "closing": r.closing, "shortage": r.shortage, "deferred_out": r.deferred_out,
    } for r in rows if r.period.month >= first_month]


def period_headers(snapshot: date, rng: Range) -> list[dict]:
    first = add_months(snapshot, rng.first)
    return [{"start": p.start, "end": p.end, "label": p.label, "month": p.month}
            for p in periods_for(snapshot, rng) if p.month >= first]


def _multi(params, key: str) -> list[str]:
    return [v for v in params.getlist(key) if v]


# ------------------------------------------------------------------ materials


def pool_payload(p: MaterialPool | Pool, excluded: frozenset[str], **extra) -> dict:
    opening = p.opening
    return {
        "code": p.code, "uom": p.uom, "name": p.name or "", "category": p.category or "", "on_hand": p.on_hand,
        "hold": p.hold, "opening": opening, "allocated_stock": None if opening is None else opening - p.stock_left,
        "stock_left": None if opening is None else p.stock_left,
        "status": p.status.value if isinstance(p.status, PoolStatus) else p.status,
        "reasons": p.reasons, "supply_flags": p.supply_flags, "excluded": p.code in excluded, **extra,
    }


def category_and_unit(qs, params):
    if values := _multi(params, "category"):
        qs = qs.filter(category__in=values)
    if values := _multi(params, "uom"):
        qs = qs.filter(uom__in=values)
    return qs


def _name_match(term: str) -> Q:
    return Q(code__icontains=term) | Q(name__icontains=term) | Q(category__icontains=term)


def _bought_on(batch: ImportBatch, term: str) -> Q:
    """Materials on a matching PO or transfer."""
    return Q(code__in=ReceiptRow.objects.filter(batch=batch, code__isnull=False).filter(
        Q(po__icontains=term) | Q(transfer_ref__icontains=term)).values("code"))


def search_materials(batch: ImportBatch, qs, term: str):
    """Code, description or category; also materials used by a matching order or bought on a matching PO."""
    term = term.strip()
    if not term:
        return qs
    match = _name_match(term)
    if len(term) >= 3:
        match |= Q(code__in=DemandLine.objects.filter(batch=batch, order_ref__icontains=term).values("code"))
        match |= _bought_on(batch, term)
    return qs.filter(match)


MATERIAL_SORTS = {"code", "name", "category", "uom", "on_hand", "hold", "opening", "demand_total", "transfer_total",
                  "overdue_total", "uncovered_total", "order_count", "earliest_start", "range_demand",
                  "range_incoming", "range_shortage", "range_uncovered", "lowest_closing", "short_since"}
# States of a balance, for the lowest month-end balance of a material in the range; `balance_state` is the same rule for
# one balance.
SHORT = Q(range_shortage__gt=0) | Q(lowest_closing__lt=0)
NOT_CONFIRMED = (Q(lowest_closing__gte=0, lowest_closing__lt=F("overdue_total"))
                 & (Q(range_shortage__isnull=True) | Q(range_shortage__lte=0)))
MATERIAL_FLAGS = {
    "negative": Q(lowest_closing__lt=0),
    "uncovered": Q(range_uncovered__gt=0),
    "held": Q(hold__gt=0),
    "overdue": Q(overdue_total__gt=0),
    "unknown": ~Q(status="ok"),
    "verify": ~Q(supply_flags=[]),
    "due_week": Q(due_week=True),
}
# The conditions that the Material Plan counts above its table.
COUNTED_FLAGS = ("short", "not_confirmed", "due_week", "held", "unknown")
DUE_DAYS = 7


def balance_state(closing: Decimal | None, shortage: Decimal | None, overdue_total: Decimal) -> str | None:
    """Overdue supply is credited to the first period, so every balance includes all of it."""
    if (shortage is not None and shortage > 0) or (closing is not None and closing < 0):
        return "short"
    if closing is not None and closing < overdue_total:
        return "not_confirmed"
    return None


def with_states(periods: list[dict], overdue_total: Decimal) -> list[dict]:
    return [{**x, "state": balance_state(x["closing"], x["shortage"], overdue_total)} for x in periods]


def _due_this_week(batch: ImportBatch) -> Exists:
    """A planned receipt is scheduled in the seven days that start on the snapshot date."""
    planned = SupplyLot.objects.filter(batch=batch, overdue=False).values("receipt_line_id")
    return Exists(ReceiptRow.objects.filter(
        batch=batch, code=OuterRef("code"), uom=OuterRef("uom"), line_id__in=planned,
        scheduled__gte=batch.snapshot_date, scheduled__lt=batch.snapshot_date + timedelta(days=DUE_DAYS)))


def _material_flags(excluded: frozenset[str]) -> dict[str, Q]:
    """What each condition selects. Excluded materials raise no alert, so none of them is short or not confirmed here."""
    is_excluded = Q(code__in=excluded)
    return {**MATERIAL_FLAGS, "short": SHORT & ~is_excluded, "not_confirmed": NOT_CONFIRMED & ~is_excluded,
            "excluded": is_excluded}


def _materials(batch: ImportBatch, params, rng: Range, excluded: frozenset[str], ignore: tuple[str, ...] = ()):
    """Materials that match the filters, with their month-end figures for the range."""
    first, last = rng.months(batch.snapshot_date)
    months = PoolPeriod.objects.filter(batch=batch, code=OuterRef("code"), uom=OuterRef("uom"), month__gte=first,
                                       month__lte=last).order_by().values("code")

    def over(expr, output=QTY, rows=months):
        return Subquery(rows.annotate(v=expr).values("v"), output_field=output)

    lines = DemandLine.objects.filter(batch=batch, code=OuterRef("code"), uom=OuterRef("uom"), bucket_month__gte=first,
                                      bucket_month__lte=last).order_by().values("code")
    qs = MaterialPool.objects.filter(batch=batch).annotate(
        range_demand=over(Sum("demand")),
        range_incoming=over(Sum(F("incoming_dated") + F("incoming_conditional"))),
        range_shortage=over(Sum("shortage")),
        range_uncovered=over(Sum("uncovered"), rows=lines),
        lowest_closing=over(Min("closing")),
        # Without a known shortage (an order has no Start date), the month in which the balance turns negative.
        first_short=Coalesce(over(Min("month", filter=Q(shortage__gt=0)), DateField()),
                             over(Min("month", filter=Q(closing__lt=0, opening__gte=0)), DateField())),
        lowest_month=Subquery(months.order_by("closing", "month").values("month")[:1], output_field=DateField()),
        due_week=_due_this_week(batch),
    )
    # Short in the range without a first month: the shortage is older, so it sorts before the first month.
    qs = qs.annotate(short_since=Coalesce("first_short", Case(When(SHORT, then=Value(add_months(first, -1))),
                                                              output_field=DateField())))
    qs = search_materials(batch, qs, params.get("search", ""))
    qs = category_and_unit(qs, params)
    flags = _material_flags(excluded)
    for flag in _multi(params, "flag"):
        if flag in flags and flag not in ignore:
            qs = qs.filter(flags[flag])
    return qs


def material_rows(batch: ImportBatch, params, rng: Range, excluded: frozenset[str]):
    qs = _materials(batch, params, rng, excluded)
    if params.get("sort") == "attention":
        return by_attention(qs, excluded)
    return ordered(qs, params.get("sort"), MATERIAL_SORTS, ["code", "uom"])


def material_counts(batch: ImportBatch, params, rng: Range, excluded: frozenset[str]) -> dict[str, int]:
    """How many materials meet each counted condition, under every other filter. A material can meet several, so the
    counts overlap, and choosing one leaves them as they are."""
    counts = dict.fromkeys(COUNTED_FLAGS, 0)
    # The figures are read once and judged here: as conditions in SQL, each one would look up the months again.
    for code, shortage, closing, overdue, hold, status, due_week in _materials(
            batch, params, rng, excluded, ignore=COUNTED_FLAGS).values_list(
            "code", "range_shortage", "lowest_closing", "overdue_total", "hold", "status", "due_week"):
        state = None if code in excluded else balance_state(closing, shortage, overdue)
        if state:
            counts[state] += 1
        counts["due_week"] += due_week
        counts["held"] += hold > 0
        counts["unknown"] += status != PoolStatus.OK.value
    return counts


def by_attention(qs, excluded: frozenset[str]):
    """Short materials by first short month, then not confirmed, unknown and the rest, with the excluded ones.
    Quantities never rank materials, because units differ."""
    flags = _material_flags(excluded)
    rank = Case(When(flags["short"], then=Value(0)), When(flags["not_confirmed"], then=Value(1)),
                When(flags["excluded"], then=Value(3)), When(flags["unknown"], then=Value(2)), default=Value(3))
    since = Case(When(flags["excluded"], then=None), default=F("short_since"), output_field=DateField())
    return qs.annotate(rank=rank).order_by("rank", since, "-order_count", "code", "uom")


def ordered(qs, sort: str | None, allowed: set[str], tie: list[str]):
    """Multi-column sort from `sort=-a,b`. Unknown values always sort last."""
    terms = []
    for raw in (sort or "").split(","):
        name = raw.lstrip("-")
        if name in allowed:
            f = F(name)
            terms.append(f.desc(nulls_last=True) if raw.startswith("-") else f.asc(nulls_last=True))
    return qs.order_by(*terms, *tie)


def _periods_key(pool_id: int, rng: Range) -> str:
    """A new calculation writes new pool rows, so its balances never meet older ones."""
    return f"periods:{pool_id}:{RULE_VERSION}:{rng.first}:{rng.last}:{rng.granularity}"


def _periods_payload(batch: ImportBatch, pool: Pool, rng: Range) -> list[dict]:
    return period_payload(project(pool, periods_for(batch.snapshot_date, rng)),
                          add_months(batch.snapshot_date, rng.first))


def period_balances(batch: ImportBatch, page: list[MaterialPool], rng: Range) -> dict[int, list[dict]]:
    """Period balances by pool row. Published data never changes, so what a screen has shown is kept."""
    keys = {p.pk: _periods_key(p.pk, rng) for p in page}
    kept = cache.get_many(keys.values())
    missing = [p for p in page if keys[p.pk] not in kept]
    if missing:
        pools = load_pools(batch, [(p.code, p.uom) for p in missing])
        new = {keys[p.pk]: _periods_payload(batch, pools[(p.code, p.uom)], rng) for p in missing}
        if len(new) <= Pagination.max_page_size:  # a whole report would only push memory up
            cache.set_many(new, PERIODS_SECONDS)
        kept |= new
    return {pk: kept[key] for pk, key in keys.items()}


def with_periods(batch: ImportBatch, page: list[MaterialPool], rng: Range, excluded: frozenset[str]) -> list[dict]:
    balances = period_balances(batch, page, rng)
    return [pool_payload(
        p, excluded, demand_total=p.demand_total, incoming=p.transfer_total,
        incoming_conditional=p.overdue_total, uncovered=p.uncovered_total, order_count=p.order_count,
        earliest_start=p.earliest_start, periods=balances[p.pk]) for p in page]


def plan_rows(batch: ImportBatch, page: list[MaterialPool], rng: Range, excluded: frozenset[str]) -> list[dict]:
    """Rows of `material_rows` with what is short, when, and what to do about it. First and lowest are month-end figures."""
    actions = actions_for(batch, rng.first, rng.last, [(p.code, p.uom) for p in page])
    out = []
    for p, row in zip(page, with_periods(batch, page, rng, excluded), strict=True):
        found = None if p.code in excluded else actions.get((p.code, p.uom))
        negative = p.lowest_closing is not None and p.lowest_closing < 0
        out.append({
            **row, "first_short": p.first_short, "most_short": p.lowest_closing if negative else None,
            "most_short_month": p.lowest_month if negative else None,
            "uncovered_in_range": p.range_uncovered or ZERO,
            "actions": found["actions"] if found else [],
            "periods": with_states(row["periods"], p.overdue_total)})
    return out


def stock_only_rows(batch: ImportBatch, params):
    """Inventory without any planned demand. Kept apart so it never affects planning totals."""
    planned = MaterialPool.objects.filter(batch=batch, code=OuterRef("code"), uom=OuterRef("uom"))
    qs = (InventoryRow.objects.filter(batch=batch, kind="stock", code__isnull=False)
          .exclude(uom__isnull=True).filter(~Exists(planned)))
    term = params.get("search", "").strip()
    if term:
        match = _name_match(term)
        if len(term) >= 3:
            match |= _bought_on(batch, term)
        qs = qs.filter(match)
    qs = category_and_unit(qs, params)
    qs = qs.values("code", "uom").annotate(row_name=Min("name"), row_category=Min("category"),
                                           total=Sum("on_hand"))
    names = {"code": "code", "uom": "uom", "name": "row_name", "category": "row_category", "on_hand": "total"}
    sort = ",".join(("-" if s.startswith("-") else "") + names[s.lstrip("-")]
                    for s in (params.get("sort") or "").split(",") if s.lstrip("-") in names)
    return ordered(qs, sort, set(names.values()), ["code", "uom"])


def _stock_only_pool(rows: list[InventoryRow], key: MaterialKey) -> Pool | None:
    fields = ("code", "uom", "name", "category", "on_hand", "incoming", "row")
    stock = [StockRow(**{f: getattr(r, f) for f in fields}) for r in rows if r.kind == "stock"]
    holds = [StockRow(**{f: getattr(r, f) for f in fields}) for r in rows if r.kind == "hold"]
    if not any(s.uom == key[1] for s in stock):
        return None
    pool = stock_position(key, stock, holds)
    pool.category = next(s.category for s in stock if s.uom == key[1])
    pool.stock_left = pool.opening or ZERO
    return pool


def stock_only_payload(batch: ImportBatch, rows: list[dict], excluded: frozenset[str]) -> list[dict]:
    by_code: dict[str, list[InventoryRow]] = defaultdict(list)
    for r in InventoryRow.objects.filter(batch=batch, code__in={r["code"] for r in rows}).order_by("row"):
        by_code[r.code].append(r)
    return [pool_payload(_stock_only_pool(by_code[r["code"]], (r["code"], r["uom"])), excluded,
                         demand_total=ZERO, uncovered=ZERO, order_count=0) for r in rows]


def _receipt_payload(r: ReceiptRow | None) -> dict:
    if r is None:
        return {}
    return {"id": r.line_id, "po": r.po, "transfer": r.transfer_ref, "supplier": r.supplier, "country": r.country,
            "scheduled": r.scheduled, "status": r.status, "row": r.row}


def material_detail(batch: ImportBatch, key: MaterialKey, rng: Range, excluded: frozenset[str]) -> dict | None:
    stored = MaterialPool.objects.filter(batch=batch, code=key[0], uom=key[1]).first()
    if stored is None:
        rows = list(InventoryRow.objects.filter(batch=batch, code=key[0]).order_by("row"))
        pool = _stock_only_pool(rows, key)
        if pool is None:
            return None
        body = pool_payload(pool, excluded, demand_total=ZERO, uncovered=ZERO, order_count=0, stock_only=True)
    else:
        pool = load_pools(batch, [key])[key]
        body = pool_payload(stored, excluded, demand_total=stored.demand_total, uncovered=stored.uncovered_total,
                            order_count=stored.order_count, stock_only=False)
    receipts = {r.line_id: r for r in ReceiptRow.objects.filter(batch=batch, code=key[0], uom=key[1])}
    lots = []
    for lot in pool.lots:
        orders: dict[str, Decimal] = defaultdict(lambda: ZERO)
        for t in lot.takes:
            orders[source_order(pool, t.demand_id)] += t.qty
        lots.append({**_receipt_payload(receipts.pop(lot.receipt.id)), "overdue": lot.overdue, "usable": lot.usable,
                     "open_qty": lot.qty, "allocated": lot.allocated, "remaining": lot.remaining,
                     "affected_orders": [{"ref": ref, "qty": qty} for ref, qty in orders.items()]})
    other = [{**_receipt_payload(r), "open_qty": r.qty} for r in sorted(receipts.values(), key=lambda r: r.row)]
    periods = periods_for(batch.snapshot_date, rng)
    stock_rows = InventoryRow.objects.filter(batch=batch, code=key[0], uom=key[1]).order_by("kind", "row")
    first, last = rng.months(batch.snapshot_date)
    body.update({
        "uncovered_in_range": sum((d.uncovered for d in pool.demand if first <= d.bucket_month <= last), ZERO),
        "incoming": pool.transfer_total,
        "incoming_conditional": pool.overdue_total,
        "incoming_control": pool.incoming_control,
        "zero_lines": stored.zero_line_count if stored else 0,
        "period_headers": period_headers(batch.snapshot_date, rng),
        "periods": with_states(period_payload(project(pool, periods), add_months(batch.snapshot_date, rng.first)),
                               pool.overdue_total),
        "receipts": lots,
        "other_receipts": other,
        "stock_rows": [{"kind": r.kind, "row": r.row, "on_hand": r.on_hand} for r in stock_rows],
    })
    return body


def source_order(pool: Pool, demand_id: str) -> str:
    index = pool.__dict__.setdefault("_order_index", {d.line.id: d.order.ref for d in pool.demand})
    return index[demand_id]


def _takes(batch: ImportBatch, line_ids: list[str]) -> dict[str, list[dict]]:
    entries = list(LedgerEntry.objects.filter(batch=batch, line_id__in=line_ids).order_by("id"))
    receipts = {r.line_id: r for r in ReceiptRow.objects.filter(
        batch=batch, line_id__in={e.receipt_line_id for e in entries if e.receipt_line_id})}
    out: dict[str, list[dict]] = defaultdict(list)
    for e in entries:
        out[e.line_id].append({"kind": e.kind, "qty": e.qty, "usable": e.usable,
                               "receipt": _receipt_payload(receipts.get(e.receipt_line_id)) or None})
    return out


def demand_payload(batch: ImportBatch, lines: list[DemandLine]) -> list[dict]:
    """Demand lines with their order context and the supply each one consumed, in FIFO order."""
    takes = _takes(batch, [d.line_id for d in lines])
    orders = {o.order_ref: o for o in OrderReadiness.objects.filter(
        batch=batch, exclusion_revision=batch.exclusion_revision, order_ref__in={d.order_ref for d in lines})}
    rows = []
    for d in lines:
        o = orders.get(d.order_ref)
        rows.append({
            "id": d.line_id, "row": source_row(d.line_id), "fifo_rank": d.fifo_rank, "order_ref": d.order_ref,
            "product": o.product if o else "", "sec_item": o.sec_item if o else None, "code": d.code, "uom": d.uom,
            "start": d.start, "backlog": d.backlog, "required": d.required, "original_qty": d.original_qty,
            "stock": d.stock if d.resolved else None, "overdue": d.overdue if d.resolved else None,
            "dated": d.dated if d.resolved else None, "uncovered": d.uncovered if d.resolved else None,
            "gap_at_start": d.gap_at_start, "status": d.status, "reasons": d.reasons, "ready_date": d.ready_date,
            "sources": takes.get(d.line_id, []),
        })
    return rows


def explain_period(batch: ImportBatch, key: MaterialKey, rng: Range, start: date) -> dict | None:
    """One balance cell: formula inputs and the source rows behind each of them."""
    if not MaterialPool.objects.filter(batch=batch, code=key[0], uom=key[1]).exists():
        return None
    pool = load_pools(batch, [key])[key]
    rows = project(pool, periods_for(batch.snapshot_date, rng))
    index = next((i for i, r in enumerate(rows) if r.period.start == start), None)
    if index is None:
        return None
    period = rows[index].period
    demand = [d for d in pool.demand if period.contains(d.start) or (index == 0 and d.start < period.start)]
    receipts = [lot for lot in pool.lots
                if (index == 0 if lot.overdue else lot.usable is not None and period.contains(lot.usable))]
    files = {f.role: f.filename for f in batch.files.all()}
    return {
        "code": pool.code, "uom": pool.uom, "name": pool.name or "", "label": period.label, "start": period.start,
        "end": period.end, "first_period": index == 0, "on_hand": pool.on_hand, "hold": pool.hold,
        **with_states(period_payload([rows[index]], period.month), pool.overdue_total)[0],
        "overdue_total": pool.overdue_total,
        "closing_confirmed": None if rows[index].closing is None else rows[index].closing - pool.overdue_total,
        "demand_count": len(demand),
        # What each row received in the whole plan, whatever period the supply belongs to.
        "demand_lines": [{"order_ref": d.order.ref, "row": d.line.row, "start": d.start, "required": d.required,
                          **({k: getattr(d, k) for k in ("stock", "overdue", "dated", "uncovered")} if d.resolved else
                             dict.fromkeys(("stock", "overdue", "dated", "uncovered"))),
                          "backlog": d.start < period.start} for d in demand[:200]],
        "receipt_lines": [{"po": lot.receipt.po, "transfer": lot.receipt.transfer_ref, "row": lot.receipt.row,
                           "supplier": lot.receipt.supplier, "scheduled": lot.receipt.scheduled,
                           "usable": lot.usable, "overdue": lot.overdue, "qty": lot.qty,
                           "allocated": lot.allocated} for lot in receipts],
        "stock_rows": [{"kind": r.kind, "row": r.row, "on_hand": r.on_hand} for r in InventoryRow.objects.filter(
            batch=batch, code=key[0], uom=key[1]).order_by("kind", "row")] if index == 0 else [],
        "files": files, "rule_version": batch.rule_version,
    }


# ------------------------------------------------------------------ orders


ORDER_SORTS = {"order_ref", "product", "product_group", "sec_item", "so_line", "order_qty", "start", "state",
               "status", "cause", "blocker_count", "ready_date", "days_late"}


def readiness_rows(batch: ImportBatch):
    return OrderReadiness.objects.filter(batch=batch, exclusion_revision=batch.exclusion_revision)


def _orders_using(batch: ImportBatch, code: str) -> set[str]:
    """Orders whose readiness evaluates this material, directly or through linked child orders."""
    return with_parents(batch, set(DemandLine.objects.filter(batch=batch, code=code)
                                   .values_list("order_ref", flat=True)))


def order_rows(batch: ImportBatch, params, rng: Range | None, *, with_status: bool = True):
    qs = with_cause(readiness_rows(batch))
    if rng is not None:
        first, last = rng.months(batch.snapshot_date)
        in_range = Q(bucket_month__gte=first, bucket_month__lte=last)
        if rng.first == 0:
            in_range |= Q(bucket_month__isnull=True)  # no Start date: always needs attention
        qs = qs.filter(in_range)
    for key, field in (("group", "product_group"), ("sec", "sec_item"), ("state", "state")):
        if values := _multi(params, key):
            match = Q(**{f"{field}__in": [v for v in values if v != "__none__"]})
            if "__none__" in values:
                match |= Q(**{f"{field}__isnull": True})
            qs = qs.filter(match)
    for key in ("status", "cause") if with_status else ():
        if values := _multi(params, key):
            qs = qs.filter(**{f"{key}__in": values})
    if params.get("awaiting") == "1":
        qs = qs.filter(awaiting_confirmation=True)
    if params.get("one_blocker") == "1":
        qs = qs.filter(blocker_count=1, issue_count=0)
    if params.get("overlap") == "1":
        qs = qs.filter(overlap_review=True)
    if code := params.get("material", "").strip():
        qs = qs.filter(order_ref__in=_orders_using(batch, code))
    if term := params.get("search", "").strip():
        qs = qs.filter(Q(order_ref__icontains=term) | Q(product__icontains=term) | Q(so_line__icontains=term))
    return ordered(qs, params.get("sort"), ORDER_SORTS, ["start", "order_ref"])


def order_counts(batch: ImportBatch, params, rng: Range) -> tuple[dict[str, int], list[dict]]:
    """Orders by status, and the "Data issue" ones by cause. The causes add up to that status."""
    statuses: dict[str, int] = defaultdict(int)
    by_cause = {}
    for r in (order_rows(batch, params, rng, with_status=False).order_by().values("status", "cause")
              .annotate(n=Count("id"), blocked=Count("id", filter=Q(ALSO_BLOCKED)))):
        statuses[r["status"]] += r["n"]
        by_cause[r["cause"]] = {"count": r["n"], "also_blocked": r["blocked"]}
    return dict(statuses), [{"key": key, "label": label, "next_step": step, "action": action, **by_cause[key]}
                            for key, label, step, action in CAUSES if key in by_cause]


def order_payload(o: OrderReadiness) -> dict:
    return {
        "ref": o.order_ref, "product": o.product, "product_group": o.product_group, "sec_item": o.sec_item,
        "sec_source": o.sec_source, "so_line": o.so_line, "order_qty": o.order_qty, "product_uom": o.product_uom,
        "start": o.start, "state": o.state, "status": o.status, "reasons": o.reasons, "blockers": o.blockers,
        "blocker_count": o.blocker_count, "issue_count": o.issue_count, "ready_date": o.ready_date,
        "days_late": o.days_late, "awaiting_confirmation": o.awaiting_confirmation,
        "overlap_review": o.overlap_review, "excluded_codes": o.excluded_codes, "children": o.children,
        "parent": o.parent, "cause": o.cause, "cause_label": LABEL.get(o.cause), "next_step": STEP.get(o.cause),
    }


def order_list(batch: ImportBatch, page: list[OrderReadiness], params) -> list[dict]:
    """Order rows; with the one-blocker filter each row also describes its last missing material."""
    rows = [order_payload(o) for o in page]
    if params.get("one_blocker") == "1":
        missing = _last_missing(batch, page)
        for row in rows:
            row["last_missing"] = missing[row["ref"]]
    return rows


MISSING_KIND = {"uncovered_shortage": "shortage", "late_material": "timing", "data_issue": "uncertain"}


def order_families(batch: ImportBatch, refs: set[str]) -> dict[str, set[str]]:
    """Each order with its linked child orders at every level."""
    children = dict(readiness_rows(batch).exclude(children=[]).values_list("order_ref", "children"))

    def family(ref: str) -> set[str]:
        seen, frontier = set(), {ref}
        while frontier:
            seen |= frontier
            frontier = {c for r in frontier for c in children.get(r, ())} - seen
        return seen

    return {ref: family(ref) for ref in refs}


def with_parents(batch: ImportBatch, refs: set[str]) -> set[str]:
    """These orders and every order they are linked to as a child."""
    parents = dict(readiness_rows(batch).exclude(parent__isnull=True).values_list("order_ref", "parent"))
    found, frontier = set(refs), set(refs)
    while frontier:
        frontier = {parents[r] for r in frontier if r in parents} - found
        found |= frontier
    return found


def _last_missing(batch: ImportBatch, page: list[OrderReadiness]) -> dict[str, dict]:
    """The only blocking material of each order, over the order itself and its linked child orders."""
    families = order_families(batch, {o.order_ref for o in page})
    lines: dict[tuple, list[DemandLine]] = defaultdict(list)
    for d in DemandLine.objects.filter(batch=batch, code__in={o.blockers[0]["code"] for o in page},
                                       order_ref__in=set().union(*families.values())).order_by("fifo_rank"):
        lines[(d.order_ref, d.code, d.uom)].append(d)
    out = {}
    for o in page:
        b = o.blockers[0]
        mine = [d for ref in families[o.order_ref] for d in lines[(ref, b["code"], b["uom"])]]
        # Not covered by the Start date. A past Start can only be covered by what is in stock now.
        gaps = [None if not d.resolved else d.required - d.stock if d.gap_at_start is None else d.gap_at_start
                for d in mine]
        dates = [d.ready_date for d in mine]
        reasons = [r for d in mine if d.status == b["status"] for r in d.reasons]
        out[o.order_ref] = {
            **b, "kind": MISSING_KIND[b["status"]], "required": sum((d.required for d in mine), ZERO),
            # Supply that cannot be trusted gives no firm quantity, even where the plan allocated some of it.
            "missing": None if b["status"] == "data_issue" or None in gaps else sum(gaps, ZERO),
            "expected": None if None in dates or not dates else max(dates), "reasons": list(dict.fromkeys(reasons)),
        }
    return out


def applied_overlaps(batch: ImportBatch) -> list[OverlapApproval]:
    """The approvals that the stored results include. A change the worker has not finished yet is left out."""
    return [a for a in OverlapApproval.objects.filter(batch=batch, since__lte=batch.overlap_applied).order_by("id")
            if a.until is None or a.until > batch.overlap_applied]


def order_detail(batch: ImportBatch, ref: str) -> dict | None:
    order = with_cause(readiness_rows(batch)).filter(order_ref=ref).first()
    if order is None:
        return None
    family = {ref: order}
    frontier = set(order.children)
    while frontier:
        found = {o.order_ref: o for o in readiness_rows(batch).filter(order_ref__in=frontier - set(family))}
        family |= found
        frontier = {c for o in found.values() for c in o.children} - set(family)
    lines = demand_payload(batch, list(DemandLine.objects.filter(batch=batch, order_ref__in=family)))
    pools = {(p.code, p.uom): p for p in MaterialPool.objects.filter(batch=batch,
                                                                     code__in={x["code"] for x in lines})}
    excluded = set(order.excluded_codes)
    for x in lines:
        p = pools[(x["code"], x["uom"])]
        x.update(name=p.name or "", category=p.category or "", on_hand=p.on_hand, hold=p.hold, opening=p.opening,
                 excluded=x["code"] in excluded)
    lines.sort(key=lambda x: (x["excluded"], SEVERITY[Readiness(x["status"])], x["start"], x["row"]))
    source = MoOrder.objects.filter(batch=batch, ref=ref).first()
    planned = {x["id"] for x in lines}
    issues = list(DataIssue.objects.filter(batch=batch, stage="engine", code="line_issue", order_ref__in=family)
                  .order_by("row"))
    issue_rows = {i.row for i in issues}
    other = []
    for c in MoComponent.objects.filter(batch=batch, order_ref=ref).order_by("row"):
        if c.line_id in planned or c.row in issue_rows:
            continue
        note = "Zero quantity" if is_material(c.category) else "Not a planned material category"
        other.append({"row": c.row, "code": c.code, "name": c.name or "", "category": c.category or "",
                      "uom": c.uom, "qty": c.qty, "note": note})
    overlap = []
    if order.overlap_review:
        overlap = list(readiness_rows(batch).filter(so_line=order.so_line, product_code=order.product_code)
                       .exclude(order_ref=ref).order_by("order_ref").values_list("order_ref", flat=True))
    return {
        **order_payload(order), "warnings": order.warnings, "end": source.end if source else None,
        "bom": source.bom if source else None, "source": source.source if source else None,
        "row": source.row if source else None, "lines": lines,
        "issues": [{"order_ref": i.order_ref, "row": i.row, "message": i.message, "code": i.material_code}
                   for i in issues],
        "other_components": other,
        "linked": [{"ref": o.order_ref, "product": o.product, "status": o.status, "start": o.start}
                   for r, o in family.items() if r != ref],
        "overlap_with": overlap,
        "overlap_reductions": [{
            "code": a.code, "uom": a.uom, "quantity": a.qty, "keep_ref": a.keep_ref, "reduce_ref": a.reduce_ref,
            "evidence": a.evidence} for a in applied_overlaps(batch) if ref in (a.keep_ref, a.reduce_ref)],
    }


# ------------------------------------------------------------------ shortages


def _action_line(line: ActionLine) -> dict:
    receipt = line.receipt
    need = line.earliest_need or min((d.start for d in line.affected), default=None)
    return {
        "action": line.action, "quantity": line.quantity, "open_qty": line.open_qty, "supplier": line.supplier,
        "origin": line.origin, "po": line.po, "transfer": receipt.transfer_ref if receipt else None,
        "receipt": receipt.id if receipt else None, "scheduled": receipt.scheduled if receipt else None,
        "usable": line.usable, "target_date": line.target_date, "days": line.days,
        "target_passed": line.target_passed, "earliest_need": need, "affected": line.affected_orders,
        "note": line.note if line.action in ("verify", "data_issue") else "",  # the rest is worded from the fields
    }


def _compact_actions(plan: AllocationPlan, first: int, last: int) -> dict[MaterialKey, dict]:
    return {mkey: {
        "actions": [a for a in ACTION_PRIORITY if a in m.actions], "purchase": m.purchase, "expedite": m.expedite,
        "overdue": m.late_open, "overdue_credit": m.late_credit, "qc_relief": m.qc_relief,
        "affected": sorted(m.affected), "earliest_need": m.earliest_need,
        "suppliers": sorted({line.supplier for line in m.lines if line.receipt}),
        "origins": sorted({line.origin for line in m.lines if line.receipt}),
        "pos": sorted({line.po for line in m.lines if line.po}),
        "lines": [_action_line(line) for line in m.lines],
    } for mkey, m in material_actions(plan, first, last).items()}


def _actions_key(batch: ImportBatch, first: int, last: int) -> str:
    return f"action-lines:{batch.pk}:{batch.overlap_applied}:{RULE_VERSION}:{first}:{last}"


def warm_actions(batch: ImportBatch, plan: AllocationPlan) -> None:
    """Called by the worker while it still holds the plan, so the usual ranges open at once."""
    for last in (0, 2, 5, 11):
        cache.set(_actions_key(batch, 0, last), _compact_actions(plan, 0, last), CACHE_SECONDS)


def warm_periods(batch: ImportBatch, plan: AllocationPlan) -> None:
    """The balances of the range that the screens open with."""
    rng = Range(0, DEFAULT_HORIZON_MONTHS - 1, "month")
    cache.set_many({_periods_key(pk, rng): _periods_payload(batch, plan.pools[(code, uom)], rng)
                    for pk, code, uom in MaterialPool.objects.filter(batch=batch).values_list("pk", "code", "uom")},
                   CACHE_SECONDS)


def prepare_quietly(batch: ImportBatch, plan: AllocationPlan) -> None:
    """After new results are committed. Only a speed-up: without it the first readers wait longer."""
    try:
        persist.analyze()
        warm_actions(batch, plan)
        warm_periods(batch, plan)
    except Exception:
        log.warning("Could not prepare batch %s for readers", batch.pk, exc_info=True)


def actions_for(batch: ImportBatch, first: int, last: int, page: list[MaterialKey] | None = None) -> dict[MaterialKey, dict]:
    """Engine procurement actions for a month range, compacted. Published data never changes, so it is cached;
    Global exclusions only hide whole materials and are applied by the caller. With `page`, a range that nobody has
    opened yet is worked out for these materials only: each material's actions depend on its own supply alone."""
    key = _actions_key(batch, first, last)
    result = cache.get(key)
    if result is None and page is not None and len(page) <= Pagination.max_page_size:
        return _compact_actions(as_plan(batch, load_pools(batch, page)), first, last)
    if result is None:
        result = _compact_actions(as_plan(batch, load_pools(batch)), first, last)
        cache.set(key, result, CACHE_SECONDS)
    return result


SHORTAGE_SORTS = {
    "code": lambda p, a, n: p.code, "uom": lambda p, a, n: p.uom, "name": lambda p, a, n: p.name or "", "category": lambda p, a, n: p.category or "",
    "on_hand": lambda p, a, n: p.on_hand, "hold": lambda p, a, n: p.hold, "purchase": lambda p, a, n: a["purchase"],
    "expedite": lambda p, a, n: a["expedite"], "overdue": lambda p, a, n: a["overdue"],
    "affected": lambda p, a, n: n, "earliest_need": lambda p, a, n: a["earliest_need"],
    "action": lambda p, a, n: ACTION_PRIORITY.index(a["actions"][0]),
}


def shortage_rows(batch: ImportBatch, params, rng: Range, excluded: frozenset[str]) -> tuple[list, dict[str, int]]:
    """Materials with an action in the range. Order filters choose rows; quantities stay plant-wide."""
    actions = actions_for(batch, rng.first, rng.last)
    show_excluded = params.get("excluded") == "1"
    qs = MaterialPool.objects.filter(batch=batch, code__in={k[0] for k in actions})
    qs = search_materials(batch, qs, params.get("search", ""))
    if values := _multi(params, "category"):
        qs = qs.filter(category__in=values)
    groups, secs = _multi(params, "group"), _multi(params, "sec")
    matching = None
    if groups or secs:
        scope = QueryDict(mutable=True)
        scope.setlist("group", groups)
        scope.setlist("sec", secs)
        matching = set(order_rows(batch, scope, None).values_list("order_ref", flat=True))
    suppliers, origins = set(_multi(params, "supplier")), set(_multi(params, "origin"))
    wanted = set(_multi(params, "action"))
    rows, counts = [], defaultdict(int)
    for p in qs:
        a = actions.get((p.code, p.uom))
        if a is None or (p.code in excluded and not show_excluded):
            continue
        if matching is not None and not matching.intersection(a["affected"]):
            continue
        if suppliers and not suppliers.intersection(a["suppliers"]):
            continue
        if origins and not origins.intersection(a["origins"]):
            continue
        for name in a["actions"]:
            counts[name] += 1
        if wanted and not wanted.intersection(a["actions"]):
            continue
        rows.append((p, a, len(a["affected"])))
    rows.sort(key=lambda r: (r[0].code, r[0].uom))
    sort = params.get("sort") or "-affected,earliest_need"
    for raw in reversed(sort.split(",")):
        getter = SHORTAGE_SORTS.get(raw.lstrip("-"))
        if getter is None:
            continue
        known = [r for r in rows if getter(*r) is not None]
        unknown = [r for r in rows if getter(*r) is None]
        known.sort(key=lambda r, g=getter: g(*r), reverse=raw.startswith("-"))
        rows = known + unknown
    return rows, dict(counts)


def shortage_payload(batch: ImportBatch, page: list, rng: Range, excluded: frozenset[str], *,
                     orders_shown: int | None = 100) -> list[dict]:
    out = []
    for row, (_, a, n) in zip(with_periods(batch, [p for p, _, _ in page], rng, excluded), page, strict=True):
        shortages = [x["shortage"] for x in row["periods"]]
        out.append({**row, **{k: a[k] for k in ("actions", "purchase", "expedite", "overdue", "overdue_credit",
                                                "qc_relief", "earliest_need", "suppliers", "origins", "pos")},
                    "affected_count": n, "affected_orders": a["affected"][:orders_shown],
                    "shortage": None if any(s is None for s in shortages) else sum(shortages, ZERO)})
    return out


# ------------------------------------------------------------------ filters


def facets(batch: ImportBatch) -> dict:
    key = f"facets:{batch.pk}:{batch.overlap_applied}:{batch.exclusion_revision}"
    cached = cache.get(key)
    if cached is not None:
        return cached
    pools, orders = MaterialPool.objects.filter(batch=batch), readiness_rows(batch)

    def distinct(qs, field):
        return sorted(v for v in qs.order_by().values_list(field, flat=True).distinct() if v)

    body = {
        "categories": distinct(pools, "category"), "uoms": distinct(pools, "uom"),
        "groups": distinct(orders, "product_group"), "sec_items": distinct(orders, "sec_item"),
        "states": distinct(orders, "state"),
        "suppliers": distinct(ReceiptRow.objects.filter(batch=batch), "supplier"),
    }
    cache.set(key, body, CACHE_SECONDS)
    return body

