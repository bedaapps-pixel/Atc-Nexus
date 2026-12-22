"""Advisory comparison: what if an earlier order gave stock to a later one (C35, A43). Nothing is stored."""

from __future__ import annotations

from collections import defaultdict
from datetime import date
from decimal import Decimal

from apps.core.exceptions import BusinessRuleError
from apps.snapshots.models import ImportBatch
from nexus_engine.advisory import TransferError, move_stock
from nexus_engine.model import DemandResult, Readiness
from nexus_engine.readiness import LineAssessment, assess_line, roll_up

from .models import DemandLine, MaterialPool, MoOrder
from .queries import order_families, readiness_rows, source_row, with_parents
from .rehydrate import load_pools

DONORS_SHOWN = 25
IMPACTS_SHOWN = 100


def options(batch: ImportBatch, ref: str, params) -> dict | None:
    """Materials this order lacks in stock, each with earlier orders that hold some of it.

    Suggested donors wait for something else anyway. `all=1` lists every earlier order that holds stock.
    """
    order = readiness_rows(batch).filter(order_ref=ref).first()
    if order is None:
        return None
    family = order_families(batch, {ref})[ref]
    excluded = set(order.excluded_codes)
    lines = [d for d in DemandLine.objects.filter(batch=batch, order_ref__in=family, resolved=True)
             .exclude(status=Readiness.READY.value).order_by("start", "code", "fifo_rank")
             if d.code not in excluded and d.required > d.stock]
    names = {(p.code, p.uom): p.name or "" for p in MaterialPool.objects.filter(
        batch=batch, code__in={d.code for d in lines})}
    show_all = params.get("all") == "1"
    holding = _holding(batch, {d.code for d in lines}, family, params.get("search", "").strip())
    orders = {o.order_ref: o for o in readiness_rows(batch).filter(
        order_ref__in={d.order_ref for found in holding.values() for d in found})}
    return {
        "ref": ref, "status": order.status, "blocker_count": order.blocker_count,
        "materials": [{
            "line": d.line_id, "order_ref": d.order_ref, "row": source_row(d.line_id), "code": d.code, "uom": d.uom,
            "name": names.get((d.code, d.uom), ""), "status": d.status, "start": d.start, "required": d.required,
            "stock": d.stock, "need": d.required - d.stock, **_donors(d, holding[d.code, d.uom], orders, show_all),
        } for d in lines],
    }


def _holding(batch: ImportBatch, codes: set[str], family: set[str], term: str) -> dict[tuple, list[DemandLine]]:
    """Lines of other orders that hold stock of these materials, latest Start first: taking from it disturbs least."""
    rows = DemandLine.objects.filter(batch=batch, code__in=codes, stock__gt=0).exclude(order_ref__in=family)
    if term:
        rows = rows.filter(order_ref__icontains=term)
    out: dict[tuple, list[DemandLine]] = defaultdict(list)
    for d in rows.order_by("-fifo_rank"):
        out[d.code, d.uom].append(d)
    return out


def _donors(need: DemandLine, holding: list[DemandLine], orders: dict, show_all: bool) -> dict:
    missing = need.required - need.stock
    rows = []
    for d in holding:
        if d.fifo_rank >= need.fifo_rank:
            continue
        o = orders[d.order_ref]
        others = sum((b["code"], b["uom"]) != (need.code, need.uom) for b in o.blockers)
        waits = others > 0 or o.issue_count > 0
        if show_all or waits:
            rows.append({"line": d.line_id, "ref": d.order_ref, "row": source_row(d.line_id), "start": d.start,
                         "status": o.status, "product": o.product, "stock": d.stock, "quantity": min(d.stock, missing),
                         "waits_for_other": waits, "other_blockers": others})
    rows.sort(key=lambda r: r["stock"] < missing)  # stable: a full cover comes first
    return {"donor_count": len(rows), "donors": rows[:DONORS_SHOWN]}


def _line(d: DemandResult, a: LineAssessment) -> dict:
    return {"status": a.status.value, "stock": d.stock, "overdue": d.overdue, "dated": d.dated,
            "uncovered": d.uncovered, "ready_date": a.ready_date}


