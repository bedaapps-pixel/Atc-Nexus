"""One question to one table: which rows, how they are put together, and in which order. Every total is worked out here
and never by the provider, and what must not be added up is refused, with the reason.

What is asked is kept as it stands (`Query.kept`), so that a chart, a file and a report of every morning ask the very
same again, of the plan that is in use then.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from engine.rules import DEFAULT_MONTHS
from planning.excel import UNKNOWN
from planning.models import Site
from planning.periods import range_of
from planning.reports.frame import Source
from planning.search import typed
from planning.web import Stop

from .changes import NoneBefore
from .tables import NAMELESS, TABLES, Field, Row, Table

ROWS_MOST = 5000  # in a file or a chart; the provider reads far fewer
CHOICES_MOST = 40
OPS = ("is", "is_not", "contains", "above", "at_least", "below", "at_most", "known", "not_known")
HOWS = ("count", "different", "sum", "average", "min", "max")
SAYS = {"is": "is", "is_not": "is not", "contains": "contains", "above": "above", "at_least": "at least",
        "below": "below", "at_most": "at most", "known": "is known", "not_known": "is not known"}  # fmt: skip
UNIT = "uom"


class Refused(Exception):
    """The question cannot be asked like this. The words are for whoever asked it: the provider."""


@dataclass(frozen=True, slots=True)
class Out:
    """A column of what comes back."""

    id: str
    head: str
    kind: str
    field: Field | None = None  # None: a number of rows
    how: str = ""
    unit: str = ""  # one word for all its rows, where the unit does not stand in the row


@dataclass(frozen=True, slots=True)
class Without:
    """A total, and how many rows are not in it, since nobody knows their figure."""

    value: Decimal | None
    rows: int


@dataclass(slots=True)
class Found:
    table: Table
    columns: list[Out]
    rows: list[list[Any]]  # those that were asked for, in their order
    total: int  # how many there are without the limit
    query: Query


@dataclass(frozen=True, slots=True)
class Query:
    table: str
    where: tuple[tuple[str, str, tuple[str, ...]], ...] = ()  # column, how it is compared, with what: one of them
    by: tuple[str, ...] = ()
    measures: tuple[tuple[str, str], ...] = ()  # how, and the column
    show: tuple[str, ...] = ()
    sort: str = ""  # a column of what comes back
    down: bool = True
    limit: int = 0  # 0: all of them
    months: int = DEFAULT_MONTHS
    start: str = ""  # 2027-01; empty: the month of the files

    def kept(self) -> dict[str, Any]:
        return {
            "table": self.table, "where": [[f, op, [*values]] for f, op, values in self.where], "by": [*self.by],
            "measures": [[*m] for m in self.measures], "show": [*self.show], "sort": self.sort, "down": self.down,
            "limit": self.limit, "months": self.months, "start": self.start,
        }  # fmt: skip

    @classmethod
    def of(cls, kept: Mapping[str, Any]) -> Query:
        return cls(**{
            **kept,
            "where": tuple((f, op, tuple(values)) for f, op, values in kept["where"]),
            "by": tuple(kept["by"]), "show": tuple(kept["show"]),
            "measures": tuple((how, of) for how, of in kept["measures"]),
        })  # fmt: skip


def source_of(site: Site, query: Query) -> Source:
    try:
        months, skip = range_of({"months": query.months, "from": query.start or None}, site.active.cutoff)
    except Stop as e:
        raise Refused(e.body["message"]) from None
    return Source(site.active, months, skip)


def run(query: Query, source: Source) -> Found:
    table = TABLES.get(query.table)
    if table is None:
        raise Refused(f"There is no table “{query.table}”. There are: {', '.join(TABLES)}.")
    tests = [_test(table, *x) for x in query.where]
    seen: dict[str, set[str]] = {f: set() for f, op, _ in query.where if op in ("is", "contains")}
    rows, any_row = [], False
    try:
        there = [*table.rows(source)]
    except NoneBefore as e:
        raise Refused(str(e)) from None
    for x in there:
        any_row = True
        for f, said in seen.items():
            if len(said) <= CHOICES_MOST and isinstance(value := table.by_id[f].of(x), str):
                said.add(value)
        if all(test(x) for test in tests):
            rows.append(x)
    if any_row and not rows:
        _say_choices(table, query, seen)
    return _together(query, table, rows) if query.by or query.measures else _listed(query, table, rows)


def field_of(table: Table, name: str) -> Field:
    if name not in table.by_id:
        raise Refused(f"“{table.id}” has no column “{name}”. It has: {', '.join(table.by_id)}.")
    return table.by_id[name]


# ------------------------------------------------------------------ which rows


def _test(table: Table, name: str, op: str, values: Sequence[str]) -> Callable[[Row], bool]:
    f = field_of(table, name)
    if op == "known":
        return lambda x: f.of(x) not in (None, "", UNKNOWN)
    if op == "not_known":
        return lambda x: f.of(x) is UNKNOWN
    if op not in OPS:
        raise Refused(f"There is no comparison “{op}”.")
    if not values:
        raise Refused(f"“{name} {op}” needs something to be compared with.")
    if f.kind == "text":
        if op not in ("is", "is_not", "contains"):
            raise Refused(f"“{name}” is a text: it can only be compared with is, is_not and contains.")
        said = [typed(v) for v in values]
        if op == "contains":
            return lambda x: any(v in typed(_text(f.of(x))) for v in said)
        return lambda x: (typed(_text(f.of(x))) in said) == (op == "is")
    if op == "contains":
        raise Refused(f"“{name}” is no text: “contains” cannot be asked of it.")
    wanted = [_value(f, v) for v in values]
    if op in ("is", "is_not"):
        # What nobody knows is neither the same nor another one.
        return lambda x: _there(v := f.of(x)) and ((v in wanted) == (op == "is"))
    if len(wanted) != 1:
        raise Refused(f"“{op}” compares with one value.")
    edge = wanted[0]
    compare = {
        "above": lambda v: v > edge, "at_least": lambda v: v >= edge,
        "below": lambda v: v < edge, "at_most": lambda v: v <= edge,
    }[op]  # fmt: skip
    # A column of days can say in words that the day has passed (“as soon as possible”).
    return lambda x: _there(v := f.of(x)) and not isinstance(v, str) and compare(v)


def _there(value: Any) -> bool:
    return value is not UNKNOWN and value is not None and value != ""


def _text(value: Any) -> str:
    return value if isinstance(value, str) else ""


def _value(f: Field, said: str) -> Any:
    try:
        if f.kind == "number":
            number = Decimal(said.replace(",", ""))
            if not number.is_finite():
                raise ValueError
            return number
        return date.fromisoformat(said if len(said) > 7 else f"{said}-01")
    except (ValueError, InvalidOperation):
        how = {
            "number": "a number such as 250.5",
            "date": "a day such as 2026-12-31",
            "month": "a month such as 2027-01",
        }
        raise Refused(f"“{f.id}” is compared with {how[f.kind]}, not with “{said}”.") from None


def _say_choices(table: Table, query: Query, seen: Mapping[str, set[str]]) -> None:
    """Nothing fits: perhaps since the word is another one in Nexus."""
    for name, op, values in query.where:
        f = table.by_id[name]
        if op == "is" and f.kind == "text" and not f.hides and len(seen[name]) <= CHOICES_MOST:
            there = {typed(x): f.sent(x) for x in seen[name]}
            if not any(typed(v) in there for v in values):
                raise Refused(f"No “{name}” is called that. There are: {'; '.join(sorted(there.values()))}.")


# ------------------------------------------------------------------ the rows as they are


def _listed(query: Query, table: Table, rows: list[Row]) -> Found:
    fields = [field_of(table, name) for name in query.show or [f.id for f in table.fields][:8]]
    if UNIT in table.by_id and any(f.adds for f in fields) and UNIT not in [f.id for f in fields]:
        fields.append(table.by_id[UNIT])
    columns = [Out(f.id, f.head, f.kind, f, unit=f.counts or "") for f in fields]
    if query.sort:
        f = field_of(table, query.sort)
        rows = _in_order(rows, f.of, query.down)
    total = len(rows)
    out = [[f.of(x) for f in fields] for x in rows[: query.limit or ROWS_MOST]]
    return Found(table, columns, out, total, query)


def _in_order[T](rows: Iterable[T], of: Callable[[T], Any], down: bool) -> list[T]:
    """Those whose value nobody knows, or that have none, come after the others, whichever way it goes."""
    rows = [*rows]
    there = [x for x in rows if _there(of(x))]
    kinds = {isinstance(of(x), str) for x in there}
    key = (lambda x: str(of(x)).casefold()) if len(kinds) > 1 or kinds == {True} else of
    return [*sorted(there, key=key, reverse=down), *(x for x in rows if not _there(of(x)))]


# ------------------------------------------------------------------ the rows put together


def _together(query: Query, table: Table, rows: list[Row]) -> Found:
    fixed = {name for name, op, values in query.where if op == "is" and len(values) == 1}
    by = [field_of(table, name) for name in query.by]
    measures = [(how, _measured(table, how, name)) for how, name in query.measures or (("count", ""),)]
    # Quantities of different units are never put together (p20): the unit is one more heading, whoever forgot it.
    if any(f and f.adds for _, f in measures) and UNIT in table.by_id and UNIT not in [f.id for f in by]:
        by.append(table.by_id[UNIT])
    still = fixed | {f.id for f in by}
    for how, f in measures:
        if how == "sum" and f and f.still and f.still not in still:
            raise Refused(f"“{f.id}” cannot be added up over different “{f.still}”: the same quantity would count more "
                          f"than once. Filter by one “{f.still}”, or group by it.")  # fmt: skip
    groups: dict[tuple[Any, ...], list[Row]] = {}
    for x in rows:
        groups.setdefault(tuple(f.of(x) for f in by), []).append(x)
    if not by and not groups:
        groups[()] = []
    columns = [Out(f.id, f.head, f.kind, f) for f in by]
    columns += [_column(table, how, f) for how, f in measures]
    if len({c.id for c in columns}) != len(columns):
        raise Refused("The same column is asked for twice.")
    out = [[*key, *(_measure(how, f, some) for how, f in measures)] for key, some in groups.items()]
    if query.sort:
        at = next((i for i, c in enumerate(columns) if c.id == query.sort), None)
        if at is None:
            raise Refused(f"The rows can be sorted by: {', '.join(c.id for c in columns)}.")
        out = _in_order(out, lambda x: _bare(x[at]), query.down)
    return Found(table, columns, out[: query.limit or ROWS_MOST], len(out), query)


def _bare(value: Any) -> Any:
    return value.value if isinstance(value, Without) else value


def _measured(table: Table, how: str, name: str) -> Field | None:
    if how not in HOWS:
        raise Refused(f"There is no “{how}”. There are: {', '.join(HOWS)}.")
    if how == "count":
        return None
    f = field_of(table, name)
    if how == "different":
        return f
    if f.kind != "number" and (how in ("sum", "average") or f.kind == "text"):
        raise Refused(f"“{name}” is no number: {how} cannot be asked of it.")
    if how == "sum" and not f.adds:
        raise Refused(f"“{name}” is never added up, since one can stand in several rows. Ask for count, different, "
                      "average, min or max.")  # fmt: skip
    return f


def _column(table: Table, how: str, f: Field | None) -> Out:
    if f is None:
        return Out("count", f"Number of {table.noun[1]}", "number", None, how)
    if how == "different":
        return Out(f"different_{f.id}", f"Different: {f.head}", "number", None, how)
    words = {"sum": "Total", "average": "Average", "min": "Lowest", "max": "Highest"}
    kind = "number" if how == "average" else f.kind
    if f.kind in ("date", "month"):
        words = {"min": "First", "max": "Last"}
    return Out(f"{how}_{f.id}", f"{words[how]}: {f.head}", kind, f, how, unit=f.counts or "")


def _measure(how: str, f: Field | None, rows: Sequence[Row]) -> Any:
    if f is None:
        return Decimal(len(rows))
    values = [f.of(x) for x in rows]
    if how == "different":
        return Decimal(len({v for v in values if _there(v) and v not in NAMELESS}))
    there = [v for v in values if _there(v) and not isinstance(v, str)]
    unknown = sum(v is UNKNOWN for v in values)
    if not there:
        return UNKNOWN if unknown else (Decimal(0) if how == "sum" else None)
    if f.kind == "number":
        there = [Decimal(str(v)) for v in there]
    found = {"sum": sum, "min": min, "max": max, "average": lambda x: sum(x) / len(x)}[how](there)
    return Without(found, unknown) if unknown else found


# ------------------------------------------------------------------ in words


def in_words(query: Query) -> str:
    """Which rows they are, for the notes of a file and for the source under an answer. With the real names: it is read
    in Nexus alone."""
    table = TABLES[query.table]
    said = [f"{table.by_id[f].head} {SAYS[op]} {' or '.join(values)}".strip() for f, op, values in query.where]
    if query.limit:
        by = query.sort.split("_", 1)[-1] if query.by or query.measures else query.sort
        f = table.by_id.get(by)
        ways = ("latest", "earliest") if f and f.kind in ("date", "month") else ("highest", "lowest")
        head = f.head if f else f"number of {table.noun[1]}"
        said.append(f"the {ways[not query.down]} {query.limit} by {head}" if query.sort else f"the first {query.limit}")
    return ", ".join(said)
