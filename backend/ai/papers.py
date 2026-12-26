"""The files that the assistant makes: what is asked of the tables once more, of the plan that is in use then, and
handed to whoever draws it (`paper_excel.py`, `paper_pdf.py`, `paper_slides.py`).

A report is its set-up and nothing else (`recipe`): which questions, drawn how, under which words. No figure is kept in
it: where a sentence of the first page has one, it says which (`[[k1]]`, the first of `figures`). So the same set-up can
be changed by a sentence, kept under its name, and made every morning by Nexus alone.

    title, dated, files, paper    the name as the person said it, and whether the day of the files follows it
    headline, below, words        the sentences of the first page
    figures                       [{query, column, label, show}]: a number of rows, or the first cell of a column
    decide                        the query whose rows say what to do first, or nothing
    parts                         [{title, about, query, front, table, columns, under, rows, chart}]
                                  and for slides only, not in every one: {says, points: [{head, words}], cards}
"""

from __future__ import annotations

import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from django.utils import timezone

from planning.excel import UNKNOWN
from planning.models import Material, Site, User

from .looks import of_figure
from .models import Paper
from .query import UNIT, Found, Out, Query, Refused, Without, bare, in_words
from .tables import TABLES
from .tools import Desk, chart_of, in_time, not_drawn, unit_of
from .unnamed import Unnamed

EXCEL, PDF, SLIDES = "excel", "pdf", "powerpoint"
FILES = (EXCEL, PDF, SLIDES)
AS_FITS, SHEETS = "as_fits", ("as_fits", "portrait", "landscape")
ROWS_MOST = 1000  # of one part on paper, when somebody asks for all of them
DAY_MOST = 100  # files of one person within a day
MANY = f"{DAY_MOST} files were made for this person within a day, and more are made tomorrow."
ALL = "all"  # the column that adds up the others
DECIDED_MOST = 30  # rows of what to do first that are worked out; a page shows as many as it has room for
KEY = re.compile(r"\[\[\s*k(\d+)\s*\]\]")
_NOT_IN_A_FILE = re.compile(r'[\\/:*?"<>|\x00-\x1f]')


def left_out(rows: int) -> str:
    """Behind a total that is not complete, wherever it stands in words."""
    return f" (without {rows:,} {'row that is' if rows == 1 else 'rows that are'} not known)" if rows else ""


def of_one(unit: str) -> str:
    """“1 order”. A unit of a material stays as the files have it."""
    return {"orders": "order", "days": "day", "deliveries": "delivery", "materials": "material"}.get(unit, unit)


@dataclass(slots=True)
class Figure:
    value: Any
    kind: str
    unit: str
    label: str
    look: str
    without: int = 0  # rows that are not in it, since nobody knows their figure
    show: bool = True

    @property
    def said(self) -> str:
        if self.value is None:
            return "none"
        unit = of_one(self.unit) if self.value == 1 else self.unit
        return f"{shown(self.value, self.kind)} {unit}".strip() + left_out(self.without)


@dataclass(frozen=True, slots=True)
class Point:
    head: str
    words: str


@dataclass(slots=True)
class Section:
    title: str
    about: str
    shown: str  # which rows, in words
    period: str
    noun: tuple[str, str]
    columns: list[Out]
    rows: list[list[Any]]  # `UNKNOWN` where nobody knows it; those of one group follow each other
    total: int  # rows there are, though fewer may stand here
    chart: dict[str, Any] | None
    front: bool  # drawn on the first page
    table: bool  # its rows stand in the PDF, too
    under: int | None  # the column whose words stand over the rows
    most: int  # rows in the PDF; 0: a short list
    by: str = ""  # the column that they are sorted by
    says: str = ""  # over its slide, in place of the title
    points: list[Point] = field(default_factory=list)  # beside its chart, on a slide
    cards: bool = False  # on a slide its rows stand as cards
    called: dict[str, str] = field(default_factory=dict)  # the description of a code that stands over its rows
    sums: dict[int, Decimal] = field(default_factory=dict)  # by the place of a column, where a total says something

    @property
    def groups(self) -> list[tuple[Any, list[list[Any]]]]:
        if self.under is None:
            return [(None, self.rows)]
        out: list[tuple[Any, list[list[Any]]]] = []
        for row in self.rows:
            if not out or out[-1][0] != row[self.under]:
                out.append((row[self.under], []))
            out[-1][1].append(row)
        return out

    def many(self, n: int) -> str:
        return f"{n:,} {self.noun[n != 1]}"


