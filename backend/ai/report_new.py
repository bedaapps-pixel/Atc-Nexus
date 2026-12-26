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

from django.db import transaction

from planning.kept import OWN_ID
from planning.reports import REPORTS, one_at_a_time
from planning.reports.frame import Col, Filter, Group, Report, Row, Source, Under, pair_of
from planning.web import Stop
from team.my_reports import Look

from .looks import rank
from .query import (
    UNIT,
    Found,
    Out,
    Query,
    Refused,
    Without,
    bare,
    in_order,
    rows_of,
    run,
    sound,
    test_of,
)  # fmt: skip
from .tables import TABLES, Field, Table, as_field
from .unnamed import Unnamed

FILES = "files"  # in place of a day: that of the files, whichever plan is in use
FILES_SAID = "the day of the files"
NOTHING = "—"  # what a page has where a row has no word
LONG_MOST = 20_000  # rows of a long report that are held at once
_KEPT = ("table", "where", "by", "measures", "show", "sort", "down", "limit")
# Of a text that names a row there are as many words as rows: those are searched for, not chosen.
_NAMES = {"code", "name", "ref", "po", "transfer", "product"}
_SIZES = {c.id: (c.width, c.sheet) for r in REPORTS for c in r.columns}
_USUAL = {"text": (150, 24), "number": (110, 13), "date": (110, 13), "month": (100, 13)}


@dataclass(frozen=True, slots=True)
class Built(Report):
    """Its `rows` are all there are. A page takes the first `ROWS_MOST` of them, and says so (`report_look.py`)."""

    fields: Mapping[str, Field] = field(default_factory=dict)  # by the id of the column, as they can be asked
    table: str = ""  # which it asks


def field_of(r: Report, c: Col) -> Field:
    """One of its columns as it can be asked. A built one knows more of its own: what is an average, or no total."""
    return replace(r.fields[c.id], head=c.head) if isinstance(r, Built) else as_field(r.id, c)


def an_id() -> str:
    return f"{OWN_ID}{uuid.uuid4().hex[:8]}"


def base_of(query: Query) -> dict[str, Any]:
    kept = query.kept()
    return {k: kept[k] for k in _KEPT}


def query_of(base: Mapping[str, Any]) -> Query:
    return Query.of(Query("").kept() | dict(base))


# ------------------------------------------------------------------ the report


def head_of(name: str, look: Look, unnamed: Unnamed) -> dict[str, Any]:
    """For the list of the reports, without a plan to read. A later version of Nexus may not have what it asks."""
    try:
        r = built(name, look, unnamed)
    except Refused as e:
        return {"id": name, "name": unnamed.of(look.get("name", "")), "one": str(e), "page": ""}
    return {"id": name, "name": r.name, "one": unnamed.of(look.get("line")) or r.one, "page": r.page}


def built(name: str, look: Look, unnamed: Unnamed | None = None) -> Built:
    """`Refused`: a later version of Nexus has not got what it asks any more."""
    base = look["base"]
    query = query_of(base)
    outs, table = sound(asked_on(query, date.today())), TABLES[query.table]
    if query.by or query.measures:
        columns, fields = _put_together(outs)
        one, noun, target = _one(outs, table), ("row", "rows"), lambda x: x["_opens"]
        opens = _opens({f.id for f in outs if f.field and not f.how})
        figures = f"Counted by Nexus from the rows of “{table.page}”, on the same plan and the same months"
    else:
        columns, fields = _as_they_are(outs, table)
        one, noun, target = table.one, table.noun, lambda x: table.target(x) or ""
        opens, figures = table.opens, ""
    # What stands in a heading or is chosen in a filter needs a word, also where a row has none.
    columns = [replace(c, of=_or_nothing(c.of)) if c.kind == "text" else c for c in columns]
    told = [c for c in columns if c.kind == "month" or (c.kind == "text" and c.id not in _NAMES | {UNIT})]
    named = (unnamed or Unnamed()).of  # an excluded material is nowhere (R042)
    mark = sha256(json.dumps(base, sort_keys=True).encode()).hexdigest()[:6]
    return Built(
        id=name,
        name=named(look.get("name") or "Report"),
        one=one,
        page=table.page,
        noun=noun,
        rows=lambda source: _rows(query, mark, opens, source),
        key=lambda x: x["_key"],
        opens=opens,
        target=target,
        columns=tuple(columns),
        filters=tuple(Filter(c.id, c.head, f"Any {_small(c.head)}") for c in told),
        groups=tuple(Group(c.id, c.head, _turn) for c in told if c.kind == "text" and (c.id,) != query.by),
        notes=(("Built", "With Ask AI. It asks Nexus anew each time, and holds no figure of its own."),),
        grouped=False,
        figures=figures,
        fields=fields,
        table=query.table,
    )  # fmt: skip


