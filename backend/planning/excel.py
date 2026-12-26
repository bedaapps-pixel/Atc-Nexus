"""The materials as an Excel file: the columns of page 20 of the specification, in their order; and what the files of
the other lists (`lists_excel`) have in common with it."""

from __future__ import annotations

import io
import re
import zipfile
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from itertools import islice
from typing import Any
from xml.sax.saxutils import escape

import xlsxwriter
from django.http import HttpRequest, HttpResponse
from django.utils import timezone
from django.utils.http import content_disposition_header

from engine.advice import Condition
from engine.model import ZERO
from engine.months import Cut, Month, View
from engine.rules import By, month_of, months_from, plain

from . import deductions
from .models import Batch, Material, Site, User
from .steps import judging
from .store import Line, late_since, to_do
from .web import Stop, note

# The words of the page (frontend/src/words.ts). A test holds the two together.
CONDITIONS = {
    Condition.SHORT: "Runs short",
    Condition.RISK: "Waits for a delivery",
    Condition.WAIT: "Waits for a delivery",
    Condition.CHECK: "To check",
    Condition.ENOUGH: "Enough",
}
BY = {By.MONTH: "", By.HALF: ", by half month", By.WEEK: ", by week"}
# A whole number stays whole. Excel would write "12." for it with one format for both.
WHOLE, PART = "#,##0;[Red]-#,##0", "#,##0.00;[Red]-#,##0.00"
UNKNOWN = object()  # in a cell: “unknown”, which is neither 0 nor nothing
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
SHOWN_MOST = 1200
EXCEPTIONS = {"data": "Data Issue", "verify": "Verify Supply"}  # in the order of the pages, `FIRST` in words/actions.ts
ON_A_DAY = "Missing on a Day"
TWICE = "Taken Off, Written Twice"
EXCLUDED_IS = "They are left out of every page and report, and hold no order. Settings lists them."
UNCONFIRMED = "Overdue Incoming — Delivery Date Unconfirmed"  # C24


def none_of(x: Line, action: str) -> Decimal | None:
    """The quantity of an action that is not to be done: 0, or not known. Of a material with a fault nothing is known;
    while its two totals differ, not how much to buy or to bring forward (C43)."""
    withheld = x.advice.disputed and action in ("purchase", "expedite")
    return None if x.fault or x.blind or withheld else ZERO


# ------------------------------------------------------------------ what every file has


def chosen[Key, Row](data: Mapping[str, Any], known: Mapping[Key, Row]) -> list[Row]:
    """The rows on the screen, in the order they stand there. The page names each by its key; one of
    several parts comes as a list."""
    wanted = data.get("rows")
    keys = [tuple(k) if type(k) is list else k for k in wanted] if isinstance(wanted, list) else [None]
    plain = all(type(part) in (int, str) for k in keys for part in (k if type(k) is tuple else (k,)))
    if not plain or len(set(keys)) != len(keys) or not all(k in known for k in keys):
        raise Stop(400, "bad_request", "The list of rows could not be read.")
    return [known[k] for k in keys]


def words_of(data: Mapping[str, Any]) -> str:
    """Which rows they are, as the page says it."""
    shown = str(data.get("shown", ""))
    return shown if len(shown) <= SHOWN_MOST else shown[: SHOWN_MOST - 1] + "…"


def handed(
    request: HttpRequest, site: Site, report: str, target: str, rows: int, shown: str, file: bytes, **more: str
) -> HttpResponse:
    """The file, under the name of its page and the day of the files. That it was taken stays written down."""
    told = {"report": report, "revision": site.revision, "rows": rows, "shown": shown}
    from team.my_reports import is_private  # nobody else is told what somebody calls a report of their own

    if is_private(target.removeprefix("report-")):
        told["report"] = "A report of their own"
    note(request.user.username, "exported", target, **told, **more)
    response = HttpResponse(file, content_type=XLSX)
    name = f"Nexus {NOT_IN_A_FILE.sub('-', report)} {site.active.cutoff}.xlsx"  # a person can have named the report
    response["Content-Disposition"] = content_disposition_header(True, name)
    return response