@dataclass(slots=True)
class Decision:
    do: str
    why: str
    first: Any  # the first day it is needed on
    orders: Any


@dataclass(slots=True)
class Content:
    title: str
    cutoff: date
    revision: int
    at: datetime
    by: str
    sheet: str
    files: list[str]
    period: str
    headline: str
    below: str
    words: str
    figures: list[Figure]
    decide: list[Decision]
    sections: list[Section]

    @property
    def made(self) -> str:
        return f"Nexus, plan {self.revision}. Made {self.at:%d %b %Y, %H:%M}, for {self.by}."


def content(desk: Desk, recipe: Mapping[str, Any]) -> Content:
    site = desk.site
    figures = [figure_of(desk, x) for x in recipe["figures"]]
    sections = [_section(desk, x) for x in recipe["parts"]]
    of = Unnamed().of  # the words of a set-up are older than the list of excluded materials can be (R042)

    def said(text: str) -> str:
        return KEY.sub(lambda m: figures[int(m[1]) - 1].said, of(text))

    def if_known(text: str) -> str:
        """Nothing on a day on which one of its figures is none, or zero: what a slide says has to be true then, too."""
        return said(text) if all(_some(figures[int(m[1]) - 1].value) for m in KEY.finditer(text)) else ""

    for x, part in zip(sections, recipe["parts"], strict=True):
        x.says, x.cards = if_known(part.get("says", "")), part.get("cards", False)
        points = [(p, Point(if_known(p["head"]), if_known(p["words"]))) for p in part.get("points", ())]
        x.points = [p for told, p in points if p.head and (p.words or not told["words"])]
    return Content(
        title=of(recipe["title"]),
        cutoff=site.active.cutoff,
        revision=site.revision,
        at=timezone.localtime(),
        by=desk.user.shown,
        sheet=recipe["paper"],
        files=recipe["files"],
        period=next(iter(dict.fromkeys(x.period for x in sections)), ""),
        headline=said(recipe["headline"]),
        below=said(recipe["below"]),
        words=said(recipe["words"]),
        figures=[replace(x, label=of(x.label)) for x in figures if x.show],
        decide=decisions(desk, Query.of(recipe["decide"])) if recipe["decide"] else [],
        sections=[_unnamed(x, of) for x in sections],
    )


def _unnamed(x: Section, of: Callable[[Any], Any]) -> Section:
    """Its rows are without them already, and so is what is drawn from them."""
    chart = x.chart and x.chart | {"title": of(x.chart["title"])}
    columns = [replace(c, head=of(c.head)) for c in x.columns]
    return replace(x, title=of(x.title), about=of(x.about), shown=of(x.shown), columns=columns, chart=chart)


def _some(value: Any) -> bool:
    return bool(value) and value is not UNKNOWN


# ------------------------------------------------------------------ the first page


def figure_of(desk: Desk, of: Mapping[str, Any]) -> Figure:
    """The number of rows that fit, or the first cell of a column: a total has one row, and “the oldest” is the first
    of those that are sorted by it."""
    query, column = Query.of(of["query"]), of["column"]
    found = desk.ask(query)
    words = [v for _, op, values in query.where if op == "is" for v in values]
    more = {"label": of["label"], "show": of["show"]}
    if not column:
        return Figure(Decimal(found.total), "number", "", look=of_figure(query.table, words, ""), **more)
    at = found.at(column)
    if at is None:
        raise Refused(f"The set has no column “{column}”. It has: {', '.join(c.id for c in found.columns)}.")
    c = found.columns[at]
    look = of_figure(query.table, words, c.field.id if c.quantity else "" if c.how == "count" else c.id)
    if not found.rows:
        return Figure(None, c.kind, "", look="", **more)
    value, without = found.rows[0][at], 0
    if isinstance(value, Without):
        value, without = value.value, value.rows
    if value == "":
        value = None
    return Figure(value, c.kind, unit_of(found, found.rows[0], column), look=look, without=without, **more)


