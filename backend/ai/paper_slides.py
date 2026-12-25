"""A file of the assistant as slides for PowerPoint, for a meeting: the first page, one slide for each part, and what
has to be decided, with room for who and until when. The charts are PowerPoint's own, each with its figures in a small
workbook inside, so whoever presents can change them there.

It is written part by part as the format has it (ECMA-376), without a library: the usual one brings Pillow along, whose
open fault nobody has mended yet."""

from __future__ import annotations

import io
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Any
from xml.sax.saxutils import escape, quoteattr

import xlsxwriter

from planning.excel import UNKNOWN

from .looks import BRAND, DEEP, INK, LINE, LOOKS, TINT, colours
from .names import ARABIC
from .papers import EXCEL, Content, Decision, Section, label_of, lies, number, of_one, shown
from .query import UNIT, Out
from .slide_frame import DARK, FONT, HEAD, LIGHT, packed

EDGE, ACROSS = 0.6, 12.13  # inches, as every place here; a slide has 13.33 by 7.5 of them
TABLE_ROWS, COLUMNS_MOST, CARDS, DECIDED, BARS_MOST, FIGURES_IN_ROW = 8, 7, 6, 4, 14, 4
CELL_MOST = 60  # letters
SOFT, RULE = "#CFE6DA", "#4C7A63"  # on the dark slides


def draw(of: Content) -> bytes:
    foot = f"Nexus, files of {shown(of.cutoff, 'date')}, plan {of.revision}."
    slides = [_cover(of), *(_part(x, of) for x in of.sections)]
    if of.decide:
        slides.append(_decisions(of.decide))
    return packed(slides, foot, of.title)


# ------------------------------------------------------------------ words and boxes


def _emu(inches: float) -> int:
    return round(inches * 914400)


def _hex(colour: str) -> str:
    return colour.lstrip("#").upper()


def _fill(colour: str) -> str:
    return f'<a:solidFill><a:srgbClr val="{_hex(colour)}"/></a:solidFill>'


@dataclass(frozen=True)
class Run:
    text: str
    size: float = 0  # 0: that of its place
    bold: bool = False
    colour: str = ""


def _run(x: Run) -> str:
    size = f' sz="{round(x.size * 100)}"' if x.size else ""
    fill = _fill(x.colour) if x.colour else ""
    bold = ' b="1"' if x.bold else ""
    return f'<a:r><a:rPr lang="en-GB"{size}{bold} dirty="0">{fill}</a:rPr><a:t>{escape(_clean(x.text))}</a:t></a:r>'


def _clean(text: str) -> str:
    """What no XML may hold is left out."""
    return "".join(c for c in text if c in "\t\n" or c >= " ").replace("\ufffe", "").replace("\uffff", "")


def _line(runs: Iterable[Run], align: str = "l", after: float = 0) -> str:
    runs = [*runs]
    # Of a name in Arabic the start is at the right, but on a slide it stands where the others do.
    turned = ' rtl="1"' if any(ARABIC.search(x.text) for x in runs) else ""
    align = {"l": "r", "r": "l"}.get(align, align) if turned else align
    gap = f'<a:spcAft><a:spcPts val="{round(after * 100)}"/></a:spcAft>' if after else ""
    return f'<a:p><a:pPr algn="{align}"{turned}>{gap}</a:pPr>{"".join(map(_run, runs))}</a:p>'


_BODY = '<a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="{anchor}"><a:normAutofit/></a:bodyPr>'


def _at(x: float, y: float, w: float, h: float, tag: str = "a:xfrm") -> str:
    return f'<{tag}><a:off x="{_emu(x)}" y="{_emu(y)}"/><a:ext cx="{_emu(w)}" cy="{_emu(h)}"/></{tag}>'


