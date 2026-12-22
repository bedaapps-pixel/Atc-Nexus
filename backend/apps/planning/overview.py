"""Overview dashboard. Every number is a count of the same rows its drill-down screen lists for the same period."""

from __future__ import annotations

from collections import defaultdict

from django.db.models import Count
from django.http import QueryDict

from apps.snapshots.models import ImportBatch
from nexus_engine.dates import add_months

from .procurement import action_lines
from .queries import (
    Range,
    material_rows,
    order_counts,
    order_rows,
    shortage_rows,
)

TOP_MATERIALS = 10
TOP_SUPPLIERS = 8
MATERIAL_KPIS = ("purchase", "expedite", "late", "qc_review")
# What "how much" means for each action; Verify and Data issue have no quantity to act on.
ACTION_QUANTITY = {"purchase": "purchase", "expedite": "expedite", "late": "overdue", "qc_review": "qc_relief"}


def _months(batch: ImportBatch, rng: Range) -> list[dict]:
    """Orders by Start month and readiness. Past or missing Start dates count in the snapshot month."""
    months = {add_months(batch.snapshot_date, i): i for i in range(rng.first, rng.last + 1)}
    counts: dict[int, dict[str, int]] = {i: {} for i in months.values()}
    rows = order_rows(batch, QueryDict(), rng).order_by().values("bucket_month", "status").annotate(n=Count("id"))
    for r in rows:
        at = counts[months.get(r["bucket_month"], rng.first)]
        at[r["status"]] = at.get(r["status"], 0) + r["n"]
    return [{"month": m, "label": f"{m:%b %Y}", "offset": i, "counts": counts[i]} for m, i in months.items()]


def _figure(action: str, rng: Range) -> str | None:
    """The total of the material that equals the quantity of this action, so that the number can open its sum."""
    if action == "purchase":
        return "uncovered_in_range"
    # A later period counts only the overdue receipts that its orders use, which is no total of the material.
    return "conditional" if action == "late" and rng.first == 0 else None


def _critical(rows: list, rng: Range) -> list[dict]:
    """Already ranked by distinct affected orders, then by earliest need."""
    out = []
    for p, a, affected in rows[:TOP_MATERIALS]:
        action = a["actions"][0]
        field = ACTION_QUANTITY.get(action)
        out.append({"code": p.code, "uom": p.uom, "name": p.name or "", "action": action, "actions": a["actions"],
                    "quantity": a[field] if field else None, "figure": _figure(action, rng), "affected_count": affected,
                    "earliest_need": a["earliest_need"]})
    return out


def _suppliers(lines: list[dict]) -> tuple[list[dict], int]:
    """Who to call first: the suppliers whose overdue receipts most orders count on. Quantities are not added:
    their units differ."""
    out: dict[str, dict] = {}
    for x in lines:
        s = out.setdefault(x["supplier"], {"supplier": x["supplier"], "receipts": 0, "max_days": 0, "orders": set()})
        s["receipts"] += 1
        s["max_days"] = max(s["max_days"], x["days"] or 0)
        s["orders"].update(x["affected"])
    ranked = sorted(out.values(), key=lambda s: (s["supplier"] == "Unassigned", -len(s["orders"]), -s["receipts"],
                                               s["supplier"]))
    return [{**s, "orders": len(s["orders"])} for s in ranked[:TOP_SUPPLIERS]], len(ranked)


def _exposure(lines: list[dict]) -> list[dict]:
    """Receipts to chase by supplier origin. Purchases have no supplier yet, so they have no origin."""
    counts: dict[str, dict[str, int]] = defaultdict(lambda: {"late": 0, "expedite": 0})
    for x in lines:
        counts[x["origin"]][x["action"]] += 1
    return [{"origin": origin, **counts[origin]} for origin in ("Local", "Import", "Unknown")]


def overview(batch: ImportBatch, rng: Range, excluded: frozenset[str]) -> dict:
    none = QueryDict()
    statuses, causes = order_counts(batch, none, rng)
    materials, actions = shortage_rows(batch, none, rng, excluded)
    chase = action_lines(batch, QueryDict("action=late&action=expedite"), rng, excluded).rows
    suppliers, supplier_count = _suppliers([x for x in chase if x["action"] == "late"])
    return {
        "status_counts": statuses,
        "orders_total": sum(statuses.values()),
        "causes": causes,
        "material_counts": {name: actions.get(name, 0) for name in MATERIAL_KPIS},
        "materials_total": len(materials),
        "months": _months(batch, rng),
        "critical": _critical(materials, rng),
        "suppliers": suppliers,
        "supplier_count": supplier_count,
        "exposure": _exposure(chase),
        "awaiting": order_rows(batch, QueryDict("awaiting=1"), rng).count(),
        "one_blocker": order_rows(batch, QueryDict("one_blocker=1"), rng).count(),
        "overdue_receipts": sum(1 for x in chase if x["action"] == "late"),
        # Conditions of the material itself; they do not depend on the period.
        "due_week": material_rows(batch, QueryDict("flag=due_week"), rng, excluded).count(),
        "held": material_rows(batch, QueryDict("flag=held"), rng, excluded).count(),
    }


