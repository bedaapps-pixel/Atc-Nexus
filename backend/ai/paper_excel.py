"""A file of the assistant as Excel: a first sheet that says the same as the first page of the PDF, and behind it one
sheet for each part with all of its rows, to be filtered and worked with. The charts are Excel's own and draw the cells
of those sheets, so whoever changes a cell sees the chart follow."""

from __future__ import annotations

import io
import re
from collections.abc import Sequence
from datetime import date
from decimal import Decimal
from typing import Any

import xlsxwriter
from xlsxwriter.format import Format
from xlsxwriter.utility import xl_range, xl_range_abs
from xlsxwriter.worksheet import Worksheet

from planning.excel import PART, UNKNOWN, WHOLE

from .ledger import plain
from .looks import (
    BRAND,
    DEEP,
    HEAD_TINT,
    INK,
    INKS,
    LINE,
    LOOKS,
    MUTED,
    OF_WORD,
    ON_DEEP,
    TINT,
    TINTS,
    colours,
)
from .names import ARABIC
from .papers import ALL, Content, Figure, Section, label_of, lies, shown

FONT = "Arial"  # on every computer with Excel, and it has the Arabic letters
WIDE = 12  # columns of the first sheet, each as wide as the others
WIDE_POINTS = 86  # of one of them, as Excel draws it
HEAD = 4  # the row of the names of the columns, on the sheet of a part
DECIDED = 9
LABELLED_MOST = 12  # points that carry their figure
UPRIGHT, LYING = 92, 140  # letters across a printed page, as it stands and as it lies
LETTERS = 128  # of ten points across the first sheet
_NOT_IN_A_NAME = re.compile(r"[\[\]:*?/\\]")
LEFT = {"align": "left", "indent": 1}  # or a word touches the number of the column before it
RIGHT = {"align": "right", "indent": 1}
UNDER = {"bottom": 1, "bottom_color": LINE}


class _Styles:
    """Each look once: Excel keeps so many, and a file with one for each cell is slow to open."""

    def __init__(self, book: xlsxwriter.Workbook):
        self._book, self._made = book, {}

    def __call__(self, **look: Any) -> Format:
        key = tuple(sorted(look.items()))
        if key not in self._made:
            usual = {"font_name": FONT, "font_size": 10, "font_color": INK, "valign": "vcenter"}
            self._made[key] = self._book.add_format(usual | look)
        return self._made[key]


def draw(of: Content) -> bytes:
    out = io.BytesIO()
    book = xlsxwriter.Workbook(out, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False})
    look, names = _Styles(book), _names([x.title for x in of.sections])
    front = book.add_worksheet(names[0])
    sheets = [book.add_worksheet(name) for name in names[1:-1]]
    hidden = _Hidden(book, names[-1])
    for section, sheet in zip(of.sections, sheets, strict=True):
        _part(sheet, section, of, look)
        if section.chart and not section.front:
            chart = _chart(book, section, sheet, hidden)
            chart.set_size({"width": 620, "height": 340})
            sheet.insert_chart(HEAD, len(section.columns) + 1, chart, {"object_position": 2})
    _front(book, front, sheets, hidden, of, look)
    front.activate()
    book.set_properties({"title": of.title, "author": "Nexus", "comments": of.made})
    book.close()
    return out.getvalue()


def _names(titles: Sequence[str]) -> list[str]:
    """Those of the sheets: Excel takes 31 letters, not every sign, and each name once, however it is written."""
    out: list[str] = []
    for title in ("Summary", *titles, "Chart data"):
        bare = " ".join(_NOT_IN_A_NAME.sub(" ", title).split()).strip("'")[:31].strip() or "Data"
        name, nth = bare, 2
        while name.casefold() in {x.casefold() for x in out} | {"history"}:
            end = f" {nth}"
            name, nth = bare[: 31 - len(end)].strip() + end, nth + 1
        out.append(name)
    return out


def _side(said: str) -> dict[str, Any]:
    """A name that the person gave can be Arabic: it is read from its own side, and stands where every other does."""
    return {"align": "left"} | ({"reading_order": 2} if ARABIC.search(said) else {})


# ------------------------------------------------------------------ the first sheet


