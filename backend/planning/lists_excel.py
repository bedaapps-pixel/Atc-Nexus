"""MO Readiness, the orders of the readiness chart, Procurement and Material Plan as Excel files (p18, p20): the rows of
the page in their order, from the answers that the pages read. Nothing is worked out here."""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
from typing import Any, Protocol

from django.http import HttpRequest, HttpResponse
from django.utils import timezone

from engine.model import Fault, Status
from engine.months import View
from engine.rules import MAX_MONTHS
from engine.steps import Kind
from team import beside, things

from .buying import Do, actions, calls
from .excel import (
    SHOWN_MOST,
    UNCONFIRMED,
    UNKNOWN,
    Bar,
    Column,
    Painted,
    Sheet,
    about,
    chosen,
    exceptions,
    handed,
    known,
    long_workbook,
    period_of,
    words_of,
    workbook,
)
from .models import Batch, Order, Site
from .orders import order_rows
from .periods import firsts_of, range_of
from .steps import answers
from .store import Line, lines
from .web import CHOSEN_MOST, LIST_MOST, Stop, active, body, call, whole, with_steps

type Cell = tuple[Column, Callable[..., Any]]

# The words of the pages (frontend/src/words, by the names there). A test holds the two together.
STATE = {
    Status.DATA: "Data Issue",
    Status.SHORT: "Uncovered Shortage",
    Status.LATE: "Late Material",
    Status.COVERED: "Covered by Incoming",
    Status.READY: "Ready Now",
    Status.NONE: "No material lines",
}
WHY = {
    "no_components": "Order without components",
    "no_start": "No start date",
    "line_unread": "A component that cannot be read",
    "incoming_differs": "Deliveries and stock report differ",
    Fault.NO_STOCK: "Not in the stock file",
    Fault.UNIT: "Another unit than the stock",
    Fault.STOCK_VALUE: "Stock without a quantity or unit",
    Fault.SAME_RANK: "Two orders with the same turn",
    Fault.NO_RANK: "Order number that cannot be read",
    "start": "The part starts after the order",
    "no_material": "No raw material and no consumable",
    "zero": "Asks for 0 of its material",
    "left_out": "All its materials are excluded",
    "written_twice": "Written twice with another order",
    "twice_left_out": "Written twice, and the rest excluded",
    "uncovered": "Not covered",
    "date_unconfirmed": UNCONFIRMED,
}
NOT_STARTED = {
    "waits": "Waits for a part or a machine",
    "started": "Started, Odoo is not up to date",
    "postponed": "Postponed",
    "not_needed": "Not needed any more",
    "other": "Another reason",
}
ACTIONS = {
    Do.PURCHASE: "Purchase required",
    Do.EXPEDITE: "Expedite delivery",
    Do.LATE: "Late delivery",
    Do.HOLD: "QC hold review",
    Do.VERIFY: "Verify Supply",
}
ORIGIN = {"local": "Local", "import": "Import", "unknown": "Unknown"}
NOT_ORDERED, NOT_NAMED = "Not ordered", "Supplier not named"
NO_SEC, NO_GROUP, ALL_GROUPS = "No SEC item", "No product group", "All product groups"
NO_SUPPLIER = "No supplier"
SOON, COME = "as soon as possible", "Ask when it arrives"
STILL = "Still coming? More than 60 days late"
UNTIL = "Neither buy nor expedite until the two totals agree"
AFTER = "Delivery after the Start"

UNKNOWN_IS = ("Unknown", "“unknown” is not 0: the files do not say it, or it hangs on data that has to be put right.")
UNITS = "Every quantity is in the unit of its row. Never add those of different units."


# ------------------------------------------------------------------ MO Readiness


def because(h: Mapping[str, Any]) -> str:
    if h["cause"]:
        return WHY[h["cause"]]
    return {Kind.BUY: NOT_ORDERED, Kind.CONFIRM: UNCONFIRMED, Kind.ADVANCE: AFTER}[h["kind"]]


def _first(of: Callable[[Mapping[str, Any]], Any]) -> Callable[[Mapping[str, Any]], Any]:
    """Of what stands first of all that holds the order. Nothing holds it: nothing."""
    return lambda x: of(x["held"][0]) if x["held"] else None


