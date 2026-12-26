"""A report that somebody had Ask AI build (T153): one question to one table of Nexus (`query.py`), which then is a
report like the others (`planning/reports/frame.py`). So its page, its search and filters, its kept views, its tasks
and its Excel file need nothing of their own.

What is kept of it (`base`, in the set-up that `team/my_reports.py` keeps) says what is asked and never what came back.
It holds no period either: that is the one of the page.

    {"table", "where": [[column, op, [values]]], "by": [columns], "measures": [[how, column]],
     "show": [columns], "sort": column, "down": bool, "limit": number}
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date
from hashlib import sha256
from typing import Any

from planning.reports import REPORTS, one_at_a_time
from planning.reports.frame import Col, Filter, Group, Report, Row, Source, Under, pair_of
from planning.web import Stop
from team.my_reports import Look

from .looks import rank
from .query import (
    ROWS_MOST,
    UNIT,
    Found,
    Out,
    Query,
    Refused,
    Without,
    bare,
    in_order,
    in_words,
    rows_of,
    run,
    sound,
    test_of,
)  # fmt: skip
from .tables import TABLES, Field, Table
from .unnamed import Unnamed

FILES = "files"  # in place of a day: that of the files, whichever plan is in use
LONG_MOST = 20_000  # rows of a long report that are held at once
LEFT = "Built by a person with Ask AI"  # for whom it is, in the list of the reports
_KEPT = ("table", "where", "by", "measures", "show", "sort", "down", "limit")
# Of a text that names a row there are as many words as rows: those are searched for, not chosen.
_NAMES = {"code", "name", "ref", "po", "transfer", "product"}
_SIZES = {c.id: (c.width, c.sheet) for r in REPORTS for c in r.columns}
_USUAL = {"text": (150, 24), "number": (110, 13), "date": (110, 13), "month": (100, 13)}
# What a row of each table leads to.
_LEADS: dict[str, tuple[str, Callable[[Row], str]]] = {
    **{r.id: (r.opens, r.target) for r in REPORTS},
    "materials": ("material", pair_of),
    "changed_materials": ("material", pair_of),
    "changed_orders": ("order", lambda x: x["ref"]),
    "waits": ("order", lambda x: x["ref"]),
    "suppliers": ("supplier", lambda x: x["key"]),
}


@dataclass(frozen=True, slots=True)
class Built(Report):
    fields: Mapping[str, Field] = field(default_factory=dict)  # by the id of the column, as they can be asked
    query: Query | None = None
    every: Callable[[Source], int] | None = None  # how many rows there are, of which it can show the first alone


def an_id() -> str:
    return f"own-{uuid.uuid4().hex[:8]}"


def base_of(query: Query) -> dict[str, Any]:
    kept = query.kept()
    return {k: kept[k] for k in _KEPT}


def query_of(base: Mapping[str, Any]) -> Query:
    return Query.of(Query("").kept() | dict(base))


# ------------------------------------------------------------------ the report


def head_of(name: str, look: Look) -> dict[str, Any]:
    """For the list of the reports, without a plan to read. A later version of Nexus may not have what it asks."""
    try:
        r = built(name, look)
    except Refused as e:
        return {"id": name, "name": look.get("name", ""), "one": str(e), "page": ""}
    return {"id": name, "name": r.name, "one": look.get("line") or r.one, "page": r.page}


def built(name: str, look: Look) -> Built:
    """`Refused`: a later version of Nexus has not got what it asks any more."""
    base = look["base"]
    query = query_of(base)
    outs, table = sound(asked_on(query, date.today())), TABLES[query.table]
    together = bool(query.by or query.measures)
    columns, fields = _put_together(outs, query) if together else _as_they_are(outs, table)
    told = [c for c in columns if c.kind == "month" or (c.kind == "text" and c.id not in _NAMES | {UNIT})]
    opens, target = ("", lambda x: x["_opens"]) if together else _LEADS[query.table]
    if together:
        opens = _opens({f.id for f in outs if f.field and not f.how})
    unnamed = Unnamed().of  # an excluded material is nowhere (R042)
    mark = sha256(json.dumps(base, sort_keys=True).encode()).hexdigest()[:6]
    return Built(
        id=name,
        name=unnamed(look.get("name") or "Report"),
        one=_one(outs, table) if together else table.one,
        page=table.page,
        noun=("row", "rows") if together else table.noun,
        rows=lambda source: _rows(query, mark, opens, source)[0],
        key=lambda x: x["_key"],
        opens=opens,
        target=target if together else lambda x: target(x) or "",
        columns=tuple(columns),
        filters=tuple(Filter(c.id, c.head, f"Any {_small(c.head)}") for c in told),
        groups=tuple(Group(c.id, c.head, _turn) for c in told if c.kind == "text" and (c.id,) != query.by),
        notes=(("Built", "With Ask AI. It asks Nexus anew each time, and holds no figure of its own."),
               *([("Rows", f"Only: {said}.")] if (said := unnamed(in_words(_said(query)))) else [])),
        grouped=False,
        whom=LEFT,
        figures=f"Counted by Nexus from the rows of “{table.page}”, on the same plan and the same months."
        if together else "",
        fields=fields,
        query=query,
        every=lambda source: _rows(query, mark, opens, source)[1],
    )  # fmt: skip


def _small(head: str) -> str:
    return head if head[1:2].isupper() else head[:1].lower() + head[1:]


def _turn(said: str) -> Any:
    """States as everywhere, and other words by the alphabet."""
    return rank(said), str(said).casefold()


def _said(query: Query) -> Query:
    """A day of the files is said by its name, and a day as it stands."""
    of = {FILES: "the day of the files"}
    return replace(query, where=tuple((f, op, tuple(of.get(v, v) for v in values)) for f, op, values in query.where))


def _one(outs: Sequence[Out], table: Table) -> str:
    by = [_small(c.head) for c in outs if c.field and not c.how]
    if not by:
        return f"All {table.noun[1]} put together"
    return f"One {' and '.join([', '.join(by[:-1]), by[-1]] if by[1:] else by)}, with its {table.noun[1]} put together"


def _col(id: str, head: str, kind: Any, of: Callable[[Row], Any], **more: Any) -> Col:
    width, sheet = _SIZES.get(id, _USUAL[kind])
    return Col(id, head, of, kind, width, sheet, **more)


def _as_they_are(outs: Sequence[Out], table: Table) -> tuple[list[Col], dict[str, Field]]:
    """The columns that were asked for, and behind them the others of the table, for whoever wants to see them."""
    shown = [c.id for c in outs]
    ids = [*shown, *(x for x in table.by_id if x not in shown)]
    there = [table.by_id[x] for x in ids]
    return [_col(f.id, f.head, f.kind, f.of, means=f.means, hidden=f.id not in shown) for f in there], {
        f.id: f for f in there
    }


def _put_together(outs: Sequence[Out], query: Query) -> tuple[list[Col], dict[str, Field]]:
    columns, fields = [], {}
    by = {c.id for c in outs if c.field and not c.how}
    for c in outs:
        of = _value(c.id)
        f = c.field
        if f and not c.how:
            columns.append(_col(c.id, c.head, c.kind, of, means=f.means))
            fields[c.id] = replace(f, of=of)
            continue
        under = Under(f"{c.head}: not known", _not_known(c.id), "So many rows are not in it, since nobody knows their "
                      "figure", says="{} not known") if c.how in ("sum", "average", "min", "max") else None  # fmt: skip
        columns.append(_col(c.id, c.head, c.kind, of, means=f.means if f and c.how != "different" else "", under=under))
        # A number of rows holds each of them once, so it can be added up over the groups; how many different ones
        # there are cannot. An average has the unit of what it is of, and is no total.
        counts = c.unit if f and c.how != "different" and not f.adds else None if f and c.how != "different" else ""
        fields[c.id] = Field(
            c.id, c.head, c.kind, of,
            counts=counts if c.kind == "number" else None,
            still=f.still if f and f.still in by else "",
            sums=c.how == "count" or (c.how == "sum" and bool(f and f.adds)),
            partly=_not_known(c.id),
        )  # fmt: skip
    return columns, fields


def _value(name: str) -> Callable[[Row], Any]:
    return lambda x: bare(x[name])


def _not_known(name: str) -> Callable[[Row], Any]:
    return lambda x: x[name].rows if isinstance(x[name], Without) else None


def _opens(by: set[str]) -> Any:
    if {"code", UNIT} <= by:
        return "material"
    return "order" if "ref" in by else "supplier" if "supplier" in by else ""


# ------------------------------------------------------------------ its rows


def _rows(query: Query, mark: str, opens: str, source: Source) -> tuple[list[Row], int]:
    """Worked out once for each reading of the plan. Each has a key of its own, and another one when something else is
    asked, so that a window that has not heard of it never takes one row for another."""
    kept = source.__dict__.setdefault("built", {})
    if mark not in kept:
        try:
            rows, every = _asked(asked_on(query, source.batch.cutoff), source)
        except Refused as e:
            raise Stop(409, "not_there", str(e)) from None
        if query.by or query.measures:
            leads = {x["supplier"]: x["key"] for x in source.suppliers} if opens == "supplier" else {}
            rows = [{**x, "_opens": _leads_to(opens, x, leads)} for x in rows]
        kept[mark] = [{**x, "_key": f"{mark}-{i}"} for i, x in enumerate(rows)], every
    return kept[mark]


def _leads_to(opens: str, x: Row, suppliers: Mapping[str, str]) -> str:
    if opens == "material":
        return pair_of(x)
    return x["ref"] or "" if opens == "order" else suppliers.get(x["supplier"], "") if opens else ""


def asked_on(query: Query, files: date) -> Query:
    """With the day of the files in place of its name."""
    kinds, day = TABLES[query.table].by_id if query.table in TABLES else {}, files.isoformat()
    in_time = {f for f, _, _ in query.where if f in kinds and kinds[f].kind == "date"}
    where = tuple(
        (f, op, tuple(day if v == FILES and f in in_time else v for v in values)) for f, op, values in query.where
    )
    return replace(query, where=where)


def fitting(query: Query, source: Source) -> list[Row]:
    """The rows of the table that are asked for. A long one is read one after the other, by one person at a time."""
    table = TABLES[query.table]
    if table.many is None:
        fits = test_of(query)
        return [x for x in rows_of(table, source) if fits(x)]
    too_many = Refused(f"More than {LONG_MOST:,} {table.noun[1]} fit, too many to hold at once. Choose fewer "
                       "months, or have Ask AI ask for fewer.")  # fmt: skip
    if table.many(source) > LONG_MOST and not query.where:
        raise too_many  # without reading one of them
    one_at_a_time()
    fits, few = test_of(query), []
    for x in table.rows(source):
        if fits(x):
            few.append(x)
            if len(few) > LONG_MOST:
                raise too_many
    return few


def _asked(query: Query, source: Source) -> tuple[list[Row], int]:
    rows, table = fitting(query, source), TABLES[query.table]
    if query.by or query.measures:
        found: Found = run(query, source, rows)
        ids = [c.id for c in found.columns]
        return [dict(zip(ids, row, strict=True)) for row in found.rows], min(found.total, query.limit or found.total)
    if query.sort:
        rows = in_order(rows, table.by_id[query.sort].of, query.down)
    return rows[: min(query.limit or ROWS_MOST, ROWS_MOST)], min(len(rows), query.limit or len(rows))


def days_of(query: Query, cutoff: date) -> Query:
    """The day of the files by its name, so that the report moves on with the next plan."""
    table, day = TABLES[query.table], cutoff.isoformat()
    kinds = {f: table.by_id[f].kind for f, _, _ in query.where}
    where = tuple(
        (f, op, tuple(FILES if v == day and kinds[f] == "date" else v for v in values)) for f, op, values in query.where
    )
    return replace(query, where=where)
