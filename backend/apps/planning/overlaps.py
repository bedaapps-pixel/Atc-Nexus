"""MO and PCON orders for the same sale (C7, A13, A14): what both ask for, and the approved reductions.

An approval names the line that is kept, the line that is reduced, the quantity and the proof. It belongs to one
snapshot. The worker then recalculates the batch (see refresh.py).
"""

from __future__ import annotations

from collections import defaultdict
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.audit.services import record
from apps.core.exceptions import BusinessRuleError, Conflict
from apps.snapshots.models import ImportBatch, SnapshotPointer
from nexus_engine.model import ZERO, plain
from nexus_engine.readiness import is_pcon

from . import refresh
from .models import DemandLine, MaterialPool, OrderReadiness, OverlapApproval
from .queries import readiness_rows, source_row


def active(batch: ImportBatch):
    return OverlapApproval.objects.filter(batch=batch, removed_at__isnull=True)


def _used(approvals) -> dict[str, Decimal]:
    """Quantity each line already gave or supports. A line is only ever on one side, so one total is enough."""
    used: dict[str, Decimal] = defaultdict(lambda: ZERO)
    for a in approvals:
        used[a.keep_line_id] += a.qty
        used[a.reduce_line_id] += a.qty
    return used


def _group_key(o: OrderReadiness) -> tuple:
    return o.so_line, o.product_code


def groups(batch: ImportBatch) -> list[dict]:
    """Flagged orders per sale line and product, with the materials that an MO and a PCON both need."""
    orders: dict[tuple, list[OrderReadiness]] = defaultdict(list)
    for o in readiness_rows(batch).filter(overlap_review=True).order_by("start", "order_ref"):
        orders[_group_key(o)].append(o)
    refs = {o.order_ref for members in orders.values() for o in members}
    lines: dict[str, list[DemandLine]] = defaultdict(list)
    for d in DemandLine.objects.filter(batch=batch, order_ref__in=refs).order_by("code", "uom", "fifo_rank"):
        lines[d.order_ref].append(d)
    names = {(c, u): n or "" for c, u, n in MaterialPool.objects.filter(
        batch=batch, code__in={d.code for found in lines.values() for d in found}).values_list("code", "uom", "name")}
    used = _used(active(batch))
    earlier = _earlier(batch)

    out = []
    for (so_line, product_code), members in sorted(orders.items()):
        materials: dict[tuple[str, str], list[DemandLine]] = defaultdict(list)
        for o in members:
            for d in lines[o.order_ref]:
                materials[(d.code, d.uom)].append(d)
        shared = []
        for (code, uom), found in sorted(materials.items()):
            if len({is_pcon(d.order_ref) for d in found}) == 2:
                shared.append({"code": code, "uom": uom, "name": names.get((code, uom), ""), "lines": [{
                    "line": d.line_id, "ref": d.order_ref, "pcon": is_pcon(d.order_ref), "row": source_row(d.line_id),
                    "start": d.start, "quantity": d.original_qty, "available": d.original_qty - used[d.line_id],
                } for d in found], "suggestions": _suggest(found, used, earlier.get((code, uom), []))})
        out.append({"so_line": so_line, "product_code": product_code, "product": members[0].product, "orders": [{
            "ref": o.order_ref, "pcon": is_pcon(o.order_ref), "start": o.start, "state": o.state, "status": o.status,
            "order_qty": o.order_qty, "product_uom": o.product_uom} for o in members], "materials": shared})
    return out


def _earlier(batch: ImportBatch) -> dict[tuple[str, str], list[OverlapApproval]]:
    """The last word on each pair of orders and material in earlier data; a removed approval is not offered again."""
    latest: dict[tuple, OverlapApproval] = {}
    for a in OverlapApproval.objects.exclude(batch=batch).select_related("created_by").order_by("id"):
        latest[(a.keep_ref, a.reduce_ref, a.code, a.uom)] = a
    done = set(OverlapApproval.objects.filter(batch=batch).values_list("keep_ref", "reduce_ref", "code", "uom"))
    out: dict[tuple[str, str], list[OverlapApproval]] = defaultdict(list)
    for key, a in latest.items():
        if a.removed_at is None and key not in done:
            out[(a.code, a.uom)].append(a)
    return out


def _suggest(found: list[DemandLine], used: dict[str, Decimal], earlier: list[OverlapApproval]) -> list[dict]:
    """Only where each order still has exactly one line of the material, so nothing has to be guessed."""
    by_ref: dict[str, list[DemandLine]] = defaultdict(list)
    for d in found:
        by_ref[d.order_ref].append(d)
    out = []
    for a in earlier:
        keep, reduce_ = by_ref.get(a.keep_ref, []), by_ref.get(a.reduce_ref, [])
        if len(keep) != 1 or len(reduce_) != 1:
            continue
        qty = min(a.qty, *(d.original_qty - used[d.line_id] for d in (keep[0], reduce_[0])))
        if qty > 0:
            out.append({"keep": keep[0].line_id, "reduce": reduce_[0].line_id, "quantity": qty,
                        "evidence": a.evidence, "approved_by": a.created_by.full_name, "approved_at": a.created_at})
    return out


