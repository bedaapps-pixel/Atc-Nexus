"""The materials as an Excel file: the columns of page 20 of the specification, in their order."""

from __future__ import annotations

import io
from collections.abc import Sequence
from decimal import Decimal

import xlsxwriter
from django.utils import timezone

from engine.advice import Condition
from engine.model import ZERO
from engine.rules import months_from

from .models import Site, User
from .store import Line, late_since, to_do

# The words of the page (frontend/src/words.ts). A test holds the two together.
CONDITIONS = {
    Condition.SHORT: "Runs short",
    Condition.RISK: "Waits for a delivery",
    Condition.WAIT: "Waits for a delivery",
    Condition.CHECK: "To check",
    Condition.ENOUGH: "Enough",
}
# A whole number stays whole. Excel would write "12." for it with one format for both.
WHOLE, PART = "#,##0;[Red]-#,##0", "#,##0.00;[Red]-#,##0.00"
UNKNOWN = "unknown"
EXCEPTIONS = {"verify": "Verify Supply", "data": "Data Issue"}
UNCONFIRMED = "Overdue Incoming — Delivery Date Unconfirmed"  # C24


def none_of(x: Line, action: str) -> Decimal | None:
    """The quantity of an action that is not to be done: 0, or not known. Of a material with a fault nothing is known;
    while its two totals differ, not how much to buy or to bring forward (C43)."""
    withheld = x.advice.disputed and action in ("purchase", "expedite")
    return None if x.fault or x.blind or withheld else ZERO