def _unless_none(name: str) -> Callable[[Mapping[str, Any]], Any]:
    """An order that asks for no material has no such day; for every other one it is there, or nobody knows it."""
    return lambda x: None if x["status"] == Status.NONE else known(x[name])


def _note(of: Callable[[Mapping[str, Any]], Any]) -> Callable[[Mapping[str, Any]], Any]:
    """Of the reason that stands there. One that was taken back does not."""
    return lambda x: of(x["note"]) if x["note"] and x["note"]["choice"] in NOT_STARTED else None


def _of_order(batch: Batch, rows: Sequence[Mapping[str, Any]]) -> list[Cell]:
    parents = {x["parentN"] for x in rows}
    parents = dict(Order.objects.filter(batch=batch, n__in=parents - {None}).values_list("n", "ref"))
    return [
        (Column("SEC Item", 18), lambda x: x["sec"] or NO_SEC),
        (Column("Order", 18), lambda x: x["ref"]),
        (Column("Source Row", 9), lambda x: x["n"]),
        (Column("Product", 44), lambda x: x["product"]),
        (Column("Sales Line", 16), lambda x: x["soLine"]),
        (Column("Quantity"), lambda x: known(x["qty"])),
        (Column("UoM", 8), lambda x: x["uom"]),
        (Column("Start"), lambda x: known(x["start"])),
        (Column("State", 22), lambda x: STATE[x["status"]]),
        (Column("Waits for a Date", 30), lambda x: UNCONFIRMED if x["unconfirmed"] else None),
        (Column("What Holds It", 24), _first(lambda h: h["material"] or WHY.get(h["cause"]))),
        (Column("Material Description", 36), _first(lambda h: h["name"])),
        (Column("Why It Holds", 32), _first(because)),
        (Column("Row of What Holds It", 10), _first(lambda h: h["row"])),
        (Column("Supplier", 26), _first(lambda h: h["due"] and (h["supplier"] or NOT_NAMED))),
        (Column("Quantity Waited For"), _first(lambda h: h["qty"])),
        (Column("UoM of That", 8), _first(lambda h: h["uom"] if h["qty"] is not None else None)),
        (Column("Delivery Was or Is Due"), _first(lambda h: h["due"])),
        (Column("Days Overdue"), _first(lambda h: h["days"])),
        (Column("Other Things That Hold It"), lambda x: max(0, len(x["held"]) - 1)),
        (Column("Can Start"), _unless_none("ready")),
        (Column("Why No Day", 32), lambda x: WHY.get(x["why"])),
        (Column("Days Late"), _unless_none("lateDays")),
        (Column("Product Group", 20), lambda x: x["group"] or NO_GROUP),
        (Column("State in Odoo", 14), lambda x: x["state"]),
        (Column("Part of Order", 18), lambda x: parents.get(x["parentN"])),
        (Column("Why It Did Not Start", 30), _note(lambda n: NOT_STARTED[n["choice"]])),
        (Column("In Their Words", 36), _note(lambda n: n["words"])),
        (Column("Reason By", 18), _note(lambda n: n["by"])),
        (Column("Reason Of"), _note(lambda n: timezone.localtime(n["at"]).date())),
        *([(Column("Excluded Materials"), lambda x: x["leftOut"])] if any(x["leftOut"] for x in rows) else []),
        *(
            [(Column("Written Twice With", 24), lambda x: ", ".join(x.get("twiceWith", ())))]
            if any("twiceWith" in x for x in rows)
            else []
        ),
        *beside.cells(batch, things.ORDER, rows, lambda x: x["ref"], STATE, MAX_MONTHS),
    ]


ORDER_NOTES = [
    ("Scope", "Every open order whose Start is in the period or before it, and those without a Start."),
    ("Source Row", "The row of the order in the file of the manufacturing orders. “Row of What Holds It” is the row of "
     "that material in the same file."),
    ("State", "Whether the material is there. It says nothing about machines, people or finished parts."),
    ("Waits for a Date", "A Data Issue that counts on a late delivery for which the supplier has given no new day."),
    ("What Holds It", "What stands first of all that holds the order. The next columns are about that one alone."),
    ("Can Start", "The day the last of its material can be used. No day is promised where something is missing, "
     "unclear or late without a new date; “Why No Day” says which."),
    ("Days Late", "From the Start to that day. Not known where the Start has passed and stock covers the order."),
    ("Quantity", "What the order makes, in its unit. It has nothing to do with “Quantity Waited For”."),
    UNKNOWN_IS,
]  # fmt: skip

