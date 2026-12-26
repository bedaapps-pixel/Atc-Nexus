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
from planning.changes import NoneBefore
from planning.excel import UNKNOWN
from planning.models import Site
from planning.periods import range_of
from planning.reports.frame import Source
from planning.search import typed
from planning.web import Stop

from .looks import rank
from .tables import NAMELESS, TABLES, Field, Row, Table

ROWS_MOST = 5000  # in a file or a chart; the provider reads far fewer
CHOICES_MOST = 40
SHOWN = 8  # columns, when nobody says which
NUMBER_MOST = 10**12  # nothing of a factory is as large, and a longer one only takes time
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

    @property
    def quantity(self) -> bool:
        """It is read with a unit. How many different ones there are is none, and has no field."""
        return self.field is not None and self.field.adds


@dataclass(frozen=True, slots=True)
class Without:
    """A total, and how many rows are not in it, since nobody knows their figure."""

    value: Any
    rows: int


@dataclass(slots=True)
class Found:
    table: Table
    columns: list[Out]
    rows: list[list[Any]]  # those that were asked for, in their order
    total: int  # how many there are without the limit
    query: Query
    fits: int  # rows of the table that it is made of

    def at(self, name: str) -> int | None:
        """The place of a column in each row."""
        return next((i for i, c in enumerate(self.columns) if c.id == name), None)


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


def run(
    query: Query,
    source: Source,
    among: Iterable[Row] | None = None,
    table: Table | None = None,
    most: int = 0,
) -> Found:
    """`among`: the rows that are asked, where something stands over the question, such as a slicer of a dashboard.
    `table`: with columns of its own, as a report has them on its page; otherwise the one of its name. `most`: so many
    rows come back at most, for whoever counts them further; otherwise as many as a file or a chart takes."""
    table = table or table_of(query)
    fits = test_of(query, table)
    try:
        # One after the other: those of a long report together would take more memory than there is.
        rows = [x for x in (table.rows(source) if among is None else among) if fits(x)]
    except NoneBefore as e:
        raise Refused(str(e)) from None
    most = min(query.limit or most or ROWS_MOST, most or ROWS_MOST)
    return (_together if query.by or query.measures else _listed)(query, table, rows, most)


def test_of(query: Query, table: Table | None = None) -> Callable[[Row], bool]:
    """Whether a row is one of those that are asked for."""
    tests = [_test(table or table_of(query), *x) for x in query.where]
    return lambda x: all(test(x) for test in tests)


def rows_of(table: Table, source: Source) -> list[Row]:
    try:
        return [*table.rows(source)]
    except NoneBefore as e:
        raise Refused(str(e)) from None


def table_of(query: Query) -> Table:
    table = TABLES.get(query.table)
    if table is None:
        raise Refused(f"There is no table “{query.table}”. There are: {', '.join(TABLES)}.")
    return table


def sound(query: Query) -> list[Out]:
    """The columns that come back, or why it cannot be asked: also without a plan to ask it of. It reads no row."""
    table = table_of(query)
    for x in query.where:
        _test(table, *x)
    return (_together if query.by or query.measures else _listed)(query, table, [], 0).columns


def called_otherwise(query: Query, source: Source, said: Callable[[str], str], table: Table | None = None) -> None:
    """Of a question that nothing fits: perhaps since the word is another one in Nexus. A set-up that was kept is not
    asked this: there a state that nothing is in today is simply 0. `said`: a word of a file as it may go out."""
    table = table or TABLES[query.table]
    names = {
        name for name, op, _ in query.where if op == "is" and (f := table.by_id[name]).kind == "text" and not f.hides
    }
    seen: dict[str, set[str]] = {name: set() for name in names}
    for x in table.rows(source) if names else ():
        for name, words in seen.items():
            if len(words) <= CHOICES_MOST and isinstance(value := table.by_id[name].of(x), str):
                words.add(value)
    for name, op, values in query.where:
        if op == "is" and 0 < len(seen.get(name, ())) <= CHOICES_MOST:
            there = {typed(x): table.by_id[name].sent(x) for x in seen[name]}
            if not any(typed(v) in there for v in values):
                raise Refused(f"No “{name}” is called that. There are: {'; '.join(map(said, sorted(there.values())))}.")