def _front(
    book: xlsxwriter.Workbook, to: Worksheet, sheets: Sequence[Worksheet], hidden: _Hidden, of: Content, look: _Styles
) -> None:
    to.hide_gridlines(2)
    to.set_column(0, 0, 2)
    to.set_column(1, WIDE, 11.6)
    to.set_column(WIDE + 1, WIDE + 1, 2)
    r = _band(to, of, look)
    for line in filter(None, map(str.strip, of.words.splitlines())):
        _across(to, r, 1, WIDE, line, look(text_wrap=True, valign="top", font_size=11, **_side(line)))
        to.set_row(r, 15.5 * (1 + len(line) // LETTERS))
        r += 1
    r += bool(of.words.strip())
    for at in range(0, len(of.figures), 4):
        r = _figures(to, r, of.figures[at : at + 4], look)
    drawn = [(x, s) for x, s in zip(of.sections, sheets, strict=True) if x.chart and x.front]
    beside = False
    # Of an odd number one has the whole width: the first, unless it is a ring, which has nothing to fill it with.
    alone = -1 if len(drawn) % 2 == 0 else len(drawn) - 1 if drawn[0][0].chart["kind"] == "ring" else 0
    for i, (section, sheet) in enumerate(drawn):
        whole = i == alone
        pair = drawn[i : i + 1] if whole else drawn[i - 1 : i + 1] if beside else drawn[i : i + 2]
        chart, high = _chart(book, section, sheet, hidden), max(_high(x) for x, _ in pair)  # both end together
        width = WIDE_POINTS * WIDE + 2 if whole else WIDE_POINTS * WIDE // 2 - 6
        chart.set_size({"width": width, "height": 20 * high - 6})
        to.insert_chart(r, 1 + WIDE // 2 if beside else 1, chart, {"x_offset": 6 if beside else 0,
                                                                   "object_position": 2})  # fmt: skip
        beside = not whole and not beside
        if not beside:
            r += high + 1
    r = _decided(to, r, of, look)
    r = _inside(to, r, of, sheets, look)
    _across(to, r, 1, WIDE, of.made, look(font_size=9, font_color=MUTED))
    to.set_portrait()
    to.set_paper(9)
    to.fit_to_pages(1, 0)
    to.print_area(0, 0, r, WIDE + 1)
    to.set_margins(0.4, 0.4, 0.4, 0.5)
    to.set_footer("&L&8Nexus&R&8&P of &N")


def _band(to: Worksheet, of: Content, look: _Styles) -> int:
    headline, below = of.headline or of.title, [x for x in (of.below, of.period) if x]
    white = {"bg_color": DEEP, "font_color": "#FFFFFF"}
    size = 22 if len(headline) < 56 else 18 if len(headline) < 80 else 15
    lines = 1 + len(headline) * size // (LETTERS * 11)
    heights = [28, (size + 11) * lines, *(17 * (1 + len(x) // LETTERS) for x in below), 10]
    for r, height in enumerate(heights):
        to.set_row(r, height)
        for c in range(WIDE + 2):
            to.write_blank(r, c, None, look(**white))
    _across(to, 0, 1, 8, of.title, look(**white, **_side(of.title), bold=True))
    _across(to, 0, 9, WIDE, f"Files of {shown(of.cutoff, 'date')}", look(**white, align="right"))
    _across(to, 1, 1, WIDE, headline, look(**white, **_side(headline), bold=True, font_size=size, text_wrap=True))
    for r, line in enumerate(below, start=2):
        _across(to, r, 1, WIDE, line, look(bg_color=DEEP, font_color=ON_DEEP, font_size=11, text_wrap=True,
                                           **_side(line)))  # fmt: skip
    to.set_row(len(heights), 10)
    return len(heights) + 1


def _figures(to: Worksheet, r: int, some: Sequence[Figure], look: _Styles) -> int:
    to.set_row(r, 36)
    to.set_row(r + 1, 30)
    span = WIDE // len(some)
    for i, x in enumerate(some):
        c = 1 + span * i
        ink = {"bold": True, "font_color": INKS.get(x.look, INK), "align": "left"}
        whole = isinstance(x.value, (int, float, Decimal)) and x.value == int(x.value)
        number = isinstance(x.value, (int, float, Decimal))
        size = 26 if len(shown(x.value, x.kind)) < 10 else 15
        unit = f'" {x.unit}"' if x.unit and '"' not in x.unit else ""
        plain_form = "#,##0" if whole else "#,##0.##"
        form = {"num_format": f"{plain_form}{unit}" if unit else WHOLE if whole else PART} if number else {}
        style = look(**ink, **form, font_size=size)
        to.merge_range(r, c, r, c + span - 1, "", style)
        if number:
            to.write_number(r, c, float(x.value), style)
        else:
            to.write_string(r, c, shown(x.value, x.kind) or "none", style)
        left = f". {x.without:,} rows are not known, and not in it" if x.without else ""
        _across(to, r + 1, c, c + span - 1, x.label + left,
                look(font_color=MUTED, valign="top", text_wrap=True, **_side(x.label)))  # fmt: skip
    return r + 2


def _decided(to: Worksheet, r: int, of: Content, look: _Styles) -> int:
    if not of.decide:
        return r
    head = {"bold": True, "bg_color": HEAD_TINT, "font_color": DEEP}
    to.set_row(r, 24)
    _across(to, r, 1, WIDE, "Decide first", look(bold=True, font_size=12))
    r += 1
    to.set_row(r, 20)
    to.write_blank(r, 1, None, look(**head))
    _across(to, r, 2, 6, "What to do", look(**head))
    _across(to, r, 7, 10, "Why", look(**head))
    to.write(r, 11, "Needed by", look(**head, align="right"))
    to.write(r, WIDE, "Orders", look(**head, **RIGHT))
    for i, x in enumerate(of.decide[:DECIDED], start=1):
        r += 1
        to.set_row(r, 15 * max(1 + len(x.do) // 58, 1 + len(x.why) // 58) + 6)
        to.write_number(r, 1, i, look(**UNDER, bold=True, align="center", font_color=BRAND))
        _across(to, r, 2, 6, x.do, look(**UNDER, bold=True, text_wrap=True))
        _across(to, r, 7, 10, x.why, look(**UNDER, font_color=MUTED, font_size=9, text_wrap=True))
        _cell(to, r, 11, "date", x.first, look, UNDER | {"align": "right"})
        _cell(to, r, WIDE, "number", x.orders, look, UNDER | {"bold": True})
    return r + 2


def _inside(to: Worksheet, r: int, of: Content, sheets: Sequence[Worksheet], look: _Styles) -> int:
    to.set_row(r, 24)
    _across(to, r, 1, WIDE, "In this file", look(bold=True, font_size=12))
    for x, sheet in zip(of.sections, sheets, strict=True):
        r += 1
        link = look(**UNDER, bold=True, font_color=BRAND, **_side(x.title))
        _across(to, r, 1, 4, "", link)
        to.write_url(r, 1, f"internal:{_named(sheet)}!A1", link, x.title[:80])
        said = x.about or x.shown
        _across(to, r, 5, 10, said, look(**UNDER, font_color=MUTED, text_wrap=True, **_side(said)))
        _across(to, r, 11, WIDE, x.many(len(x.rows)), look(**UNDER, align="right"))
        to.set_row(r, 15 * (1 + len(said) // 80) + 4)
    return r + 2


def _across(to: Worksheet, r: int, first: int, last: int, said: str, look: Format) -> None:
    to.merge_range(r, first, r, last, "", look)
    to.write_string(r, first, said, look)


# ------------------------------------------------------------------ the sheet of a part


def _part(to: Worksheet, of: Section, whole: Content, look: _Styles) -> None:
    to.hide_gridlines(2)
    to.set_default_row(18)
    last = len(of.columns) - 1
    band = {"bg_color": DEEP, "align": "left", "indent": 1, "text_wrap": True}
    cut = f" The first {len(of.rows):,} of {of.many(of.total)}." if of.total > len(of.rows) else ""
    rows = f"Which rows: {of.shown}, {of.period}.{cut} Files of {shown(whole.cutoff, 'date')}."
    widths = [_width(of, c) for c in range(last + 1)]
    upright = sum(widths) <= UPRIGHT
    # A short table fills the page it is printed on, as a long one does.
    wider = max(1, (UPRIGHT if upright else LYING) / sum(widths))
    widths = [w * wider for w in widths]
    room = sum(widths)
    for r, (said, high, style) in enumerate((
        (of.title, 26, {"bold": True, "font_size": 16, "font_color": "#FFFFFF"} | _side(of.title)),
        (of.about, 16, {"font_color": ON_DEEP} | _side(of.about)),
        (rows, 16, {"font_color": ON_DEEP, "font_size": 9, "valign": "top"}),
    )):  # fmt: skip
        lines = 1 + int(len(said) * (style.get("font_size", 10) / 10) // room)
        to.set_row(r, high * lines + 2 if said else 4)
        if last:
            _across(to, r, 0, last, said, look(**band | style))
        else:
            to.write_string(r, 0, said, look(**band | style))
    to.set_row(HEAD - 1, 8)
    to.set_row(HEAD, 32)
    head = {"bold": True, "bg_color": HEAD_TINT, "font_color": DEEP, "text_wrap": True, "bottom": 1,
            "bottom_color": BRAND}  # fmt: skip
    for c, column in enumerate(of.columns):
        right = column.kind == "number"
        to.write_string(HEAD, c, column.head, look(**head, **RIGHT if right else LEFT))
        if column.field and column.field.means:
            to.write_comment(HEAD, c, column.field.means, {"x_scale": 2, "font_name": FONT, "font_size": 9})
        to.set_column(c, c, widths[c])
    first, end = HEAD + 1, HEAD + len(of.rows)
    before = of.rows[0][of.under] if of.rows and of.under is not None else None
    for r, row in enumerate(of.rows, start=first):
        # A line between two groups, which stay plain rows, so that a filter still works.
        begins = of.under is not None and row[of.under] != before
        before = row[of.under] if of.under is not None else None
        line = UNDER | ({"top": 1, "top_color": BRAND} if begins else {})
        for c, (column, value) in enumerate(zip(of.columns, row, strict=True)):
            _cell(to, r, c, column.kind, value, look, line | ({"bold": True} if c == (of.under or 0) else {}))
    if of.rows:
        to.autofilter(HEAD, 0, end, last)
        _bars(to, of, first, end)
    else:
        to.write_string(first, 0, "Nothing in the plan fits this.", look(font_color=MUTED, italic=True))
    if of.sums:
        _totals(to, of, look)
    to.freeze_panes(HEAD + 1, 1 if of.under is None or last == 0 else 2)
    (to.set_portrait if upright else to.set_landscape)()
    to.set_paper(9)
    to.fit_to_pages(1, 0)
    to.print_area(0, 0, end + bool(of.sums), last)
    to.repeat_rows(HEAD)
    to.set_margins(0.4, 0.4, 0.5, 0.6)
    to.set_footer("&L&8Nexus&C&8&A&R&8&P of &N")
    to.set_tab_color(BRAND)


def _bars(to: Worksheet, of: Section, first: int, end: int) -> None:
    """How many orders wait is what such a list is read for."""
    for c, column in enumerate(of.columns):
        if column.kind == "number" and (column.how == "count" or column.unit == "orders") and column.id != ALL:
            if of.chart and of.chart["kind"] in ("stacked", "lying_stacked"):
                continue
            to.conditional_format(first, c, end, c, {"type": "data_bar", "bar_color": "#9CCFB5", "bar_solid": True,
                                                     "min_type": "num", "min_value": 0})  # fmt: skip


def _totals(to: Worksheet, of: Section, look: _Styles) -> None:
    """Of the rows that a filter leaves: it speaks of what is seen."""
    first, last = HEAD + 1, HEAD + len(of.rows)
    style = {"bold": True, "bg_color": TINT, "top": 1, "top_color": BRAND}
    to.set_row(last + 1, 22)
    for c in range(len(of.columns)):
        if c in of.sums:
            form = WHOLE if of.sums[c] == of.sums[c].to_integral_value() else PART
            to.write_formula(last + 1, c, f"=SUBTOTAL(109,{xl_range(first, c, last, c)})",
                             look(**style, **RIGHT, num_format=form), float(of.sums[c]))  # fmt: skip
        else:
            to.write(last + 1, c, "Total of the rows shown" if c == 0 else None, look(**style, **LEFT))


def _cell(to: Worksheet, r: int, c: int, kind: str, value: Any, look: _Styles, more: dict[str, Any]) -> None:
    if value is UNKNOWN:
        more = (RIGHT if kind == "number" else LEFT) | more
        to.write_string(r, c, "not known", look(**more, font_color=INKS["unsure"], italic=True))
    elif value is None or value == "":
        to.write_blank(r, c, None, look(**more))
    elif isinstance(value, str):
        if tone := OF_WORD.get(value):
            behind, ink = TINTS[tone]
            more = more | {"bg_color": behind, "font_color": ink, "bold": True}
        to.write_string(r, c, value, look(**LEFT | more, num_format="@"))
    elif isinstance(value, date):
        to.write_datetime(r, c, value, look(**LEFT | more, num_format="mmm yyyy" if kind == "month" else "d mmm yyyy"))
    else:
        number = Decimal(str(value))
        more = RIGHT | more
        to.write_number(r, c, float(number), look(**more, num_format=WHOLE if number == int(number) else PART))


def _width(of: Section, c: int) -> float:
    column = of.columns[c]
    longest = max((len(shown(row[c], column.kind)) for row in of.rows[:400]), default=0)
    # A long name of a column goes onto a second line, and never breaks inside a word.
    head = max(len(column.head) / 2 + 3, max(map(len, column.head.split()), default=0) + 5)
    least = 26 if c == 0 and of.sums and c not in of.sums else 10
    return max(least, min(48, max(longest * 1.08 + 3, head)))


# ------------------------------------------------------------------ the charts


class _Hidden:
    """Excel draws a word in the place of a figure as 0, and the rows of a part can stand in another order than they
    are drawn in. Then the chart is drawn from a sheet behind the others."""

    def __init__(self, book: xlsxwriter.Workbook, name: str):
        self._book, self._name, self._sheet, self._next = book, name, None, 0

    def put(self, labels: Sequence[Any], series: Sequence[Sequence[Any]]) -> tuple[Worksheet, int]:
        if self._sheet is None:
            self._sheet = self._book.add_worksheet(self._name)
            self._sheet.hide()
        at, self._next = self._next, self._next + len(series) + 2
        self._sheet.write_column(1, at, [str(x) for x in labels])
        for i, values in enumerate(series, start=1):
            for r, value in enumerate(values, start=1):
                if value is not None:
                    self._sheet.write_number(r, at + i, float(value))
        return self._sheet, at


_TYPES = {"line": {"type": "line"}, "area": {"type": "area", "subtype": "stacked"}, "ring": {"type": "doughnut"}}


def _high(of: Section) -> int:
    """Rows of the first sheet. Bars that lie need the more, the more names there are."""
    labels = [label_of(x, of.chart["labelKind"]) for x in of.chart["labels"]]
    lying = lies(of.chart, labels, [x["values"] for x in of.chart["series"]])
    return max(11, min(26, 4 + round(1.35 * len(labels)))) if lying else 14


def _chart(book: xlsxwriter.Workbook, of: Section, sheet: Worksheet, hidden: _Hidden) -> Any:
    asked = of.chart
    labels = [label_of(x, asked["labelKind"]) for x in asked["labels"]]
    where, label, places, first, last = _cells(of, sheet, hidden, labels, [x["values"] for x in asked["series"]])
    chart = _drawn(book, asked, where, label, places, first, last)
    if where != _named(sheet):
        chart.show_hidden_data()
        chart.show_blanks_as("gap")
    return chart


def draw_beside(book: xlsxwriter.Workbook, sheet: Worksheet, asked: dict[str, Any], first: int, last: int) -> Any:
    """A chart of what stands on its own sheet: its labels in the first column of these rows, its series behind them."""
    return _drawn(book, asked, _named(sheet), 0, [*range(1, len(asked["series"]) + 1)], first, last)


def _drawn(
    book: xlsxwriter.Workbook, asked: dict[str, Any], where: str, label: int, places: Sequence[int], first: int,
    last: int,
) -> Any:  # fmt: skip
    series, kind = asked["series"], asked["kind"]
    labels, values = [label_of(x, asked["labelKind"]) for x in asked["labels"]], [x["values"] for x in series]
    lying, stacked = lies(asked, labels, values), kind in ("stacked", "lying_stacked")
    chart = book.add_chart(_TYPES.get(kind) or {"type": "bar" if lying else "column"} | (
        {"subtype": "stacked"} if stacked else {}))  # fmt: skip
    several = asked.get("looks")
    high = max((sum(v or 0 for v in some) for some in zip(*values, strict=True)), default=0)
    for x, place, colour in zip(series, places, colours([s["look"] for s in series]), strict=True):
        one = {
            "name": _no_formula(x["name"]),
            "categories": f"={where}!{xl_range_abs(first, label, last, label)}",
            "values": f"={where}!{xl_range_abs(first, place, last, place)}",
        } | _marks(kind, colour, several, len(labels), len(series))
        if stacked and len(series) > 1:
            least = max(1, round(high * 0.035)) if high < 1000 else round(high * 0.05)
            one["data_labels"] = {"value": True, "num_format": f'[>={least}]#,##0;""',
                                  "font": {"name": FONT, "size": 9, "bold": True, "color": "#FFFFFF"}}  # fmt: skip
        elif kind == "ring" or (len(series) == 1 and len(labels) <= LABELLED_MOST and kind not in ("line", "area")):
            form = "#,##0.0" if any(v is not None and float(v) != int(v) for v in x["values"]) else "#,##0"
            font = {"name": FONT, "size": 9, "color": "#FFFFFF" if kind == "ring" else INK, "bold": True}
            one["data_labels"] = {"value": True, "font": font, "num_format": form}
        chart.add_series(one)
    _around(chart, asked, len(series), lying=lying)
    return chart


def _no_formula(name: str) -> str:
    """The library takes “Bolt!M10” for a cell of another sheet, or of another file. A sign without width behind the
    “!” leaves it a name."""
    return name.replace("!", "!\u200b")


def _named(sheet: Worksheet) -> str:
    """As a formula names it: “Supplier's parts” is a good name for a sheet."""
    return "'{}'".format(sheet.get_name().replace("'", "''"))


def _cells(
    of: Section, sheet: Worksheet, hidden: _Hidden, labels: Sequence[str], values: Sequence[Sequence[Any]]
) -> tuple[str, int, list[int], int, int]:
    """Where the chart finds its figures: in the rows of its part when they stand there as they are drawn."""
    at, asked = {c.id: i for i, c in enumerate(of.columns)}, of.chart
    ids = [x["id"] for x in asked["series"]]
    if asked["by"] in at and all(x in at for x in ids) and not any(v is None for some in values for v in some):
        there = [plain(row[at[asked["by"]]]) for row in of.rows]
        if there == asked["labels"]:
            return (_named(sheet), at[asked["by"]], [at[x] for x in ids], HEAD + 1, HEAD + len(labels))
    behind, base = hidden.put(labels, values)
    return _named(behind), base, [base + 1 + i for i in range(len(values))], 1, len(labels)


def _marks(kind: str, colour: str, several: Sequence[str] | None, many: int, series: int) -> dict[str, Any]:
    fill, white = {"color": colour}, {"color": "#FFFFFF", "width": 1}
    if kind == "line":
        return {"line": {"color": colour, "width": 2.25},
                "marker": {"type": "circle", "size": 6, "fill": fill, "border": {"color": "#FFFFFF"}}}  # fmt: skip
    if kind == "ring":
        return {"points": [{"fill": {"color": x}, "border": white} for x in colours(several or [""] * many)]}
    out = {"fill": fill, "border": white}
    if kind != "area":
        out |= {"gap": 45 if series == 1 or "stacked" in kind else 60, "overlap": 100 if "stacked" in kind else 0}
    if several and series == 1 and kind != "area":
        out["points"] = [{"fill": {"color": LOOKS.get(x, BRAND)}} for x in several]
    return out


def _around(chart: Any, asked: dict[str, Any], series: int, *, lying: bool) -> None:
    small = {"name": FONT, "size": 9, "color": MUTED}
    title = asked["title"] + (f" ({asked['unit']})" if asked["unit"] else "")
    chart.set_title({"name": _no_formula(title), "overlay": False, "layout": {"x": 0.01, "y": 0.02},
                     "name_font": {"name": FONT, "size": 12, "bold": True, "color": INK}})  # fmt: skip
    chart.set_chartarea({"border": {"none": True}, "fill": {"color": "#FFFFFF"}})
    chart.set_plotarea({"fill": {"none": True}})
    if asked["kind"] == "ring":
        chart.set_hole_size(58)
        chart.set_legend({"position": "right", "font": small | {"color": INK}})
        return
    chart.set_legend({"position": "bottom", "font": small} if series > 1 else {"none": True})
    # In a chart that lies, the first row stands at the top, and needs no axis of figures: each bar carries its own.
    of_labels = {"num_font": small | {"color": INK}, "line": {"color": LINE}, "major_tick_mark": "none",
                 "label_position": "low"}  # fmt: skip
    of_values = {"num_font": small, "line": {"none": True}, "major_tick_mark": "none", "num_format": "#,##0",
                 "major_gridlines": {"visible": True, "line": {"color": LINE, "width": 0.75}}}  # fmt: skip
    if asked["labelKind"] == "month":
        of_labels |= {"num_format": "mmm yyyy", "text_axis": True}
    if lying:
        of_labels["reverse"] = True
        of_values |= {"visible": False, "major_gridlines": {"visible": False}}
    # Of a chart that lies the library calls the upright axis x all the same, and Excel the other one.
    chart.set_x_axis(of_values if lying else of_labels)
    chart.set_y_axis(of_labels if lying else of_values)
