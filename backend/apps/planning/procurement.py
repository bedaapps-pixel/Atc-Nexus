"""Procurement follow-up: one row per action line of the engine, worded for a follow-up meeting.

Quantities and dates come from the stored ledger through `queries.actions_for`; nothing is recalculated here.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from django.db.models import F

from apps.snapshots.models import ImportBatch
from apps.tasks.models import Task
from nexus_engine.dates import latest_receipt_date_for

from .models import MaterialPool
from .queries import (
    ACTION_PRIORITY,
    Range,
    _multi,
    _name_match,
    actions_for,
    category_and_unit,
)

ORDERS_SHOWN = 100
SORTS = {"code", "name", "quantity", "open_qty", "supplier", "po", "scheduled", "usable", "target_date", "days",
         "earliest_need", "affected_count", "category", "uom", "origin"}


@dataclass
class Found:
    rows: list[dict]
    action_counts: dict[str, int]
    groups: list[dict]


def qty(value: Decimal | None) -> str:
    """Same display rule as the screens: two decimals, and a real quantity never reads as zero."""
    if value is None:
        return "an unknown quantity"
    if value and abs(value) < Decimal("0.005"):
        return "less than 0.01"
    return f"{value:,.2f}".rstrip("0").rstrip(".")


def day(value: date | None) -> str:
    return f"{value:%d %b %Y}" if value else "an unknown date"


def explain(x: dict) -> tuple[str, str]:
    """What happened, and the recommended next step."""
    uom = x["uom"]
    supplier = x["supplier"].rstrip(". ") if x["supplier"] != "Unassigned" else "the supplier"
    ref = x["po"] or x["transfer"] or "a receipt without a PO"
    if x["action"] == "purchase":
        late = " That date has passed, so order at once." if x["target_passed"] else ""
        return (f"{qty(x['quantity'])} {uom} is not covered by stock or any open receipt.",
                f"Buy {qty(x['quantity'])} {uom}, received by {day(x['target_date'])}.{late}")
    if x["action"] == "expedite":
        what = (f"{qty(x['quantity'])} of {qty(x['open_qty'])} {uom} on {ref} is usable {day(x['usable'])}, "
                f"after it is first needed on {day(x['earliest_need'])}.")
        if x["target_passed"]:
            return what, (f"Agree the earliest possible date with {supplier}. "
                          f"Receipt by {day(x['target_date'])} would have been in time.")
        return what, f"Ask {supplier} to deliver by {day(x['target_date'])}, {x['days']} days earlier."
    if x["action"] == "late":
        needed = f" Orders count on {qty(x['quantity'])} of it." if x["quantity"] else ""
        return (f"{qty(x['open_qty'])} {uom} on {ref} was due {day(x['scheduled'])}, {x['days']} days ago.{needed}",
                f"Get a confirmed delivery date from {supplier}.")
    if x["action"] == "qc_review":
        return (f"{qty(x['open_qty'])} {uom} is on QC hold while orders are short or depend on late supply.",
                f"Ask QC to review it. A release could cover up to {qty(x['quantity'])} {uom} of the shortage.")
    if x["action"] == "verify":
        return x["note"], "Check the open receipts in Odoo before buying or expediting."
    return x["note"], "Correct the record in Odoo, then publish new data."


def source_key(x: dict) -> str:
    """Identifies the same follow-up across snapshots, so an open task stays linked to it."""
    return "|".join([x["action"], x["code"], x["uom"], x["po"] or "", x["transfer"] or ""])


def _lines(batch: ImportBatch, params, rng: Range, excluded: frozenset[str]) -> list[dict]:
    actions = actions_for(batch, rng.first, rng.last)
    pools = category_and_unit(MaterialPool.objects.filter(batch=batch, code__in={k[0] for k in actions}), params)
    term = params.get("search", "").strip()
    direct = set(pools.filter(_name_match(term)).values_list("code", "uom")) if term else set()
    out = []
    for p in pools:
        key = (p.code, p.uom)
        if key not in actions or p.code in excluded:
            continue
        for line in actions[key]["lines"]:
            if term and not _matches(line, term, key in direct):
                continue
            x = {**line, "code": p.code, "uom": p.uom, "name": p.name or "", "category": p.category or "",
                 "affected_count": len(line["affected"])}
            if x["action"] == "purchase" and x["earliest_need"]:
                x["target_date"] = latest_receipt_date_for(x["earliest_need"])
                x["target_passed"] = x["target_date"] < batch.snapshot_date
            x["id"] = "|".join([x["action"], x["code"], x["uom"], x["receipt"] or ""])
            out.append(x)
    return out


def _matches(line: dict, term: str, material: bool) -> bool:
    """A PO, supplier or order search keeps only its own lines, not every line of the material."""
    if material:
        return True
    t = term.casefold()
    if any(t in (line[k] or "").casefold() for k in ("supplier", "po", "transfer")):
        return True
    return any(t in ref.casefold() for ref in line["affected"])


def action_lines(batch: ImportBatch, params, rng: Range, excluded: frozenset[str]) -> Found:
    rows = _lines(batch, params, rng, excluded)
    for key in ("supplier", "origin"):
        if values := set(_multi(params, key)):
            rows = [x for x in rows if x[key] in values]
    by_material = params.get("mode") == "material"

    def group_of(x):
        return f"{x['code']}|{x['uom']}" if by_material else x["supplier"]

    group, wanted = params.get("group", ""), set(_multi(params, "action"))
    counts: dict[str, int] = defaultdict(int)
    for x in rows:
        if not group or group_of(x) == group:
            counts[x["action"]] += 1
    if wanted:
        rows = [x for x in rows if x["action"] in wanted]
    groups = _groups(rows, group_of, by_material, params.get("sort", "").split(",")[0] == "-affected_count")
    if group:
        rows = [x for x in rows if group_of(x) == group]
    return Found(_ordered(rows, params.get("sort")), dict(counts), groups)


def _groups(rows: list[dict], group_of, by_material: bool, by_orders: bool) -> list[dict]:
    """Largest first: by lines, or by the orders that count on them when the lines are listed that way."""
    out: dict[str, dict] = {}
    for x in rows:
        g = out.setdefault(group_of(x), {
            "key": group_of(x), "label": x["code"] if by_material else x["supplier"],
            "note": f"{x['name']} ({x['uom']})" if by_material else "", "lines": 0, "orders": set()})
        g["lines"] += 1
        g["orders"].update(x["affected"])
    found = [{**g, "orders": len(g["orders"])} for g in out.values()]
    return sorted(found, key=lambda g: (g["label"] == "Unassigned", -g["orders"] if by_orders else 0, -g["lines"],
                                        g["label"]))


def _ordered(rows: list[dict], sort: str | None) -> list[dict]:
    rows = sorted(rows, key=lambda x: (x["earliest_need"] or date.max, ACTION_PRIORITY.index(x["action"]), x["id"]))
    for raw in reversed((sort or "").split(",")):
        name = raw.lstrip("-")
        if name not in SORTS and name != "action":
            continue
        known = [x for x in rows if x[name] is not None]
        unknown = [x for x in rows if x[name] is None]
        known.sort(key=lambda x, n=name: ACTION_PRIORITY.index(x[n]) if n == "action" else x[n],
                   reverse=raw.startswith("-"))
        rows = known + unknown
    return rows


def payload(page: list[dict], orders_shown: int | None = ORDERS_SHOWN) -> list[dict]:
    keys = [source_key(x) for x in page]
    tasks = {t["source_key"]: t for t in Task.objects.filter(source_key__in=keys, completed_at__isnull=True)
             .values("source_key", "id", owner=F("assignee__full_name"))}
    out = []
    for x, key in zip(page, keys, strict=True):
        what, next_step = explain(x)
        task = tasks.get(key)
        out.append({**{k: v for k, v in x.items() if k != "affected"}, "affected_orders": x["affected"][:orders_shown],
                    "what": what, "next_step": next_step, "source_key": key,
                    "task": {"id": task["id"], "assignee": task["owner"]} if task else None})
    return out
