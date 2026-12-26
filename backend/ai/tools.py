"""What the provider may ask Nexus for while it answers. Each of these reads, and changes nothing: what a person has to
decide comes back as a proposal, and only their own press carries it out.

What goes out passes through the ledger, cell by cell: a figure with its symbol, a name as its symbol alone.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date
from decimal import Decimal
from functools import cached_property
from typing import Any

from django.utils import timezone

from planning.excel import UNKNOWN
from planning.models import Idle, Material, Order, Receipt, Site, User
from planning.order import order_detail
from planning.reports.frame import Source
from planning.search import typed, wanted

from .ledger import KINDS, Ledger, bare_symbol, lines_of, plain
from .looks import OF_WORD, of_field, rank
from .names import ARABIC, Names, hidden, of_excluded, of_files, of_kept, of_people
from .query import (
    HOWS,
    OPS,
    UNIT,
    Found,
    Out,
    Query,
    Refused,
    Without,
    bare,
    called_otherwise,
    in_order,
    in_words,
    run,
    source_of,
)
from .tables import IN_BRACKETS, NAMELESS, TABLES

READ_MOST = 25  # rows of an answer that go out
LOOKED_MOST = 12  # of one table, where a thing is looked at in several
FOUND_MOST = 8  # of each kind
PARTS_OF_ALL = ("ring", "area", "stacked", "lying_stacked")  # charts
POINTS_MOST = 24  # of a chart
SERIES_MOST = 6  # of one that is split
CHARTS = ("bars", "stacked", "line")
PERIODS_MOST = 6  # different ones for one question: each is a whole reading of the plan, and stays in memory


@dataclass
class Desk:
    """Everything one question needs: who asks, on which plan, and what was said and shown so far."""

    user: User
    site: Site
    ledger: Ledger
    sources: dict[tuple[int, str], Source] = field(default_factory=dict)
    answers: dict[Query, Found] = field(default_factory=dict)
    learnt: list[Names] = field(default_factory=list)  # of set-ups that were read
    looks_at: str = ""  # the symbol of the order whose panel is read: its figures come from there

    @property
    def batch(self):
        return self.site.active

    def source(self, query: Query) -> Source:
        """The rows of a page are worked out once for each period, however often they are asked for."""
        key = query.months, query.start
        if key not in self.sources:
            if len(self.sources) >= PERIODS_MOST:
                raise Refused(f"One question reads the plan for {PERIODS_MOST} different periods at most.")
            self.sources[key] = source_of(self.site, query)
        return self.sources[key]

    def ask(self, query: Query) -> Found:
        """The same is asked again for the chart of a set, for its file and for each figure beside it."""
        if query not in self.answers:
            self.answers[query] = run(query, self.source(query))
        return self.answers[query]

    def said(self, text: str) -> str:
        """What a file says, in which a code or a supplier can stand, too. It names no account."""
        return self.ledger.text(hidden(text, [*self._files, self._excluded], self.ledger))

    def known(self, text: str) -> str:
        """What a person wrote, now or in a set-up, with a symbol for every name, people too."""
        return hidden(text, self.names, self.ledger)

    def learns(self, names: Sequence[Sequence[str]]) -> None:
        """Names that a set-up was kept with: the plan may not have them any more."""
        if names:
            self.learnt.append(of_kept(names))

    @property
    def names(self) -> list[Names]:
        return [*self._files, self._excluded, self._people, self._given, *self.learnt]

    @cached_property
    def _files(self) -> list[Names]:
        return of_files(self.batch)

    @cached_property
    def _excluded(self) -> Names:
        return of_excluded()

    @cached_property
    def _people(self) -> Names:
        return of_people()

    @cached_property
    def _given(self) -> Names:
        """Those of this conversation, whatever plan they came from."""
        letters = {kind: letter for letter, kind in KINDS.items() if kind not in ("report", "page")}
        return of_kept([letters[x["kind"]], x["label"]] for x in self.ledger.names.values() if x["kind"] in letters)

    @cached_property
    def today(self) -> date:
        return timezone.localdate()


# ------------------------------------------------------------------ a table, as it goes out


def told(desk: Desk, found: Found, most: int = READ_MOST) -> str:
    """The set with its symbol, then its columns, then its rows."""
    ledger = desk.ledger
    symbol = ledger.keep(found.query.kept())
    noun = found.table.noun[1] if not found.query.by and not found.query.measures else "rows"
    total = ledger.figure(found.total, "number", f"Number of {noun}", source=symbol)
    said = [f"Set {symbol}: {total} {noun}" + (f", the first {most} are here" if len(found.rows) > most else "")]
    if not found.rows:
        return said[0]
    unit_at = found.at(UNIT)
    rows = [[c.id for c in found.columns]]
    for row in found.rows[:most]:
        unit = row[unit_at] if unit_at is not None else ""
        about = _about(found.columns, row)
        rows.append([_cell(desk, c, v, unit, about, symbol) for c, v in zip(found.columns, row, strict=True)])
    return "\n".join([*said, lines_of(rows)])


def _about(columns: Sequence[Out], row: Sequence[Any]) -> str:
    """What a figure is of, for whoever points at it in the answer: the names that stand in its row."""
    said = []
    for c, v in zip(columns, row, strict=True):
        names = c.field and not c.how and c.id != UNIT and (c.field.hides or c.kind == "month")
        if names and v not in (None, "", UNKNOWN):
            said.append(plain(v))
    return ", ".join(map(str, said))


def _cell(desk: Desk, c: Out, value: Any, unit: str, about: str, source: str) -> str:
    ledger, without = desk.ledger, 0
    if isinstance(value, Without):
        value, without = value.value, value.rows
    if value is UNKNOWN:
        return "not known"
    if value is None or value == "":
        return "-"
    if isinstance(value, str):
        f = c.field
        if f and f.hides and value not in NAMELESS:
            return ledger.name(f.hides, value, **({"uom": unit} if f.hides == "M" else {}))
        return desk.said(f.sent(value) if f else value)
    of = f"{c.head}{f', {about}' if about else ''}"
    return ledger.figure(value, c.kind, of, unit if c.quantity else c.unit, source, without)


# ------------------------------------------------------------------ what can be asked


def ask_table(desk: Desk, given: Mapping[str, Any]) -> str:
    query = query_of(desk, given)
    found = desk.ask(query)
    if not found.fits:
        called_otherwise(query, desk.source(query), desk.said)
    return told(desk, found)


def query_of(desk: Desk, given: Mapping[str, Any]) -> Query:
    table = TABLES.get(given["table"])
    if table is None:
        raise Refused(f"There is no table “{given['table']}”.")
    where = []
    for x in given["where"]:
        f = table.by_id.get(x["column"])
        values = [_real(desk, v) if f and f.hides else v for v in x["values"]]
        where.append((x["column"], x["op"], tuple(values)))
    return Query(
        table=table.id,
        where=tuple(where),
        by=tuple(given["group_by"]),
        measures=tuple((m["how"], m["column"]) for m in given["measures"]),
        show=tuple(given["columns"]),
        sort=given["sort_by"],
        down=given["largest_first"],
        limit=max(0, given["limit"]),
        months=given["months"],
        start=given["from_month"],
    )


def _real(desk: Desk, said: str) -> str:
    """The name behind a symbol. A word in its place is what the person typed, or what the provider made up."""
    if there := desk.ledger.named(said):
        return _whole(there, said)["label"]
    if said in NAMELESS:
        return said
    raise Refused(f"“{said}” is no symbol that was given. Use find first, and filter by the symbol it gives.")


def _whole(there: dict[str, Any], symbol: str) -> dict[str, Any]:
    if there.get("part"):
        raise Refused(f"Several are called “{symbol}”. Use find with it, and take the one that is meant.")
    return there


def find(desk: Desk, given: Mapping[str, Any]) -> str:
    """By a code, a reference, a supplier or words of a description, also where only a part of it was typed."""
    text = given["text"]
    if len(typed(text)) < 2:
        raise Refused("Search for two letters at least.")
    if there := desk.ledger.named(text):
        text = there["label"]
    fits, batch, ledger = wanted(text), desk.batch, desk.ledger
    out = []

    def some(title: str, rows: list[tuple[str, ...]]) -> None:
        if rows:
            many = ledger.figure(len(rows), "number", title)
            out.append(f"{title}: {many}" + (f", the first {FOUND_MOST} are here" if len(rows) > FOUND_MOST else ""))
            out.append(lines_of(rows[:FOUND_MOST]))

    for title, table in (("Materials", Material), ("Materials in stock that no open order asks for", Idle)):
        found = table.shown.filter(batch=batch).order_by("n").values_list("code", "name", "uom")
        found = [x for x in found if fits(x[0], x[1])]
        some(title, _lazy(found, lambda x: (ledger.name("M", x[0], uom=x[2], name=x[1]), _words_of(desk, x), x[2])))
    refs = Order.objects.filter(batch=batch).values_list("ref", "product")
    some("Orders", _lazy([x for x in refs if fits(x[0], x[1])],
                         lambda x: (ledger.name("O", x[0]), desk.said(IN_BRACKETS.sub("", x[1])))))  # fmt: skip
    for title, letter, column in (("Suppliers", "S", "supplier"), ("Purchase orders", "P", "po"),
                                  ("Transfers", "T", "ref")):  # fmt: skip
        names = Receipt.shown.filter(batch=batch).values_list(column, flat=True).distinct()
        some(title, _lazy(sorted(x for x in names if x and fits(x)), lambda x, k=letter: (ledger.name(k, x),)))
    secs = Order.objects.filter(batch=batch).values_list("sec", flat=True).distinct()
    some("SEC items", _lazy(sorted(x for x in secs if x and fits(x)), lambda x: (ledger.name("K", x),)))
    return "\n".join(out) or "Nothing in the plan is called that."


def _lazy(found: list[Any], row: Callable[[Any], tuple[str, ...]]) -> list[tuple[str, ...]]:
    """A symbol only for what goes out, and the others counted."""
    return [row(x) if i < FOUND_MOST else () for i, x in enumerate(found)]


def _words_of(desk: Desk, x: Sequence[str]) -> str:
    """What a material is, without its code, which can stand there once more."""
    return desk.said(x[1].replace(x[0], "").strip() or "-")


# ------------------------------------------------------------------ one thing, with all that Nexus says of it


def look_at(desk: Desk, given: Mapping[str, Any]) -> str:
    there = desk.ledger.named(given["symbol"])
    if there is None:
        raise Refused(f"“{given['symbol']}” is no symbol that was given. Use find first.")
    _whole(there, given["symbol"])
    if there["kind"] == "order":
        return _order(desk, there["label"])
    looks = {
        "material": (("materials", "code"), ("projection", "code"), ("meeting", "code")),
        "supplier": (("meeting", "supplier"),),
        "po": (("meeting", "po"),),
        "transfer": (("meeting", "transfer"),),
        "sec": (("readiness", "sec"),),
    }.get(there["kind"])
    if looks is None:
        raise Refused("Nexus keeps nothing about that.")
    out = []
    for table, column in looks:
        shown = tuple(f.id for f in TABLES[table].fields)
        found = desk.ask(Query(table=table, where=((column, "is", (there["label"],)),), show=shown))
        out.append(f"{TABLES[table].page}. {TABLES[table].one}.\n{told(desk, found, LOOKED_MOST)}")
    idle = Idle.shown.filter(batch=desk.batch, code=there["label"]) if there["kind"] == "material" else ()
    for x in idle:
        on_hand = _figure(desk, x.on_hand, "On hand", x.uom)
        out.append(f"In stock in {desk.ledger.text(x.uom)}, and no open order asks for it in this unit: {on_hand}")
    return "\n\n".join(out)


# The names that the panel of an order has for them, and what each is.
_HIDDEN = {"code": "M", "material": "M", "ref": "O", "supplier": "S", "po": "P", "transfer": "T", "sec": "K",
           "via": "O", "above": "O"}  # fmt: skip
_LEFT = {"key", "row", "n", "soLine", "excluded", "parentN", "file", "note", "twiceWith", "held", "why"}
_NOTHING = {"stock", "overdue", "dated", "late", "missing", "leftOut"}  # said only where there is some
# Words of the panel that name nobody. One that stands in neither list may, and is left out.
_OPEN = {"product", "name", "group", "uom", "state", "status", "kind", "cause", "next", "secFrom"}
_PLAIN = {"days": "days", "lateDays": "days"}


def _order(desk: Desk, ref: str) -> str:
    n = Order.objects.filter(batch=desk.batch, ref=ref).order_by("n").values_list("n", flat=True).first()
    detail = order_detail(desk.batch, n, desk.today) if n is not None else None
    if detail is None:
        raise Refused("This order is not in the plan.")
    detail = {k: v for k, v in detail.items() if k in ("order", "todo", "lines", "noStart", "parts", "partOf")}
    meaning = (
        "The panel of one order. todo: what holds it and what to ask for, the most severe first (buy: stock and open "
        "deliveries do not cover it; confirm: a late delivery without a new day; advance: a delivery that comes too "
        "late; check: data to be put right in Odoo); by: the last day it may arrive. lines: its materials, with what "
        "covers each: stock, overdue deliveries, dated deliveries, and what is missing. What is 0 or no is left out."
    )
    desk.looks_at = desk.ledger.name("O", ref)
    return f"{meaning}\n" + "\n".join(_said(desk, detail, "", ref))


def _said(desk: Desk, value: Any, name: str, about: str, unit: str = "") -> list[str]:
    """An answer of a page, line by line, with what names a thing behind its symbol."""
    if isinstance(value, Mapping):
        unit = value.get("uom") or unit
        about = str(value.get("code") or value.get("material") or about)
        flat, deep = [], []
        for k, v in value.items():
            if k in _LEFT or (isinstance(v, str) and k not in _OPEN and k not in _HIDDEN):
                continue
            if v is False or v in (None, "", [], {}) or (k in _NOTHING and v == 0):
                if v is None and k in ("ready", "start", "need", "missing", "qty"):
                    flat.append(f"{k}: not known")
                continue
            if isinstance(v, (Mapping, list)):
                if some := _said(desk, v, k, about, unit):
                    deep += [f"{k}:", *(f"  {x}" for x in some)]
            else:
                flat.append(f"{k}: {_one(desk, k, v, about, unit)}")
        return [*(["; ".join(flat)] if flat else []), *deep]
    if isinstance(value, list):
        out = []
        for x in value[:READ_MOST]:
            some = _said(desk, x, name, about, unit)
            out += [f"- {some[0]}", *(f"  {y}" for y in some[1:])] if some else []
        if len(value) > READ_MOST:
            out.append(f"and {desk.ledger.figure(len(value) - READ_MOST, 'number', f'More {name}')} more")
        return out
    return [_one(desk, "ref" if name in ("noStart",) else name, value, about, unit)]


def _one(desk: Desk, name: str, value: Any, about: str, unit: str) -> str:
    if isinstance(value, bool):
        return "yes" if value else "no"
    if isinstance(value, str):
        if letter := _HIDDEN.get(name):
            return desk.ledger.name(letter, value) if value not in NAMELESS else value
        return desk.said(IN_BRACKETS.sub("", value))
    if isinstance(value, date):
        return desk.ledger.figure(value, "date", f"{name}, {about}", source=desk.looks_at)
    return desk.ledger.figure(value, "number", f"{name}, {about}", _PLAIN.get(name, unit), desk.looks_at)


def _figure(desk: Desk, value: Any, of: str, unit: str) -> str:
    return "not known" if value is None else desk.ledger.figure(value, "number", of, unit)


def told_whole(desk: Desk, places: Mapping[str, Mapping[str, Any]]) -> dict[str, dict[str, Any]]:
    """A material goes out as its symbol alone. The person reads its description too, and its link needs the unit. An
    order has its state, for the sign beside it."""
    refs = [x["label"] for x in places.values() if x.get("kind") == "order"]
    states = dict(Order.objects.filter(batch=desk.batch, ref__in=refs).values_list("ref", "status")) if refs else {}
    codes = [x["label"] for x in places.values() if x.get("kind") == "material"]
    found: dict[str, list[tuple[str, str]]] = {}
    for table in (Material, Idle):
        rows = table.shown.filter(batch=desk.batch, code__in=codes)
        for code, name, uom in rows.values_list("code", "name", "uom"):
            found.setdefault(code, []).append((name, uom))
    out = {}
    for symbol, x in places.items():
        there = found.get(x["label"], []) if x.get("kind") == "material" else []
        whole = {"name": there[0][0]} | x if there else {**x}
        units = {uom for _, uom in there}
        if len(units) == 1:
            whole["uom"] = there[0][1]
        elif units:  # counted in two of them: the person chooses, whichever was spoken of first
            whole.pop("uom", None)
        if x.get("kind") == "order" and x["label"] in states:
            whole["state"] = states[x["label"]]
        out[symbol] = whole
    return out


# ------------------------------------------------------------------ figures out of figures


def work_out(desk: Desk, given: Mapping[str, Any]) -> str:
    """The provider never does a sum of its own, so it can ask for one."""
    how, symbols = given["how"], [bare_symbol(x) for x in given["figures"]]
    figures = [desk.ledger.figures.get(x) for x in symbols]
    if missing := [x for x, f in zip(symbols, figures, strict=True) if f is None]:
        raise Refused(f"These figures were never given: {', '.join(missing)}.")
    kinds, units = {f["kind"] for f in figures}, {f["unit"] for f in figures}
    without = sum(f.get("without", 0) for f in figures)  # what is made of a total that is not complete is not either
    if how == "days_between":
        if len(figures) != 2 or kinds != {"date"}:
            raise Refused("days_between takes two days.")
        first, then = (date.fromisoformat(f["value"]) for f in figures)
        return desk.ledger.figure((then - first).days, "number", _of(how, figures), "days", without=without)
    if kinds != {"number"}:
        raise Refused(f"{how} takes numbers.")
    if len(units) > 1:
        raise Refused(f"These are in different units ({', '.join(sorted(units))}), and are never put together.")
    values, unit = [Decimal(str(f["value"])) for f in figures], units.pop()
    if how == "sum":
        return desk.ledger.figure(sum(values), "number", _of(how, figures), unit, without=without)
    if len(values) != 2:
        raise Refused(f"{how} takes two figures.")
    a, b = values
    if how == "difference":
        return desk.ledger.figure(a - b, "number", _of(how, figures), unit, without=without)
    if b == 0:
        raise Refused("The second figure is 0, so there is no share of it.")
    return desk.ledger.figure(round(a / b * 100, 1), "number", _of(how, figures), "%", without=without)


def _of(how: str, figures: Sequence[Mapping[str, Any]]) -> str:
    joint = {"sum": " + ", "difference": " − ", "percent": " of ", "days_between": " to "}[how]
    return joint.join(f["of"] for f in figures)


# ------------------------------------------------------------------ what an answer shows


def in_english(said: str) -> str:
    """The owner's rule (25 December 2026): all that Nexus shows or makes is in English. Only an answer is in the
    language of its question, and a message for a supplier who reads Arabic."""
    if ARABIC.search(said):
        raise Refused(
            "All that Nexus makes is in English, whatever the language of the question. Write this in English."
        )
    return said


def set_of(desk: Desk, symbol: str) -> Query:
    there = desk.ledger.sets.get(bare_symbol(symbol))
    if there is None or "table" not in there:
        raise Refused(f"There is no set “{symbol}”. Ask a table first.")
    return Query.of(there)


def draw(desk: Desk, given: Mapping[str, Any]) -> str:
    """The provider says which columns; every point is put in by Nexus, from the set as it was asked for."""
    chart = chart_of(desk, set_of(desk, given["set"]), given | {"title": in_english(given["title"])})
    symbol = desk.ledger.show("c", chart | {"set": bare_symbol(given["set"])})
    return f"{symbol} is drawn. Put [[{symbol}]] on a line of its own where it belongs."


def in_time(found: Found, labels: str) -> Found:
    """Time runs from left to right in a chart, however its rows are sorted."""
    by = next((i for i, c in enumerate(found.columns) if c.id == labels and c.kind in ("date", "month")), None)
    return found if by is None else replace(found, rows=in_order(found.rows, lambda row: row[by], down=False))


def chart_of(desk: Desk, query: Query, given: Mapping[str, Any]) -> dict[str, Any]:
    return drawn(desk.ask(query), given)


def drawn(found: Found, given: Mapping[str, Any], most: int = POINTS_MOST) -> dict[str, Any]:
    """`most`: so many points it may have."""
    query = found.query
    at = {c.id: i for i, c in enumerate(found.columns)}
    split = given.get("split", "")
    if strange := [x for x in (given["labels"], *given["values"], *filter(None, [split])) if x not in at]:
        raise Refused(f"The set has no column {', '.join(strange)}. It has: {', '.join(at)}.")
    if not given["values"] or any(found.columns[at[x]].kind != "number" for x in given["values"]):
        raise Refused("Only columns of numbers can be drawn as values.")
    if not found.rows:
        raise Refused("The set is empty: there is nothing to draw.")
    units = {unit_of(found, row, x) for row in found.rows for x in given["values"]}
    if len(units) > 1:
        raise Refused("One chart has one unit. Filter the set by one uom, or draw a column that is a number of rows.")
    label = found.columns[at[given["labels"]]]
    found = in_time(found, label.id)
    if split:
        labels, series = _split(found, at, given["labels"], given["values"], split)
    else:
        labels = [row[at[given["labels"]]] for row in found.rows]
        series = [{"id": x, "name": found.columns[at[x]].head, "look": _look(found.columns[at[x]]),
                   "values": [_point(row[at[x]]) for row in found.rows]} for x in given["values"]]  # fmt: skip
    if len(labels) > most:
        raise Refused(f"A chart has {most} points at most. Ask for fewer rows, with a limit or by groups.")
    if given["kind"] in PARTS_OF_ALL and any(v is not None and v < 0 for x in series for v in x["values"]):
        raise Refused(f"A {given['kind']} chart shows parts of a whole, and one of these is below 0. Draw bars.")
    # One series over the states of Nexus wears their colours.
    looks = [OF_WORD.get(x, "") if isinstance(x, str) else "" for x in labels]
    without = sum(v.rows for row in found.rows for x in given["values"] if isinstance(v := row[at[x]], Without))
    return {
        "title": given["title"],
        "kind": given["kind"],
        "unit": units.pop(),
        "by": label.id,
        "labels": [plain(x) if x not in (None, UNKNOWN) else "Not known" for x in labels],
        "labelKind": label.kind,
        "looks": looks if len(series) == 1 and all(looks) else None,
        "series": series,
        "about": ". ".join(x for x in (in_words(query, found.table), not_drawn(without)) if x),
    } | ({"without": without} if without else {})


def not_drawn(rows: int) -> str:
    """Under a chart whose totals are not complete."""
    return (
        f"Not in the chart: {rows:,} {'row whose figure is' if rows == 1 else 'rows whose figures are'} not known"
        if rows
        else ""
    )


def _split(
    found: Found, at: Mapping[str, int], by: str, values: Sequence[str], split: str
) -> tuple[list[Any], list[dict[str, Any]]]:
    """One column of numbers told apart by the words of another: the orders of each month, by their state."""
    if len(values) != 1:
        raise Refused("With split a chart has one column of values.")
    cells: dict[tuple[Any, Any], Any] = {}
    for row in found.rows:
        key = row[at[by]], row[at[split]]
        if key in cells:
            raise Refused(f"Group the set by {by} and {split} alone: a pair of them stands in several rows.")
        cells[key] = row[at[values[0]]]
    labels = [*dict.fromkeys(k for k, _ in cells)]
    words = [*dict.fromkeys(w for _, w in cells)]
    if len(words) > SERIES_MOST:
        raise Refused(f"A chart is split into {SERIES_MOST} at most, and “{split}” has {len(words)}. Filter the set.")
    words.sort(key=lambda w: rank(w) if isinstance(w, str) else 99)
    c = found.columns[at[values[0]]]
    none = 0 if c.how in ("count", "different", "sum") else None  # nothing there, and not: not known
    out = []
    for w in words:
        name = str(plain(w)) if w not in (None, "", UNKNOWN) else "Not known"
        out.append({"id": name, "name": name, "look": OF_WORD.get(name, ""),
                    "values": [_point(cells.get((k, w), none)) for k in labels]})  # fmt: skip
    return labels, out


def _look(c: Out) -> str:
    return of_field(c.field.id) if c.quantity else ""


def unit_of(found: Found, row: Sequence[Any], name: str) -> str:
    c = next(c for c in found.columns if c.id == name)
    if c.quantity:
        at = found.at(UNIT)
        return "" if at is None else row[at]
    return c.unit


def _point(value: Any) -> Any:
    value = bare(value)
    return None if value is UNKNOWN else plain(value)


# ------------------------------------------------------------------ how they are offered


def a_tool(name: str, description: str, **properties: Any) -> dict[str, Any]:
    return {
        "name": name,
        "description": description,
        "strict": True,
        "input_schema": {
            "type": "object", "properties": properties, "required": [*properties], "additionalProperties": False,
        },
    }  # fmt: skip


def a_text(description: str, **more: Any) -> dict[str, Any]:
    return {"type": "string", "description": description, **more}


def a_list(description: str, items: Mapping[str, Any] | None = None) -> dict[str, Any]:
    return {"type": "array", "items": items or {"type": "string"}, "description": description}


def an_object(**properties: Any) -> dict[str, Any]:
    return {"type": "object", "properties": properties, "required": [*properties], "additionalProperties": False}


ASKED = {
    "table": a_text("Which table", enum=[*TABLES]),
    "where": a_list(
        "Which rows. All of these hold. Empty: every row",
        an_object(
            column=a_text("A column of the table"),
            op=a_text("How it is compared", enum=[*OPS]),
            values=a_list("One of these. A symbol for what is hidden (M1), a day as 2026-12-31, a month as 2027-01, a "
                         "number without its unit. Empty for known and not_known"),
        ),
    ),
    "columns": a_list("Which columns to show, when the rows are not grouped. Empty: the first eight"),
    "group_by": a_list("Columns whose equal values make one row. Empty: no groups"),
    "measures": a_list(
        "What to work out for each group, or for all rows together when there is no group. Empty: the rows themselves",
        an_object(how=a_text("What", enum=[*HOWS]), column=a_text("Of which column. Empty for count")),
    ),
    "sort_by": a_text("A column of what comes back. A measure is called sum_qty, max_days, count. Empty: as they are"),
    "largest_first": {"type": "boolean", "description": "Or the smallest and earliest first"},
    "limit": {"type": "integer", "description": "How many rows; 0: all"},
    "months": {"type": "integer", "description": "How many months the plan is read for, 1 to 12. As on the page: 6"},
    "from_month": a_text("The first of them, as 2027-01. Empty: the month of the files"),
}  # fmt: skip

SPLIT = ("Else empty. A column whose words become the series, such as state for the orders of each month by state: "
         "then the set is grouped by labels and split, and values is one column")  # fmt: skip

TOOLS = [
    a_tool("find", "Finds orders, materials, suppliers, purchase orders and SEC items by a part of their name or of a "
          "description, and gives their symbols. Only for what the person typed that is not a symbol yet.",
          text=a_text("What to look for, as the person typed it")),
    a_tool("look_at", "Everything Nexus says of one thing. An order: what holds it, what to do about it and until "
          "when, and each of its materials. A material: its stock, its months and what is to be done. A supplier, a "
          "purchase order or a transfer: its open actions. A SEC item: its orders.",
          symbol=a_text("Such as O1, M2 or S1")),
    a_tool("ask_table", "Rows of a table, or totals of them. Nexus adds up, compares and sorts; quantities of "
          "different units are kept apart by themselves.", **ASKED),
    a_tool("work_out", "A figure out of figures that were given. Never do a sum yourself.",
          how=a_text("percent: the first as a share of the second. difference: the first less the second",
                    enum=["sum", "difference", "percent", "days_between"]),
          figures=a_list("Their symbols, such as a4")),
    a_tool("draw", "A chart of a set. Use it when the person asks for one, or when six figures or more follow "
          "each other in time.",
          set=a_text("The set, such as d1"), title=a_text("A few words, without figures"),
          kind=a_text("line: over months. stacked: parts of a whole", enum=[*CHARTS]),
          labels=a_text("The column whose values stand along the axis"),
          values=a_list("One to four columns of numbers, all in one unit"),
          split=a_text(SPLIT)),
]  # fmt: skip

DO: dict[str, Callable[[Desk, Mapping[str, Any]], str]] = {
    "find": find, "look_at": look_at, "ask_table": ask_table, "work_out": work_out, "draw": draw,
}  # fmt: skip