# In place of the first of them, for a range that begins later.
LATER = (
    "Every open order whose Start is in the period, and those without a Start. Those that start before are left out."
)


@call("POST", right="export", reads=True, most=LIST_MOST, act="exported")
def orders_excel(request: HttpRequest) -> HttpResponse:
    """The rows on the screen; or, with the view `readiness`, the orders that the chart of Overview counts, of one
    product group, of several or of all."""
    data, site, months = asked(request)
    months, skip = range_of(data, site.active.cutoff)
    rows = order_rows(site.active, months, skip=skip)
    view, group = data.get("view", "all"), data.get("group")
    if view == "readiness":
        report, target = "Readiness Chart", view
        groups = group if type(group) is list and group else [group]
        read = len(groups) <= CHOSEN_MOST and all(type(g) is str and len(g) <= SHOWN_MOST for g in groups)
        if group is not None and not read:
            raise Stop(400, "bad_request", "The product group could not be read.")
        wanted = frozenset(groups)
        rows = [x for x in rows if group is None or x["group"] in wanted]
        named = ", ".join(f"Product group {g}" if g else NO_GROUP for g in groups)
        shown = ALL_GROUPS if group is None else words_of({"shown": named})
    elif type(view) is str and (view == "all" or view in STATE):
        report, target = "MO Readiness", "orders"
        rows = chosen(data, {x["n"]: x for x in rows if view in ("all", x["status"])})
        shown = words_of(data) or "All"
    else:
        raise _no_view()
    columns = _of_order(site.active, rows)
    told = [("Scope", LATER), *ORDER_NOTES[1:]] if skip else ORDER_NOTES
    return written(request, site, months, report, target, shown, columns, rows, told, skip)


# ------------------------------------------------------------------ Procurement


def _within(part: str, name: str) -> Callable[[Mapping[str, Any]], Any]:
    return lambda x: x[part] and x[part][name]


def _on_delivery(name: str) -> Callable[[Mapping[str, Any]], Any]:
    """What only a delivery has. One that does not say it: not known."""
    return lambda x: (x[name] or UNKNOWN) if x["row"] else None


def hidden(x: Mapping[str, Any]) -> bool:
    """A fault of the material keeps it from being worked out. Totals to verify have no quantity at all."""
    return x["qty"] is None and x["action"] != Do.VERIFY


def target_of(x: Mapping[str, Any]) -> Any:
    """A day that has passed is never shown as a promise (p14)."""
    if x["passed"]:
        return COME
    return x["target"] or (SOON if x["action"] in (Do.PURCHASE, Do.EXPEDITE) else None)


def _remark(x: Mapping[str, Any]) -> str | None:
    if x["action"] == Do.VERIFY:
        return UNTIL
    if x["action"] == Do.LATE:
        return f"{UNCONFIRMED}. {STILL}" if x["still"] else UNCONFIRMED
    return None


