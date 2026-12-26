"""The reports of page 19 (T089, T110 to T113; R048): which there are, their rows for the page, and their Excel files.

A report is a declaration (`frame.Report`) in a file of its own. A further one is one more entry of `REPORTS`, in the
order of page 19; its page, its kept views and its Excel file follow. One with more rows than a browser takes says so
(`Report.long`): its rows are given out in parts, and written into the file one by one."""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from datetime import date
from typing import TYPE_CHECKING, Any

from django.db import connection
from django.http import HttpRequest, HttpResponse

from ..excel import UNKNOWN, Column, words_of
from ..lists_excel import UNITS, UNKNOWN_IS, asked, written
from ..models import Site
from ..once import once
from ..periods import range_of
from ..store import number
from ..web import CHOSEN_MOST, LIST_MOST, Stop, call, several, whole, with_steps
from .buying import EXPEDITE, HOLD, MEETING, VERIFY
from .frame import Ask, Col, Group, Report, Row, Source
from .overdue import LATE
from .projection import PROJECTION
from .purchase import BUY
from .readiness import READINESS
from .requirements import REQUIREMENTS
from .shortages import SHORTAGES

if TYPE_CHECKING:
    from ai.report_look import Seen

# A ready-made view (`Report.of`) stands after the report it belongs to.
REPORTS = (SHORTAGES, READINESS, REQUIREMENTS, PROJECTION, MEETING, HOLD, VERIFY, LATE, EXPEDITE, BUY)
_BY_ID = {r.id: r for r in REPORTS}

FLAT = "-"  # in place of a group: under no headings
SEARCH_MOST = 200  # letters
PART = 200  # rows of a long one that are given out at once
LONG_FILE = 111  # the lock of the database for the file of a long one
SAME = "Every figure is the one of the page {}, on the same plan and the same months."


# ------------------------------------------------------------------ the answers


@call("GET")
@once("notes", "names")
def listed(request: HttpRequest) -> dict[str, Any]:
    """Every report with the number of its rows in these months, and with its ready-made views."""
    site = with_steps(request.GET.get("revision"))
    source = source_of(site, request.GET)

    def head(r: Report) -> dict[str, Any]:
        return {
            "id": r.id,
            "name": r.name,
            "one": r.one,
            "whom": r.whom,
            "page": r.page,
            "rows": r.count(source),
            "long": r.long is not None,
        }

    return {
        "revision": site.revision,
        "months": source.firsts,
        "reports": [
            head(r) | {"views": [head(v) for v in REPORTS if v.of == r.id]} for r in REPORTS if not r.of
        ],
    }  # fmt: skip


def source_of(site: Site, given: Mapping[str, Any]) -> Source:
    """`months` and `from` as on every page (T080); `end`: the month end that a report looks at, one of these months."""
    months, skip = range_of(given, site.active.cutoff)
    source = Source(site.active, months, skip)
    if end := given.get("end"):
        source.end = next((first for first in source.firsts if f"{first:%Y-%m}" == end), None)
        if source.end is None:
            raise Stop(400, "bad_request", "Choose the end of one of the months that are shown.")
    return source


def _ask(r: Report, given: Mapping[str, Any], mine: Seen) -> Ask:
    """What the page of a long report shows, by the names of its address: `q`, `by`, its filters, and `sort`, the ids of
    the columns that were pressed, the first first, with a `-` before one whose largest comes first. `mine`: as this
    person had Ask AI set it up, for what the address leaves open."""
    said = {name: given.get(name) or "" for name in ("q", "by", "sort", *(f.id for f in r.filters))}
    if not all(isinstance(x, str) for x in said.values()) or len(said["q"]) > SEARCH_MOST:
        raise Stop(400, "bad_request", f"What is searched for has {SEARCH_MOST} letters at most.")
    if any(len(x) > CHOSEN_MOST for x in said.values()):
        raise Stop(400, "bad_request", "Too much is chosen in one filter. Take some of it off.")
    sort = [(x.removeprefix("-"), x.startswith("-")) for x in said["sort"].split(",") if x]
    ids = [x for x, _ in sort]
    if len(set(ids)) != len(ids) or not {*ids} <= {c.id for c in r.columns if c.sorts}:
        raise Stop(400, "bad_request", "The rows cannot be put in this order.")
    sort = sort or [(x["id"], x["desc"]) for x in mine.sort]
    by = said["by"] or mine.group
    group = "" if by == FLAT else _group(r, by)
    chosen = {f.id: several(said[f.id]) for f in r.filters}
    return Ask(said["q"], {name: values for name, values in chosen.items() if values}, sort, group)