ACTIONS = "meeting"  # the table of what is to be done


def decisions(desk: Desk, query: Query) -> list[Decision]:
    """What to do, in the order of the set; one material and one action once, with how many deliveries it is about."""
    if query.table != ACTIONS or query.by or query.measures:
        raise Refused(f"What to decide first comes from rows of the table {ACTIONS}, not grouped.")
    found = desk.ask(replace(query, show=tuple(TABLES[ACTIONS].by_id)))
    ids = [c.id for c in found.columns]
    rows: dict[tuple[Any, Any], list[dict[str, Any]]] = {}
    for row in found.rows:
        x = dict(zip(ids, row, strict=True))
        rows.setdefault((x["action"], x["code"]), []).append(x)
    return [_decision(x[0], len(x) - 1) for x in [*rows.values()][:DECIDED_MOST]]


NAME_MOST = 44  # letters of a description inside a sentence; a longer one stands under it


def _decision(x: Mapping[str, Any], others: int) -> Decision:
    name = " ".join(str(x["name"] or "").split())
    short = 0 < len(name) <= NAME_MOST
    thing = f"{name[0].lower()}{name[1:]}" if short and name[1:2].islower() else name if short else x["code"]
    much = f"{shown(x['qty'], 'number')} {x['uom']} of " if isinstance(x["qty"], (int, float, Decimal)) else ""
    who = x["supplier"] if x["supplier"] and x["po"] else ""
    line = x["po"] or x["transfer"] or "The delivery"
    due = shown(x["due"], "date")
    do, why = {
        "Purchase required": (f"Buy {much}{thing}", "Not enough is ordered."),
        "Late delivery": (f"Get a new date{f' from {who}' if who else ''} for {much}{thing}",
                          f"{line} was due {due}." if due else f"{line} is late."),
        "Expedite delivery": (f"Bring forward {much}{thing}{f' from {who}' if who else ''}",
                              f"{line} is scheduled for {due}, after it is needed." if due else ""),
        "QC hold review": (f"Decide on {much}{thing} on quality hold", "A release would cover orders."),
        "Verify Supply": (f"Check the supply of {thing}", "Two files say different totals."),
    }.get(x["action"], (f"{x['action']}: {much}{thing}", ""))  # fmt: skip
    more = f" {others} more {'delivery' if others == 1 else 'deliveries'} of it." if others else ""
    why = f"{x['code'] if short else name}. {why}{more}"
    return Decision(do, why, x["first"], x["orders"])


# ------------------------------------------------------------------ a part


def _section(desk: Desk, part: Mapping[str, Any]) -> Section:
    query, chart = Query.of(part["query"]), part["chart"]
    found, source = desk.ask(query), desk.source(query)
    first, last = source.firsts[0], source.firsts[-1]
    drawn = _chart(desk, query, part)
    if chart and chart["split"]:
        columns, rows = _across(found, chart, drawn)
        under = None
    else:
        columns, rows, under = _chosen(*_known_apart(found), part)
    return Section(
        title=part["title"],
        about=" ".join(x for x in (part["about"], not_drawn(drawn.get("without", 0)) if drawn else "") if x),
        shown=in_words(query) or f"every {found.table.noun[0]}",
        period=f"{first:%b %Y}" if first == last else f"{first:%b %Y} to {last:%b %Y}",
        noun=("row", "rows") if query.by or query.measures else found.table.noun,
        columns=columns,
        rows=rows,
        total=found.total if not (chart and chart["split"]) else len(rows),
        chart=drawn,
        front=part["front"],
        table=part["table"] or not drawn,
        under=under,
        most=part["rows"],
        called=_called(desk, columns[under], rows, under) if under is not None else {},
        sums=_sums(columns, rows),
        by=query.sort,
    )


def _called(desk: Desk, over: Out, rows: Sequence[Sequence[Any]], under: int) -> dict[str, str]:
    if not over.field or over.field.hides != "M":
        return {}
    codes = {row[under] for row in rows if isinstance(row[under], str)}
    return dict(Material.shown.filter(batch=desk.batch, code__in=codes).values_list("code", "name"))


