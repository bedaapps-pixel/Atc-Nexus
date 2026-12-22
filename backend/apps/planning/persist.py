"""Write engine inputs and results for one batch, and read inputs back.

Rows are streamed with PostgreSQL COPY: a full Odoo export (about 120k component
rows) loads in seconds instead of minutes with ORM inserts.
"""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Iterable, Sequence
from datetime import date

from django.db import connection

from apps.snapshots.models import DataIssue
from nexus_engine.allocation import AllocationPlan
from nexus_engine.bom import bom_exceptions
from nexus_engine.dates import build_periods, month_start
from nexus_engine.model import (
    ZERO,
    Classification,
    ComponentLine,
    DemandAdjustment,
    Order,
    Readiness,
    ReceiptLine,
    SnapshotInput,
    StockRow,
)
from nexus_engine.projection import gap_at_start, project
from nexus_engine.readiness import Assessment, OrderAssessment

from .models import (
    RESULT_MODELS,
    SOURCE_MODELS,
    ClassificationRow,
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

PROJECTION_MONTHS = 12
ACTION_MONTHS = 6  # horizon of the action counts in the summary (`actions_6m`)


def _cell(value):
    if isinstance(value, (list, dict)):
        return json.dumps(value, ensure_ascii=False)
    return value


def copy_rows(model, fields: Sequence[str], rows: Iterable[Sequence]) -> int:
    """COPY rows into the model's table. `fields` are column names (FKs as `batch_id`)."""
    table = connection.ops.quote_name(model._meta.db_table)
    cols = ", ".join(connection.ops.quote_name(f) for f in fields)
    count = 0
    with connection.cursor() as cur:
        with cur.cursor.copy(f"COPY {table} ({cols}) FROM STDIN") as copy:
            for row in rows:
                copy.write_row([_cell(v) for v in row])
                count += 1
    return count


def save_issues(batch_id: int, stage: str, issues: list[dict]) -> None:
    DataIssue.objects.bulk_create(
        [DataIssue(batch_id=batch_id, stage=stage, severity=i["severity"], role=i.get("role") or "",
                   row=i.get("row"), column=i.get("column") or "", code=i["code"], message=i["message"],
                   material_code=(i.get("material_code") or "")[:120], material_uom=(i.get("material_uom") or "")[:60],
                   order_ref=(i.get("order_ref") or "")[:80])
         for i in issues], batch_size=2000)


def purge_batch_rows(batch_id: int, models=(*RESULT_MODELS, *SOURCE_MODELS)) -> None:
    """Delete every source and result row of a batch (raw SQL: no per-row ORM work)."""
    with connection.cursor() as cur:
        for model in models:
            cur.execute(f"DELETE FROM {connection.ops.quote_name(model._meta.db_table)} WHERE batch_id = %s",
                        [batch_id])


def analyze(models=(*RESULT_MODELS, *SOURCE_MODELS)) -> None:
    """Tell PostgreSQL about the new rows now. Until its own next round it would read whole tables for one material."""
    tables = ", ".join(connection.ops.quote_name(m._meta.db_table) for m in models)
    with connection.cursor() as cur:
        cur.execute(f"ANALYZE {tables}")


# ------------------------------------------------------------------ sources


def save_sources(batch_id: int, snap: SnapshotInput) -> dict[str, int]:
    b = batch_id
    counts = {}
    counts["orders"] = copy_rows(MoOrder, [
        "batch_id", "ref", "row", "product", "product_code", "product_category", "start", "end", "state",
        "qty_to_produce", "product_uom", "so_line", "so_line_manual", "source", "bom", "lot", "component_rows",
    ], ((b, o.ref, o.row, o.product or "", o.product_code, o.product_category or "", o.start, o.end,
         o.state or "", o.qty_to_produce, o.product_uom, o.so_line, o.so_line_manual, o.source, o.bom, o.lot,
         o.component_rows) for o in snap.orders))
    counts["components"] = copy_rows(MoComponent, [
        "batch_id", "line_id", "order_ref", "row", "category", "code", "name", "uom", "qty", "bom_line",
        "bom_component",
    ], ((b, c.id, c.order_ref, c.row, c.category, c.code, c.name, c.uom, c.qty, c.bom_line, c.bom_component)
        for c in snap.components))
    inv_fields = ["batch_id", "kind", "row", "code", "uom", "name", "category", "on_hand", "incoming"]
    counts["stock"] = copy_rows(InventoryRow, inv_fields, (
        (b, "stock", s.row, s.code, s.uom, s.name, s.category, s.on_hand, s.incoming) for s in snap.stock))
    counts["holds"] = copy_rows(InventoryRow, inv_fields, (
        (b, "hold", s.row, s.code, s.uom, s.name, s.category, s.on_hand, s.incoming) for s in snap.holds))
    counts["receipts"] = copy_rows(ReceiptRow, [
        "batch_id", "line_id", "row", "transfer_ref", "po", "scheduled", "status", "source_location",
        "dest_location", "supplier", "country", "city", "category", "code", "name", "uom", "qty",
    ], ((b, r.id, r.row, r.transfer_ref, r.po, r.scheduled, r.status, r.source_location, r.dest_location,
         r.supplier, r.country, r.city, r.category, r.code, r.name, r.uom, r.qty) for r in snap.receipts))
    counts["classification"] = save_classification(b, snap.classification)
    return counts


def save_classification(batch_id: int, rows: list[Classification]) -> int:
    return copy_rows(ClassificationRow, [
        "batch_id", "code", "odoo_category", "description", "main_product", "product_type", "product_category",
        "kva", "sec_item", "single_dual", "kv",
    ], ((batch_id, c.code, c.odoo_category, c.description, c.main_product, c.product_type, c.product_category,
         c.kva, c.sec_item, c.single_dual, c.kv) for c in rows))


def load_classification(batch_id: int) -> list[Classification]:
    return [Classification(**row) for row in ClassificationRow.objects.filter(batch_id=batch_id).values(
        "code", "odoo_category", "description", "main_product", "product_type", "product_category", "kva",
        "sec_item", "single_dual", "kv").order_by("id")]


def load_input(batch_id: int, snapshot_date: date) -> SnapshotInput:
    """Rebuild the engine input from stored source rows (for recalculation)."""
    orders = [Order(**o) for o in MoOrder.objects.filter(batch_id=batch_id).order_by("row").values(
        "ref", "row", "product", "product_code", "product_category", "start", "end", "state", "qty_to_produce",
        "product_uom", "so_line", "so_line_manual", "source", "bom", "lot", "component_rows")]
    comps = [ComponentLine(id=c.pop("line_id"), **c) for c in MoComponent.objects.filter(batch_id=batch_id)
             .order_by("row").values("line_id", "order_ref", "row", "category", "code", "name", "uom", "qty",
                                     "bom_line", "bom_component")]
    inv = InventoryRow.objects.filter(batch_id=batch_id).order_by("row")
    fields = ("code", "uom", "name", "category", "on_hand", "incoming", "row")
    stock = [StockRow(**r) for r in inv.filter(kind="stock").values(*fields)]
    holds = [StockRow(**r) for r in inv.filter(kind="hold").values(*fields)]
    receipts = [ReceiptLine(id=r.pop("line_id"), **r) for r in ReceiptRow.objects.filter(batch_id=batch_id)
                .order_by("row").values("line_id", "row", "transfer_ref", "po", "scheduled", "status",
                                        "source_location", "dest_location", "supplier", "country", "city",
                                        "category", "code", "name", "uom", "qty")]
    adjustments = [DemandAdjustment(a.keep_line_id, a.reduce_line_id, a.qty, a.evidence)
                   for a in OverlapApproval.objects.filter(batch_id=batch_id, removed_at__isnull=True).order_by("id")]
    return SnapshotInput(snapshot_date, orders, comps, stock, holds, receipts, load_classification(batch_id),
                         adjustments)


# ------------------------------------------------------------------ results


def save_results(batch_id: int, plan: AllocationPlan, assessment: Assessment,
                 exclusion_revision: int = 0) -> dict[str, int]:
    b = batch_id
    snap = plan.snapshot_date
    counts = {}

    def pool_rows():
        for pool in plan.pools.values():
            needed = [d for d in pool.demand if d.required > 0]  # an approved overlap can leave a line without need
            yield (b, pool.code, pool.uom, pool.name, pool.category, pool.on_hand, pool.hold, pool.opening,
                   pool.incoming_control, pool.transfer_total, pool.overdue_total, pool.stock_left,
                   pool.status.value, pool.reasons, pool.supply_flags, sorted(pool.supply_risk),
                   sum((d.required for d in pool.demand), ZERO), sum((d.uncovered for d in pool.demand), ZERO),
                   len(needed), len(pool.zero_lines), len({d.order.ref for d in needed}),
                   min((d.start for d in needed), default=None))

    counts["pools"] = copy_rows(MaterialPool, [
        "batch_id", "code", "uom", "name", "category", "on_hand", "hold", "opening", "incoming_control",
        "transfer_total", "overdue_total", "stock_left", "status", "reasons", "supply_flags", "supply_risk",
        "demand_total", "uncovered_total", "line_count", "zero_line_count", "order_count", "earliest_start",
    ], pool_rows())

    def demand_rows():
        for pool in plan.pools.values():
            for d in pool.demand:
                la = assessment.lines.get(d.line.id)
                yield (b, d.line.id, d.order.ref, pool.code, pool.uom, d.start, d.bucket_month, d.backlog,
                       d.original_qty, d.required, d.fifo_rank, d.resolved, d.stock, d.overdue, d.dated,
                       d.uncovered, gap_at_start(d, snap), d.last_usable,
                       la.status.value if la else "", la.reasons if la else [], la.ready_date if la else None)

    counts["demand_lines"] = copy_rows(DemandLine, [
        "batch_id", "line_id", "order_ref", "code", "uom", "start", "bucket_month", "backlog", "original_qty",
        "required", "fifo_rank", "resolved", "stock", "overdue", "dated", "uncovered", "gap_at_start",
        "last_usable", "status", "reasons", "ready_date",
    ], demand_rows())

    counts["lots"] = copy_rows(SupplyLot, [
        "batch_id", "receipt_line_id", "code", "uom", "overdue", "usable", "qty", "allocated",
    ], ((b, lot.receipt.id, pool.code, pool.uom, lot.overdue, lot.usable, lot.qty, lot.allocated)
        for pool in plan.pools.values() for lot in pool.lots))

    counts["ledger"] = copy_rows(LedgerEntry, ["batch_id", "line_id", "kind", "qty", "receipt_line_id", "usable"], (
        (b, a.demand_id, a.kind, a.qty, a.receipt_id, a.usable)
        for pool in plan.pools.values() for d in pool.demand for a in d.takes))

    periods = build_periods(snap, PROJECTION_MONTHS, "month")

    def period_rows():
        for pool in plan.pools.values():
            for i, r in enumerate(project(pool, periods)):
                yield (b, pool.code, pool.uom, i, r.period.start, r.opening, r.demand, r.backlog,
                       r.incoming_dated, r.incoming_conditional, r.closing, r.shortage, r.deferred_out)

    counts["periods"] = copy_rows(PoolPeriod, [
        "batch_id", "code", "uom", "index", "month", "opening", "demand", "backlog", "incoming_dated",
        "incoming_conditional", "closing", "shortage", "deferred_out",
    ], period_rows())

    counts["readiness"] = save_readiness(b, assessment, snap, exclusion_revision)
    return counts


BLOCKING = {Readiness.DATA_ISSUE, Readiness.UNCOVERED, Readiness.LATE}


def _blockers(oa: OrderAssessment) -> list[dict]:
    """Distinct materials that stop or delay the order, most severe first (oa.lines is already sorted)."""
    seen: dict[tuple[str, str], dict] = {}
    for la in oa.lines:
        if la.status in BLOCKING:
            code, uom = la.demand.key
            seen.setdefault((code, uom), {"code": code, "uom": uom, "name": la.demand.line.name or "",
                                          "status": la.status.value})
    return list(seen.values())


def save_readiness(batch_id: int, assessment: Assessment, snapshot_date: date, exclusion_revision: int) -> int:
    first_month = month_start(snapshot_date)

    def rows():
        for ref, oa in assessment.orders.items():
            o = oa.order
            bucket = None if o.start is None else max(first_month, month_start(o.start))
            blockers = _blockers(oa)
            yield (batch_id, exclusion_revision, ref, o.product or "", o.product_code, o.so_line, o.qty_to_produce,
                   o.product_uom, o.state or "", o.start, bucket, blockers, len(blockers), oa.excluded_codes,
                   oa.status.value, oa.reasons, oa.warnings, oa.ready_date, oa.days_late, oa.sec_item, oa.sec_source,
                   oa.product_group, oa.overlap_review, oa.awaiting_confirmation, oa.children,
                   assessment.parent_of.get(ref), len(oa.lines), len(oa.blocking), len(oa.issues))

    return copy_rows(OrderReadiness, [
        "batch_id", "exclusion_revision", "order_ref", "product", "product_code", "so_line", "order_qty",
        "product_uom", "state", "start", "bucket_month", "blockers", "blocker_count", "excluded_codes",
        "status", "reasons", "warnings", "ready_date", "days_late", "sec_item", "sec_source", "product_group",
        "overlap_review", "awaiting_confirmation", "children", "parent", "line_count", "blocking_count",
        "issue_count",
    ], rows())


# ------------------------------------------------------------------ engine findings and summary


def engine_issues(plan: AllocationPlan) -> list[dict]:
    """Findings that affect planning, shown in Data Quality next to validation issues."""
    out: list[dict] = []
    for pool in plan.pools.values():
        if not pool.resolved:
            for reason in pool.reasons or [pool.status.value]:
                out.append(dict(severity="critical", code=pool.status.value, message=reason,
                                material_code=pool.code, material_uom=pool.uom))
        elif pool.reasons:
            for reason in pool.reasons:
                out.append(dict(severity="warning", code="stock_note", message=reason,
                                material_code=pool.code, material_uom=pool.uom))
        for flag in pool.supply_flags:
            out.append(dict(severity="warning", code="supply_discrepancy", message=flag,
                            material_code=pool.code, material_uom=pool.uom))
    for issue in plan.line_issues:
        out.append(dict(severity="critical", code="line_issue", message=issue.reason, role="mo", row=issue.line.row,
                        order_ref=issue.order_ref, material_code=issue.line.code or ""))
    for ri in plan.receipt_issues:
        out.append(dict(severity="warning", code="receipt_excluded", message=ri.reason, role="transfer",
                        row=ri.receipt.row, material_code=ri.receipt.code or "", material_uom=ri.receipt.uom or ""))
    for r in plan.unplanned_receipts:
        out.append(dict(severity="warning", code="no_open_demand",
                        message=f"Incoming {r.transfer_ref} has no open demand for this code and unit",
                        role="transfer", row=r.row, material_code=r.code or "", material_uom=r.uom or ""))
    for x in bom_exceptions(plan):
        out.append(dict(severity="warning", code=x.kind, message=x.reason, role="mo", row=x.line.row,
                        order_ref=x.line.order_ref, material_code=x.line.code or "", material_uom=x.line.uom or ""))
    for err in plan.adjustment_errors:
        out.append(dict(severity="critical", code="adjustment", message=err))
    return out


def readiness_summary(assessment: Assessment, actions: dict) -> dict:
    """The part of the summary that depends on Global exclusions."""
    statuses = Counter(oa.status.value for oa in assessment.orders.values())
    action_counts = Counter(k for m in actions.values() for k in m.actions)
    return {
        "readiness": dict(sorted(statuses.items())),
        "actions_6m": dict(sorted(action_counts.items())),
        "action_materials_6m": len(actions),
    }


def build_summary(plan: AllocationPlan, assessment: Assessment, actions: dict) -> dict:
    return {
        **readiness_summary(assessment, actions),
        "snapshot_date": plan.snapshot_date.isoformat(),
        "orders_total": len(plan.orders),
        "orders_active": len(assessment.orders),
        "pools": len(plan.pools),
        "pools_unknown_stock": sum(1 for p in plan.pools.values() if p.status.value == "unknown_stock"),
        "pools_unresolved": sum(1 for p in plan.pools.values() if p.status.value == "unresolved_priority"),
        "pools_supply_flags": sum(1 for p in plan.pools.values() if p.supply_flags),
        "demand_lines": len(plan.demand_by_id),
        "line_issues": len(plan.line_issues),
        "receipt_issues": len(plan.receipt_issues),
        "unplanned_receipts": len(plan.unplanned_receipts),
        "uncovered_materials": sum(1 for p in plan.pools.values()
                                   if any(d.uncovered > 0 for d in p.demand)),
    }