def field_of(table: Table, name: str) -> Field:
    if name not in table.by_id:
        raise Refused(f"“{table.id}” has no column “{name}”. It has: {', '.join(table.by_id)}.")
    return table.by_id[name]


# ------------------------------------------------------------------ which rows


def _test(table: Table, name: str, op: str, values: Sequence[str]) -> Callable[[Row], bool]:
    """A word in a column of days (“as soon as possible”, “Before Dec 2026”) is earlier than every day, as `in_order`
    has it."""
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
        said = {typed(v) for v in values}
        if op == "contains":
            return lambda x: _has(typed(_text(f.of(x))), said)
        return lambda x: (typed(_text(f.of(x))) in said) == (op == "is")
    if op == "contains":
        raise Refused(f"“{name}” is no text: “contains” cannot be asked of it.")
    wanted = [_value(f, v) for v in values]
    if op in ("is", "is_not"):
        there = frozenset(wanted)
        # What nobody knows is neither the same nor another one.
        return lambda x: _there(v := f.of(x)) and ((v in there) == (op == "is"))
    if len(wanted) != 1:
        raise Refused(f"“{op}” compares with one value.")
    edge, before = wanted[0], op in ("below", "at_most")
    compare = {
        "above": lambda v: v > edge, "at_least": lambda v: v >= edge,
        "below": lambda v: v < edge, "at_most": lambda v: v <= edge,
    }[op]  # fmt: skip
    return lambda x: _there(v := f.of(x)) and (before if isinstance(v, str) else compare(v))


def _there(value: Any) -> bool:
    return value is not UNKNOWN and value is not None and value != ""


def _has(text: str, said: Iterable[str]) -> bool:
    return any(v in text for v in said)


def _text(value: Any) -> str:
    return value if isinstance(value, str) else ""


def number_of(said: str) -> Decimal:
    """As a person writes it, with commas or without. A `ValueError`: it is none, or a senseless one."""
    try:
        number = Decimal(said.replace(",", ""))
    except InvalidOperation:
        raise ValueError(said) from None
    if not number.is_finite() or abs(number) >= NUMBER_MOST:
        raise ValueError(said)
    return number


def _value(f: Field, said: str) -> Any:
    try:
        if f.kind == "number":
            return number_of(said)
        return date.fromisoformat(said if len(said) > 7 else f"{said}-01")
    except ValueError:
        how = {
            "number": "a number such as 250.5",
            "date": "a day such as 2026-12-31",
            "month": "a month such as 2027-01",
        }
        raise Refused(f"“{f.id}” is compared with {how[f.kind]}, not with “{said}”.") from None


# ------------------------------------------------------------------ the rows as they are


def _listed(query: Query, table: Table, rows: list[Row], most: int) -> Found:
    fields = [field_of(table, name) for name in query.show or [f.id for f in table.fields][:SHOWN]]
    if UNIT in table.by_id and any(f.adds for f in fields) and UNIT not in [f.id for f in fields]:
        fields.append(table.by_id[UNIT])
    columns = [Out(f.id, f.head, f.kind, f, unit=f.counts or "") for f in fields]
    if query.sort:
        f = field_of(table, query.sort)
        rows = in_order(rows, f.of, query.down)
    total = len(rows)
    out = [[f.of(x) for f in fields] for x in rows[:most]]
    return Found(table, columns, out, total, query, total)


