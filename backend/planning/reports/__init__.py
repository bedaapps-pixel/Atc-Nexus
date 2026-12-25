"""The reports of page 19 (T089, T110 to T113; R048): which there are, their rows for the page, and their Excel files.

A report is a declaration (`frame.Report`) in a file of its own. A further one is one more entry of `REPORTS`, in the
order of page 19; its page, its kept views and its Excel file follow. Requirements (T111) comes after `READINESS`."""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from datetime import date
from typing import Any

from django.http import HttpRequest, HttpResponse

from ..excel import UNKNOWN, Column, chosen, words_of
from ..lists_excel import UNITS, UNKNOWN_IS, asked, written
from ..models import Site
from ..periods import range_of
from ..store import number
from ..web import LIST_MOST, Stop, call, with_steps
from .buying import EXPEDITE, HOLD, MEETING, VERIFY
from .frame import Col, Group, Report, Row, Source
from .overdue import LATE
from .projection import PROJECTION
from .purchase import BUY
from .readiness import READINESS
from .shortages import SHORTAGES

# A ready-made view (`Report.of`) stands after the report it belongs to.
REPORTS = (SHORTAGES, READINESS, PROJECTION, MEETING, HOLD, VERIFY, LATE, EXPEDITE, BUY)
_BY_ID = {r.id: r for r in REPORTS}

SAME = "Every figure is the one of the page {}, on the same plan and the same months."


# ------------------------------------------------------------------ the answers


@call("GET")
def listed(request: HttpRequest) -> dict[str, Any]:
    """Every report with the number of its rows in these months, and with its ready-made views."""
    site = with_steps(request.GET.get("revision"))
    source = _source(site, request.GET)

    def head(r: Report) -> dict[str, Any]:
        return {"id": r.id, "name": r.name, "one": r.one, "page": r.page, "rows": len(r.rows(source))}

    return {
        "revision": site.revision,
        "months": source.firsts,
        "reports": [
            head(r) | {"views": [head(v) for v in REPORTS if v.of == r.id]} for r in REPORTS if not r.of
        ],
    }  # fmt: skip


def _source(site: Site, given: Mapping[str, Any]) -> Source:
    """`months` and `from` as on every page (T080); `end`: the month end that a report looks at, one of these months."""
    months, skip = range_of(given, site.active.cutoff)
    source = Source(site.active, months, skip)
    if end := given.get("end"):
        source.end = next((first for first in source.firsts if f"{first:%Y-%m}" == end), None)
        if source.end is None:
            raise Stop(400, "bad_request", "Choose the end of one of the months that are shown.")
    return source


def _cell(value: Any) -> str | float | None:
    """For the page: null is not known, an empty text is nothing."""
    if value is UNKNOWN:
        return None
    if value is None:
        return ""
    if isinstance(value, date):
        return value.isoformat()
    return value if isinstance(value, (str, int, float)) else number(value)


@call("GET")
def report(request: HttpRequest, name: str) -> dict[str, Any]:
    """All the rows of a report, in the order of their page. The page filters, sorts and groups them, as every list."""
    r = _named(name)
    site = with_steps(request.GET.get("revision"))
    source = _source(site, request.GET)
    rows, columns = r.rows(source), r.shown(source)
    pairs, asks = source.asks if any(f.asks for f in r.filters) else ([], {})
    return {
        "revision": site.revision,
        "months": source.firsts,
        "id": r.id,
        "of": r.of,
        "name": r.name,
        "one": r.one,
        "page": r.page,
        "noun": dict(zip(("one", "other"), r.noun, strict=True)),
        "opens": r.opens,
        "ends": r.ends,
        "grouped": r.grouped,
        "columns": [
            {"id": c.id, "head": c.head, "kind": c.kind, "width": c.width, "means": c.means, "hidden": c.hidden}
            | ({"over": c.over} if c.over else {})
            | ({"under": {"says": c.under.says, "means": c.under.means}} if c.under else {})
            for c in columns
        ],
        "filters": [{"id": f.id, "label": f.label, "all": f.all, "asks": f.asks} for f in r.filters],
        "groups": [{"id": g.id, "label": g.label, "turn": _turn(columns, g, rows)} for g in r.groups],
        "asks": pairs,
        "rows": [
            {
                "key": r.key(x),
                "opens": r.target(x),
                "cells": [_cell(c.of(x)) for c in columns],
                "asks": asks.get(x["n"], []) if asks else [],
            }
            | ({"under": under} if (under := _under(columns, x)) else {})
            for x in rows
        ],
    }


def _under(columns: Iterable[Col], x: Row) -> dict[str, str | float | None]:
    """By the column, what stands in small letters under it."""
    return {c.id: _cell(value) for c in columns if c.under and (value := c.under.of(x)) is not None}


def _named(name: str) -> Report:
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
    """What stands on the page: its rows in their order, its columns in theirs, and how they are grouped."""
    r = _named(name)
    data, site, _ = asked(request)
    source = _source(site, data)
    rows = chosen(data, {r.key(x): x for x in r.rows(source)})
    columns = data.get("columns")
    if not isinstance(columns, list) or not columns or not all(isinstance(c, str) for c in columns):
        raise Stop(400, "bad_request", "The columns could not be read.")
    if len(set(columns)) != len(columns):
        raise Stop(400, "bad_request", "A column can be in the file once.")
    there = r.shown(source)
    shown = [_column(there, c) for c in columns]
    group = data.get("group") or None
    notes = r.later if source.skip and r.later else r.notes
    told = [("Figures", SAME.format(f"“{r.page}”")), ("One row", f"{r.one}."), *_end(r, source), *notes]
    told += [("Adding up", UNITS), UNKNOWN_IS]
    if group is not None:
        if group not in [g.id for g in r.groups]:
            raise Stop(400, "bad_request", "There is no such group.")
        by = _column(there, group)
        under: dict[str, list[Row]] = {}
        for x in rows:
            under.setdefault(by.of(x), []).append(x)
        rows = [x for some in under.values() for x in some]
        count = [(f"{by.head}: {said}", f"{len(some)} {r.noun[len(some) != 1]}") for said, some in under.items()]
        told = [("Grouped by", f"{by.head}. The rows of a group stand together; how many each has:"), *count, *told]
    else:
        told = [("Grouped by", "Nothing"), *told]
    cells = []
    for c in shown:
        cells.append((Column(c.file or c.head, c.sheet, c.kind == "month"), c.of))
        if c.under and any(c.under.of(x) is not None for x in rows):
            cells.append((Column(c.under.head, c.under.sheet), c.under.of))
            told.append((f"Column “{c.under.head}”", c.under.means))
    said = words_of(data) or "All rows"
    return written(request, site, source.months, r.name, f"report-{r.id}", said, cells, rows, told, source.skip)


def _end(r: Report, source: Source) -> list[tuple[str, str]]:
    """Which month end the figures are of (R052)."""
    if not r.ends:
        return []
    which = f"{source.end:%b %Y}, for every material" if source.end else "For each material the one that runs lowest"
    return [("Month end", f"{which}.")]