@dataclass
class Slide:
    layout: int  # DARK or LIGHT
    shapes: list[str] = field(default_factory=list)
    charts: list[tuple[str, bytes]] = field(default_factory=list)

    def _id(self) -> int:
        return len(self.shapes) + 2

    def title(self, text: str, size: float = 0, at: tuple[float, float, float, float] | None = None) -> None:
        place = f"<p:spPr>{_at(*at)}</p:spPr>" if at else "<p:spPr/>"
        anchor = '<a:bodyPr anchor="b"><a:normAutofit/></a:bodyPr>' if at else "<a:bodyPr><a:normAutofit/></a:bodyPr>"
        self.shapes.append(
            f'<p:sp><p:nvSpPr><p:cNvPr id="{self._id()}" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>'
            f'<p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>{place}'
            f"<p:txBody>{anchor}<a:lstStyle/>{_line([Run(text, size)])}</p:txBody></p:sp>"
        )

    def words(self, name: str, at: tuple[float, float, float, float], lines: Sequence[str], anchor: str = "t") -> None:
        if not lines:  # PowerPoint does not open a file with a box that has no line in it
            return
        self.shapes.append(
            f'<p:sp><p:nvSpPr><p:cNvPr id="{self._id()}" name={quoteattr(name)}/><p:cNvSpPr txBox="1"/><p:nvPr/>'
            f'</p:nvSpPr><p:spPr>{_at(*at)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>'
            f"<p:txBody>{_BODY.format(anchor=anchor)}<a:lstStyle/>{''.join(lines)}</p:txBody></p:sp>"
        )

    def card(self, name: str, at: tuple[float, float, float, float]) -> None:
        self.shapes.append(
            f'<p:sp><p:nvSpPr><p:cNvPr id="{self._id()}" name={quoteattr(name)}/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>'
            f'<p:spPr>{_at(*at)}<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 3500"/></a:avLst>'
            f"</a:prstGeom>{_fill(TINT)}<a:ln><a:noFill/></a:ln></p:spPr>"
            '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-GB"/></a:p></p:txBody></p:sp>'
        )

    def table(self, name: str, at: tuple[float, float], wide: Sequence[float], rows: Sequence[Row]) -> None:
        grid = "".join(f'<a:gridCol w="{_emu(w)}"/>' for w in wide)
        body = "".join(x.xml for x in rows)
        self.shapes.append(
            f'<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="{self._id()}" name={quoteattr(name)}/>'
            f'<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>'
            f"{_at(*at, sum(wide), sum(x.high for x in rows), 'p:xfrm')}"
            '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">'
            f'<a:tbl><a:tblPr firstRow="1"/><a:tblGrid>{grid}</a:tblGrid>{body}</a:tbl></a:graphicData></a:graphic>'
            "</p:graphicFrame>"
        )

    def chart(self, title: str, at: tuple[float, float, float, float], drawn: tuple[str, bytes]) -> None:
        self.charts.append(drawn)
        self.shapes.append(
            f'<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="{self._id()}" name="Chart" descr={quoteattr(title)}/>'
            f"<p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>{_at(*at, 'p:xfrm')}<a:graphic>"
            '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">'
            '<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" '
            f'r:id="rId{len(self.charts) + 1}"/></a:graphicData></a:graphic></p:graphicFrame>'
        )


@dataclass
class Row:
    cells: list[str]
    high: float

    @property
    def xml(self) -> str:
        return f'<a:tr h="{_emu(self.high)}">{"".join(self.cells)}</a:tr>'


def _cell(lines: Sequence[str], fill: str = "", under: str = "") -> str:
    none = "".join(f'<a:{x} w="0"><a:noFill/></a:{x}>' for x in ("lnL", "lnR", "lnT"))
    rule = f'<a:lnB w="9525">{_fill(under)}</a:lnB>' if under else '<a:lnB w="0"><a:noFill/></a:lnB>'
    back = _fill(fill) if fill else "<a:noFill/>"
    return (f"<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>{''.join(lines)}</a:txBody>"
            f'<a:tcPr marL="109728" marR="109728" marT="0" marB="0" anchor="ctr">{none}{rule}{back}</a:tcPr>'
            "</a:tc>")  # fmt: skip