def payload(a: OverlapApproval, batch: ImportBatch) -> dict:
    return {
        "id": a.pk, "keep": a.keep_line_id, "reduce": a.reduce_line_id, "keep_ref": a.keep_ref,
        "reduce_ref": a.reduce_ref, "keep_row": a.keep_row, "reduce_row": a.reduce_row, "code": a.code, "uom": a.uom,
        "quantity": a.qty, "evidence": a.evidence, "approved_by": a.created_by.full_name, "approved_at": a.created_at,
        "removed_by": a.removed_by.full_name if a.removed_by else None, "removed_at": a.removed_at,
        "removed_reason": a.removed_reason, "applied": (a.until or a.since) <= batch.overlap_applied,
    }


def history(batch: ImportBatch) -> list[dict]:
    rows = OverlapApproval.objects.filter(batch=batch).select_related("created_by", "removed_by")
    return [payload(a, batch) for a in rows]


def _locked(batch_id: int) -> ImportBatch:
    """The pointer first, as in a publication, so nothing can replace the active data meanwhile."""
    pointer = SnapshotPointer.get(lock=True)
    if pointer.active_id != batch_id:
        raise Conflict(f"The data changed to revision {pointer.revision}. Refresh to continue.", code="stale_revision")
    return ImportBatch.objects.select_for_update().get(pk=batch_id)


def _changed(batch: ImportBatch) -> None:
    batch.save(update_fields=["overlap_wanted"])
    refresh.queue_if_outdated(batch)


def approve(user, batch_id: int, keep: str, reduce_: str, qty: Decimal, evidence: str, request=None) -> OverlapApproval:
    with transaction.atomic():
        batch = _locked(batch_id)
        lines = {d.line_id: d for d in DemandLine.objects.filter(batch=batch, line_id__in={keep, reduce_})}
        if len(lines) != 2:
            raise BusinessRuleError("Choose two different lines of the active data.", code="unknown_line")
        a, b = lines[keep], lines[reduce_]
        if (a.code, a.uom) != (b.code, b.uom):
            raise BusinessRuleError("Both lines must have the same material and unit.", code="material_differs")
        orders = {o.order_ref: o for o in readiness_rows(batch).filter(
            order_ref__in={a.order_ref, b.order_ref}, overlap_review=True)}
        if (len(orders) != 2 or len({_group_key(o) for o in orders.values()}) != 1
                or is_pcon(a.order_ref) == is_pcon(b.order_ref)):
            raise BusinessRuleError("Choose one MO and one PCON for the same sale line and product.", code="no_overlap")
        current = list(active(batch))
        if any((x.keep_line_id, x.reduce_line_id) == (keep, reduce_) for x in current):
            raise BusinessRuleError("This overlap is already approved. Remove it first to change it.",
                                    code="already_approved")
        if any(x.keep_line_id == reduce_ or x.reduce_line_id == keep for x in current):
            raise BusinessRuleError("One of these lines is already used the other way round.", code="chained_overlap")
        used = _used(current)
        room = min(a.original_qty - used[keep], b.original_qty - used[reduce_])
        if qty > room:
            raise BusinessRuleError(f"At most {plain(room)} {a.uom} can still overlap between these lines.",
                                    code="quantity_too_large")
        batch.overlap_wanted += 1
        try:
            with transaction.atomic():
                row = OverlapApproval.objects.create(
                    batch=batch, keep_line_id=keep, reduce_line_id=reduce_, keep_ref=a.order_ref,
                    reduce_ref=b.order_ref, keep_row=source_row(keep), reduce_row=source_row(reduce_), code=a.code,
                    uom=a.uom, qty=qty, evidence=evidence, since=batch.overlap_wanted, created_by=user)
        except IntegrityError as exc:
            raise BusinessRuleError("This overlap is already approved.", code="already_approved") from exc
        record("overlap.approve", request=request, actor=user, target=row, target_label=f"{a.code}: {b.order_ref}",
               detail={"snapshot_date": batch.snapshot_date.isoformat(), "code": a.code, "uom": a.uom,
                       "quantity": str(qty), "keep": a.order_ref, "keep_row": row.keep_row, "reduce": b.order_ref,
                       "reduce_row": row.reduce_row, "evidence": evidence})
        _changed(batch)
    return row


def remove(user, batch_id: int, approval_id: int, reason: str, request=None) -> None:
    with transaction.atomic():
        batch = _locked(batch_id)
        row = active(batch).filter(pk=approval_id).first()
        if row is None:
            raise BusinessRuleError("This approval was already removed.", code="already_removed")
        batch.overlap_wanted += 1
        row.until, row.removed_by, row.removed_at, row.removed_reason = (
            batch.overlap_wanted, user, timezone.now(), reason)
        row.save()
        record("overlap.remove", request=request, actor=user, target=row, target_label=f"{row.code}: {row.reduce_ref}",
               detail={"code": row.code, "uom": row.uom, "quantity": str(row.qty), "keep": row.keep_ref,
                       "reduce": row.reduce_ref, "reason": reason})
        _changed(batch)
