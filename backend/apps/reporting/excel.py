"""Writes one report as a workbook with a Data and a Report Notes sheet.

Quantities are real numbers, dates are real dates, and every source text is written as literal text, so codes keep
their leading zeros and a value that looks like a formula is never run.
"""

from __future__ import annotations

from collections import Counter
from decimal import Decimal
from pathlib import Path

import xlsxwriter
from django.utils import timezone
from xlsxwriter.utility import xl_col_to_name

from apps.planning.exclusions import active_codes
from apps.planning.procurement import qty
from apps.planning.queries import applied_overlaps
from apps.snapshots.models import ImportBatch

from .catalog import Report
from .table import (
    Config,
    Head,
    Table,
    describe_filters,
    is_date,
    period_text,
    total,
)

CELL_LIMIT = 32_000  # Excel holds 32,767 characters in a cell
UNKNOWN = "Unknown"
READABLE_PRINT_WIDTH = 320  # wider sheets print over several pages instead of shrinking
WIDTHS = {"qty": (11, 16), "int": (9, 14), "date": (12, 14), "text": (8, 42), "list": (12, 46), "long": (62, 62)}
FONT = {"font_name": "Calibri", "font_size": 10, "valign": "top"}
HEADER = {**FONT, "bold": True, "font_color": "#FFFFFF", "text_wrap": True, "valign": "vcenter", "border": 1,
          "border_color": "#D0D5DD"}


def cell_text(v) -> str:
    s = str(v)
    if len(s) <= CELL_LIMIT:
        return s
    cut = s[:CELL_LIMIT].rfind(", ")
    kept = s[:cut] if cut > 0 else s[:CELL_LIMIT]
    return f"{kept} … and {s[len(kept):].count(', ')} more"


class Formats:
    def __init__(self, book: xlsxwriter.Workbook):
        self.book = book
        self.made: dict[tuple, object] = {}

    def get(self, **props):
        key = tuple(sorted(props.items()))
        if key not in self.made:
            self.made[key] = self.book.add_format({**FONT, **props})
        return self.made[key]


def number_format(v: Decimal) -> str:
    """Two decimals as on the screens, but a real quantity never reads as zero."""
    if v and abs(v) < Decimal("0.005"):
        return "0.00########"
    return "#,##0" if v == v.to_integral_value() else "#,##0.00"


def write_cell(sheet, fmt: Formats, row: int, col: int, head: Head, v, **style) -> None:
    if head.kind == "qty":
        if v is None:
            if head.unknown:
                sheet.write_string(row, col, UNKNOWN, fmt.get(align="right", italic=True, font_color="#667085", **style))
            return
        color = {"font_color": "#B42318"} if v < 0 else {}
        sheet.write_number(row, col, v, fmt.get(num_format=number_format(v), **color, **style))
    elif v is None:
        return
    elif head.kind == "int":
        sheet.write_number(row, col, v, fmt.get(num_format="0", **style))
    elif is_date(v):
        sheet.write_datetime(row, col, v, fmt.get(num_format="dd mmm yyyy", align="left", **style))
    else:
        sheet.write_string(row, col, cell_text(v), fmt.get(text_wrap=head.kind == "long", **style))


def _width(head: Head, longest: int) -> float:
    low, high = WIDTHS[head.kind]
    heading = max(len(w) for w in head.label.split()) + 4  # room for the filter arrow
    return min(max(low, heading, longest + 2), max(high, heading))


def _data_sheet(book, fmt: Formats, table: Table) -> None:
    sheet = book.add_worksheet("Data")
    heads = table.heads
    bands = list(dict.fromkeys(h.band for h in heads if h.band))
    for c, h in enumerate(heads):
        shade = "#1D4E3F" if not h.band else ("#2F6B57", "#4A7F6D")[bands.index(h.band) % 2]
        sheet.write_string(0, c, f"{h.band} {h.label}".strip(),
                           book.add_format({**HEADER, "bg_color": shade}))
    longest = [0] * len(heads)
    r = 1
    for label, rows in table.sections():
        level = 0
        if table.group:
            level = 1
            _group_row(sheet, fmt, r, table, label, rows)
            r += 1
        for row in rows:
            if level:
                sheet.set_row(r, None, None, {"level": 1})
            for c, (h, v) in enumerate(zip(heads, table.cells(row), strict=True)):
                write_cell(sheet, fmt, r, c, h, v)
                if v is not None and h.kind not in ("qty", "date", "long"):
                    longest[c] = max(longest[c], len(str(v)))
                elif v is not None and h.kind == "qty":
                    longest[c] = max(longest[c], len(f"{v:,.2f}"))
            r += 1
    last = max(r - 1, 1)
    widths = [_width(h, n) for h, n in zip(heads, longest, strict=True)]
    for c, width in enumerate(widths):
        sheet.set_column(c, c, width)
    pinned = 2 if len(heads) > 1 and heads[1].id == "name" else 1
    sheet.set_row(0, 32)
    sheet.freeze_panes(1, pinned)
    sheet.autofilter(0, 0, last, len(heads) - 1)
    sheet.ignore_errors({"number_stored_as_text": f"A1:{xl_col_to_name(len(heads) - 1)}{last + 1}"})
    sheet.outline_settings(True, False, False, False)  # group headings sit above their rows
    sheet.set_landscape()
    sheet.set_paper(9)
    if sum(widths) < READABLE_PRINT_WIDTH:
        sheet.fit_to_pages(1, 0)
    sheet.repeat_rows(0)
    sheet.repeat_columns(0, pinned - 1)