@dataclass(slots=True)
class Column:
    head: str
    width: int = 13
    month: bool = False  # its days stand for whole months
    id: str = ""  # where a report shows it too (`reports/shortages.py`)


# Behind the cells of a row that a rule marks (`ai/report_look.py`): the colours of the page, light enough to read on.
TONES = {"red": "#FBE3E1", "amber": "#FDF0D3", "green": "#E2F4EA"}
BAR = "#D9A24E"


class Painted(list[Any]):
    """A row of cells, some of which have a colour. `tones`: one for each cell, empty where it has none."""

    def __init__(self, cells: Iterable[Any], tones: Sequence[str]):
        super().__init__(cells)
        self.tones = tones


@dataclass(frozen=True, slots=True)
class Bar:
    """In the cells of a column of numbers, over rows that follow each other: a full one stands for `most`."""

    column: int
    first: int  # both from 0
    last: int
    most: float


@dataclass(slots=True)
class Sheet:
    name: str
    columns: Sequence[Column]
    rows: Iterable[Sequence[Any]]
    count: int
    stay: int = 2  # so many columns stand still when the sheet is moved
    painted: bool = False  # some of its rows are `Painted`
    bars: Sequence[Bar] = ()
    draw: Callable[[Any, Any], None] | None = None  # given the book and the sheet, in place of columns and rows


def workbook(
    report: str,
    site: Site,
    columns: Sequence[Column],
    rows: Sequence[Sequence[Any]],
    notes: Iterable[tuple[str, str]],
    stay: int = 2,
    bars: Sequence[Bar] = (),
    beside: Sequence[Sheet] = (),
) -> bytes:
    """The two sheets of page 20, and between them what stands `beside` the rows.

    A cell holds what it is: a text, a quantity, a day. None: it does not have this. `UNKNOWN`: it has, and nobody
    knows it."""
    return _bound(report, site, [Sheet("Data", columns, rows, len(rows), stay, bars=bars), *beside], notes)


def _bound(
    report: str, site: Site, sheets: Sequence[Sheet], notes: Iterable[tuple[str, str]], *, sample: bool = False
) -> bytes:
    """`sample`: in place of the rows, one cell of each kind that there is (`long_workbook`)."""
    out = io.BytesIO()
    book = xlsxwriter.Workbook(out, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False})
    head = book.add_format({"bold": True, "text_wrap": True, "valign": "top", "bg_color": "#E4EFE8", "bottom": 1})
    kinds = (
        *({"num_format": f} for f in ("@", WHOLE, PART)),
        *({"num_format": f, "align": "left"} for f in ("mmm yyyy", "dd mmm yyyy")),
        {"font_color": "#8A6100", "align": "right"},
    )
    styles = {"": tuple(map(book.add_format, kinds))}
    bold = book.add_format({"bold": True})

    def style(tone: str) -> tuple[Any, ...]:
        """Each look once, and only those that a file has: Excel keeps so many."""
        if tone not in styles:
            styles[tone] = tuple(book.add_format({**k, "bg_color": TONES[tone]}) for k in kinds)
        return styles[tone]

    for of in sheets:
        sheet = book.add_worksheet(of.name)
        if of.draw:
            of.draw(book, sheet)
            continue
        for c, column in enumerate(of.columns):
            sheet.write_string(0, c, column.head, head)
            sheet.set_column(c, c, column.width)
        if sample:
            for c, look in enumerate(x for tone in ("", *(TONES if of.painted else ())) for x in style(tone)):
                sheet.write_blank(1, c, None, look)
        for r, row in enumerate(() if sample else of.rows, start=1):
            tones = row.tones if isinstance(row, Painted) else ()
            text, whole, part, month, day, grey = styles[""]
            for c, (column, value) in enumerate(zip(of.columns, row, strict=True)):
                if tones:
                    text, whole, part, month, day, grey = style(tones[c])
                if value is None or value == "":
                    if tones and tones[c]:
                        sheet.write_blank(r, c, None, text)
                    continue
                if value is UNKNOWN:
                    sheet.write_string(r, c, "unknown", grey)
                elif isinstance(value, str):
                    sheet.write_string(r, c, value, text)
                elif isinstance(value, date):
                    sheet.write_datetime(r, c, value, month if column.month else day)
                else:
                    sheet.write_number(r, c, float(value), whole if value == int(value) else part)
        for bar in of.bars:
            look = {"type": "data_bar", "bar_solid": True, "bar_color": BAR, "min_type": "num", "min_value": 0,
                    "max_type": "num", "max_value": bar.most, "bar_negative_color_same": False,
                    "data_bar_2010": True}  # fmt: skip
            sheet.conditional_format(bar.first + 1, bar.column, bar.last + 1, bar.column, look)
        sheet.freeze_panes(1, of.stay)
        sheet.set_row(0, 48)
        if of.count:
            sheet.autofilter(0, 0, of.count, len(of.columns) - 1)

    said = book.add_worksheet("Report Notes")
    for r, (name, value) in enumerate(notes):
        said.write_string(r, 0, name, bold)
        said.write_string(r, 1, value)
    said.set_column(0, 0, 22)
    said.set_column(1, 1, 110)
    book.set_properties({"title": f"Nexus {report}", "comments": f"Revision {site.revision}"})
    book.close()
    return out.getvalue()