def _group(r: Report, name: str) -> str:
    if name and name not in [g.id for g in r.groups]:
        raise Stop(400, "bad_request", "There is no such group.")
    return name


def _cell(value: Any) -> str | float | None:
    """For the page: null is not known, an empty text is nothing."""
    if value is UNKNOWN:
        return None
    if value is None:
        return ""
    if isinstance(value, date):
        return value.isoformat()
    return value if isinstance(value, (str, int, float)) else number(value)


class _Texts:
    """Every text of the rows once, since the same names stand in many of them; a cell says which one it is."""

    def __init__(self, packed: bool) -> None:
        self.packed = packed
        self.at: dict[str, int] = {}

    def place(self, text: str) -> int | str:
        return self.at.setdefault(text, len(self.at)) if self.packed else text

    def cell(self, c: Col, x: Row) -> str | float | None:
        value = _cell(c.of(x))
        return value if c.kind == "number" or not value else self.place(value)


@call("GET")
def report(request: HttpRequest, name: str) -> dict[str, Any]:
    """All the rows of a report, in the order of their page. The page filters, sorts and groups them, as every list.
    Of a long one the `page` that is asked for, and what the page would count itself (`long`). To whoever had Ask AI
    change it, it comes as they have it (`look`)."""
    from ai import report_look  # it asks the reports here

    site = with_steps(request.GET.get("revision"))
    source = source_of(site, request.GET)
    mine = report_look.seen(name, source, request.user)
    r = mine.r
    long = r.long(source, _ask(r, request.GET, mine)) if r.long else None
    first = (whole(request.GET.get("page", 1), "page", 1, 10**6) - 1) * PART
    rows = long.part(first, PART) if long else mine.shown
    # A page of the release before does not ask for the texts apart, and would show their numbers.
    packed = request.GET.get("packed") == "1"
    columns, texts = mine.columns, _Texts(packed)
    pairs, asks = source.asks if any(f.asks for f in r.filters) else ([], {})
    return {
        "revision": site.revision,
        "months": source.firsts,
        "id": r.id,
        "of": r.of,
        "name": mine.name,
        "one": mine.line,
        "page": r.page,
        "figures": r.figures,
        "noun": dict(zip(("one", "other"), r.noun, strict=True)),
        "opens": r.opens,
        "ends": r.ends,
        "grouped": r.grouped,
        "columns": [
            {"id": c.id, "head": c.head, "kind": c.kind, "width": c.width, "means": c.means, "hidden": c.hidden,
             "sorts": c.sorts}
            | ({"under": {"says": c.under.says, "means": c.under.means}} if c.under else {})
            for c in columns
        ],
        "filters": [{"id": f.id, "label": f.label, "all": f.all, "asks": f.asks} for f in r.filters],
        "groups": [{"id": g.id, "label": g.label, "turn": [] if long else _turn(columns, g, rows)} for g in r.groups],
        "asks": pairs,
        "long": long and {
            "size": PART, "total": long.count, "choices": long.choices, "groups": long.groups, "said": long.said,
        },
        "rows": [
            {
                "key": r.key(x),
                "opens": texts.place(r.target(x)),
                "cells": [texts.cell(c, x) for c in columns],
            }
            | ({"asks": who} if (who := asks.get(x["n"], []) if asks else []) or not packed else {})
            | ({"under": under} if (under := _under(columns, x)) else {})
            | ({"detail": r.detail(x)} if r.detail else {})
            | ({"tones": tones} if mine.rules and (tones := mine.tones(x)) else {})
            for x in rows
        ],
    } | ({"look": report_look.for_page(mine)} if mine.look else {}) | (
        {"texts": list(texts.at)} if packed else {}
    )  # fmt: skip


def _under(columns: Iterable[Col], x: Row) -> dict[str, str | float | None]:
    """By the column, what stands in small letters under it."""
    return {c.id: _cell(value) for c in columns if c.under and (value := c.under.of(x)) is not None}


def named(name: str) -> Report:
    if name not in _BY_ID:
        raise Stop(404, "gone", "There is no such report.")
    return _BY_ID[name]


def _turn(columns: Sequence[Col], g: Group, rows: Iterable[Row]) -> list[str]:
    """The names of the groups in the order in which they follow each other."""
    of = _column(columns, g.id).of
    names = dict.fromkeys(of(x) for x in rows)
    return sorted(names, key=g.turn) if g.turn else list(names)