# ------------------------------------------------------------------ the slides


def _cover(of: Content) -> Slide:
    out, said = Slide(DARK), of.headline or of.title
    figures = of.figures[: 2 * FIGURES_IN_ROW]
    two = len(figures) > FIGURES_IN_ROW
    size = 44 if len(said) <= 80 else 36
    out.title(said, size, (0.8, 0.7 if two else 1.2, 11.6, 2.1))
    below = [x for x in (of.below, ". ".join(x for x in (of.title if of.headline else "", of.period) if x)) if x]
    lines = [_line([Run(x, 18, colour=SOFT)], after=4) for x in below]
    out.words("About", (0.8, 2.95 if two else 3.5, 11.2, 0.95), lines)
    each, top = ACROSS / FIGURES_IN_ROW, 4.05 if two else 4.75
    for i, x in enumerate(figures):
        left, y = 0.8 + i % FIGURES_IN_ROW * each, top + i // FIGURES_IN_ROW * 1.5
        big = 40 if two or len(x.said) > 8 else 48
        out.words(f"Figure {i + 1}", (left, y, each - 0.3, 0.8), [_line([Run(x.said, big, True, "#FFFFFF")])], "b")
        note = f" ({x.without:,} rows are not in it: nobody knows their figure)" if x.without else ""
        label = _line([Run(x.label + note, 14, colour=SOFT)])
        out.words(f"Figure {i + 1}, words", (left, y + 0.86, each - 0.4, 0.6), [label])
    return out


def _part(x: Section, of: Content) -> Slide:
    out = Slide(LIGHT)
    out.title(x.says or x.title)
    if not x.rows:
        return _none(out, x)
    if x.chart:
        out.chart(x.title, (0.5, 1.6, 8.6 if x.points or x.about else 12.3, 5.2), _chart(x.chart))
        points = [_line([Run(p.head, 20, True)], after=2) + _line([Run(p.words, 16)], after=20) for p in x.points]
        out.words("Words", (9.35, 1.75, 3.38, 4.9), [*points, *([_line([Run(x.about, 14)])] if x.about else [])])
        labels = x.chart["labels"]
        if _bars_of(x.chart) < len(labels):
            said = f"The first {_bars_of(x.chart)} of {len(labels):,} are drawn. All of them are {_elsewhere(of)}."
            out.words("Under it", (EDGE, 6.88, ACROSS, 0.3), [_line([Run(said, 12)])])
    elif not (x.cards and _cards(out, x)):
        _rows(out, x, of)
    return out


def _none(out: Slide, x: Section) -> Slide:
    out.words("None", (EDGE, 1.75, ACROSS, 1), [_line([Run(f"There are none in these files: {x.shown}.", 20)])])
    return out


def _elsewhere(of: Content) -> str:
    return "in the Excel file" if EXCEL in of.files else "in Nexus"


def _said(value: Any, kind: str) -> str:
    said = " ".join(shown(value, kind).split())
    return f"{said[: CELL_MOST - 1].rstrip()}…" if len(said) > CELL_MOST else said