# ------------------------------------------------------------------ a file with more rows than fit in memory

NOT_IN_A_FILE = re.compile(r'[\\/:*?"<>|\x00-\x1f]+')  # no computer takes them in the name of a file
_ROW_2 = re.compile(r'<row r="2".*?</row>', re.S)
_NO_XML = re.compile("[\x00-\x08\x0b\x0c\x0d\x0e-\x1f\ufffe\uffff]|_(?=x[0-9A-Fa-f]{4}_)")
_BEGIN = date(1899, 12, 30)  # from which Excel counts its days
_TOGETHER = 500  # rows


def long_workbook(report: str, site: Site, sheets: Sequence[Sheet], notes: Iterable[tuple[str, str]]) -> bytes:
    """The same as `workbook`, for a hundred thousand rows and more. The library would hold every cell, or write each
    sheet out in full beside itself: more than the application has, in memory or in `/tmp`. So it makes the file without
    the rows, and they are written into it here, one after the other and compressed at once. Nothing but the finished
    file is held."""
    empty = zipfile.ZipFile(io.BytesIO(_bound(report, site, sheets, notes, sample=True)))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as book:
        for part in empty.namelist():
            inside = empty.read(part)
            of = next((s for i, s in enumerate(sheets, start=1) if part == f"xl/worksheets/sheet{i}.xml"), None)
            if of is None or of.draw:
                book.writestr(part, inside)
                continue
            xml = inside.decode()
            sample = _ROW_2.search(xml)
            styles = re.findall(r' s="(\d+)"', sample[0])
            before = re.sub(r'(<dimension ref="A1:)[^"]+', rf"\g<1>{_named(len(of.columns) - 1)}{of.count + 1}",
                            xml[: sample.start()])  # fmt: skip
            with book.open(part, "w", force_zip64=True) as to:
                to.write(before.encode())
                rows = _in_xml(of, styles)
                while some := "".join(islice(rows, _TOGETHER)):
                    to.write(some.encode())
                to.write(xml[sample.end() :].encode())
    return out.getvalue()