def _column(columns: Iterable[Col], name: Any) -> Col:
    found = next((c for c in columns if c.id == name), None)
    if found is None:
        raise Stop(400, "bad_request", "The columns could not be read.")
    return found


@call("POST", reads=True, most=LIST_MOST)
def excel(request: HttpRequest, name: str) -> HttpResponse:
    """What stands on the page: its rows in their order, its columns in theirs, and how they are grouped. The page names
    the rows by their keys; of a long report it says what it asks them by (`ask`)."""
    from ai import report_excel, report_look  # they ask the reports here

    data, site, _ = asked(request)
    source = source_of(site, data)
    mine = report_look.seen(name, source, request.user)
    r = mine.r
    columns = data.get("columns")
    if not isinstance(columns, list) or not columns or not all(isinstance(c, str) for c in columns):
        raise Stop(400, "bad_request", "The columns could not be read.")
    if len(set(columns)) != len(columns):
        raise Stop(400, "bad_request", "A column can be in the file once.")
    there = mine.columns
    shown = [_column(there, c) for c in columns]
    notes = r.later if source.skip and r.later else r.notes
    told = [
        ("Figures", f"{r.figures}." if r.figures else SAME.format(f"“{r.page}”")),
        ("One row", f"{r.one}."),
        *_end(r, source),
        *notes,
    ]
    told += [("Adding up", UNITS), UNKNOWN_IS]
    if r.long:
        given = data.get("ask")
        if not isinstance(given, dict):
            raise Stop(400, "bad_request", "The list of rows could not be read.")
        one_at_a_time()
        long = r.long(source, _ask(r, given, mine))
        told = [*_under_headings(r, there, long.ask.group, long.groups), *told]
        if long.said:
            told.append(("Not here", long.said))
        over = report_look.long_rows(mine, long)
        rows, count, beside, has = over or long.all(), long.count, long.beside(), lambda _: True
    else:
        rows = mine.chosen(data, request.user)
        over = mine.counted(rows)
        if group := _group(r, data.get("group") or ""):
            under: dict[str, list[Row]] = {}
            for x in rows:
                under.setdefault(_column(there, group).of(x), []).append(x)
            rows = [x for some in under.values() for x in some]
            told = [*_under_headings(r, there, group, {said: len(some) for said, some in under.items()}), *told]
        else:
            told = [*_under_headings(r, there, "", {}), *told]
        count, beside, has = len(rows), None, lambda u: any(u.of(x) is not None for x in rows)
    cells, ids = [], []
    for c in shown:
        cells.append((Column(c.head, c.sheet, c.kind == "month"), c.of))
        ids.append(c.id)
        if c.under and has(c.under):
            cells.append((Column(c.under.head, c.under.sheet), c.under.of))
            ids.append("")
            told.append((f"Column “{c.under.head}”", c.under.means))
    said = words_of(data) or "All rows"
    dress = report_excel.Dressed(mine, ids, None if r.long else rows, over) if mine.look else None
    if dress:
        told = [*dress.notes(), *told]
    return written(request, site, source.months, r.name, f"report-{r.id}", said, cells, rows, told, source.skip,
                   count=count, beside=beside, dress=dress)  # fmt: skip


def one_at_a_time() -> None:
    """A file of a hundred thousand rows takes a processor for some seconds. Whoever asks for a second one meanwhile is
    asked to wait, so that the pages of everybody else go on. The database holds the lock until this answer is done."""
    with connection.cursor() as c:
        c.execute("SELECT pg_try_advisory_xact_lock(%s)", [LONG_FILE])
        if not c.fetchone()[0]:
            raise Stop(429, "wait", "Another large list is being read just now. Try again in half a minute.")


def _under_headings(r: Report, columns: Sequence[Col], group: str, many: Mapping[str, int]) -> list[tuple[str, str]]:
    if not group:
        return [("Grouped by", "Nothing")]
    head = _column(columns, group).head
    count = [(f"{head}: {said}", f"{n:,} {r.noun[n != 1]}") for said, n in many.items()]
    return [("Grouped by", f"{head}. The rows of a group stand together; how many each has:"), *count]


def _end(r: Report, source: Source) -> list[tuple[str, str]]:
    """Which month end the figures are of (R052)."""
    if not r.ends:
        return []
    which = f"{source.end:%b %Y}, for every material" if source.end else "For each material the one that runs lowest"
    return [("Month end", f"{which}.")]
