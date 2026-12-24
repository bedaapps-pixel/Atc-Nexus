"""The materials as an Excel file: the columns of page 20 of the specification, in their order."""

from __future__ import annotations

import io
from collections.abc import Sequence

import xlsxwriter
from django.utils import timezone

from engine.advice import Action, Condition
from engine.model import ZERO
from engine.rules import months_from

from .models import Site, User
from .store import Line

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


def materials_book(rows: Sequence[Line], site: Site, months: int, shown: str, user: User) -> bytes:
    out = io.BytesIO()
    book = xlsxwriter.Workbook(out, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False})
    head = book.add_format({"bold": True, "text_wrap": True, "valign": "top", "bg_color": "#E4EFE8", "bottom": 1})
    text = book.add_format({"num_format": "@"})
    whole, part = (book.add_format({"num_format": f}) for f in (WHOLE, PART))
    day = book.add_format({"num_format": "mmm yyyy", "align": "left"})
    grey = book.add_format({"font_color": "#8A6100", "align": "right"})
    bold = book.add_format({"bold": True})

    sheet = book.add_worksheet("Materials")
    batch = site.active
    assert batch and batch.published_at
    firsts = months_from(batch.cutoff, months)
    columns = ["Material code", "Material description", "On hand", "QC hold qty"]
    for i, first in enumerate(firsts):
        month = f"{first:%b %Y}"
        columns += [f"{month} demand{' + backlog' if i == 0 else ''}", f"{month} incoming", f"{month} balance"]
    columns += [
        "UoM", "Category", "Usable", "State", "Short from", "Orders waiting",
        "To confirm", "To bring forward", "To buy", "Overdue, no new date", "Hold that would cover it",
    ]  # fmt: skip
    for c, name in enumerate(columns):
        sheet.write_string(0, c, name, head)

    def put(r: int, c: int, value) -> None:
        if value is None:
            sheet.write_string(r, c, UNKNOWN, grey)
        else:
            sheet.write_number(r, c, float(value), whole if value == int(value) else part)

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
        sheet.write_string(r, c + 3, ", ".join(CONDITIONS[k] for k in x.advice.conditions))
        if x.advice.short_from:
            sheet.write_datetime(r, c + 4, x.advice.short_from, day)
        put(r, c + 5, x.waiting)
        done = dict(x.advice.actions)
        for i, action in enumerate((Action.CONFIRM, Action.ADVANCE, Action.BUY)):
            if q := done.get(action):
                put(r, c + 6 + i, q)
        if (credit := x.advice.months[0].credit) != 0:
            put(r, c + 9, credit)
        if Action.HOLD in done:
            put(r, c + 10, done[Action.HOLD] or ZERO)

    sheet.freeze_panes(1, 2)
    sheet.set_row(0, 32)
    sheet.set_column(0, 0, 24)
    sheet.set_column(1, 1, 48)
    sheet.set_column(2, len(columns) - 1, 13)
    sheet.set_column(4 + 3 * len(firsts) + 1, 4 + 3 * len(firsts) + 1, 26)
    sheet.set_column(4 + 3 * len(firsts) + 3, 4 + 3 * len(firsts) + 3, 28)
    if rows:
        sheet.autofilter(0, 0, len(rows), len(columns) - 1)

    notes = book.add_worksheet("Report notes")
    for r, (name, value) in enumerate(
        [
            ("Report", "Materials"),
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
            ("On hand", "As in Odoo, with the held quantity in it. It can be below zero."),
            ("Usable", "On hand less the quality hold, and never below zero."),
            ("Demand + backlog", "The first month also holds the open orders whose Start is before it, once."),
            (
                "Incoming",
                "Deliveries usable in the month. The first month also holds overdue deliveries once: "
                "they are expected and have no confirmed date. “Overdue, no new date” shows how much of it they are.",
            ),
            (
                "To confirm",
                "What the orders of these months take from overdue deliveries. Ask for a new date of each of them.",
            ),
            ("Hold that would cover it", "What of the quality hold would cover the lowest balance, if it is released."),
            ("Balance", "The balance before, plus incoming, less demand. Below zero is the shortage up to that month."),
            ("Unknown", "The figures of this material cannot be worked out until its data is put right."),
            ("Adding up", "Balances are carried from month to month, so they are never added together."),
        ]
    ):
        notes.write_string(r, 0, name, bold)
        notes.write_string(r, 1, value)
    notes.set_column(0, 0, 22)
    notes.set_column(1, 1, 110)
    book.set_properties({"title": "Nexus materials", "comments": f"Revision {site.revision}"})
    book.close()
    return out.getvalue()