def _of_action(view: str) -> list[Cell]:
    supplier: list[Cell] = [
        (Column("Supplier", 30), lambda x: x["supplier"] or NO_SUPPLIER),
        (Column("Purchase Type", 11), lambda x: ORIGIN.get(x["origin"])),
        (Column("Country", 16), _on_delivery("country")),
    ]
    material: list[Cell] = [
        (Column("Material Code", 24), lambda x: x["code"]),
        (Column("Material Description", 44), lambda x: x["name"]),
        (Column("UoM", 8), lambda x: x["uom"]),
    ]
    action: list[Cell] = [(Column("Action", 20), lambda x: ACTIONS[x["action"]])]
    return [
        *(supplier + action + material if view == "supplier" else material + action + supplier),
        (Column("PO", 14), _on_delivery("po")),
        (Column("Transfer", 16), _on_delivery("transfer")),
        (Column("Source Row", 9), lambda x: x["row"]),
        (Column("Open Quantity"), lambda x: x["open"]),
        (Column("Action Quantity"), lambda x: UNKNOWN if hidden(x) else x["qty"]),
        (Column("Needed By"), lambda x: UNKNOWN if hidden(x) else x["first"]),
        (Column("Scheduled"), lambda x: x["due"]),
        (Column("Usable From"), lambda x: UNKNOWN if x["action"] == Do.LATE else x["usable"]),
        (Column("Target Day", 18), target_of),
        (Column("Days Earlier"), lambda x: None if x["passed"] else x["daysEarlier"]),
        (Column("Days Overdue"), lambda x: x["days"]),
        (Column("Orders Affected"), lambda x: known(x["orders"])),
        (Column("QC Hold Qty"), _within("hold", "held")),
        (Column("Month of the Deficit", month=True), _within("hold", "month")),
        (Column("Month-End Deficit"), _within("hold", "short")),
        (Column("Deficit After a Release"), _within("hold", "rest")),
        (Column("Total of the Deliveries"), _within("check", "deliveries")),
        (Column("Total of the Stock Report"), _within("check", "stockReport")),
        (Column("Difference"), _within("check", "difference")),
        (Column("Remark", 48), _remark),
    ]


ACTION_NOTES = [
    ("Scope", "One row is one action on one line of a delivery, or on one material. A material can stand under several "
     "actions. The quantities are plant-wide: a filter chooses rows and never changes a quantity."),
    ("Open Quantity", "The whole line of the delivery that has not arrived."),
    ("Action Quantity", "The part of it that the orders of the period need; what no stock and no open delivery covers; "
     "or what of the quality hold would cover the deficit. 0: no order of the period needs it now."),
    ("Needed By", "The first Start that is affected."),
    ("Target Day", "The last scheduled day that is in time for that Start. One that has passed is not named."),
    ("Late delivery", "Its day has passed and nobody knows the new one. Ask for it also when no order needs it."),
    ("QC hold review", "Stock on hold never counts as supply until it is released."),
    ("Verify Supply", "The deliveries and the stock report say different totals. " + UNTIL + "."),
    ("Orders Affected", "The orders this action is for. One order can stand in several rows, so they are never added."),
    ("Adding up", UNITS),
    UNKNOWN_IS,
]  # fmt: skip


@call("POST", right="export", reads=True, most=LIST_MOST, act="exported")
def buying_excel(request: HttpRequest) -> HttpResponse:
    data, site, months = asked(request)
    view = data.get("view", "supplier")
    if view not in ("supplier", "material"):
        raise _no_view()
    months, skip = range_of(data, site.active.cutoff)
    found = answers(site.active, months, skip)
    rows = actions(site.active, months, found, calls(site.active, found), skip)
    rows, shown = chosen(data, {x["key"]: x for x in rows}), words_of(data) or "All"
    columns = _of_action(view)
    return written(request, site, months, "Procurement", "procurement", shown, columns, rows, ACTION_NOTES, skip)


# ------------------------------------------------------------------ Material Plan