def _chart(desk: Desk, query: Query, part: Mapping[str, Any]) -> dict[str, Any] | None:
    """In a report of every morning the rows of today may be none, or too many to be drawn: the table is there."""
    if not part["chart"]:
        return None
    try:
        return chart_of(desk, query, part["chart"] | {"title": part["title"]})
    except Refused:
        return None


def _across(
    found: Found, chart: Mapping[str, Any], drawn: Mapping[str, Any] | None
) -> tuple[list[Out], list[list[Any]]]:
    """The rows of a chart that is split, as they are drawn: a column for each word. As one long list nobody would read
    them."""
    if drawn is None:
        return _known_apart(found)
    found = in_time(found, drawn["by"])  # as the chart has it
    label = next(c for c in found.columns if c.id == drawn["by"])
    value = next(c for c in found.columns if c.id == chart["values"][0])
    columns = [label, *(replace(value, id=x["id"], head=x["name"]) for x in drawn["series"])]
    labels = [*dict.fromkeys(row[found.columns.index(label)] for row in found.rows)]
    rows = [[k, *(_number(x["values"][i]) for x in drawn["series"])] for i, k in enumerate(labels)]
    if value.how in ("count", "sum") and len(drawn["series"]) > 1:
        columns.append(replace(value, id=ALL, head="All"))
        rows = [[*row, UNKNOWN if UNKNOWN in row[1:] else sum(row[1:], Decimal(0))] for row in rows]
    return columns, rows


def _number(value: Any) -> Any:
    return UNKNOWN if value is None else Decimal(str(value))


def _known_apart(found: Found) -> tuple[list[Out], list[list[Any]]]:
    """A total that some rows are not in says so in a column beside it."""
    columns: list[Out] = []
    takes: list[tuple[int, bool]] = []
    for i, c in enumerate(found.columns):
        columns.append(c)
        takes.append((i, False))
        if any(isinstance(row[i], Without) for row in found.rows):
            columns.append(Out(f"{c.id}{WITHOUT}", f"Rows not known, not in {c.head}", "number"))
            takes.append((i, True))

    def cell(value: Any, without: bool) -> Any:
        if without:
            return Decimal(value.rows) if isinstance(value, Without) else None
        return bare(value)

    return columns, [[cell(row[i], without) for i, without in takes] for row in found.rows]


WITHOUT = "_without"


def _chosen(
    columns: list[Out], rows: list[list[Any]], part: Mapping[str, Any]
) -> tuple[list[Out], list[list[Any]], int | None]:
    """The columns that were asked for, in their order and under the names that the person gave them. What a quantity
    cannot be read without comes along: its unit, and how many rows its total leaves out."""
    at = {c.id: i for i, c in enumerate(columns)}
    under, asked = part["under"], [(name, head) for name, head in part["columns"]] or [(c.id, "") for c in columns]
    if missing := [name for name, _ in [*asked, *([(under, "")] if under else [])] if name not in at]:
        raise Refused(f"The set has no column {', '.join(missing)}. It has: {', '.join(at)}.")
    names = dict(asked)
    order = [name for name in dict.fromkeys(name for name, _ in asked) if name != under]
    order = [x for name in order for x in (name, f"{name}{WITHOUT}") if x in at]
    order += [x for x in (part["chart"] or {}).get("values", ()) if x in at and x not in order]
    quantities = any(columns[at[x]].quantity for x in order)
    if quantities and UNIT in at and UNIT not in (*order, under):
        order.append(UNIT)
    if under:
        order.insert(0, under)
        firsts = {key: i for i, key in enumerate(dict.fromkeys(row[at[under]] for row in rows))}
        rows = sorted(rows, key=lambda row: firsts[row[at[under]]])
    chosen = [replace(columns[at[x]], head=names.get(x) or columns[at[x]].head) for x in order]
    return chosen, [[row[at[x]] for x in order] for row in rows], 0 if under else None


def _sums(columns: Sequence[Out], rows: Sequence[Sequence[Any]]) -> dict[int, Decimal]:
    """Only where a total says something: of numbers of rows, or of quantities in one unit that are all known, and that
    do not stand in several rows."""
    if len(rows) < 2:
        return {}
    unit_at = next((i for i, c in enumerate(columns) if c.id == UNIT), None)
    one_unit = unit_at is not None and len({row[unit_at] for row in rows}) == 1
    out = {}
    for i, c in enumerate(columns):
        counts = c.how == "count"
        quantity = c.quantity and c.how in ("", "sum") and not c.field.still and one_unit
        values = [row[i] for row in rows]
        if (counts or quantity) and not any(v is UNKNOWN or v is None or isinstance(v, str) for v in values):
            out[i] = sum((Decimal(str(v)) for v in values), Decimal(0))
    return out


