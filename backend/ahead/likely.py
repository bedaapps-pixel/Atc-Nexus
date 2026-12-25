"""The deliveries with a day still to come, and the day they likely come by what their supplier did before (approved by
the owner, 25 December 2026). A guess that stands beside the plan: no state, no quantity and no day of it changes."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Mapping
from datetime import date, timedelta
from typing import Any

from django.http import HttpRequest, HttpResponse

from engine.rules import DEFAULT_MONTHS, usable_on
from engine.steps import supplier_key
from planning.buying import NOT_NAMED
from planning.excel import UNKNOWN, Column, about, chosen, handed, known, words_of, workbook
from planning.models import Batch, Need, Order, Receipt, Take
from planning.store import number
from planning.web import LIST_MOST, active, body, call

from .history import NEEDED, Habit, habits, same_lines
from .models import Learned, Line


@call("GET", right="read")
def likely(request: HttpRequest) -> dict[str, Any]:
    site = active(request.GET.get("revision"))
    known_of = habits()
    rows = deliveries(site.active, known_of)
    return {
        "revision": site.revision,
        "plans": Learned.objects.filter(passed_by=False).count(),
        "needed": NEEDED,
        "rows": rows,
        "orders": len({o["n"] for x in rows for o in x["risk"] or ()}),
        "suppliers": sorted(
            ({"supplier": who, "days": h.days, "usual": h.usual} for who, h in known_of.items()), key=_latest_first
        ),
    }


def _latest_first(x: Mapping[str, Any]) -> tuple:
    """Those of whom nothing can be said yet stand last, whoever is nearest to it first."""
    return (x["usual"] is None, -(x["usual"] or 0), -len(x["days"]), x["supplier"].casefold())


def deliveries(batch: Batch, known_of: Mapping[str, Habit]) -> list[dict[str, Any]]:
    """Each line that is not late by the files and that an order takes from. Those that put the most orders at risk
    first, then the likely day."""
    lots = list(
        Receipt.objects.filter(batch=batch, counted=True, overdue=False, excluded=False, scheduled__isnull=False)
        .exclude(code="")
        .order_by("scheduled", "n")
    )
    takers, first_day = _takers(batch), _first_days(lots)
    rows = [_row(r, takers[r.n], first_day.get(r.n), known_of.get(r.supplier)) for r in lots if r.n in takers]
    return sorted(rows, key=lambda x: (-len(x["risk"] or ()), x["likely"] or x["says"], x["code"], x["n"]))


def _takers(batch: Batch) -> dict[int, list[dict[str, Any]]]:
    """By delivery: the orders whose component takes from it and that have a Start, the first Start first."""
    of_need = dict(Need.objects.filter(batch=batch).values_list("n", "order_n"))
    orders = {
        n: {"n": n, "ref": ref, "start": start}
        for n, ref, start in Order.objects.filter(batch=batch, start__isnull=False).values_list("n", "ref", "start")
    }
    out: dict[int, dict[int, dict[str, Any]]] = defaultdict(dict)
    for receipt, need in Take.objects.filter(batch=batch, qty__gt=0).values_list("receipt_n", "need_n"):
        if order := orders.get(of_need.get(need)):
            out[receipt][order["n"]] = order
    return {n: sorted(found.values(), key=lambda o: (o["start"], o["n"])) for n, found in out.items()}


def _first_days(lots: Iterable[Receipt]) -> dict[int, date]:
    """The first day that Nexus was told of each, from the history. The plan in use may not be read into it yet."""
    now: dict[tuple[str, ...], list[Receipt]] = defaultdict(list)
    for r in lots:
        now[r.ref, r.po, r.code, r.uom].append(r)
    before: dict[tuple[str, ...], list[Line]] = defaultdict(list)
    for x in Line.objects.filter(left=None).order_by("due", "pk"):
        before[x.ref, x.po, x.code, x.uom].append(x)
    pairs = (pair for name, rows in now.items() for pair in same_lines(before.get(name, []), rows)[0])
    return {r.n: x.first_due for x, r in pairs}


def likely_day(says: date, first: date, usual: int) -> date:
    """As many days after its first day as is usual, but never before the day it says now. One that was brought forward
    is counted from the day it says."""
    return max(says, min(says, first) + timedelta(days=usual))


def _row(r: Receipt, takers: list[dict[str, Any]], first: date | None, habit: Habit | None) -> dict[str, Any]:
    says, first = r.scheduled, first or r.scheduled
    usual = habit.usual if habit else None
    day = None if usual is None else likely_day(says, first, usual)
    # In time by the day it says, and too late by the likely one. Who is late already stands in Procurement.
    risk = None if day is None else [o for o in takers if r.usable <= o["start"] < usable_on(day)]
    return {
        "n": r.n, "code": r.code, "uom": r.uom, "name": r.name, "po": r.po, "transfer": r.ref, "qty": number(r.qty),
        "supplier": r.supplier or NOT_NAMED, "supplierKey": supplier_key(r), "came": len(habit.days) if habit else 0,
        "says": says, "first": first, "usual": usual, "likely": day,
        "needs": takers[0]["start"], "orders": len(takers), "risk": risk,
    }  # fmt: skip


# ------------------------------------------------------------------ as a file

COLUMNS = [
    Column("Material Code", 24), Column("Material Description", 44), Column("UoM", 8), Column("Supplier", 30),
    Column("PO", 14), Column("Transfer", 16), Column("Source Row", 9), Column("Quantity"), Column("Scheduled"),
    Column("First Scheduled"), Column("Usually Late by Days", 14), Column("Deliveries Counted", 12),
    Column("Likely Day"), Column("Needed By"), Column("Orders That Take from It", 14), Column("Orders at Risk"),
    Column("Which Orders", 48),
]  # fmt: skip
NOTES = [
    ("Scope", "The open deliveries whose day has not passed on the day of the files, and that an order needs."),
    ("Likely Day", "A guess from what the supplier did before. It changes no order, no state and no quantity of the "
     "plan."),
    ("Usually Late by Days", f"The middle one of the supplier's last deliveries, from the first day that Nexus was "
     f"told to the day they came. Below {NEEDED} deliveries it is not known."),
    ("Deliveries Counted", "A line that left the files counts as delivered: Nexus cannot tell it from one that was "
     "cancelled."),
    ("Orders at Risk", "They have the material in time by the scheduled day, and too late by the likely one. One "
     "order can stand in several rows, so they are never added."),
    ("Quantity", "In the unit of its row. Never add those of different units."),
]  # fmt: skip


@call("POST", right="export", reads=True, most=LIST_MOST, act="exported")
def likely_excel(request: HttpRequest) -> HttpResponse:
    data = body(request)
    site = active(data.get("revision", -1))
    rows = chosen(data, {x["n"]: x for x in deliveries(site.active, habits())})
    cells = [
        [x["code"], x["name"], x["uom"], x["supplier"], x["po"] or UNKNOWN, x["transfer"], x["n"], x["qty"], x["says"],
         x["first"], known(x["usual"]), x["came"], known(x["likely"]), x["needs"], x["orders"],
         UNKNOWN if x["risk"] is None else len(x["risk"]), ", ".join(o["ref"] for o in x["risk"] or ())]
        for x in rows
    ]  # fmt: skip
    report, shown = "Likely Late", words_of(data) or "All"
    head = about(report, site, DEFAULT_MONTHS, shown, len(rows), request.user)
    # It is of all open deliveries, whatever the months.
    told = [("Period", "All open deliveries") if name == "Period" else (name, text) for name, text in head]
    file = workbook(report, site, COLUMNS, cells, [*told, *NOTES])
    return handed(request, site, report, "likely", len(rows), shown, file)