def _rows(out: Slide, x: Section, of: Content) -> None:
    most = min(x.most or TABLE_ROWS, TABLE_ROWS)
    places, rows = _places(x.columns), x.rows[:most]
    columns = [x.columns[i] for i in places]
    texts = [[_said(row[i], x.columns[i].kind) for i in places] for row in rows]
    need = [3 + max(len(c.head) * 0.7, 6, *(len(t[i]) for t in texts)) for i, c in enumerate(columns)]
    wide = [ACROSS * min(n, 34) / sum(min(n, 34) for n in need) for n in need]
    right = ["r" if c.kind == "number" else "l" for c in columns]
    size = 16 if len(columns) <= 6 else 14
    head = Row([_cell([_line([Run(c.head, 14, True, "#FFFFFF")], a)], DEEP)
                for c, a in zip(columns, right, strict=True)], 0.6)  # fmt: skip
    body = [
        Row([_cell([_line([Run(t, size + 2 * large, not i or large, BRAND if large else "")], a)], under=LINE)
             for i, (t, a, c) in enumerate(zip(row, right, columns, strict=True))
             for large in [c.kind == "number" and c.id == x.by]], 0.5)
        for row in texts
    ]  # fmt: skip
    out.table(x.title, (EDGE, 1.65), wide, [head, *body])
    left = x.total - len(rows)
    cut = len(x.columns) - len(columns)
    more = [x.many(left) if left > 0 else "", f"{cut} {'column' if cut == 1 else 'columns'}" if cut else ""]
    rest = " and ".join(y for y in more if y)
    under = [y for y in (x.about, f"{rest} more, {_elsewhere(of)}." if rest else "") if y]
    if under:
        end = 1.65 + sum(y.high for y in (head, *body)) + 0.12
        out.words("Under it", (EDGE, end, ACROSS, 0.5), [_line([Run(" ".join(under), 14)])])


def _places(columns: Sequence[Out]) -> list[int]:
    """The first ones, as many as can be read. A quantity never stands without its unit."""
    out = [*range(min(len(columns), COLUMNS_MOST))]
    unit = next((i for i, c in enumerate(columns) if c.id == UNIT), None)
    if unit is not None and unit not in out and any(columns[i].quantity for i in out):
        out.remove(next((i for i in reversed(out) if not columns[i].quantity), out[-1]))
        out.append(unit)
    return out


def _cards(out: Slide, x: Section) -> bool:
    """The first number large with its unit, the names of the thing, and what else its row says in small letters. False:
    it has no number."""
    at = {c.id: i for i, c in enumerate(x.columns)}
    big = next((i for i, c in enumerate(x.columns) if c.kind == "number"), None)
    if big is None:
        return False
    names = [i for i, c in enumerate(x.columns) if c.kind == "text" and c.id != UNIT][:2]
    rest = [i for i in range(len(x.columns)) if i not in (big, at.get(UNIT), *names)]
    for n, row in enumerate(x.rows[: min(x.most or CARDS, CARDS)]):
        left, top = EDGE + n % 3 * 4.115, 1.75 + n // 3 * 2.55
        out.card(f"Card {n + 1}", (left, top, 3.9, 2.3))
        unit = f" {row[at[UNIT]]}" if UNIT in at and x.columns[big].quantity else ""
        said = [_said(row[i], x.columns[i].kind) for i in names]
        more = ", ".join(_in_words(x.columns[i], row[i]) for i in rest if row[i] not in (None, ""))
        inner = left + 0.25
        out.words(f"Card {n + 1}, figure", (inner, top + 0.15, 3.4, 0.75),
                  [_line([Run(_said(row[big], "number"), 34, True), Run(unit, 16)])], "ctr")  # fmt: skip
        out.words(f"Card {n + 1}, name", (inner, top + 0.95, 3.4, 0.68),
                  [_line([Run(t, 14, not i)]) for i, t in enumerate(said) if t])  # fmt: skip
        out.words(f"Card {n + 1}, more", (inner, top + 1.7, 3.4, 0.45), [_line([Run(more[:1].upper() + more[1:], 12)])])
    left = x.total - min(len(x.rows), x.most or CARDS, CARDS)
    if left > 0:
        out.words("Under it", (EDGE, 6.88, 9, 0.3), [_line([Run(f"{x.many(left)} more.", 12)])])
    return True


def _in_words(c: Out, value: Any) -> str:
    if c.unit and value is not UNKNOWN:
        return f"{_said(value, c.kind)} {of_one(c.unit) if value == 1 else c.unit}"
    return f"{c.head.lower()} {_said(value, c.kind)}"