def _group_row(sheet, fmt: Formats, r: int, table: Table, label: str, rows: list[dict]) -> None:
    """Heading above the rows of a group, with totals that follow the filter where adding is meaningful."""
    style = {"bold": True, "bg_color": "#E7F0EC"}
    for c, h in enumerate(table.heads):
        if c == 0:
            sheet.write_string(r, 0, cell_text(f"{table.group.label}: {label} ({len(rows):,})"), fmt.get(**style))
        elif (t := total(h, rows)) is None:
            sheet.write_blank(r, c, None, fmt.get(**style))
        else:
            col = xl_col_to_name(c)
            sheet.write_formula(r, c, f"=SUBTOTAL(9,{col}{r + 2}:{col}{r + 1 + len(rows)})",
                                fmt.get(num_format=number_format(t), **style), float(t))


def _units(table: Table) -> str:
    key = "product_uom" if table.rows and "product_uom" in table.rows[0] else "uom"
    counts = Counter(row[key] for row in table.rows if row.get(key))
    return ", ".join(f"{u} ({n:,})" for u, n in counts.most_common()) or "None"


def _notes_sheet(book, fmt: Formats, report: Report, config: Config, table: Table, batch: ImportBatch,
                 revision: int, user) -> None:
    sheet = book.add_worksheet("Report Notes")
    ds = report.dataset
    group = f"Grouped by {table.group.label}" if table.group else "None"
    lines: list[tuple[str, object]] = [("Report", report.title), ("About", report.description)]
    if ds.snapshot:
        excluded = len(active_codes())
        lines += [("Snapshot Date", batch.snapshot_date), ("Revision", revision)]
        lines += [("Planning period", period_text(batch, config.period))] if ds.months else []
        lines += [("Rule version", batch.rule_version), ("Globally excluded materials", excluded)]
        lines += [("Approved overlap", f"{a.code}: {qty(a.qty)} {a.uom} of {a.reduce_ref} already counted in "
                                       f"{a.keep_ref}. {a.evidence}") for a in applied_overlaps(batch)]
    filters = describe_filters(report, config)
    lines += [("Filters", f"{k}: {v}") for k, v in filters] or [("Filters", "None")]
    lines += [("Scope", f"All {ds.noun} that match the filters"), ("Grouping", group),
              ("Generated at", timezone.localtime().replace(tzinfo=None)), ("Time zone", "Asia/Riyadh"),
              ("Generated by", user.full_name), ("Record count", len(table.rows)), ("Units", _units(table))]
    lines += [("Calculation notes", text) for text in ds.caveats]
    sheet.write_string(0, 0, report.title, fmt.get(bold=True, font_size=14))
    seen = None
    for r, (label, v) in enumerate(lines[1:], start=2):
        if label != seen:
            sheet.write_string(r, 0, label, fmt.get(bold=True))
        seen = label
        if hasattr(v, "hour"):
            sheet.write_datetime(r, 1, v, fmt.get(num_format="dd mmm yyyy hh:mm", align="left"))
        elif is_date(v):
            sheet.write_datetime(r, 1, v, fmt.get(num_format="dd mmm yyyy", align="left"))
        elif isinstance(v, int):
            sheet.write_number(r, 1, v, fmt.get(num_format="#,##0", align="left"))
        else:
            sheet.write_string(r, 1, cell_text(v), fmt.get(text_wrap=True))
    sheet.set_column(0, 0, 28)
    sheet.set_column(1, 1, 100)
    sheet.set_paper(9)
    sheet.fit_to_pages(1, 0)


def write(path: Path, report: Report, config: Config, table: Table, batch: ImportBatch, revision: int, user) -> None:
    with xlsxwriter.Workbook(str(path)) as book:
        book.set_properties({"title": report.title, "author": "Nexus"})
        fmt = Formats(book)
        _data_sheet(book, fmt, table)
        _notes_sheet(book, fmt, report, config, table, batch, revision, user)