# ------------------------------------------------------------------ making one


def of_now(recipe: Mapping[str, Any], cutoff: date) -> dict[str, Any]:
    """The set-up of a report or an alert that was kept, on a later day: a first month that has passed since is no month
    of the plan any more, and the period begins with that of the files, as long as before."""
    now = f"{cutoff:%Y-%m}"

    def moved(value: Any) -> Any:
        if isinstance(value, list):
            return [moved(x) for x in value]
        if not isinstance(value, Mapping):
            return value
        passed = "table" in value and "months" in value and "" < (value.get("start") or "") < now
        return {k: "" if passed and k == "start" else moved(v) for k, v in value.items()}

    return moved(recipe)


def make(site: Site, user: User, recipe: Mapping[str, Any], desk: Desk | None = None) -> Paper:
    """Worked out and kept, for this person alone."""
    from . import paper_excel, paper_pdf, paper_slides
    from .ledger import Ledger

    of = content(desk or Desk(user, site, Ledger()), recipe)
    return Paper.objects.create(
        user=user,
        title=of.title,
        recipe=recipe,
        revision=site.revision,
        cutoff=site.active.cutoff,
        rows=sum(len(x.rows) for x in of.sections),
        excel=paper_excel.draw(of) if EXCEL in recipe["files"] else None,
        pdf=paper_pdf.draw(of) if PDF in recipe["files"] else None,
        powerpoint=paper_slides.draw(of) if SLIDES in recipe["files"] else None,
    )


def many_today(user: User) -> bool:
    """Each takes some seconds and some space, and a press is quickly done."""
    return Paper.objects.filter(user=user, at__gt=timezone.now() - timedelta(days=1)).count() >= DAY_MOST


def file_name(paper: Paper) -> str:
    """The name that the person gave it, as it is: only what no computer takes in the name of a file is left out."""
    day = f" {paper.cutoff:%d %b %Y}" if paper.recipe.get("dated") else ""
    return (" ".join(_NOT_IN_A_FILE.sub(" ", paper.title).split()).strip(". ") or "Report") + day


# ------------------------------------------------------------------ as a person reads it


def number(value: Any) -> str:
    """As the pages have it: a comma for a thousand, and two places at most."""
    value = Decimal(str(value))
    if value and abs(value) < Decimal("0.005"):  # a shortage is never hidden by the rounding
        return "> −0.01" if value < 0 else "< 0.01"
    if value == value.to_integral_value():
        return f"{value:,.0f}".replace("-", "−")
    value = value.quantize(Decimal("0.01"), ROUND_HALF_UP)  # as the pages: a half goes away from zero
    return f"{value:,.2f}".rstrip("0").rstrip(".").replace("-", "−")


def shown(value: Any, kind: str) -> str:
    if value is UNKNOWN:
        return "not known"
    if value is None or value == "":
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, date):
        return f"{value:%b %Y}" if kind == "month" else f"{value.day} {value:%b %Y}"
    return number(value)


# ------------------------------------------------------------------ a chart, for whoever draws it


def label_of(label: Any, kind: str) -> str:
    said = str(label or "")
    is_day = kind in ("month", "date") and len(said) == 10 and said[4] == "-"
    return shown(date.fromisoformat(said), kind) if is_day else said


def lies(of: Mapping[str, Any], labels: Sequence[str], values: Sequence[Sequence[float | None]]) -> bool:
    """Of one series only, or of parts of a whole: bars side by side need the width of the page. Names that need room
    stand one under the other, whoever asked for bars."""
    kind = of["kind"]
    if any(v and v < 0 for x in values for v in x):
        return False
    if kind in ("lying", "lying_stacked"):
        return True
    fits = len(values) == 1 or kind == "stacked"
    return kind in ("bars", "stacked") and fits and of["labelKind"] != "month" and (
        len(labels) > 8 or max(map(len, labels)) > 14)  # fmt: skip
