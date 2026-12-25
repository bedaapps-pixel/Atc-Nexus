"""A file of the assistant as Excel: a first sheet that can be read and printed by itself, with its words, what the file
holds and the charts, and behind it one sheet for each part. The charts are Excel's own and draw the cells beside them,
so whoever changes a cell sees the chart follow."""

from __future__ import annotations

import io
import re
from collections.abc import Sequence
from datetime import date
from decimal import Decimal
from typing import Any

import xlsxwriter
from xlsxwriter.format import Format
from xlsxwriter.utility import xl_range_abs, xl_rowcol_to_cell
from xlsxwriter.worksheet import Worksheet

from planning.excel import PART, UNKNOWN, WHOLE

from .looks import BRAND, BRAND_TINT, INK, LINE, LOOKS, MUTED, OF_WORD, STRIPE, TINTS, colours
from .names import ARABIC
from .papers import Content, Section, shown

FONT = "Arial"  # on every computer with Excel, and it has the Arabic letters
WIDE = 12  # columns of the first sheet, each as wide as the others
HEAD = 4  # the row of the names of the columns, on the sheet of a part
CHART_HIGH = 15  # rows
LABELLED_MOST = 12  # points that carry their figure
_NOT_IN_A_NAME = re.compile(r"[\[\]:*?/\\]")
LEFT = {"align": "left", "indent": 1}  # or a word touches the number of the column before it


class _Styles:
    """Each look once: Excel keeps so many, and a file with one for each cell is slow to open."""

    def __init__(self, book: xlsxwriter.Workbook):
        self._book, self._made = book, {}

    def __call__(self, **look: Any) -> Format:
        key = tuple(sorted(look.items()))
        if key not in self._made:
            self._made[key] = self._book.add_format({"font_name": FONT, "font_size": 10, "font_color": INK} | look)
        return self._made[key]


def draw(of: Content) -> bytes:
    out = io.BytesIO()
    book = xlsxwriter.Workbook(out, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False})
    look, names = _Styles(book), _names([x.title for x in of.sections])
    front = book.add_worksheet(names[0])
    sheets = [book.add_worksheet(name) for name in names[1:-1]]
    hidden = _Hidden(book, names[-1])
    for section, sheet in zip(of.sections, sheets, strict=True):
        _part(book, sheet, section, of, look)
    _front(book, front, sheets, hidden, of, look)
    front.activate()
    book.set_properties({"title": of.title, "comments": f"Nexus, revision {of.revision}"})
    book.close()
    return out.getvalue()


def _names(titles: Sequence[str]) -> list[str]:
    """Those of the sheets: Excel takes 31 letters, not every sign, and each name once, however it is written."""
    out: list[str] = []
    for title in ("Report", *titles, "Chart data"):
        bare = " ".join(_NOT_IN_A_NAME.sub(" ", title).split()).strip("'")[:31].strip() or "Data"
        name, nth = bare, 2
        while name.casefold() in {x.casefold() for x in out} | {"history"}:
            end = f" {nth}"
            name, nth = bare[: 31 - len(end)].strip() + end, nth + 1
        out.append(name)
    return out


# ------------------------------------------------------------------ the first sheet