def in_order[T](rows: Iterable[T], of: Callable[[T], Any], down: bool) -> list[T]:
    """Those whose value nobody knows, or that have none, come after the others, whichever way it goes. A word in a
    column of days (“as soon as possible”, “Before Dec 2026”) is earlier than every day."""
    rows = [*rows]
    there = [x for x in rows if _there(of(x))]
    words = sorted((x for x in there if isinstance(of(x), str)), key=lambda x: of(x).casefold(), reverse=down)
    values = sorted((x for x in there if not isinstance(of(x), str)), key=of, reverse=down)
    return [*(values + words if down else words + values), *(x for x in rows if not _there(of(x)))]


# ------------------------------------------------------------------ the rows put together


def _together(query: Query, table: Table, rows: list[Row], most: int) -> Found:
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
        out = in_order(out, lambda x: bare(x[at]), query.down)
    elif by and by[0].kind in ("date", "month"):  # nobody said how: as time goes, and states as they are named
        out = in_order(out, lambda x: x[0], False)
    elif by:
        out.sort(key=lambda x: rank(x[0]) if isinstance(x[0], str) else 0)
    return Found(table, columns, out[:most], len(out), query, len(rows))


def bare(value: Any) -> Any:
    """A total without the word on what is not in it."""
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
    if how == "sum" and not f.totals:
        raise Refused(f"“{name}” is never added up, since one can stand in several rows. Ask for count, different, "
                      "average, min or max.")  # fmt: skip
    return f


def _column(table: Table, how: str, f: Field | None) -> Out:
    if f is None:
        return Out("count", _capital(table.noun[1]), "number", None, how)
    if how == "different":
        return Out(f"different_{f.id}", _joined("Different", f.head), "number", None, how)
    words = {"sum": "Total", "average": "Average", "min": "Lowest", "max": "Highest"}
    kind = "number" if how == "average" else f.kind
    if f.kind in ("date", "month"):
        words = {"min": "First", "max": "Last"}
    return Out(f"{how}_{f.id}", _joined(words[how], f.head), kind, f, how, unit=f.counts or "")


def _capital(said: str) -> str:
    return said[:1].upper() + said[1:]


def _joined(word: str, head: str) -> str:
    """“Highest days late”, and “Total QC Hold Qty” as it is written."""
    return f"{word} {head[0].lower() if head[1:2].islower() else head[0]}{head[1:]}"


def _measure(how: str, f: Field | None, rows: Sequence[Row]) -> Any:
    if f is None:
        return Decimal(len(rows))
    values = [f.of(x) for x in rows]
    if how == "different":
        return Decimal(len({v for v in values if _there(v) and v not in NAMELESS}))
    there = [v for v in values if _there(v) and not (f.kind == "number" and isinstance(v, str))]
    unknown = sum(v is UNKNOWN or bool(f.partly and f.partly(x)) for v, x in zip(values, rows, strict=True))
    if not there:
        return UNKNOWN if unknown else (Decimal(0) if how == "sum" else None)
    if f.kind == "number":
        there = [Decimal(str(v)) for v in there]
        found = {"sum": sum, "min": min, "max": max, "average": lambda x: sum(x) / len(x)}[how](there)
    else:
        found = in_order(there, lambda v: v, down=how == "max")[0]
    return Without(found, unknown) if unknown else found


# ------------------------------------------------------------------ in words


def in_words(query: Query, table: Table | None = None) -> str:
    """Which rows they are, for the notes of a file and for the source under an answer. With the real names: it is read
    in Nexus alone."""
    table = table or table_of(query)
    said = [f"{table.by_id[f].head} {SAYS[op]} {' or '.join(values)}".strip() for f, op, values in query.where]
    if query.limit:
        by = query.sort.split("_", 1)[-1] if query.by or query.measures else query.sort
        f = table.by_id.get(by)
        ways = ("latest", "earliest") if f and f.kind in ("date", "month") else ("highest", "lowest")
        head = f.head if f else f"number of {table.noun[1]}"
        said.append(f"the {ways[not query.down]} {query.limit} by {head}" if query.sort else f"the first {query.limit}")
    return ", ".join(said)
