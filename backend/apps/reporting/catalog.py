"""The report center: presets over the datasets."""

from __future__ import annotations

from dataclasses import dataclass, field

from . import datasets as d


@dataclass(frozen=True)
class Report:
    id: str
    title: str
    description: str
    section: str
    dataset: d.Dataset
    columns: tuple[str, ...]
    locked: dict[str, list[str]] = field(default_factory=dict)  # what makes the preset; the user cannot change it
    group: str = ""
    sort: str = ""
    last: int = 5
    # False: a screen's own export that is not worth a card in the report center.
    listed: bool = True

    @property
    def filters(self) -> tuple[d.Filter, ...]:
        return tuple(f for f in self.dataset.filters if f.key not in self.locked)


def follow_up(id_: str, title: str, description: str, action: str, *columns: str, group: str = "supplier") -> Report:
    return Report(id_, title, description, "Procurement", d.actions,
                  ("code", "name", *columns, "affected_count", "affected_orders", "next_step", "task"),
                  {"action": [action]}, group)


REPORTS: dict[str, Report] = {r.id: r for r in (
    Report("shortages", "Shortage Analysis", "Materials that need action, with demand, incoming and balance per month.",
           "Planning", d.shortages,
           ("code", "name", "on_hand", "hold", "period.demand", "period.incoming", "period.closing", "uom", "category",
            "actions", "shortage", "purchase", "expedite", "overdue", "qc_relief", "affected_count", "earliest_need",
            "affected_orders", "suppliers", "origins", "pos", "notes")),
    Report("mo-readiness", "MO Readiness", "Which open orders have their materials, and what blocks the others.",
           "Planning", d.orders,
           ("ref", "status", "product", "start", "blocker_count", "blockers", "ready_date", "days_late",
            "product_group", "sec_item", "so_line", "order_qty", "product_uom", "state", "notes", "cause", "next_step")),
    Report("last-missing", "Last Missing Material", "Orders that wait for exactly one material.", "Planning", d.orders,
           ("ref", "product", "start", "last_code", "last_name", "last_kind", "last_required", "last_missing_qty",
            "last_uom", "last_expected", "last_reasons", "product_group", "sec_item"), {"one_blocker": ["1"]}),
    Report("material-requirements", "Material Requirements", "What open orders need of each material, per period.",
           "Planning", d.materials,
           ("code", "name", "uom", "category", "on_hand", "hold", "opening", "demand_total", "incoming", "uncovered",
            "order_count", "earliest_start", "period.demand", "notes")),
    Report("projected-inventory", "Projected Inventory", "Balance of each material at the end of every period.",
           "Planning", d.materials,
           ("code", "name", "uom", "category", "on_hand", "hold", "opening", "period.closing", "notes")),
    Report("requirements-forecast", "Material Requirements & Forecast",
           "Demand, incoming, shortage and balance of every planned material over twelve months.", "Planning",
           d.materials,
           ("code", "name", "category", "uom", "on_hand", "hold", "opening", "period.demand", "period.incoming",
            "period.shortage", "period.closing", "notes", "first_short", "most_short", "actions",
            "uncovered_in_range"), last=11),
    Report("stock-only", "Stock Without Demand", "Materials in stock that no open order needs.", "Planning",
           d.stock_only, ("code", "name", "category", "uom", "on_hand", "hold", "opening", "notes")),
    Report("procurement", "Procurement Follow-up", "Every action line with its reason and next step.", "Procurement",
           d.actions,
           ("code", "name", "action", "quantity", "uom", "supplier", "po", "earliest_need", "target_date",
            "target_passed", "what", "next_step", "affected_count", "affected_orders", "task", "transfer", "scheduled",
            "usable", "days", "open_qty", "origin", "category")),
    Report("procurement-meeting", "Procurement Meeting", "What to raise with each supplier, one section per supplier.",
           "Procurement", d.actions,
           ("code", "name", "action", "quantity", "uom", "po", "earliest_need", "target_date", "what", "next_step",
            "task"), group="supplier"),
    follow_up("late-deliveries", "Late Deliveries", "Receipts whose scheduled date has passed.", "late", "open_qty",
              "quantity", "uom", "supplier", "po", "scheduled", "days", "earliest_need"),
    follow_up("expedite", "Expedite Delivery", "Receipts that arrive after they are needed.", "expedite", "quantity",
              "uom", "supplier", "po", "scheduled", "usable", "earliest_need", "target_date", "target_passed", "days"),
    follow_up("purchase-required", "Purchase Required", "Quantities that no stock or open receipt covers.", "purchase",
              "quantity", "uom", "category", "earliest_need", "target_date", "target_passed", group="category"),
    follow_up("qc-hold", "QC Hold Impact", "Stock on QC hold that could relieve a shortage.", "qc_review", "open_qty",
              "quantity", "uom", "category", "earliest_need", group="category"),
    follow_up("verify-supply", "Verify Supply", "Materials whose open receipts do not agree with Odoo's incoming "
              "quantity.", "verify", "uom", "category", "earliest_need", "what", group=""),
    Report("tasks", "Team Tasks", "Open or completed tasks with their holder and age.", "Work", d.team_tasks,
           ("title", "description", "status", "assignee", "pending_days", "total_age", "created_by", "created_at",
            "assigned_at", "updated_at", "completed_by", "completed_at", "material_code", "order_ref", "po"),
           listed=False),
)}


def payload(r: Report) -> dict:
    ds = r.dataset
    return {
        "id": r.id, "title": r.title, "description": r.description, "section": r.section, "noun": ds.noun,
        "months": ds.months, "by_period": ds.by_period,
        "columns": [{"id": c.id, "label": c.label, "required": i == 0, "by_period": c.id.startswith("period.")}
                    for i, c in enumerate(ds.columns)],
        "filters": [f.key for f in r.filters],
        "groups": [{"id": g.id, "label": g.label} for g in ds.groups],
        "defaults": {"columns": list(r.columns), "filters": {}, "group": r.group, "sort": r.sort,
                     "period": {"first": 0, "last": r.last, "granularity": "month"}},
    }
