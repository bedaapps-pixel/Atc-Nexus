"""Ctrl+K record search over the active batch, grouped by record type. Finds records only; it calculates nothing."""

from __future__ import annotations

from django.db.models import Case, Count, IntegerField, Min, Q, Value, When

from apps.snapshots.models import ImportBatch

from .models import InventoryRow, MaterialPool, ReceiptRow, SupplyLot
from .queries import readiness_rows

MIN_TERM = 2
SHOWN = 5
RECEIPTS_SHOWN = 500


def _best(qs, field: str, term: str, *tie: str, also: str = ""):
    """Exact matches first, then those that start with the term, then the rest."""
    match = Q(**{f"{field}__icontains": term})
    if also:
        match |= Q(**{f"{also}__icontains": term})
    return qs.filter(match).annotate(match_rank=Case(
        When(**{f"{field}__iexact": term}, then=Value(0)), When(**{f"{field}__istartswith": term}, then=Value(1)),
        When(**{f"{field}__icontains": term}, then=Value(2)), default=Value(3), output_field=IntegerField(),
    )).order_by("match_rank", field, *tie)


def _group(kind: str, qs, build) -> dict:
    rows = list(qs[:SHOWN + 1])
    return {"kind": kind, "more": len(rows) > SHOWN, "results": [build(r) for r in rows[:SHOWN]]}


def _materials(batch: ImportBatch, term: str) -> dict:
    """Planned materials first, then materials that are only in stock."""
    planned = MaterialPool.objects.filter(batch=batch)
    group = _group("material", _best(planned, "code", term, "uom", also="name"),
                   lambda p: {"code": p.code, "uom": p.uom, "note": p.name or ""})
    stock = (InventoryRow.objects.filter(batch=batch, kind="stock", code__isnull=False, uom__isnull=False)
             .values("code", "uom").annotate(note=Min("name")))
    seen = {(r["code"], r["uom"]) for r in group["results"]}
    for r in _best(stock, "code", term, "uom", also="name")[:SHOWN * 2 + 1]:
        if (r["code"], r["uom"]) in seen:
            continue
        if len(group["results"]) == SHOWN:
            group["more"] = True
            break
        group["results"].append({"code": r["code"], "uom": r["uom"], "note": r["note"] or ""})
    return group


def search(batch: ImportBatch, term: str) -> list[dict]:
    term = term.strip()
    if len(term) < MIN_TERM:
        return []
    orders = readiness_rows(batch)
    receipts = ReceiptRow.objects.filter(batch=batch)

    def distinct(qs, field):
        return _best(qs.values(field).annotate(n=Count("id")), field, term)

    def lines(n: int) -> str:
        return f"{n} open receipt {'line' if n == 1 else 'lines'}"

    def of_orders(n: int) -> str:
        return f"{n} open {'order' if n == 1 else 'orders'}"

    groups = [
        _materials(batch, term),
        _group("order", _best(orders, "order_ref", term), lambda o: {"ref": o.order_ref, "note": o.product}),
        _group("po", distinct(receipts, "po"), lambda r: {"ref": r["po"], "note": lines(r["n"])}),
        _group("sec_item", distinct(orders, "sec_item"), lambda r: {"ref": r["sec_item"], "note": of_orders(r["n"])}),
        _group("supplier", distinct(receipts, "supplier"), lambda r: {"ref": r["supplier"], "note": lines(r["n"])}),
        _group("so_line", distinct(orders, "so_line"), lambda r: {"ref": r["so_line"], "note": of_orders(r["n"])}),
    ]
    return [g for g in groups if g["results"]]


def receipt_list(batch: ImportBatch, field: str, value: str) -> dict | None:
    """Open receipt lines of one purchase order or supplier, and how much of each is allocated to orders."""
    qs = ReceiptRow.objects.filter(batch=batch, **{field: value})
    count = qs.count()
    if count == 0:
        return None
    rows = list(qs.order_by("scheduled", "row")[:RECEIPTS_SHOWN])
    lots = {lot.receipt_line_id: lot for lot in SupplyLot.objects.filter(
        batch=batch, receipt_line_id__in=[r.line_id for r in rows])}
    known = set(MaterialPool.objects.filter(batch=batch, code__in={r.code for r in rows if r.code})
                .values_list("code", "uom"))
    known |= set(InventoryRow.objects.filter(batch=batch, kind="stock", code__in={r.code for r in rows if r.code})
                 .values_list("code", "uom"))
    out = []
    for r in rows:
        lot = lots.get(r.line_id)
        out.append({
            "id": r.line_id, "row": r.row, "po": r.po, "transfer": r.transfer_ref, "supplier": r.supplier,
            "country": r.country, "code": r.code, "uom": r.uom, "name": r.name or "", "scheduled": r.scheduled,
            "status": r.status, "open_qty": r.qty, "planned": lot is not None,
            "usable": lot.usable if lot else None, "overdue": lot.overdue if lot else False,
            "allocated": lot.allocated if lot else None, "opens": (r.code, r.uom) in known,
        })
    return {"count": count, "lines": out}