def _decisions(decide: Sequence[Decision]) -> Slide:
    out, wide = Slide(DARK), [0.7, 7.23, 2.4, 1.8]
    out.title("Decide in this meeting")
    head = Row([_cell([_line([Run(x, 13, True, SOFT)])], under=RULE) for x in ("", "What to do", "Who", "By")], 0.4)
    rows = [
        Row([_cell([_line([Run(str(i), 26, True, "#FFFFFF")])], under=RULE),
             _cell([_line([Run(x.do, 18, True, "#FFFFFF")]), _line([Run(_why(x), 14, colour=SOFT)])], under=RULE),
             *(_cell([_line([Run("", 16, colour="#FFFFFF")])], under=RULE) for _ in range(2))], 1.15)
        for i, x in enumerate(decide[:DECIDED], 1)
    ]  # fmt: skip
    out.table("Decisions", (EDGE, 1.4), wide, [head, *rows])
    return out


def _why(x: Decision) -> str:
    waits = isinstance(x.orders, (int, Decimal)) and x.orders
    said = f" {number(x.orders)} {'order waits' if x.orders == 1 else 'orders wait'} for it." if waits else ""
    since = f" First needed {shown(x.first, 'date')}." if isinstance(x.first, date) else ""
    return f"{x.why}{said}{since}"


# ------------------------------------------------------------------ a chart


def _bars_of(of: Mapping[str, Any]) -> int:
    """How many of its names are drawn: of lying bars no more than anybody reads from the back of a room."""
    labels = [label_of(x, of["labelKind"]) for x in of["labels"]]
    lying = lies(of, labels, [x["values"] for x in of["series"]])
    return min(len(labels), BARS_MOST) if lying else len(labels)


def _format(values: Iterable[Sequence[Any]]) -> str:
    """With as many decimals as they need, two at most: 0.4 is not nothing."""
    known = [Decimal(str(v)) for x in values for v in x if v is not None and v is not UNKNOWN]
    need = next((n for n in (0, 1) if all(v == round(v, n) for v in known)), 2)
    return "#,##0" + ("." + "0" * need if need else "")


def _chart(of: dict[str, Any]) -> tuple[str, bytes]:
    series, kind = of["series"], of["kind"]
    labels = [label_of(x, of["labelKind"]) for x in of["labels"]]
    values = [x["values"] for x in series]
    lying = lies(of, labels, values)
    drawn = _bars_of(of)
    labels, values = labels[:drawn], [x[:drawn] for x in values]
    code = _format(values)
    names = [x["name"] for x in series]
    tones, stacked = colours([x["look"] for x in series]), kind in ("stacked", "lying_stacked")
    if kind == "ring":
        inside = _ring(names[0], labels, values[0], of.get("looks"), code)
    else:
        # A part of a bar that is too thin for its figure has none; the figures inside have it.
        high = max((sum(v or 0 for v in some) for some in zip(*values, strict=True)), default=0)
        hides = max(0.0, high * 0.04) if stacked else None
        looks = of.get("looks") if len(names) == 1 else None
        each = "".join(_series(i, x, labels, v, tone, kind, hides, looks, code)
                       for i, (x, v, tone) in enumerate(zip(names, values, tones, strict=True)))  # fmt: skip
        inside = _plot(kind, each, lying=lying, stacked=stacked, figures=len(names) > 1, code=code)
    legend = ""
    if len(series) > 1 or kind == "ring":
        place = "r" if kind == "ring" else "b"
        legend = f'<c:legend><c:legendPos val="{place}"/><c:overlay val="0"/>{_font(13)}</c:legend>'
    unit = _title(of["unit"]) if of_one(of["unit"]) == of["unit"] != "" else '<c:autoTitleDeleted val="1"/>'
    xml = (
        f'{HEAD}<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" '
        'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<c:roundedCorners val="0"/><c:chart>{unit}<c:plotArea><c:layout/>{inside}</c:plotArea>{legend}'
        '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>'
        f"<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>{_font(13)}"
        '<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>'
    )
    return xml, _book(names, labels, values)