def compare(batch: ImportBatch, donor: str, recipient: str, qty: Decimal, excluded: frozenset[str]) -> dict:
    keys = {(d.code, d.uom) for d in DemandLine.objects.filter(batch=batch, line_id__in={donor, recipient})}
    if len(keys) != 1:
        raise BusinessRuleError("Choose two lines of the same material and unit.", code="invalid_transfer")
    key = keys.pop()
    if key[0] in excluded:
        raise BusinessRuleError("This material is excluded from the readiness of every order.", code="invalid_transfer")
    before = load_pools(batch, [key])[key]
    try:
        after = move_stock(before, donor, recipient, qty)
    except TransferError as exc:
        raise BusinessRuleError(str(exc), code="invalid_transfer") from exc

    snapshot = batch.snapshot_date
    changed: dict[str, list[dict]] = defaultdict(list)
    lines_after: dict[str, LineAssessment] = {}
    ends: dict[str, str] = {}
    for old, new in zip(before.demand, after.demand, strict=True):
        a, b = assess_line(old, before, snapshot), assess_line(new, after, snapshot)
        lines_after[new.line.id] = b
        if old.line.id in (donor, recipient):
            ends[old.line.id] = old.order.ref
        x, y = _line(old, a), _line(new, b)
        if x != y:
            changed[old.order.ref].append({"line": old.line.id, "row": old.line.row, "required": old.required,
                                           "before": x, "after": y})
    impacts = _impacts(batch, key, changed, lines_after, excluded)
    roles = {ends[donor]: "donor", ends[recipient]: "recipient"}
    for x in impacts:
        x["role"] = roles.get(x["ref"], "other")
    impacts.sort(key=lambda x: (("recipient", "donor", "other").index(x["role"]), x["start"] or date.max, x["ref"]))
    # Both orders always show; the others only when their status or dates move.
    shown = [x for x in impacts if x["role"] != "other" or x["before"] != x["after"]]
    return {"code": key[0], "uom": key[1], "name": before.name or "", "quantity": qty,
            "donor": ends[donor], "recipient": ends[recipient], "impact_count": len(shown),
            "impacts": shown[:IMPACTS_SHOWN]}


def _reading(rolled: tuple) -> dict:
    status, ready, late = rolled
    return {"status": status.value, "ready_date": ready, "days_late": late}


def _impacts(batch: ImportBatch, key, changed: dict[str, list[dict]], lines_after: dict[str, LineAssessment],
             excluded: frozenset[str]) -> list[dict]:
    """Every order whose own or linked child lines changed, with its status before and after."""
    refs = with_parents(batch, set(changed))
    families = order_families(batch, refs)
    members = set().union(*families.values())
    # Both sides are rolled up here, from the same lines: the stored status may stand for other exclusions.
    stored: dict[str, list[tuple]] = defaultdict(list)
    moved: dict[str, list[tuple]] = defaultdict(list)
    for ref, line_id, status, ready in (
            DemandLine.objects.filter(batch=batch, order_ref__in=members).exclude(code__in=excluded)
            .values_list("order_ref", "line_id", "status", "ready_date")):
        new = lines_after.get(line_id)
        stored[ref].append((Readiness(status), ready))
        moved[ref].append((new.status, new.ready_date) if new else (Readiness(status), ready))
    unknown = set(MoOrder.objects.filter(batch=batch, ref__in=members, component_rows=0).values_list("ref", flat=True))
    out = []
    for o in readiness_rows(batch).filter(order_ref__in=refs):
        family = families[o.order_ref]
        before, after = (_reading(roll_up(o.start, batch.snapshot_date, [x for ref in family for x in side[ref]],
                                          o.issue_count + len(unknown & family))) for side in (stored, moved))
        out.append({
            "ref": o.order_ref, "product": o.product, "start": o.start,
            "before": before, "after": after,
            "lines": [x for ref in sorted(family) for x in changed.get(ref, [])],
        })
    return out
