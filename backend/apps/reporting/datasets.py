"""What a report can show. Rows come from the same functions as the screens, so an export cannot disagree with them.

A dataset is one kind of record with its columns, filters and groupings. Reports (catalog.py) are presets over datasets.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

from django.http import QueryDict

from apps.planning import causes, procurement, queries
from apps.planning.queries import Range
from apps.snapshots.models import ImportBatch
from apps.tasks import views as tasks

READINESS_LABEL = {
    "ready_now": "Ready now", "covered_by_incoming": "Covered by incoming", "late_material": "Late material",
    "uncovered_shortage": "Uncovered shortage", "data_issue": "Data issue", "no_material_lines": "No material lines",
}
ACTION_LABEL = {
    "purchase": "Purchase", "expedite": "Expedite", "late": "Late delivery", "qc_review": "QC review",
    "verify": "Verify", "data_issue": "Data issue",
}
FLAG_LABEL = {
    "short": "Short", "not_confirmed": "Not confirmed",
    "negative": "Negative balance", "uncovered": "Uncovered in the period", "overdue": "Overdue supply", "held": "QC hold",
    "unknown": "Unknown stock", "verify": "Verify supply", "due_week": "Delivery due this week",
    "excluded": "Globally excluded",
}
NO_VALUE = "Unassigned"


@dataclass(frozen=True)
class Column:
    id: str
    label: str
    get: Callable[[dict], object]
    kind: str = "text"  # text | long | list | qty | int | date
    unknown: bool = False  # a missing value means "unknown", not "does not apply"
    # Row fields that must be equal across a group before its quantities may be added; empty = never added.
    total: tuple[str, ...] = ()


@dataclass(frozen=True)
class Filter:
    key: str
    label: str
    labels: dict[str, str] = field(default_factory=dict)
    single: bool = False


@dataclass(frozen=True)
class Group:
    id: str
    label: str
    sort: str
    get: Callable[[dict], str]


@dataclass
class Found:
    count: int
    rows: list[dict]
    periods: list[dict] = field(default_factory=list)


@dataclass(frozen=True)
class Dataset:
    id: str
    noun: str
    columns: tuple[Column, ...]  # the first one identifies the record and is always shown
    filters: tuple[Filter, ...]
    groups: tuple[Group, ...]
    fetch: Callable[..., Found]
    caveats: tuple[str, ...]
    default_sort: str = ""
    months: bool = True  # the period selection applies
    by_period: bool = False  # has a column set per period
    snapshot: bool = True  # False: live records that do not belong to a snapshot


def text(key: str) -> Callable[[dict], object]:
    return lambda x: x.get(key)


def qty(key: str, label: str, *total: str, unknown: bool = False, name: str = "") -> Column:
    return Column(name or key, label, text(key), "qty", unknown, total)


def yes(key: str) -> Callable[[dict], object]:
    return lambda x: "Yes" if x.get(key) else None


def named(key: str) -> Callable[[dict], str]:
    return lambda x: x.get(key) or NO_VALUE


PERIOD_MEASURES = (
    Column("period.opening", "Opening", text("opening"), "qty", True),
    Column("period.demand", "Demand", text("demand"), "qty", False, ("uom",)),
    Column("period.incoming", "Incoming", text("incoming"), "qty", False, ("uom",)),
    Column("period.incoming_conditional", "Conditional", text("incoming_conditional"), "qty", False, ("uom",)),
    Column("period.shortage", "Shortage", text("shortage"), "qty", True, ("uom",)),
    Column("period.closing", "Balance", text("closing"), "qty", True),
)
UNKNOWN_NOTE = ("\"Unknown\" means the source data does not give a reliable quantity. It is never zero. "
                "A group total is left empty when one of its quantities is unknown.")
UNITS_NOTE = "Quantities are in the unit of their own row. Different units are never added together."
INCOMING_NOTE = ("Incoming includes overdue receipts that have no confirmed new date. They are counted in the first "
                 "period and shown separately as Conditional.")
EXCLUDED_NOTE = "Globally excluded materials do not raise shortages, actions or order blockers."

# ------------------------------------------------------------------ materials with periods


def _ok(key: str) -> Callable[[dict], object]:
    """Uncovered quantities are only meaningful when stock is known."""
    return lambda x: x.get(key) if x["status"] == "ok" else None


def _notes(x: dict) -> list[str]:
    return [*x["reasons"], *x["supply_flags"]]


STOCK = (
    qty("on_hand", "On Hand", "uom", unknown=True),
    qty("hold", "QC Hold Qty", "uom"),
    qty("opening", "Available", "uom", unknown=True),
)
MATERIAL = (Column("code", "Material Code", text("code")), Column("name", "Material Description", text("name")),
            Column("uom", "UoM", text("uom")), Column("category", "Category", text("category")))
MATERIAL_FILTERS = (Filter("search", "Search", single=True), Filter("category", "Category"))
ACTIONS = Column("actions", "Recommended Action", lambda x: [ACTION_LABEL[a] for a in x["actions"]], "list")
UOM_FILTER = Filter("uom", "Unit")
SUPPLY_FILTERS = (Filter("supplier", "Supplier"), Filter("origin", "Origin"))
ORDER_SCOPE = (Filter("group", "Product group", {"__none__": NO_VALUE}), Filter("sec", "SEC Item", {"__none__": NO_VALUE}))
BY_CATEGORY = Group("category", "Category", "category", named("category"))
BY_UOM = Group("uom", "Unit", "uom", named("uom"))


def _first_short(x: dict) -> str | None:
    if x["first_short"]:
        return f"{x['first_short']:%b %Y}"
    return "Earlier" if x["most_short"] is not None else None


def _materials(batch: ImportBatch, params, rng: Range, excluded, user, limit) -> Found:
    qs = queries.material_rows(batch, params, rng, excluded)
    return Found(qs.count(), queries.plan_rows(batch, list(qs[:limit]), rng, excluded),
                 queries.period_headers(batch.snapshot_date, rng))


materials = Dataset(
    "materials", "materials",
    (*MATERIAL, *STOCK,
     qty("allocated_stock", "Allocated Stock", "uom", unknown=True),
     qty("demand_total", "Total Demand", "uom"),
     qty("incoming", "Total Incoming", "uom"),
     qty("incoming_conditional", "Total Conditional", "uom"),
     Column("uncovered", "Uncovered", _ok("uncovered"), "qty", True, ("uom",)),
     Column("order_count", "Demand Lines", text("order_count"), "int"),
     Column("earliest_start", "First Need", text("earliest_start"), "date"),
     *PERIOD_MEASURES,
     Column("first_short", "First Short Month", _first_short),
     qty("most_short", "Most Short"),
     ACTIONS,
     Column("uncovered_in_range", "Uncovered in Period", _ok("uncovered_in_range"), "qty", True, ("uom",)),
     Column("excluded", "Globally Excluded", yes("excluded")),
     Column("notes", "Data Notes", _notes, "list")),
    (*MATERIAL_FILTERS, UOM_FILTER, Filter("flag", "Condition", FLAG_LABEL)),
    (BY_CATEGORY, BY_UOM), _materials,
    ("Totals (Total Demand, Total Incoming, Uncovered, First Need) cover all open orders and receipts, not only the "
     "selected period.", INCOMING_NOTE, "A balance carries over from one period to the next.",
     "First Short Month and Most Short (the lowest balance below zero) are month-end figures of the selected period. "
     "\"Earlier\" means short since before it.", UNKNOWN_NOTE, UNITS_NOTE, EXCLUDED_NOTE),
    by_period=True)


def _shortages(batch: ImportBatch, params, rng: Range, excluded, user, limit) -> Found:
    rows, _ = queries.shortage_rows(batch, params, rng, excluded)
    return Found(len(rows), queries.shortage_payload(batch, rows[:limit], rng, excluded, orders_shown=None),
                 queries.period_headers(batch.snapshot_date, rng))


shortages = Dataset(
    "shortages", "materials",
    (*MATERIAL, *STOCK,
     ACTIONS,
     qty("shortage", "Shortage in Period", "uom", unknown=True),
     Column("purchase", "Purchase Qty", _ok("purchase"), "qty", True, ("uom",)),
     qty("expedite", "Expedite Qty", "uom"),
     qty("overdue", "Overdue Qty", "uom"),
     qty("overdue_credit", "Overdue Counted On", "uom"),
     qty("qc_relief", "QC Relief", "uom"),
     Column("affected_count", "Affected Orders", text("affected_count"), "int"),
     Column("earliest_need", "Earliest Need", text("earliest_need"), "date"),
     *PERIOD_MEASURES,
     Column("affected_orders", "Order List", text("affected_orders"), "list"),
     Column("suppliers", "Suppliers", text("suppliers"), "list"),
     Column("origins", "Origin", text("origins"), "list"),
     Column("pos", "Purchase Orders", text("pos"), "list"),
     Column("excluded", "Globally Excluded", yes("excluded")),
     Column("notes", "Data Notes", _notes, "list")),
    (*MATERIAL_FILTERS, *ORDER_SCOPE, Filter("action", "Action", ACTION_LABEL), *SUPPLY_FILTERS,
     Filter("excluded", "Show excluded", {"1": "Yes"}, single=True)),
    (BY_CATEGORY, BY_UOM), _shortages,
    ("Lists materials that need an action for the selected period.",
     "Quantities are plant-wide. Order filters choose which materials are listed; they do not reduce quantities.",
     INCOMING_NOTE, "A balance carries over from one period to the next.", UNKNOWN_NOTE, UNITS_NOTE, EXCLUDED_NOTE),
    default_sort="-affected,earliest_need", by_period=True)


def _stock_only(batch: ImportBatch, params, rng: Range, excluded, user, limit) -> Found:
    qs = queries.stock_only_rows(batch, params)
    return Found(qs.count(), queries.stock_only_payload(batch, list(qs[:limit]), excluded))


stock_only = Dataset(
    "stock_only", "materials",
    (*MATERIAL, *STOCK, Column("excluded", "Globally Excluded", yes("excluded")),
     Column("notes", "Data Notes", _notes, "list")),
    (*MATERIAL_FILTERS, UOM_FILTER), (BY_CATEGORY, BY_UOM), _stock_only,
    ("Materials in stock with no planned demand. They are not part of any planning total.", UNKNOWN_NOTE, UNITS_NOTE),
    months=False)

# ------------------------------------------------------------------ orders


MISSING_LABEL = {"shortage": "Shortage", "timing": "Late supply", "uncertain": "Uncertain data"}


def _last(key: str) -> Callable[[dict], object]:
    """Only orders with exactly one blocking material have these."""
    return lambda x: x["last_missing"][key] if x.get("last_missing") else None


def _order_notes(x: dict) -> list[str]:
    return [*(["Awaiting delivery confirmation"] if x["awaiting_confirmation"] else []),
            *(["Overlap to review"] if x["overlap_review"] else []), *x["reasons"]]


def _orders(batch: ImportBatch, params, rng: Range, excluded, user, limit) -> Found:
    qs = queries.order_rows(batch, params, rng)
    return Found(qs.count(), queries.order_list(batch, list(qs[:limit]), params))


orders = Dataset(
    "orders", "orders",
    (Column("ref", "Order", text("ref")),
     Column("status", "Readiness", lambda x: READINESS_LABEL.get(x["status"], x["status"])),
     Column("product", "Product", text("product")),
     Column("start", "Start", text("start"), "date"),
     Column("blocker_count", "Blocking Materials", text("blocker_count"), "int"),
     Column("blockers", "Blocking Material Codes", lambda x: [b["code"] for b in x["blockers"]], "list"),
     Column("last_code", "Remaining Material", _last("code")),
     Column("last_name", "Remaining Material Description", _last("name")),
     Column("last_uom", "Material UoM", _last("uom")),
     Column("last_kind", "Blocked By", lambda x: MISSING_LABEL.get(_last("kind")(x))),
     Column("last_required", "Required Qty", _last("required"), "qty"),
     Column("last_missing_qty", "Missing Qty", _last("missing"), "qty"),
     Column("last_expected", "Expected Availability", _last("expected"), "date"),
     Column("last_reasons", "Blocking Reason", _last("reasons"), "list"),
     Column("ready_date", "Expected Ready", text("ready_date"), "date"),
     Column("days_late", "Days Late", text("days_late"), "int"),
     Column("product_group", "Product Group", named("product_group")),
     Column("sec_item", "SEC Item", text("sec_item")),
     Column("sec_source", "SEC Item Source", text("sec_source")),
     Column("so_line", "Sales Order Line", text("so_line")),
     qty("order_qty", "Order Qty", "product_uom", unknown=True),
     Column("product_uom", "UoM", text("product_uom")),
     Column("state", "State", text("state")),
     Column("issue_count", "Data Issues", text("issue_count"), "int"),
     Column("children", "Child Orders", text("children"), "list"),
     Column("excluded_codes", "Excluded Materials", text("excluded_codes"), "list"),
     Column("notes", "Notes", _order_notes, "list"),
     Column("cause", "Data Issue Cause", text("cause_label")),
     Column("next_step", "Data Issue Next Step", text("next_step"))),
    (Filter("search", "Search", single=True), Filter("material", "Uses material", single=True), *ORDER_SCOPE,
     Filter("state", "State"), Filter("status", "Readiness", READINESS_LABEL),
     Filter("cause", "Data issue cause", causes.LABEL),
     Filter("awaiting", "Awaiting delivery", {"1": "Yes"}, single=True),
     Filter("one_blocker", "One blocker only", {"1": "Yes"}, single=True),
     Filter("overlap", "Overlap to review", {"1": "Yes"}, single=True)),
    (Group("status", "Readiness", "status", lambda x: READINESS_LABEL.get(x["status"], x["status"])),
     Group("cause", "Data Issue Cause", "cause", named("cause_label")),
     Group("product_group", "Product Group", "product_group", named("product_group")),
     Group("sec_item", "SEC Item", "sec_item", named("sec_item")),
     Group("state", "State", "state", named("state"))),
    _orders,
    ("Readiness covers materials only. Machine, labour and capacity are not evaluated.",
     "Orders whose Start date has passed, and orders without a Start date, are listed in the snapshot month.",
     "Remaining Material columns are filled only with the One blocker only filter. Missing Qty is what no supply covers "
     "by the Start date, or what is not in stock when that date has passed. It is empty when the data is uncertain.",
     "Each Data issue order has one cause. It can also wait for material that is short or late.",
     EXCLUDED_NOTE, UNITS_NOTE),
    default_sort="start,order_ref")

# ------------------------------------------------------------------ follow-up actions


def _actions(batch: ImportBatch, params, rng: Range, excluded, user, limit) -> Found:
    if params.get("group"):
        params["mode"] = "material"
    rows = procurement.action_lines(batch, params, rng, excluded).rows
    return Found(len(rows), procurement.payload(rows[:limit], orders_shown=None))


actions = Dataset(
    "actions", "lines",
    (Column("code", "Material Code", text("code")), Column("name", "Material Description", text("name")),
     Column("action", "Action", lambda x: ACTION_LABEL[x["action"]]),
     # The quantity of a Verify line has no single meaning; the reason explains it.
     Column("quantity", "Quantity", lambda x: None if x["action"] == "verify" else x["quantity"], "qty", False,
            ("uom", "action")),
     Column("uom", "UoM", text("uom")),
     qty("open_qty", "Open Quantity", "uom", "action"),
     Column("supplier", "Supplier", named("supplier")), Column("origin", "Origin", named("origin")),
     Column("po", "Purchase Order", text("po")), Column("transfer", "Transfer", text("transfer")),
     Column("scheduled", "Scheduled", text("scheduled"), "date"), Column("usable", "Usable", text("usable"), "date"),
     Column("days", "Days Late", text("days"), "int"),
     Column("earliest_need", "First Needed", text("earliest_need"), "date"),
     Column("target_date", "Receive By", text("target_date"), "date"),
     Column("target_passed", "Receive By Passed", yes("target_passed")),
     Column("what", "What Happened", text("what"), "long"), Column("next_step", "Next Step", text("next_step"), "long"),
     Column("affected_count", "Affected Orders", text("affected_count"), "int"),
     Column("affected_orders", "Order List", text("affected_orders"), "list"),
     Column("task", "Task With", lambda x: x["task"]["assignee"] if x["task"] else None),
     Column("category", "Category", text("category"))),
    (*MATERIAL_FILTERS, UOM_FILTER, Filter("action", "Action", ACTION_LABEL), *SUPPLY_FILTERS,
     Filter("group", "Material and unit", single=True)),  # one material chosen on the follow-up screen
    (Group("supplier", "Supplier", "supplier", named("supplier")),
     Group("action", "Action", "action", lambda x: ACTION_LABEL[x["action"]]),
     Group("material", "Material", "code,uom", lambda x: f"{x['code']} ({x['uom']})"),
     BY_CATEGORY, Group("origin", "Origin", "origin", named("origin"))),
    _actions,
    ("One material can need several actions, so the number of lines is not the number of materials.",
     "Quantity is what the action concerns: to buy, to receive earlier, overdue and counted on, or releasable from QC "
     "hold. Open Quantity is the whole receipt or hold.",
     "Group totals are given only when every line has the same unit and the same action.",
     EXCLUDED_NOTE, UNITS_NOTE))

# ------------------------------------------------------------------ team tasks


def _tasks(batch, params, rng, excluded, user, limit) -> Found:
    rows = tasks.task_rows(user, params)
    return Found(rows.count(), [tasks.payload(t, user) for t in rows[:limit]])


def _person(key: str) -> Callable[[dict], object]:
    return lambda x: x[key]["full_name"] if x[key] else None


team_tasks = Dataset(
    "tasks", "tasks",
    (Column("title", "Task", text("title")), Column("description", "Description", text("description"), "long"),
     Column("status", "Status", lambda x: x["status"].capitalize()),
     Column("assignee", "Pending With", _person("assignee")),
     Column("pending_days", "Pending Days", text("pending_days"), "int"),
     Column("total_age", "Total Age (Days)", text("total_age"), "int"),
     Column("created_by", "Created By", _person("created_by")),
     Column("created_at", "Created", text("created_at"), "date"),
     Column("assigned_at", "Assigned", text("assigned_at"), "date"),
     Column("updated_at", "Last Update", text("updated_at"), "date"),
     Column("completed_by", "Completed By", _person("completed_by")),
     Column("completed_at", "Completed", text("completed_at"), "date"),
     Column("material_code", "Material Code", text("material_code")),
     Column("order_ref", "Order", text("order_ref")), Column("po", "Purchase Order", text("po"))),
    (Filter("search", "Search", single=True),
     Filter("view", "Tasks", {"mine": "My tasks", "team": "Team tasks", "completed": "Completed tasks"}, single=True)),
    (Group("assignee", "Pending With", "", _person("assignee")),),
    _tasks,
    ("Tasks are live records. They do not belong to a snapshot and never change planning results.",
     "Pending days and total age are calendar days in Asia/Riyadh and stop when the task is completed."),
    months=False, snapshot=False)


def query_params(dataset: Dataset, filters: dict[str, list[str]], sort: str, group: Group | None) -> QueryDict:
    """The same parameters a screen would send, so both read the same rows."""
    params = QueryDict(mutable=True)
    for key, values in filters.items():
        params.setlist(key, values)
    order = sort or dataset.default_sort
    if group and group.sort:
        order = ",".join(filter(None, [group.sort, order]))
    if order:
        params["sort"] = order
    return params