def _font(size: float, colour: str = INK, *, bold: bool = False) -> str:
    return (f'<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="{round(size * 100)}" b="{int(bold)}">'
            f'{_fill(colour)}<a:latin typeface="{FONT}"/></a:defRPr></a:pPr>'
            '<a:endParaRPr lang="en-GB"/></a:p></c:txPr>')  # fmt: skip


def _title(unit: str) -> str:
    """Only the unit: what the chart shows stands over the slide."""
    return (f'<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="0"/></a:pPr>'
            f'<a:r><a:rPr lang="en-GB" sz="1200" b="0"/><a:t>In {escape(_clean(unit))}</a:t></a:r></a:p></c:rich>'
            '</c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>')  # fmt: skip


def _texts(where: str, values: Sequence[str], tag: str) -> str:
    points = "".join(f'<c:pt idx="{i}"><c:v>{escape(_clean(v))}</c:v></c:pt>' for i, v in enumerate(values))
    return (f'<c:{tag}><c:strRef><c:f>{where}</c:f><c:strCache><c:ptCount val="{len(values)}"/>{points}</c:strCache>'
            f"</c:strRef></c:{tag}>")  # fmt: skip


def _letter(i: int) -> str:
    return chr(ord("A") + i)


def _numbers(i: int, values: Sequence[float | None], code: str) -> str:
    points = "".join(f'<c:pt idx="{n}"><c:v>{v}</c:v></c:pt>' for n, v in enumerate(values) if v is not None)
    column = _letter(i + 1)
    return (f"<c:val><c:numRef><c:f>Figures!${column}$2:${column}${len(values) + 1}</c:f><c:numCache>"
            f'<c:formatCode>{code}</c:formatCode><c:ptCount val="{len(values)}"/>{points}</c:numCache></c:numRef>'
            "</c:val>")  # fmt: skip


def _shows(place: str, code: str, font: str) -> str:
    where = f'<c:dLblPos val="{place}"/>' if place else ""
    return (f'<c:dLbls><c:numFmt formatCode={quoteattr(code)} sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/>'
            f"</a:ln></c:spPr>{font}{where}"
            '<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/>'
            '<c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>'
            "</c:dLbls>")  # fmt: skip


def _series(i: int, name: str, labels: Sequence[str], values: Sequence[Any], tone: str, kind: str,
            hides: float | None, looks: Sequence[str] | None, code: str) -> str:  # fmt: skip
    head = f'<c:ser><c:idx val="{i}"/><c:order val="{i}"/>{_texts(f"Figures!${_letter(i + 1)}$1", [name], "tx")}'
    end = _texts(f"Figures!$A$2:$A${len(labels) + 1}", labels, "cat") + _numbers(i, values, code)
    if kind == "line":
        look = f'<c:spPr><a:ln w="34925" cap="rnd">{_fill(tone)}<a:round/></a:ln></c:spPr>'
        dot = f'<c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr>{_fill(tone)}</c:spPr></c:marker>'
        return f'{head}{look}{dot}{end}<c:smooth val="0"/></c:ser>'
    look = f"<c:spPr>{_fill(tone)}</c:spPr>"
    if kind == "area":
        return f"{head}{look}{end}</c:ser>"
    points = "".join(
        f'<c:dPt><c:idx val="{n}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/>'
        f"<c:spPr>{_fill(LOOKS.get(x, BRAND))}</c:spPr></c:dPt>"
        for n, x in enumerate((looks or [])[: len(labels)])
    )
    if hides is None:
        said = _shows("outEnd", code, _font(12, bold=True))
    else:
        said = _shows("ctr", f"[>{hides:.4f}]{code};;", _font(12, "#FFFFFF"))
    return f'{head}{look}<c:invertIfNegative val="0"/>{points}{said}{end}</c:ser>'


