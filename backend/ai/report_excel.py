"""The Excel file of a report that somebody had Ask AI change (T152): it looks as its page does. The colours stand in
the cells, the bars and the charts are Excel's own, and the notes say what each of them means."""

from __future__ import annotations

from collections.abc import Sequence
from itertools import groupby
from typing import Any

from planning.excel import UNKNOWN, Bar, Sheet
from planning.reports.frame import Row

from .ledger import plain
from .looks import DEEP, INK, MUTED
from .paper_excel import FONT, PART, WHOLE, draw_beside
from .papers import label_of, left_out, shown
from .report_look import Seen
from .tools import not_drawn

SHEET = "Figures and Charts"
RUNS_MOST = 500  # stretches of rows in one unit that have a bar of their own; more make a file slow to open
HIGH, WIDE = 16, 720  # of a chart: rows and points
NO_BARS = "Not in this file: its rows change their unit too often for bars that can be compared."


class Dressed:
    """`columns`: those of the file by their ids, and an empty one where a column stands on the page under another.
    `rows`: None of a long report. `over`: those that its figures and charts count; None: they are not all here."""

    def __init__(self, of: Seen, columns: Sequence[str], rows: Sequence[Row] | None, over: Sequence[Row] | None):
        self.of, self.columns = of, columns
        self.sheets: list[Sheet] = []
        self.bars: Sequence[Bar] = self._stretches(rows) if rows and of.bars else []
        if of.tops:
            figures, charts = of.figures(over), of.charts(over)
            self.sheets.append(Sheet(SHEET, (), (), 0, draw=lambda book, sheet: _draw(book, sheet, figures, charts)))

    def tones(self, x: Row) -> Sequence[str]:
        there = self.of.tones(x) if self.of.rules else {}
        return [there.get(c) or there.get("", "") for c in self.columns] if there else ()

    def _stretches(self, rows: Sequence[Row]) -> list[Bar]:
        """A full bar is the largest of its unit, as on the page: rows of one unit that follow each other share it."""
        out: list[Bar] = []
        for name, most in self.of.bars.items():
            if name not in self.columns:
                continue
            f, at, first = self.of.table.by_id[name], self.columns.index(name), 0
            for unit, some in groupby(rows, key=lambda x: self.of.unit(f, x)):
                last = first + sum(1 for _ in some) - 1
                if unit in most:
                    out.append(Bar(at, first, last, most[unit]))
                first = last + 1
        return out if len(out) <= RUNS_MOST else []

    def notes(self) -> list[tuple[str, str]]:
        """What the page says over the table, and what it calls otherwise than Nexus."""
        of = self.of
        told = [("Set up", f"{'Built' if 'base' in of.look else 'Changed'} with Ask AI. Every figure is the one of "
                 "Nexus.")]  # fmt: skip
        if of.name != of.r.name:
            told.append(("Called", of.name))
        if of.asks:
            told.append(("Holds only", of.asks))
        if of.cut:
            told.append(
                (
                    "Not here",
                    f"The first {len(of.shown):,} of {of.cut:,} rows are on the page, and no other can be in this file",
                )
            )
        if only := of.only:
            told.append(("Shows only", of.words(only)))
        told += [("Colour", x.says) for x in of.rules]
        if there := [x for x in of.bars if x in self.columns]:
            words = "A full bar is the largest in the report in the same unit." if self.bars else NO_BARS
            told.append((f"Bar in {of.heads(there)}", words))
        said = of.look.get("heads", {})
        told += [(f"Column “{c.head}”", c.means) for c in of.columns if c.id in said and c.id in self.columns]
        return told


def _draw(book: Any, sheet: Any, figures: Sequence[dict[str, Any]], charts: Sequence[dict[str, Any]]) -> None:
    head = book.add_format({"bold": True, "font_name": FONT, "font_size": 12, "font_color": DEEP})
    bold = {"bold": True, "font_name": FONT, "font_size": 14, "font_color": INK, "align": "left"}
    large = book.add_format(bold)
    whole, part = (book.add_format(bold | {"num_format": form}) for form in (WHOLE, PART))
    words = book.add_format({"font_name": FONT, "font_color": INK})
    small = book.add_format({"font_name": FONT, "font_size": 9, "font_color": MUTED})
    sheet.hide_gridlines(2)
    sheet.set_column(0, 0, 44)
    sheet.set_column(1, 8, 16)
    r = 0
    if figures:
        sheet.write_string(r, 0, "Figures", head)
        r += 1
        for x in figures:
            sheet.write_string(r, 0, x["title"], words)
            if (alone := _number(x)) is not None:
                sheet.write_number(r, 1, alone, whole if alone == int(alone) else part)
                sheet.write_string(r, 2, x["values"][0]["unit"], words)
            else:
                sheet.write_string(r, 1, figure_said(x), large)
            sheet.write_string(r, 4, about_of(x), small)
            r += 1
        r += 1
    for x in charts:
        sheet.write_string(r, 0, x["title"], head)
        r += 1
        if said := about_of(x):
            sheet.write_string(r, 0, said, small)
            r += 1
        chart = x.get("chart")
        if chart is None:
            sheet.write_string(r, 0, x.get("refused") or "Nothing fits.", words)
            r += 2
            continue
        for i, s in enumerate(chart["series"], start=1):
            sheet.write_string(r, i, s["name"] + (f", {chart['unit']}" if chart["unit"] else ""), small)
        if chart.get("without"):
            sheet.write_string(r - 1, 3, not_drawn(chart["without"]), small)
        first = r + 1
        for i, label in enumerate(chart["labels"]):
            sheet.write_string(first + i, 0, label_of(label, chart["labelKind"]), words)
            for c, s in enumerate(chart["series"], start=1):
                if (value := s["values"][i]) is not None:
                    sheet.write_number(first + i, c, float(value), words)
        last = first + len(chart["labels"]) - 1
        drawn = draw_beside(book, sheet, chart | {"title": x["title"]}, first, last)
        drawn.set_size({"width": WIDE, "height": HIGH * 20})
        sheet.insert_chart(r, len(chart["series"]) + 2, drawn)
        r = max(last + 1, r + HIGH) + 1


def about_of(x: dict[str, Any]) -> str:
    """Which rows it counts, and which choices of the page say nothing of them."""
    said = [f"From {x['from']}"] if x.get("from") else []
    said += [x["about"]] if x["about"] else []
    said += [f"without {' and '.join(x['apart'])}, which it does not have"] if x.get("apart") else []
    return ", ".join(said)


def _number(x: dict[str, Any]) -> float | None:
    """A figure that is one number stands in the file as one, so that a formula can take it."""
    if "refused" in x or x["more"] or x.get("without") or len(x["values"]) != 1 or x["kind"] in ("date", "month"):
        return None
    value = x["values"][0]["value"]
    return None if value is None or isinstance(value, dict) else float(value)


def figure_said(x: dict[str, Any]) -> str:
    """As the page has it: each unit by itself."""
    if "refused" in x:
        return x["refused"]
    said = [f"{_value(v['value'], x['kind'])} {v['unit']}".strip() for v in x["values"]]
    if x["more"]:
        said.append(f"and {x['more']} more unit{'s' * (x['more'] > 1)}")
    return ", ".join(said) + left_out(x.get("without", 0))


def _value(value: Any, kind: str) -> str:
    if isinstance(value, dict):
        return shown(UNKNOWN, kind)
    if value is None:
        return "—"
    return label_of(value, kind) if kind in ("date", "month") else shown(plain(value), "number")
