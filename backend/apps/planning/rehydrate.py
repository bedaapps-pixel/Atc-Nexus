"""Rebuild engine pools from the stored ledger so screens reuse the engine's own formulas.

Nothing is allocated here: stock, credits, receipts and uncovered quantities come from the rows
written at calculation time. `nexus_engine.projection` and `.procurement` then read them.
"""

from __future__ import annotations

from collections.abc import Iterable

from apps.snapshots.models import ImportBatch
from nexus_engine.allocation import AllocationPlan
from nexus_engine.model import (
    Allocation,
    ComponentLine,
    DemandResult,
    Lot,
    MaterialKey,
    Order,
    Pool,
    PoolStatus,
    ReceiptLine,
)

from .models import DemandLine, LedgerEntry, MaterialPool, ReceiptRow, SupplyLot

RECEIPT_FIELDS = ("row", "transfer_ref", "po", "scheduled", "status", "source_location", "dest_location", "supplier",
                  "country", "city", "category", "code", "name", "uom", "qty")


def _order(ref: str, start) -> Order:
    return Order(ref=ref, row=0, product="", product_code=None, product_category="", start=start, end=None, state="",
                 qty_to_produce=None, product_uom=None, so_line=None, so_line_manual=None, source=None)


def source_row(line_id: str) -> int:
    return int(line_id.split(":", 1)[1])


def load_pools(batch: ImportBatch, keys: Iterable[MaterialKey] | None = None) -> dict[MaterialKey, Pool]:
    """Pools with demand (FIFO order), supply lots and allocations. `keys=None` loads the whole batch."""
    wanted = None if keys is None else set(keys)
    scope: dict = {"batch_id": batch.pk}
    if wanted is not None:
        scope["code__in"] = {code for code, _ in wanted}

    pools: dict[MaterialKey, Pool] = {}
    for p in MaterialPool.objects.filter(**scope).order_by("id"):
        key = (p.code, p.uom)
        if wanted is None or key in wanted:
            pools[key] = Pool(key=key, name=p.name, category=p.category, on_hand=p.on_hand, hold=p.hold,
                              opening=p.opening, incoming_control=p.incoming_control, status=PoolStatus(p.status),
                              reasons=list(p.reasons), supply_flags=list(p.supply_flags),
                              supply_risk=set(p.supply_risk), stock_left=p.stock_left)

    demand: dict[str, DemandResult] = {}
    for d in (DemandLine.objects.filter(**scope).order_by("code", "uom", "fifo_rank").values_list(
            "line_id", "order_ref", "code", "uom", "start", "bucket_month", "backlog", "original_qty", "required",
            "fifo_rank", "resolved", "stock", "overdue", "dated", "uncovered").iterator(chunk_size=5000)):
        pool = pools.get((d[2], d[3]))
        if pool is None:
            continue
        line = ComponentLine(id=d[0], order_ref=d[1], row=source_row(d[0]), category=pool.category, code=d[2],
                             name=pool.name, uom=d[3], qty=d[7])
        result = DemandResult(line=line, order=_order(d[1], d[4]), key=pool.key, start=d[4], bucket_month=d[5],
                              backlog=d[6], original_qty=d[7], required=d[8], fifo_rank=d[9], resolved=d[10],
                              stock=d[11], overdue=d[12], dated=d[13], uncovered=d[14])
        pool.demand.append(result)
        demand[d[0]] = result

    receipts = {}
    for row in ReceiptRow.objects.filter(**scope).values("line_id", *RECEIPT_FIELDS):
        line_id = row.pop("line_id")
        receipts[line_id] = ReceiptLine(id=line_id, **row)
    lots: dict[str, Lot] = {}
    for s in SupplyLot.objects.filter(**scope).order_by("id"):
        pool = pools.get((s.code, s.uom))
        if pool is not None:
            lot = Lot(receipts[s.receipt_line_id], s.overdue, s.usable, s.qty, s.allocated)
            pool.lots.append(lot)
            lots[s.receipt_line_id] = lot

    entries = LedgerEntry.objects.filter(batch_id=batch.pk)
    if wanted is not None:
        entries = entries.filter(line_id__in=DemandLine.objects.filter(**scope).values("line_id"))
    for line_id, kind, qty, receipt_id, usable in entries.order_by("id").values_list(
            "line_id", "kind", "qty", "receipt_line_id", "usable").iterator(chunk_size=5000):
        d = demand.get(line_id)
        if d is None:
            continue
        take = Allocation(line_id, kind, qty, receipt_id, usable)
        d.takes.append(take)
        if receipt_id is not None:
            lots[receipt_id].takes.append(take)
    return pools


def as_plan(batch: ImportBatch, pools: dict[MaterialKey, Pool]) -> AllocationPlan:
    """The part of an AllocationPlan that procurement actions read."""
    return AllocationPlan(snapshot_date=batch.snapshot_date, pools=pools, orders={}, components_by_order={},
                          demand_by_id={d.line.id: d for pool in pools.values() for d in pool.demand})