def _front(
    book: xlsxwriter.Workbook, to: Worksheet, sheets: Sequence[Worksheet], hidden: _Hidden, of: Content, look: _Styles
) -> None:
    to.hide_gridlines(2)
    to.set_column(0, 0, 2)
    to.set_column(1, WIDE, 11)
    to.set_column(WIDE + 1, WIDE + 1, 2)
    arabic = bool(ARABIC.search(of.title))
    ways = {"align": "right", "reading_order": 2} if arabic else {"align": "left"}
    band = {"bg_color": BRAND, "font_color": "#FFFFFF", "valign": "vcenter", "indent": 1} | ways
    to.set_row(0, 34)
    to.set_row(1, 20)
    to.merge_range(0, 0, 0, WIDE + 1, of.title, look(**band, bold=True, font_size=18))
    said = f"Nexus · files of {of.cutoff:%d %b %Y} · made {of.at:%d %b %Y %H:%M} for {of.by}"
    to.merge_range(1, 0, 1, WIDE + 1, said, look(**band | {"align": "left"} | ways, font_size=9.5))
    r = 3
    for line in of.words.splitlines():
        if not line.strip():
            continue
        right = {"align": "right", "reading_order": 2} if ARABIC.search(line) else {"align": "left"}
        to.merge_range(r, 1, r, WIDE, line.strip(), look(text_wrap=True, valign="top", font_size=11, **right))
        to.set_row(r, 15.5 * (1 + len(line) // 118))
        r += 1
    r += bool(of.words.strip())
    head = look(**LEFT, bold=True, font_color=MUTED, bottom=1, bottom_color=BRAND, valign="vcenter")
    number = look(num_format=WHOLE, align="right", valign="top", bottom=1, bottom_color=LINE)
    text = look(**LEFT, text_wrap=True, valign="top", bottom=1, bottom_color=LINE)
    link = look(**LEFT, font_color=BRAND, bold=True, valign="top", bottom=1, bottom_color=LINE, text_wrap=True)
    for first, last, name in ((1, 4, "In this file"), (5, 5, "Rows"), (6, 7, "Months"), (8, WIDE, "Which rows")):
        _across(to, r, first, last, name, look(bold=True, font_color=MUTED, bottom=1, bottom_color=BRAND, align="right")
                if name == "Rows" else head)  # fmt: skip
    r += 1
    for section, sheet in zip(of.sections, sheets, strict=True):
        _across(to, r, 1, 4, None, link)
        to.write_url(r, 1, f"internal:'{sheet.get_name()}'!A1", link, section.title)
        to.write_number(r, 5, len(section.rows), number)
        _across(to, r, 6, 7, section.period, text)
        _across(to, r, 8, WIDE, section.shown, text)
        to.set_row(r, 15 * max(1 + len(section.shown) // 66, 1 + len(section.title) // 46))
        r += 1
    r += 1
    drawn = [(x, s) for x, s in zip(of.sections, sheets, strict=True) if x.chart]
    for i, (section, sheet) in enumerate(drawn):
        # Two beside each other; one that is left over takes the whole width.
        alone = i == len(drawn) - 1 and i % 2 == 0
        left = 1 if i % 2 == 0 else 1 + WIDE // 2
        chart = _chart(book, section, sheet, hidden)
        chart.set_size({"width": 82 * (WIDE if alone else WIDE // 2) - 8, "height": 20 * CHART_HIGH - 10})
        to.insert_chart(r, left, chart, {"x_offset": 0 if i % 2 == 0 else 4, "object_position": 2})
        if i % 2 or alone:
            r += CHART_HIGH
    to.set_portrait()
    to.set_paper(9)
    to.fit_to_pages(1, 0)
    to.set_margins(0.4, 0.4, 0.5, 0.6)
    to.set_footer("&L&8Nexus&R&8&P / &N")


def _across(to: Worksheet, r: int, first: int, last: int, said: str | None, look: Format) -> None:
    if first == last:
        to.write(r, first, said, look)
    else:
        to.merge_range(r, first, r, last, said, look)


# ------------------------------------------------------------------ the sheet of a part


def _part(book: xlsxwriter.Workbook, to: Worksheet, of: Section, whole: Content, look: _Styles) -> None:
    to.hide_gridlines(2)
    last = len(of.columns) - 1
    arabic = {"reading_order": 2} if ARABIC.search(of.title) else {}
    to.write_string(0, 0, of.title, look(bold=True, font_size=14, font_color=BRAND, **arabic))
    said = f"{of.shown} · {of.many} · {of.period} · files of {whole.cutoff:%d %b %Y}"
    to.write_string(1, 0, said, look(font_color=MUTED, font_size=9))
    to.set_row(0, 24)
    head = {"bold": True, "font_color": "#FFFFFF", "bg_color": BRAND, "text_wrap": True, "valign": "vcenter"}
    if of.rows and of.sums:
        _totals(to, of, look)
    for c, column in enumerate(of.columns):
        right = column.kind == "number"
        to.write_string(HEAD, c, column.head, look(**head, **{"align": "right"} if right else LEFT))
        if column.field and column.field.means:
            to.write_comment(HEAD, c, column.field.means, {"x_scale": 2, "font_name": FONT, "font_size": 9})
        to.set_column(c, c, _width(of, c))
    to.set_row(HEAD, 32)
    for i, row in enumerate(of.rows):
        behind = {"bg_color": STRIPE} if i % 2 else {}
        for c, (column, value) in enumerate(zip(of.columns, row, strict=True)):
            _cell(to, HEAD + 1 + i, c, column.kind, value, look, behind | {"bottom": 1, "bottom_color": LINE})
    if of.rows:
        to.autofilter(HEAD, 0, HEAD + len(of.rows), last)
    else:
        to.write_string(HEAD + 1, 0, "Nothing in the plan fits this.", look(font_color=MUTED, italic=True))
    to.freeze_panes(HEAD + 1, 1)
    to.set_landscape()
    to.set_paper(9)
    to.fit_to_pages(1, 0)
    to.repeat_rows(HEAD)
    to.set_margins(0.4, 0.4, 0.5, 0.6)
    to.set_footer("&L&8Nexus&C&8&A&R&8&P / &N")


def _totals(to: Worksheet, of: Section, look: _Styles) -> None:
    """Over the columns, and of the rows that a filter leaves: so it stays in sight and speaks of what is seen."""
    first, last = HEAD + 1, HEAD + len(of.rows)
    style = {"bold": True, "bg_color": BRAND_TINT, "top": 1, "top_color": BRAND}
    for c in range(len(of.columns)):
        if c in of.sums:
            cells = f"{xl_rowcol_to_cell(first, c)}:{xl_rowcol_to_cell(last, c)}"
            form = WHOLE if of.sums[c] == of.sums[c].to_integral_value() else PART
            to.write_formula(HEAD - 1, c, f"=SUBTOTAL(109,{cells})", look(**style, num_format=form, align="right"),
                             float(of.sums[c]))  # fmt: skip
        else:
            to.write(HEAD - 1, c, "Total of the rows shown" if c == 0 else None, look(**style, **LEFT))


def _cell(to: Worksheet, r: int, c: int, kind: str, value: Any, look: _Styles, more: dict[str, Any]) -> None:
    if value is UNKNOWN:
        to.write_string(r, c, "not known", look(**more, align="right" if kind == "number" else "left",
                                                font_color=TINTS["unsure"][1], italic=True))  # fmt: skip
    elif value is None or value == "":
        to.write_blank(r, c, None, look(**more))
    elif isinstance(value, str):
        if tone := OF_WORD.get(value):
            behind, ink = TINTS[tone]
            more = more | {"bg_color": behind, "font_color": ink, "bold": True}
        to.write_string(r, c, value, look(**more, **LEFT, num_format="@"))
    elif isinstance(value, date):
        form = "mmm yyyy" if kind == "month" else "dd mmm yyyy"
        to.write_datetime(r, c, value, look(**more, **LEFT, num_format=form))
    else:
        number = Decimal(str(value))
        to.write_number(r, c, float(number), look(**more, num_format=WHOLE if number == int(number) else PART))


def _width(of: Section, c: int) -> float:
    column = of.columns[c]
    longest = max((len(shown(row[c], column.kind)) for row in of.rows[:400]), default=0)
    # A long name of a column goes onto a second line, and never breaks inside a word.
    head = max(len(column.head) / 2 + 3, max(map(len, column.head.split())) + 4)
    least = 24 if c == 0 and of.sums and c not in of.sums else 9
    return max(least, min(48, max(longest * 1.05 + 2, head)))


# ------------------------------------------------------------------ the charts


class _Hidden:
    """Excel draws a word in the place of a figure as 0. So a chart with a figure that nobody knows is drawn from a
    sheet behind the others, where that cell is empty."""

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


def _chart(book: xlsxwriter.Workbook, of: Section, sheet: Worksheet, hidden: _Hidden) -> Any:
    asked, series = of.chart, of.chart["series"]
    months, many = asked["labelKind"] == "month", len(asked["labels"])
    # Names need room to be read, so many of them stand one under the other.
    lying = asked["kind"] != "line" and not months and (many > 6 or max(map(_length, asked["labels"])) > 14)
    kind = "line" if asked["kind"] == "line" else "bar" if lying else "column"
    chart = book.add_chart({"type": kind} | ({"subtype": "stacked"} if asked["kind"] == "stacked" else {}))
    at = {c.id: i for i, c in enumerate(of.columns)}
    first, last = HEAD + 1, HEAD + many
    where, label = f"'{sheet.get_name()}'", at[asked["by"]]
    places = [at[x["id"]] for x in series]
    if any(v is None for x in series for v in x["values"]):
        said = [label_of(x, asked["labelKind"]) for x in asked["labels"]]
        behind, base = hidden.put(said, [x["values"] for x in series])
        where, label, first, last = f"'{behind.get_name()}'", base, 1, many
        places = [base + 1 + i for i in range(len(series))]
        chart.show_hidden_data()
        chart.show_blanks_as("gap")
    for x, place, colour in zip(series, places, colours([s["look"] for s in series]), strict=True):
        fill = {"color": colour}
        one = {
            "name": x["name"],
            "categories": f"={where}!{xl_range_abs(first, label, last, label)}",
            "values": f"={where}!{xl_range_abs(first, place, last, place)}",
        }
        if kind == "line":
            one |= {"line": {"color": colour, "width": 2}, "marker": {"type": "circle", "size": 6, "fill": fill,
                                                                      "border": {"color": "#FFFFFF"}}}  # fmt: skip
        else:
            one |= {"fill": fill, "border": {"color": "#FFFFFF", "width": 1}, "gap": 60, "overlap": 100
                    if asked["kind"] == "stacked" else 0}  # fmt: skip
            if asked.get("looks"):
                one["points"] = [{"fill": {"color": LOOKS.get(tone, BRAND)}} for tone in asked["looks"]]
        if len(series) == 1 and many <= LABELLED_MOST and kind != "line":
            form = "#,##0.0" if _broken(x["values"]) else "#,##0"
            one["data_labels"] = {
                "value": True,
                "font": {"name": FONT, "size": 9, "color": INK},
                "num_format": form,
            }
        chart.add_series(one)
    small = {"name": FONT, "size": 9, "color": MUTED}
    title = asked["title"] + (f" ({asked['unit']})" if asked["unit"] else "")
    chart.set_title({"name": title, "overlay": False, "layout": {"x": 0.015, "y": 0.025},
                     "name_font": {"name": FONT, "size": 12, "bold": True, "color": INK}})  # fmt: skip
    # In a chart that lies, the first row stands at the top, and the axis of the figures stays at the foot.
    of_labels = {"num_font": small, "line": {"color": LINE}, "major_tick_mark": "none", "label_position": "low"}
    of_values = {"num_font": small, "line": {"none": True}, "major_tick_mark": "none", "num_format": "#,##0",
                 "major_gridlines": {"visible": True, "line": {"color": LINE, "width": 0.75}}}  # fmt: skip
    if months:
        of_labels |= {"num_format": "mmm yyyy", "text_axis": True}
    if lying:
        of_labels["reverse"] = True
        of_values["label_position"] = "high"
    # Of a chart that lies the library calls the upright axis x all the same, and Excel the other one.
    chart.set_x_axis(of_values if lying else of_labels)
    chart.set_y_axis(of_labels if lying else of_values)
    if len(series) > 1:
        chart.set_legend({"position": "bottom", "font": small})
    else:
        chart.set_legend({"none": True})
    chart.set_chartarea({"border": {"color": LINE}, "fill": {"color": "#FFFFFF"}})
    chart.set_plotarea({"fill": {"none": True}})
    return chart


def _broken(values: Sequence[Any]) -> bool:
    return any(v is not None and float(v) != int(v) for v in values)


def _length(label: Any) -> int:
    return len(str(label or ""))


def label_of(label: Any, kind: str) -> str:
    return shown(date.fromisoformat(label), "month") if kind == "month" and label != "Not known" else str(label or "")