PLAN: list[Cell] = [
    (Column("Material Code", 24), lambda x, i: x.code),
    (Column("Month", month=True), lambda x, i: x.advice.months[i].first),
    (Column("Material Description", 48), lambda x, i: x.name),
    (Column("UoM", 8), lambda x, i: x.uom),
    (Column("Category", 26), lambda x, i: x.category),
    (Column("Demand"), lambda x, i: known(x.advice.months[i].demand)),
    (Column("Overdue Demand"), lambda x, i: UNKNOWN if x.blind else x.advice.months[i].backlog),
    (Column("Allocated Stock"), lambda x, i: x.from_stock[i] if x.from_stock else UNKNOWN),
    (Column("Incoming, Dated"), lambda x, i: known(x.advice.months[i].dated)),
    (Column(UNCONFIRMED, 26), lambda x, i: known(x.advice.months[i].credit)),
    (Column("Monthly Gap"), lambda x, i: known(x.advice.months[i].gap)),
    (Column("Closing Balance"), lambda x, i: known(x.advice.months[i].closing)),
    (Column("Exceptions", 26), lambda x, i: exceptions(x, False)),
]
PLAN_NOTES = [
    ("Scope", "One row for each material and month: raw materials and consumables of the open orders, plant-wide."),
    ("Demand", "The first month also holds the open orders whose Start is before it, once. “Overdue Demand” shows how "
     "much of it they are."),
    ("Allocated Stock", "What the orders of the month have from the usable stock."),
    ("Incoming, Dated", "Deliveries usable in the month, needed or not."),
    (UNCONFIRMED, "Late deliveries. They count once, in the first month, and nobody knows the day."),
    ("Monthly Gap", "What the orders of that month alone miss at its end."),
    ("Closing Balance", "The balance before, plus both kinds of incoming, less demand. The first month begins with the "
     "usable stock: on hand less the quality hold, and never below zero."),
    ("Verify Supply", "Not certain: the deliveries and the stock report say different totals, and these figures count "
     "the deliveries. " + UNTIL + "."),
    ("Data Issue", "Not certain: something about the material, or a line that asks for it, is missing or cannot be "
     "read, so more may be needed than stands here."),
    ("Adding up", "Balances are carried from month to month, so they are never added together. " + UNITS),
    UNKNOWN_IS,
]  # fmt: skip


@call("POST", right="export", reads=True, most=LIST_MOST, act="exported")
def plan_excel(request: HttpRequest) -> HttpResponse:
    """A row is a material in a month: its `n`, and which month of the period, from 0."""
    data, site, months = asked(request, steps=False)
    every: dict[tuple[int, int], tuple[Line, int]] = {
        (x.n, i): (x, i) for x in lines(site.active_id, months) for i in range(months)
    }
    rows, shown = chosen(data, every), words_of(data) or "All materials"
    columns: list[Cell] = [(column, lambda row, of=of: of(*row)) for column, of in PLAN]
    return written(request, site, months, "Material Plan", "plan", shown, columns, rows, PLAN_NOTES)


# ------------------------------------------------------------------ what they share


def asked(request: HttpRequest, *, steps: bool = True) -> tuple[dict[str, Any], Site, int]:
    """Refused where another plan came into use since the page was opened (I02)."""
    data = body(request)
    site = (with_steps if steps else active)(data.get("revision", -1))
    return data, site, whole(data.get("months"), "months", 1, MAX_MONTHS)


def _no_view() -> Stop:
    return Stop(400, "bad_request", "There is no such view.")


class Dress(Protocol):
    """What a list has beside its cells, as its page shows it (`ai/report_excel.py`)."""

    sheets: Sequence[Sheet]

    def tones(self, x: Any) -> Sequence[str]:
        """A colour for each cell of this row, or nothing at all."""

    def bars(self, rows: Sequence[Any]) -> Sequence[Bar]: ...


def _row(cells: Sequence[Cell], x: Any, dress: Dress | None) -> list[Any]:
    said = [of(x) for _, of in cells]
    return Painted(said, tones) if dress and (tones := dress.tones(x)) else said


def written(
    request: HttpRequest,
    site: Site,
    months: int,
    report: str,
    target: str,
    shown: str,
    cells: Sequence[Cell],
    rows: Iterable[Any],
    notes: Iterable[tuple[str, str]],
    skip: int = 0,
    *,
    count: int | None = None,
    beside: Sheet | None = None,
    dress: Dress | None = None,
) -> HttpResponse:
    """`beside`: a sheet of its own after the rows, of which there are too many to hold them (`long_workbook`); then
    `count` says how many. `dress`: how somebody had the list set up."""
    if count is None:
        count = len(rows)
    view = View(firsts_of(site.active.cutoff, 1, skip)[0], months)
    period = period_of(site.active, months, view)
    told = [*about(report, site, months, shown, count, request.user, view), *notes]
    columns, said = [column for column, _ in cells], (_row(cells, x, dress) for x in rows)
    if beside is None:
        more = {"bars": dress.bars(rows), "beside": dress.sheets} if dress else {}
        file = workbook(report, site, columns, list(said), told, **more)
    else:
        data = Sheet("Data", columns, said, count, painted=dress is not None)
        file = long_workbook(report, site, [data, beside], told)
    return handed(request, site, report, target, count, shown, file, period=period)