def materials_book(rows: Sequence[Line], site: Site, months: int, shown: str, user: User, report: str) -> bytes:
    out = io.BytesIO()
    book = xlsxwriter.Workbook(out, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False})
    head = book.add_format({"bold": True, "text_wrap": True, "valign": "top", "bg_color": "#E4EFE8", "bottom": 1})
    text = book.add_format({"num_format": "@"})
    whole, part = (book.add_format({"num_format": f}) for f in (WHOLE, PART))
    day = book.add_format({"num_format": "mmm yyyy", "align": "left"})
    date_ = book.add_format({"num_format": "dd mmm yyyy", "align": "left"})
    grey = book.add_format({"font_color": "#8A6100", "align": "right"})
    bold = book.add_format({"bold": True})

    sheet = book.add_worksheet("Data")
    batch = site.active
    assert batch and batch.published_at
    firsts = months_from(batch.cutoff, months)
    columns = ["Material Code", "Material Description", "On Hand", "QC Hold Qty"]
    for i, first in enumerate(firsts):
        month = f"{first:%b %Y}"
        columns += [f"{month} Demand{' + Backlog' if i == 0 else ''}", f"{month} Incoming", f"{month} Balance"]
    after = len(columns)
    columns += [
        "UoM", "Category", "Usable Opening", "Demand of the Period", "Incoming of the Period", "Shortage of the Period",
        "Closing Balance", "State", "Short From", "Orders Affected", "First Affected Start",
        f"Overdue Demand in {firsts[0]:%b %Y}", "Purchase Required", "Expedite Delivery", "Late Delivery", UNCONFIRMED,
        "Oldest Was Due", "Days Overdue", "QC Hold Review", "Exceptions",
    ]  # fmt: skip
    for c, name in enumerate(columns):
        sheet.write_string(0, c, name, head)

    def put(r: int, c: int, value) -> None:
        if value is None:
            sheet.write_string(r, c, UNKNOWN, grey)
        else:
            sheet.write_number(r, c, float(value), whole if value == int(value) else part)

    since = late_since(batch.pk)
    for r, x in enumerate(rows, start=1):
        sheet.write_string(r, 0, x.code, text)
        sheet.write_string(r, 1, x.name, text)
        put(r, 2, x.on_hand)
        put(r, 3, x.held)
        c = 4
        for m in x.advice.months:
            put(r, c, m.demand)
            put(r, c + 1, m.incoming)
            put(r, c + 2, m.closing)
            c += 3
        sheet.write_string(r, c, x.uom, text)
        sheet.write_string(r, c + 1, x.category, text)
        put(r, c + 2, x.opening)
        # Not rounded, as everywhere. The closing balance is the last month's: balances are carried, never added (p11).
        for i, q in enumerate((*map(x.total, ("demand", "incoming", "gap")), x.advice.months[-1].closing), start=3):
            put(r, c + i, q)
        c += 4
        sheet.write_string(r, c + 3, ", ".join(CONDITIONS[k] for k in x.advice.conditions))
        if x.advice.short_from:
            sheet.write_datetime(r, c + 4, x.advice.short_from, day)
        put(r, c + 5, x.waiting)
        if x.first:
            sheet.write_datetime(r, c + 6, x.first, date_)
        put(r, c + 7, x.older)
        done = to_do(x, x.n in since)
        for i, action in ((8, "purchase"), (9, "expedite"), (10, "late"), (14, "hold")):
            put(r, c + i, done.get(action, none_of(x, action)))
        put(r, c + 11, credit := x.advice.months[0].credit)
        if credit:
            sheet.write_datetime(r, c + 12, since[x.n], date_)
            put(r, c + 13, (batch.cutoff - since[x.n]).days)
        if unsure := ", ".join(name for of, name in EXCEPTIONS.items() if of in done):
            sheet.write_string(r, c + 15, unsure)

    sheet.freeze_panes(1, 2)
    sheet.set_row(0, 48)
    sheet.set_column(0, 0, 24)
    sheet.set_column(1, 1, 48)
    sheet.set_column(2, len(columns) - 1, 13)
    for c, width in ((after + 1, 26), (after + 7, 28), (after + 15, 26), (after + 19, 26)):
        sheet.set_column(c, c, width)
    if rows:
        sheet.autofilter(0, 0, len(rows), len(columns) - 1)

    notes = book.add_worksheet("Report Notes")
    for r, (name, value) in enumerate(
        [
            ("Report", report),
            ("Snapshot date", f"{batch.cutoff:%d %b %Y}"),
            ("Period", f"{firsts[0]:%b %Y} to {firsts[-1]:%b %Y}"),
            ("Shown", shown or "All materials"),
            ("Rows", str(len(rows))),
            ("Plan revision", str(site.revision)),
            # p23. Of a plan that could not be worked out again nobody knows which one it was.
            ("Calculation", "Not known" if batch.rules < 0 else f"Version {batch.rules}"),
            ("Published", f"{timezone.localtime(batch.published_at):%d %b %Y %H:%M}"),
            ("Exported", f"{timezone.localtime():%d %b %Y %H:%M} by {user.shown}"),
            ("", ""),
            ("Scope", "Raw materials and consumables of the open orders. Every quantity is in the unit of its row."),
            ("Quantities", "Plant-wide. A filter chooses which rows are here and never changes a quantity."),
            ("On Hand", "As in Odoo, with the held quantity in it. It can be below zero."),
            ("Usable Opening", "On hand less the quality hold, and never below zero. The first month starts with it."),
            (
                "Demand + Backlog",
                "The first month also holds the open orders whose Start is before it, once. "
                "“Overdue Demand” shows how much of it they are.",
            ),
            (
                "Incoming",
                "Deliveries usable in the month. The first month also holds the overdue ones, once: they are expected, "
                f"and nobody knows the day. “{UNCONFIRMED}” shows how much of it they are, with the day the oldest was "
                "due.",
            ),
            ("Balance", "The balance before, plus incoming, less demand. Below zero is the shortage up to that month."),
            (
                "Shortage of the Period",
                "What the orders of each month miss at its end, added up over the months. Each need counts in its own "
                "month, so nothing is counted twice, as it would be if the balances were added.",
            ),
            ("Closing Balance", "The balance at the end of the last month of the period."),
            ("Orders Affected", "The orders of these months that miss the material, or have no certain day for it."),
            ("Purchase Required", "What no open delivery covers."),
            ("Expedite Delivery", "What comes on a known day, and after the Start of its order."),
            (
                "Late Delivery",
                "What the orders of these months take from overdue deliveries. Ask for a new date of each of them.",
            ),
            ("QC Hold Review", "What of the quality hold would cover the lowest balance, if it is released."),
            (
                "Verify Supply",
                "The deliveries and the stock report differ, so no purchase and no earlier day is advised.",
            ),
            ("Unknown", "The figures of this material cannot be worked out until its data is put right."),
            ("Adding up", "Balances are carried from month to month, so they are never added together."),
        ]
    ):
        notes.write_string(r, 0, name, bold)
        notes.write_string(r, 1, value)
    notes.set_column(0, 0, 22)
    notes.set_column(1, 1, 110)
    book.set_properties({"title": f"Nexus {report}", "comments": f"Revision {site.revision}"})
    book.close()
    return out.getvalue()