def _or_nothing(of: Callable[[Row], Any]) -> Callable[[Row], Any]:
    return lambda x: NOTHING if (value := of(x)) in (None, "") else value


def _small(head: str) -> str:
    return head if head[1:2].isupper() else head[:1].lower() + head[1:]


def _turn(said: str) -> Any:
    """States as everywhere, and other words by the alphabet."""
    return rank(said), str(said).casefold()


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


def _put_together(outs: Sequence[Out]) -> tuple[list[Col], dict[str, Field]]:
    columns, fields = [], {}
    by = {c.id for c in outs if c.field and not c.how}
    for c in outs:
        of = _value(c.id)
        f = c.field
        if f and not c.how:
            columns.append(_col(c.id, c.head, c.kind, of, means=f.means))
            fields[c.id] = replace(f, of=of)
            continue
        # What is counted has no column that it is of (`f`), and nothing in it is not known.
        under = Under(f"{c.head}: not known", _not_known(c.id), "So many rows are not in it, since nobody knows their "
                      "figure", says="{} not known") if f else None  # fmt: skip
        columns.append(_col(c.id, c.head, c.kind, of, means=f.means if f else "", under=under))
        # A number of rows holds each of them once, so it can be added up over the groups; how many different ones
        # there are cannot. An average has the unit of what it is of, and is no total.
        fields[c.id] = Field(
            c.id, c.head, c.kind, of,
            counts=None if c.kind != "number" or (f and f.adds) else c.unit,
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


def _rows(query: Query, mark: str, opens: str, source: Source) -> list[Row]:
    """Worked out once for each reading of the plan. Each has a key of its own, and another one when something else is
    asked, so that a window that has not heard of it never takes one row for another."""

    def ask() -> list[Row]:
        try:
            rows = _asked(asked_on(query, source.batch.cutoff), source)
        except Refused as e:
            raise Stop(409, "not_there", str(e)) from None
        if query.by or query.measures:
            leads = {x["supplier"]: x["key"] for x in source.suppliers} if opens == "supplier" else {}
            rows = [{**x, "_opens": _leads_to(opens, x, leads)} for x in rows]
        return [{**x, "_key": f"{mark}-{i}"} for i, x in enumerate(rows)]

    return source.once(("built", mark), ask)


def _leads_to(opens: str, x: Row, suppliers: Mapping[str, str]) -> str:
    if opens == "material":
        return pair_of(x)
    return x["ref"] or "" if opens == "order" else suppliers.get(x["supplier"], "") if opens else ""


def in_time(table: Table | None, column: str) -> bool:
    return bool(table) and column in table.by_id and table.by_id[column].kind in ("date", "month")


def _days(query: Query, was: str, now: str, table: Table | None = None) -> Query:
    """With another word for one day, wherever a column of days is compared with it."""
    table = table or TABLES.get(query.table)
    where = tuple(
        (f, op, tuple(now if v == was and in_time(table, f) else v for v in values)) for f, op, values in query.where
    )
    return replace(query, where=where)


def asked_on(query: Query, files: date, table: Table | None = None) -> Query:
    """With the day of the files in place of its name."""
    return _days(query, FILES, files.isoformat(), table)


def days_of(query: Query, files: date) -> Query:
    """The day of the files by its name, so that the report moves on with the next plan."""
    return _days(query, files.isoformat(), FILES)


def fitting(query: Query, source: Source, table: Table | None = None) -> list[Row]:
    """The rows of the table that are asked for. A long one is read one after the other, by one person at a time."""
    table = table or TABLES[query.table]
    fits = test_of(query, table)
    if table.many is None:
        return [x for x in rows_of(table, source) if fits(x)]
    too_many = Refused(f"More than {LONG_MOST:,} {table.noun[1]} fit, too many to hold at once. Choose fewer "
                       "months, or have Ask AI ask for fewer.")  # fmt: skip
    if table.many(source) > LONG_MOST and not query.where:
        raise too_many  # without reading one of them
    few: list[Row] = []
    with transaction.atomic():  # which holds the turn until they are read, also where Ask AI asks
        one_at_a_time()
        for x in table.rows(source):
            if fits(x):
                few.append(x)
                if len(few) > LONG_MOST:
                    raise too_many
    return few


def _asked(query: Query, source: Source) -> list[Row]:
    rows, table = fitting(query, source), TABLES[query.table]
    if query.by or query.measures:
        found: Found = run(query, source, rows, most=len(rows) + 1)
        ids = [c.id for c in found.columns]
        return [dict(zip(ids, row, strict=True)) for row in found.rows]
    if query.sort:
        rows = in_order(rows, table.by_id[query.sort].of, query.down)
    return rows[: query.limit or None]
