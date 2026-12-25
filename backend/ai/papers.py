"""The files that the assistant makes: what is asked of the tables once more, of the plan that is in use then, and
handed to whoever draws it (`paper_excel.py`, `paper_pdf.py`). Nothing of the provider stands in one but its title and
a few words, and every figure in those is one that Nexus gave.

`recipe`: {title, files, parts: [{title, query, chart}]}, as it is kept for a report that comes every morning.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from django.utils import timezone

from planning.excel import UNKNOWN
from planning.models import Site, User

from .models import Paper
from .query import Found, Out, Query, Refused, Without, in_words
from .tools import Desk, chart_of

ARABIC = re.compile(r"[\u0600-\u06ff]")
EXCEL, PDF = "excel", "pdf"
FILES = (EXCEL, PDF)
PARTS_MOST, TITLE_MOST, WORDS_MOST = 8, 90, 2500


@dataclass(slots=True)
class Section:
    title: str
    shown: str  # which rows, in words
    period: str
    page: str
    columns: list[Out]
    rows: list[list[Any]]  # `UNKNOWN` where nobody knows it
    total: int  # rows there are, though fewer may stand here
    chart: dict[str, Any] | None
    means: list[tuple[str, str]]
    sums: dict[int, Decimal] = field(default_factory=dict)  # by the place of a column, where a total says something

    @property
    def many(self) -> str:
        here = len(self.rows)
        return f"{here:,} row{'s' * (here != 1)}" if here == self.total else f"{here:,} of {self.total:,} rows"


@dataclass(slots=True)
class Content:
    title: str
    words: str
    cutoff: date
    revision: int
    at: datetime
    by: str
    sections: list[Section]


def content(desk: Desk, recipe: Mapping[str, Any], words: str = "") -> Content:
    site = desk.site
    parts = [_section(desk, x) for x in recipe["parts"]]
    return Content(
        recipe["title"], words, site.active.cutoff, site.revision, timezone.localtime(), desk.user.shown, parts
    )


def _section(desk: Desk, part: Mapping[str, Any]) -> Section:
    query = Query.of(part["query"])
    found, source = desk.ask(query), desk.source(query)
    columns, rows = _known_apart(found)
    first, last = source.firsts[0], source.firsts[-1]
    period = f"{first:%b %Y}" if first == last else f"{first:%b %Y} to {last:%b %Y}"
    return Section(
        title=part["title"],
        shown=in_words(query) or "Everything the plan has",
        period=period,
        page=found.table.page,
        columns=columns,
        rows=rows,
        total=found.total,
        chart=_chart(desk, query, part.get("chart")),
        means=[(c.head, c.field.means) for c in columns if c.field and c.field.means],
        sums=_sums(query, columns, rows),
    )


def _chart(desk: Desk, query: Query, asked: Mapping[str, Any] | None) -> dict[str, Any] | None:
    """In a report of every morning the rows of today may be none, or too many to be drawn: the table is there."""
    if not asked:
        return None
    try:
        return chart_of(desk, query, asked)
    except Refused:
        return None


def _known_apart(found: Found) -> tuple[list[Out], list[list[Any]]]:
    """A total that some rows are not in says so in a column beside it."""
    columns: list[Out] = []
    takes: list[tuple[int, bool]] = []
    for i, c in enumerate(found.columns):
        columns.append(c)
        takes.append((i, False))
        if any(isinstance(row[i], Without) for row in found.rows):
            columns.append(Out(f"{c.id}_without", f"Rows not known, not in {c.head}", "number"))
            takes.append((i, True))

    def cell(value: Any, without: bool) -> Any:
        if without:
            return Decimal(value.rows) if isinstance(value, Without) else None
        return value.value if isinstance(value, Without) else value

    return columns, [[cell(row[i], without) for i, without in takes] for row in found.rows]


def _sums(query: Query, columns: Sequence[Out], rows: Sequence[Sequence[Any]]) -> dict[int, Decimal]:
    """Only where a total says something: of numbers of rows, or of quantities in one unit that are all known, and that
    do not stand in several rows."""
    if len(rows) < 2:
        return {}
    unit_at = next((i for i, c in enumerate(columns) if c.id == "uom"), None)
    one_unit = unit_at is not None and len({row[unit_at] for row in rows}) == 1
    out = {}
    for i, c in enumerate(columns):
        counts = c.how == "count"
        quantity = c.field and c.field.adds and c.how in ("", "sum") and not c.field.still and one_unit
        values = [row[i] for row in rows]
        if (counts or quantity) and not any(v is UNKNOWN or v is None or isinstance(v, str) for v in values):
            out[i] = sum((Decimal(str(v)) for v in values), Decimal(0))
    return out


# ------------------------------------------------------------------ making one


def recipe_of(title: str, files: Sequence[str], parts: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    title = " ".join(title.split())
    if not title or len(title) > TITLE_MOST:
        raise Refused(f"A file has a title of {TITLE_MOST} letters at most.")
    if not files or not set(files) <= set(FILES):
        raise Refused(f"A file is one of: {', '.join(FILES)}.")
    if not 1 <= len(parts) <= PARTS_MOST:
        raise Refused(f"A file has 1 to {PARTS_MOST} parts.")
    return {"title": title, "files": [x for x in FILES if x in files], "parts": [dict(x) for x in parts]}


def make(site: Site, user: User, recipe: Mapping[str, Any], words: str = "", desk: Desk | None = None) -> Paper:
    """Worked out and kept, for this person alone."""
    from . import paper_excel, paper_pdf
    from .ledger import Ledger

    of = content(desk or Desk(user, site, Ledger()), recipe, words)
    return Paper.objects.create(
        user=user,
        title=recipe["title"],
        revision=site.revision,
        cutoff=site.active.cutoff,
        rows=sum(len(x.rows) for x in of.sections),
        excel=paper_excel.draw(of) if EXCEL in recipe["files"] else None,
        pdf=paper_pdf.draw(of) if PDF in recipe["files"] else None,
    )


# ------------------------------------------------------------------ as a person reads it


def number(value: Any) -> str:
    """As the pages have it: a comma for a thousand, and two places at most."""
    value = Decimal(str(value))
    if value and abs(value) < Decimal("0.005"):  # a shortage is never hidden by the rounding
        return "> −0.01" if value < 0 else "< 0.01"
    if value == value.to_integral_value():
        return f"{value:,.0f}".replace("-", "−")
    return f"{value:,.2f}".rstrip("0").rstrip(".").replace("-", "−")


def shown(value: Any, kind: str) -> str:
    if value is UNKNOWN:
        return "not known"
    if value is None or value == "":
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, date):
        return f"{value:%b %Y}" if kind == "month" else f"{value:%d %b %Y}"
    return number(value)