def _plot(kind: str, series: str, *, lying: bool, stacked: bool, figures: bool, code: str) -> str:
    axes = '<c:axId val="1001"/><c:axId val="1002"/>'
    if kind == "line":
        drawn = ('<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>'
                 f'{series}<c:marker val="1"/>{axes}</c:lineChart>')  # fmt: skip
    elif kind == "area":
        drawn = f'<c:areaChart><c:grouping val="stacked"/><c:varyColors val="0"/>{series}{axes}</c:areaChart>'
    else:
        over = '<c:overlap val="100"/>' if stacked else '<c:overlap val="-5"/>' if figures else ""
        drawn = (f'<c:barChart><c:barDir val="{"bar" if lying else "col"}"/><c:grouping val="'
                 f'{"stacked" if stacked else "clustered"}"/><c:varyColors val="0"/>{series}<c:gapWidth val="45"/>'
                 f"{over}{axes}</c:barChart>")  # fmt: skip
    # Bars carry their figures, so only a line and an area need the axis with them.
    bare = kind not in ("line", "area")
    none = "<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>"
    line = f'<a:ln w="6350">{_fill(LINE)}</a:ln>'
    grid = "" if bare else f"<c:majorGridlines><c:spPr>{line}</c:spPr></c:majorGridlines>"
    return drawn + (
        f'<c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="{"maxMin" if lying else "minMax"}"/></c:scaling>'
        f'<c:delete val="0"/><c:axPos val="{"l" if lying else "b"}"/><c:numFmt formatCode="General" sourceLinked="0"/>'
        '<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>'
        f'<c:spPr><a:ln w="9525">{_fill("#A9B7AF")}</a:ln></c:spPr>{_font(13)}<c:crossAx val="1002"/>'
        '<c:crosses val="autoZero"/>'
        '<c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="1"/></c:catAx>'
        '<c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/></c:scaling>'
        f'<c:delete val="{int(bare)}"/><c:axPos val="{"t" if lying else "l"}"/>{grid}'
        f'<c:numFmt formatCode="{code}" sourceLinked="0"/>'
        f'<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>{none}{_font(12)}'
        '<c:crossAx val="1001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>'
    )


def _ring(name: str, labels: Sequence[str], values: Sequence[Any], looks: Sequence[str] | None, code: str) -> str:
    tones = colours(looks or [""] * len(labels))
    points = "".join(f'<c:dPt><c:idx val="{i}"/><c:bubble3D val="0"/><c:spPr>{_fill(x)}</c:spPr></c:dPt>'
                     for i, x in enumerate(tones))  # fmt: skip
    return (
        '<c:doughnutChart><c:varyColors val="1"/><c:ser><c:idx val="0"/><c:order val="0"/>'
        f"{_texts('Figures!$B$1', [name], 'tx')}{points}{_shows('', code, _font(14, '#FFFFFF', bold=True))}"
        f"{_texts(f'Figures!$A$2:$A${len(labels) + 1}', labels, 'cat')}{_numbers(0, values, code)}</c:ser>"
        '<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>'
    )


def _book(names: Sequence[str], labels: Sequence[str], values: Sequence[Sequence[Any]]) -> bytes:
    """What PowerPoint opens on “Edit data”."""
    out = io.BytesIO()
    with xlsxwriter.Workbook(out, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False}) as book:
        sheet = book.add_worksheet("Figures")
        sheet.write_row(0, 1, names)
        sheet.write_column(1, 0, labels)
        for i, x in enumerate(values):
            for n, v in enumerate(x):
                if v is not None and v is not UNKNOWN:
                    sheet.write_number(n + 1, i + 1, float(v))
    return out.getvalue()