def _named(column: int) -> str:
    """0 is A, 26 is AA."""
    return (_named(column // 26 - 1) if column > 25 else "") + chr(65 + column % 26)


def _in_xml(of: Sheet, styles: Sequence[str]) -> Iterator[str]:
    """Each row as a sheet of Excel has it, its cells as `_bound` writes them."""
    several = {tone: styles[6 * i : 6 * i + 6] for i, tone in enumerate(("", *(TONES if of.painted else ())))}
    columns = [(_named(c), column.month) for c, column in enumerate(of.columns)]
    for r, row in enumerate(of.rows, start=2):
        cells = []
        tones = row.tones if isinstance(row, Painted) else ()
        text, whole, part, month, day, grey = several[""]
        for c, ((name, is_month), value) in enumerate(zip(columns, row, strict=True)):
            if tones:
                text, whole, part, month, day, grey = several[tones[c]]
            dated = month if is_month else day
            if value is None or value == "":
                if tones and tones[c]:
                    cells.append(f'<c r="{name}{r}" s="{text}"/>')
                continue
            if value is UNKNOWN:
                cells.append(f'<c r="{name}{r}" s="{grey}" t="inlineStr"><is><t>unknown</t></is></c>')
            elif isinstance(value, str):
                said = escape(_NO_XML.sub(lambda m: f"_x{ord(m[0]):04X}_", value))
                cells.append(
                    f'<c r="{name}{r}" s="{text}" t="inlineStr"><is><t xml:space="preserve">{said}</t></is></c>'
                )
            elif isinstance(value, date):
                cells.append(f'<c r="{name}{r}" s="{dated}"><v>{(value - _BEGIN).days}</v></c>')
            else:
                style = whole if value == int(value) else part
                cells.append(f'<c r="{name}{r}" s="{style}"><v>{float(value):.16G}</v></c>')
        yield f'<row r="{r}">{"".join(cells)}</row>'


def period_of(batch: Batch, months: int, view: View | None = None) -> str:
    firsts = months_from(view.first if view else batch.cutoff, months)
    return f"{firsts[0]:%b %Y} to {firsts[-1]:%b %Y}{BY[view.by] if view else ''}"


def about(
    report: str, site: Site, months: int, shown: str, rows: int, user: User, view: View | None = None
) -> list[tuple[str, str]]:
    """Of which day, which plan and which rows a file is: what stands first in its notes."""
    batch = site.active
    assert batch and batch.published_at
    excluded = Material.objects.filter(batch=batch, excluded=True).count()
    list_of = {
        "ready": "",
        "pending": " The list was changed after that, and the plan is being judged again.",
        "never": " The list was changed after that, and this plan could not be judged again.",
    }[judging(batch, site.exclusions)]
    return [
        ("Report", report),
        ("Snapshot date", f"{batch.cutoff:%d %b %Y}"),
        ("Period", period_of(batch, months, view)),
        ("Shown", shown),
        ("Rows", str(rows)),
        ("Plan revision", str(site.revision)),
        # p23. Of a plan that could not be worked out again nobody knows which one it was.
        ("Calculation", "Not known" if batch.rules < 0 else f"Version {batch.rules}"),
        *([("Excluded materials", f"{excluded}. {EXCLUDED_IS}{list_of}")] if excluded or list_of else []),
        *_taken_off(batch),
        ("Published", f"{timezone.localtime(batch.published_at):%d %b %Y %H:%M}"),
        ("Exported", f"{timezone.localtime():%d %b %Y %H:%M} by {user.shown}"),
        ("", ""),
    ]


def _taken_off(batch: Batch) -> list[tuple[str, str]]:
    """What these figures are without, each with its proof (R046), and whether they are to change."""
    told = [
        (
            TWICE,
            f"{x.code}: {plain(x.qty)} {x.uom} taken off {x.order}, needed once and written in {x.keep} too. "
            f"Proof: {_ended(x.proof)} Approved by {x.by}, {timezone.localtime(x.at):%d %b %Y %H:%M}.",
        )
        for x in deductions.told(batch)
    ]
    if batch.due:
        told.append((TWICE, "A deduction was approved or undone, and the plan is being worked out again: these figures "
                     "are the ones of before."))  # fmt: skip
    return told


def _ended(text: str) -> str:
    """A sentence of somebody, with a full stop where it has no end of its own; a bracket or a quotation mark may
    follow that end."""
    return text if text.rstrip("\"')]»”’").endswith((".", "!", "?", "…", "؟", "۔", "。", "！", "？")) else f"{text}."


def exceptions(x: Line, late: bool) -> str:
    """What is not certain about its figures."""
    return ", ".join(name for of, name in EXCEPTIONS.items() if of in to_do(x, late))


def known(value: Any) -> Any:
    return UNKNOWN if value is None else value


def flows(m: Month) -> tuple[Decimal | None, ...]:
    return m.demand, m.incoming, m.closing


# ------------------------------------------------------------------ Material Explorer and Shortage Analysis


MONTH_NOTES = [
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
]


def period_notes(view: View, later: bool) -> list[tuple[str, str]]:
    usable = "On hand less the quality hold on the day of the files, and never below zero."
    late = f"“{UNCONFIRMED}” shows how much of the balance they are, with the day the oldest was due."
    if later:
        told = [
            ("Usable Opening", usable),
            (
                "Carried In",
                "The balance at the end of the month before the first one here. The first period starts with it. Below "
                "zero is what was missing by then: it is in the balances that follow, and is not to be added again.",
            ),
            (
                "Incoming",
                "Deliveries usable in the period. The overdue ones are in “Carried In”, and nobody knows the day. "
                + late,
            ),
        ]
    else:
        told = [
            ("Usable Opening", f"{usable} The first period starts with it."),
            (
                "Demand + Backlog",
                "The first period also holds the open orders whose Start is before the month of the files, once. "
                "“Overdue Demand” shows how much of it they are.",
            ),
            ("Incoming", "Deliveries usable in the period."),
            (
                "No Date Yet",
                "The overdue deliveries, once, after the last period of the month of the files: they are expected, and "
                f"nobody knows the day. The balances before are without them, those after with them. {late}",
            ),
        ]
    if view.by != By.MONTH:
        cut = "1 to 15 and 16 to the end" if view.by == By.HALF else "1 to 7, 8 to 14, 15 to 21 and 22 to the end"
        told.append(
            (
                "Periods",
                f"{cut} of each month. The last balance of a month is the same as by month. The state, the shortage "
                "and what is to be done are judged at the end of each month.",
            )
        )
    return [
        *told,
        ("Balance", "The balance before, plus incoming, less demand. Below zero is the shortage up to that period."),
        (
            ON_A_DAY,
            "In the last columns, one for each period: the most that is missing on a day of it on which an order "
            "starts, whatever the balance is at its end. Empty: nothing is.",
        ),
    ]


def named(m: Month, by: By) -> str:
    """A period, as the heads of its columns begin."""
    if m.last is None:
        return "No Date Yet"
    return f"{m.first:%b %Y}" if by == By.MONTH else f"{m.first.day}–{m.last.day} {m.first:%b %Y}"


def _of_periods(view: View, cutoff: date) -> list[Column]:
    """Three for each period, as page 20 has them; the one without a day has no demand."""
    out = []
    for i, m in enumerate(Cut(cutoff, view).shown):
        name = named(m, view.by)
        if m.last is not None:
            out.append(Column(f"{name} Demand{' + Backlog' if m.first == month_of(cutoff) else ''}", id=f"d{i}"))
        out += [Column(f"{name} Incoming", id=f"i{i}"), Column(f"{name} Balance", id=f"b{i}")]
    return out


def _in_cells(series: Iterable[Month]) -> Iterator[Any]:
    for m in series:
        yield from map(known, (m.incoming, m.closing) if m.last is None else flows(m))


def _on_a_day(series: Iterable[Month]) -> list[Any]:
    """After everything else, so that each period keeps its three (p20)."""
    return [-m.missed.qty if m.missed else None if m.closing is not None else UNKNOWN for m in series if m.last]


def material_sheet(
    batch: Batch,
    rows: Sequence[Line],
    months: int,
    view: View | None = None,
    cut: Mapping[int, Sequence[Month]] | None = None,
) -> tuple[list[Column], Callable[[Line], list[Any]]]:
    """The columns of page 20 for these materials, and what stands in them. Monthly shortages has the same (T110)."""
    later = bool(view and view.skips(batch.cutoff))
    twice = any(x.off for x in rows)
    begin = month_of(view.first if view else batch.cutoff)
    days = [(i, m) for i, m in enumerate(Cut(batch.cutoff, view).shown) if m.last] if view else []
    columns = [
        Column("Material Code", 24, id="code"),
        Column("Material Description", 48, id="name"),
        Column("On Hand", id="onHand"),
        Column("QC Hold Qty", id="held"),
        *_of_periods(view or View(begin, months), batch.cutoff),
        Column("UoM", id="uom"),
        Column("Category", 26, id="category"),
        *([Column("Carried In", id="carried")] if later else []),
        Column("Usable Opening", id="opening"),
        Column("Demand of the Period", id="demand"),
        Column("Incoming of the Period", id="incoming"),
        Column("Shortage of the Period", id="shortage"),
        Column("Closing Balance", id="closing"),
        Column("State", 28, id="state"),
        Column("Short From", month=True, id="shortFrom"),
        Column("Orders Affected", id="orders"),
        Column("First Affected Start", id="first"),
        *([] if later else [Column(f"Overdue Demand in {begin:%b %Y}", id="older")]),
        Column("Purchase Required", id="purchase"),
        Column("Expedite Delivery", id="expedite"),
        Column("Late Delivery", id="late"),
        Column(UNCONFIRMED, 26, id="credit"),
        Column("Oldest Was Due", id="oldest"),
        Column("Days Overdue", id="days"),
        Column("QC Hold Review", id="hold"),
        Column("Exceptions", 26, id="exceptions"),
        *([Column(TWICE, id="off")] if twice else []),
        *(Column(f"{named(m, view.by)} {ON_A_DAY}", id=f"p{i}") for i, m in days),
    ]
    since = late_since(batch.pk)

    def cells(x: Line) -> list[Any]:
        done = to_do(x, x.n in since)
        qty = {of: known(done.get(of, none_of(x, of))) for of in ("purchase", "expedite", "late", "hold")}
        credit = x.unconfirmed
        return [
            x.code,
            x.name,
            known(x.on_hand),
            known(x.held),
            *(_in_cells(cut[x.n]) if cut else (known(q) for m in x.advice.months for q in flows(m))),
            x.uom,
            x.category,
            *([known(cut[x.n][0].before)] if later else []),
            known(x.opening),
            # Not rounded, as everywhere. The closing balance is the last month's: balances are carried, never added.
            *(known(x.total(of)) for of in ("demand", "incoming", "gap")),
            known(x.advice.months[-1].closing),
            ", ".join(CONDITIONS[k] for k in x.advice.conditions),
            x.advice.short_from,
            known(x.waiting),
            x.first,
            *([] if later else [known(x.older)]),
            *(qty[of] for of in ("purchase", "expedite", "late")),
            known(credit),
            since[x.n] if credit else None,
            (batch.cutoff - since[x.n]).days if credit else None,
            qty["hold"],
            exceptions(x, x.n in since),
            *([x.off or None] if twice else []),
            *(_on_a_day(cut[x.n]) if cut else ()),
        ]

    return columns, cells


def materials_book(
    rows: Sequence[Line],
    site: Site,
    months: int,
    shown: str,
    user: User,
    report: str,
    view: View | None = None,
    cut: Mapping[int, Sequence[Month]] | None = None,
    more: Sequence[tuple[Column, Callable[[Line], Any]]] = (),
) -> bytes:
    """`view` with `cut`, the periods of each material by its `n`: other ones than the months from that of the files.
    `more`: columns after all others, which are not of the calculation."""
    batch = site.active
    assert batch
    later = bool(view and view.skips(batch.cutoff))
    twice = any(x.off for x in rows)
    columns, cells = material_sheet(batch, rows, months, view, cut)

    notes = [
        *about(report, site, months, shown or "All materials", len(rows), user, view),
        ("Scope", "Raw materials and consumables of the open orders. Every quantity is in the unit of its row."),
        ("Quantities", "Plant-wide. A filter chooses which rows are here and never changes a quantity."),
        ("On Hand", "As in Odoo, with the held quantity in it. It can be below zero."),
        *(period_notes(view, later) if view else MONTH_NOTES),
        (
            "Shortage of the Period",
            "What the orders of each month miss at its end, added up over the months. Each need counts in its own "
            "month, so nothing is counted twice, as it would be if the balances were added.",
        ),
        ("Closing Balance", "The balance at the end of the last month of the period."),
        (
            "Orders Affected",
            "The orders of these months that miss the material, get it after their Start or have no certain day for "
            "it, and those that cannot be judged before its data is put right. Each order counts once.",
        ),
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
        *(
            [
                (
                    f"Column “{TWICE}”",
                    "What the orders of the period would need more by the files. It is in no figure here.",
                )
            ]
            if twice
            else []
        ),
    ]
    columns += [column for column, _ in more]
    return workbook(report, site, columns, [cells(x) + [of(x) for _, of in more] for x in rows], notes)
