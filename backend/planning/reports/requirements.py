"""Requirements (T111, R050): each component line of an order, and what gives it its material. The figures are those
that the panel of an order and Material Plan read, `Need`, `Take` and `Receipt`; nothing is given out again.

A plan has more lines than a browser takes, so the database filters, sorts and counts them. What is said of an order or
of a material is compared here, as every list compares it (`planning.search`), and the database gets the numbers of
those that fit: there are some thousands of them, and more than a hundred thousand lines."""

from __future__ import annotations

import re
from collections import Counter, defaultdict, namedtuple
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from functools import cached_property, lru_cache
from typing import Any

from django.db import connection
from django.db.models import Count, F

from engine.model import Status
from engine.months import gap_at_start
from engine.rules import plain, rank

from ..excel import CONDITIONS, TWICE, UNCONFIRMED, UNKNOWN, Column, Condition, Sheet, known
from ..lists_excel import NO_GROUP, NO_SEC, NOT_NAMED, STATE, WHY
from ..models import Batch, Finding, Material, Need, Receipt, Take, Wait
from ..order import DIFFER, MISSING
from ..orders import UNREAD
from ..search import fold, wanted
from ..steps import in_period
from ..store import number
from .frame import (
    BY_CATEGORY,
    BY_GROUP,
    BY_SEC,
    NO_CATEGORY,
    Ask,
    Col,
    Filter,
    Group,
    Report,
    Row,
    Source,
    Under,
    last,
    of,
)

LATE, DATED = "Late, no date", "Dated"


@dataclass(slots=True)
class Of:
    """The order of a line."""

    n: int
    ref: str
    start: date
    sec: str
    group: str
    product: str
    so_line: str


@dataclass(slots=True)
class What:
    """The material of a line. Of a line that cannot be read, what its file says of it: `n` is below zero then."""

    n: int
    code: str
    uom: str
    name: str
    category: str
    fault: str = ""
    excluded: bool = False
    lacks: str = ""


_DIGITS = re.compile(r"(\d+)")


def _signs(text: str) -> tuple[tuple[int, int, str], ...]:
    """“2” before “10”, and capitals beside small letters: as the pages sort."""
    return tuple((0, int(x), "") if x.isdecimal() else (1, 0, x) for x in _DIGITS.split(fold(text)) if x)


def _places(said: Sequence[Any], key: Callable[[Any], Any]) -> list[int | None]:
    """In which turn each one comes. Those that say nothing have none, and come last."""
    turns = {key(v) for v in said if v != ""}
    turn = {k: i for i, k in enumerate(sorted(turns), start=1)}
    return [None if v == "" else turn[key(v)] for v in said]


def _in_turn(said: Iterable[str], none: str) -> list[str]:
    return sorted(said, key=lambda v: (v == none, _signs(v)))


def _turn_of(group: str) -> Callable[[str], Any]:
    """In which order its headings follow each other. Two that differ in capitals alone are two."""
    turn = next(g.turn for g in GROUPS if g.id == group)
    return turn or (lambda said: (_signs(said), said))


# What each column says, by whom it is said, so that an order or a material is looked at once and not at each line.
OF_ORDER: dict[str, Callable[[Of], Any]] = {
    "ref": lambda o: o.ref,
    "sec": lambda o: o.sec or NO_SEC,
    "start": lambda o: o.start,
    "product": lambda o: o.product,
    "soLine": lambda o: o.so_line,
    "group": lambda o: o.group or NO_GROUP,
}
OF_MATERIAL: dict[str, Callable[[What], Any]] = {
    "code": lambda m: m.code,
    "name": lambda m: m.name,
    "uom": lambda m: m.uom,
    "category": lambda m: m.category or NO_CATEGORY,
}
_GIVEN = "CASE WHEN m.unknown THEN NULL ELSE {} END"
# Only to put the rows in order: what they show is `gap_at_start`. A test holds the two together.
_GAP = "line.qty - line.from_stock - (line.from_dated - line.late)"
OF_LINE = {
    "qty": "line.qty",
    "stock": _GIVEN.format("line.from_stock"),
    "late": _GIVEN.format("line.from_overdue"),
    "dated": _GIVEN.format("line.from_dated"),
    "uncovered": _GIVEN.format("line.uncovered"),
    "gap": f"CASE WHEN m.unknown OR o.start < %(cutoff)s THEN NULL ELSE {_GAP} END",
}
GROUPS = (
    Group("state", "By state", list(STATE.values()).index),
    Group("code", "By material"),
    Group("category", "By category", last(NO_CATEGORY)),
)
FIGURES = ("n", "order_n", "material_n", "qty", "off", "from_stock", "from_overdue", "from_dated", "late", "uncovered",
           "status", "reason")  # fmt: skip


SELECTED = ", ".join(f"line.{x}" for x in FIGURES)
Figures = namedtuple("Figures", FIGURES)
type Given = tuple[Decimal, Receipt]  # a share of a delivery
AT_ONCE = 2000  # rows that are fetched together
# What a line says itself (`Need.reason`). “Uncovered” is its state; and where two totals differ `Lines.differ` says it.
REASONS = {str(r): said for r, said in WHY.items() if r not in ("uncovered", DIFFER)}


def _of_itself(m: What) -> str | None:
    """What a material says of each of its lines, before what one of them says."""
    if m.lacks:
        return m.lacks
    if m.excluded:
        return CONDITIONS[Condition.EXCLUDED]
    return REASONS[m.fault] if m.fault else None


def _deliveries(some: Sequence[Given]) -> str:
    """Each by the name that a supplier knows, with its share."""
    return ", ".join(f"{r.po or r.ref}: {plain(q)}" for q, r in some)


class Lines:
    """`frame.Long` of the component lines."""

    def __init__(self, source: Source, ask: Ask):
        self.source, self.ask, self.batch = source, ask, source.batch
        there = in_period(self.batch, source.months, source.skip)
        fields = there.exclude(start=None).values_list("n", "ref", "start", "sec", "group", "product", "so_line")
        orders = sorted((Of(*x) for x in fields), key=lambda o: (o.start, rank(o.ref) or (0, 0), o.ref))  # R004
        self.orders = {o.n: o for o in orders}
        self.no_start = there.filter(start=None).count()
        fields = Material.objects.filter(batch=self.batch).values_list(
            "n", "code", "uom", "name", "category", "fault", "excluded"
        )
        self.materials = {x[0]: What(*x) for x in fields}
        self.unread = self._unread()

    def _unread(self) -> list[tuple[int, int, int]]:
        """Component lines without a quantity, a unit, a code or a category are no needs, and are lines all the same
        (`order._lines`): the row of each, its order, and the number of what is known of it among the materials."""
        at = {o.ref: o.n for o in self.orders.values()}
        rows: dict[int, list[Finding]] = defaultdict(list)
        for f in Finding.objects.filter(batch=self.batch, kind__in=UNREAD).order_by("n"):
            if f.ref in at:
                rows[f.row].append(f)
        out = []
        for i, (row, lacks) in enumerate(rows.items(), start=1):
            first = lacks[0]
            said = f"It lacks its {' and its '.join(MISSING[f.kind] for f in lacks)}"
            self.materials[-i] = What(-i, first.code, "", first.detail, "", excluded=first.excluded, lacks=said)
            out.append((row, at[first.ref], -i))
        return out

    # ------------------------------------------------------------- what the database is asked

    def _asks(
        self, what: str, end: str = "", *, in_turn: bool = False, only: Iterable[int] | None = None
    ) -> tuple[str, dict[str, Any]]:
        """`what` of the lines that are asked for, each with its order and its material beside it. `only`: of these."""
        orders, materials = list(self.orders.values()), list(self.materials.values())
        where, given = [], {"batch": self.batch.pk, "cutoff": self.batch.cutoff}
        for name, values in self.ask.chosen.items():
            if name in OF_ORDER:
                orders = [o for o in orders if OF_ORDER[name](o) in values]
            elif name in OF_MATERIAL:
                materials = [m for m in materials if OF_MATERIAL[name](m) in values]
            else:
                where.append("line.status = ANY(%(state)s::text[])")
                given["state"] = [s.value for s, said in STATE.items() if said in values]
        for i, word in enumerate(fold(self.ask.text).split()):
            where.append(self._word(f"w{i}", word, given))
        if only is not None:
            where.append("line.n = ANY(%(only)s::int[])")
            given["only"] = list(only)
        # By the name of a column beside each order or each material: its kind, and what stands in it.
        of_order: dict[str, tuple[str, list]] = {
            "n": ("int", [o.n for o in orders]),
            "start": ("date", [o.start for o in orders]),
            "place": ("int", list(range(len(orders)))),
        }
        of_material: dict[str, tuple[str, list]] = {
            "n": ("int", [m.n for m in materials]),
            "unknown": ("bool", [bool(m.fault or m.lacks) for m in materials]),
            "says": ("bool", [_of_itself(m) is not None for m in materials]),
        }
        terms = []
        for i, (name, desc, key) in enumerate(self._turns() if in_turn else ()):
            if name in OF_ORDER:
                of_order[f"t{i}"] = "int", _places([OF_ORDER[name](o) for o in orders], key)
                term = f"o.t{i}"
            elif name in OF_MATERIAL:
                of_material[f"t{i}"] = "int", _places([OF_MATERIAL[name](m) for m in materials], key)
                term = f"m.t{i}"
            elif name == "state":
                given[f"t{i}"] = [s.value for s in sorted(STATE, key=lambda s: key(STATE[s]))]
                term = f"array_position(%(t{i})s::text[], line.status::text)"
            else:
                term = OF_LINE[name]
            terms.append(f"{term}{' DESC' if desc else ''} NULLS LAST")

        def beside(name: str, columns: Mapping[str, tuple[str, list]]) -> str:
            given.update({f"{name}_{c}": values for c, (_, values) in columns.items()})
            arrays = ", ".join(f"%({name}_{c})s::{kind}[]" for c, (kind, _) in columns.items())
            return f"unnest({arrays}) {name}({', '.join(columns)}) ON {name}.n"

        given |= {f"u_{i}": [x[i] for x in self.unread] for i in range(3)}
        if in_turn:
            end = f"ORDER BY {', '.join([*terms, 'o.place', 'line.n'])} {end}"
        # Every part of it is written in this file, and what somebody typed goes beside it.
        ask = f"""SELECT {what} FROM (
                SELECT {", ".join(FIGURES)} FROM planning_need WHERE batch_id = %(batch)s
                UNION ALL SELECT u.n, u.o, u.m, NULL, 0, NULL, NULL, NULL, NULL, NULL, '{Status.DATA}', ''
                FROM unnest(%(u_0)s::int[], %(u_1)s::int[], %(u_2)s::int[]) u(n, o, m)
            ) line
            JOIN {beside("o", of_order)} = line.order_n
            JOIN {beside("m", of_material)} = line.material_n
            {"WHERE " + " AND ".join(where) if where else ""} {end}"""  # noqa: S608
        return ask, given

    def _turns(self) -> Iterator[tuple[str, bool, Callable[[Any], Any]]]:
        """By what the rows are put in order, the first first: the headings, then the columns that were pressed."""
        if self.ask.group:
            yield self.ask.group, False, _turn_of(self.ask.group)
        for name, desc in self.ask.sort:
            yield name, desc, (lambda day: day) if name == "start" else _signs

    def _word(self, at: str, word: str, given: dict[str, Any]) -> str:
        """It stands in what is said of the order, of the material, of the state, or in the name of a delivery."""
        fits = wanted(word)
        given |= {
            f"{at}o": [o.n for o in self.orders.values() if fits(*(f(o) for k, f in OF_ORDER.items() if k != "start"))],
            f"{at}m": [
                m.n for m in self.materials.values() if fits(*(f(m) for f in OF_MATERIAL.values()), _of_itself(m) or "")
            ],
            f"{at}s": [s.value for s, said in STATE.items() if fits(said)],
            f"{at}r": [reason for reason, said in REASONS.items() if fits(said)],
            f"{at}n": [n for n, some in self.takes.items() if fits(_deliveries(some))]
            + (list(self.differ) if fits(WHY[DIFFER]) else []),
        }
        return (
            f"(line.order_n = ANY(%({at}o)s::int[]) OR line.material_n = ANY(%({at}m)s::int[]) "
            f"OR line.status = ANY(%({at}s)s::text[]) OR (NOT m.says AND line.reason = ANY(%({at}r)s::text[])) "
            f"OR line.n = ANY(%({at}n)s::int[]))"
        )

    def _select(self, what: str, end: str = "", **more: Any) -> list[tuple]:
        with connection.cursor() as c:
            c.execute(*self._asks(what, end, **more))
            return c.fetchall()

    # ------------------------------------------------------------- how many, and which there are

    @cached_property
    def _whole(self) -> Whole:
        b = self.batch
        return _whole(b.pk, b.written, self.source.months, self.source.skip)

    @property
    def every(self) -> int:
        return self._whole.count

    @cached_property
    def count(self) -> int:
        return self._select("count(*)")[0][0] if self.ask.text.split() or self.ask.chosen else self.every

    @property
    def choices(self) -> dict[str, list[str]]:
        """Of what the lines of these months are. A SEC item is one of a product group that is chosen."""
        groups = self.ask.chosen.get("group")
        orders = [self.orders[n] for n in self._whole.orders]
        inside = [o for o in orders if groups is None or OF_ORDER["group"](o) in groups]
        materials = [self.materials[n] for n in self._whole.materials]
        return {
            "state": [said for s, said in STATE.items() if s in self._whole.states],
            "category": _in_turn({OF_MATERIAL["category"](m) for m in materials}, NO_CATEGORY),
            "group": _in_turn({OF_ORDER["group"](o) for o in orders}, NO_GROUP),
            "sec": _in_turn({OF_ORDER["sec"](o) for o in inside}, NO_SEC),
        }

    @property
    def groups(self) -> dict[str, int]:
        by, out = self.ask.group, defaultdict(int)
        if by == "state":
            for status, count in self._select("line.status, count(*)", "GROUP BY 1"):
                out[STATE[status]] += count
        elif by:
            for n, count in self._select("line.material_n, count(*)", "GROUP BY 1"):
                out[OF_MATERIAL[by](self.materials[n])] += count
        return {said: out[said] for said in sorted(out, key=_turn_of(by))} if by else {}

    # ------------------------------------------------------------- the rows

    def part(self, first: int, most: int) -> list[Row]:
        found = [Figures(*x) for x in self._select(SELECTED, f"LIMIT {most:d} OFFSET {first:d}", in_turn=True)]
        takes = _takes(self.batch.pk, [x.n for x in found])
        return [self._row(x, takes) for x in found]

    def all(self) -> Iterator[Row]:
        """One after the other, and none is kept: together they would take more memory than the application has."""
        with connection.chunked_cursor() as c:
            c.execute(*self._asks(SELECTED, in_turn=True))
            while some := c.fetchmany(AT_ONCE):
                for x in some:
                    yield self._row(Figures(*x), self.takes)

    def _row(self, line: Figures, takes: Mapping[int, Sequence[Given]]) -> Row:
        m = self.materials[line.material_n]
        return {
            "n": line.n,
            "line": line,
            "order": self.orders[line.order_n],
            "material": m,
            "unknown": bool(m.fault or m.lacks),
            "takes": takes.get(line.n, ()),
            "why": _of_itself(m) or (WHY[DIFFER] if line.n in self.differ else REASONS.get(line.reason)),
            "cutoff": self.batch.cutoff,
        }

    @cached_property
    def differ(self) -> frozenset[int]:
        """The lines that are to be checked because the deliveries and the stock report differ, as their orders wait for
        it (R033): also one that is short of such a material, whichever total is the larger."""
        waits = Wait.objects.filter(batch=self.batch, order_n=F("via_n"), key__startswith=f"data:{DIFFER}:")
        return frozenset(waits.values_list("need_n", flat=True))

    @cached_property
    def takes(self) -> dict[int, list[Given]]:
        return _takes(self.batch.pk)

    @property
    def said(self) -> str:
        """Beside its rows, on the page and in the notes."""
        n = self.no_start
        if not n:
            return ""
        if n == 1:
            return "1 order without a Start is not here: nobody knows when it needs its materials."
        return f"{n:,} orders without a Start are not here: nobody knows when they need their materials."

    def beside(self) -> Sheet:
        """Each share of a delivery by itself, in the order of the lines."""
        lines = self._select(SELECTED, in_turn=True, only=self.takes)
        found = [self._row(Figures(*x), self.takes) for x in lines]
        rows = [[cell(x, q, r) for _, cell in SHARE] for x in found for q, r in x["takes"]]
        return Sheet("Sources", [column for column, _ in SHARE], rows, len(rows))


@dataclass(frozen=True, slots=True)
class Whole:
    """Of all lines of some months: how many, and whose, of what and in which state they are."""

    count: int
    orders: tuple[int, ...]
    materials: tuple[int, ...]
    states: tuple[str, ...]


@lru_cache(maxsize=4)
def _whole(batch_id: int, written: int, months: int, skip: int) -> Whole:
    """The rows of a plan stay as they are until it is `written` again, so what was counted of them stays good."""
    lines = Lines(Source(Batch.objects.get(pk=batch_id), months, skip), Ask())
    needs = Need.objects.filter(batch=batch_id, order_n__in=lines.orders)
    states = Counter({Status.DATA.value: len(lines.unread)} if lines.unread else {})
    orders, materials = {x[1] for x in lines.unread}, {x[2] for x in lines.unread}
    for order, status, count in needs.values_list("order_n", "status").annotate(count=Count("*")):
        orders.add(order)
        states[status] += count
    materials.update(needs.values_list("material_n", flat=True).distinct())
    return Whole(states.total(), tuple(orders), tuple(materials), tuple(states))


def _takes(batch_id: int, needs: Sequence[int] | None = None) -> dict[int, list[Given]]:
    """By the row of the need, what each delivery gives it."""
    found = Take.objects.filter(batch=batch_id, **({} if needs is None else {"need_n__in": needs})).order_by("n")
    found = list(found.values_list("need_n", "receipt_n", "qty"))
    lots = Receipt.objects.filter(batch=batch_id, n__in={r for _, r, _ in found})
    lots = {r.n: r for r in lots.only("n", "ref", "po", "supplier", "scheduled", "usable", "overdue")}
    out: dict[int, list[Given]] = defaultdict(list)
    for need, receipt, qty in found:
        out[need].append((qty, lots[receipt]))
    return dict(out)


# ------------------------------------------------------------------ what is said of a line


def _given(name: str) -> Callable[[Row], Any]:
    """What was given out. Of a material with a fault, and of a line that cannot be read, nobody knows it."""
    return lambda x: UNKNOWN if x["unknown"] else getattr(x["line"], name)


def _gap(x: Row) -> Any:
    return UNKNOWN if x["unknown"] else known(gap_at_start(x["line"], x["order"].start, x["cutoff"]))


def _from(x: Row) -> list[dict[str, Any]]:
    """What stands under a line when it is opened: where its material comes from, each part by itself."""
    if x["unknown"]:
        return []
    line = x["line"]
    out = [{"from": "stock", "qty": number(line.from_stock)}] if line.from_stock else []
    for q, r in x["takes"]:
        out.append(
            {
                "from": "late" if r.overdue else "dated",
                "qty": number(q),
                "po": r.po,
                "supplier": r.supplier,
                "transfer": r.ref,
                "row": r.n,
                "due": r.scheduled,
                "usable": None if r.overdue else r.usable,
            }
        )
    return [*out, {"from": "nothing", "qty": number(line.uncovered)}] if line.uncovered else out


SHARE: tuple[tuple[Column, Callable[[Row, Decimal, Receipt], Any]], ...] = (
    (Column("Order", 18), lambda x, q, r: x["order"].ref),
    (Column("Source Row", 10), lambda x, q, r: x["line"].n),
    (Column("Material", 24), lambda x, q, r: x["material"].code),
    (Column("Unit", 8), lambda x, q, r: x["material"].uom),
    (Column("Quantity"), lambda x, q, r: q),
    (Column("Late or Dated", 14), lambda x, q, r: LATE if r.overdue else DATED),
    (Column("PO", 14), lambda x, q, r: r.po or UNKNOWN),
    (Column("Supplier", 30), lambda x, q, r: r.supplier or NOT_NAMED),
    (Column("Transfer", 16), lambda x, q, r: r.ref or UNKNOWN),
    (Column("Row of the Transfer", 11), lambda x, q, r: r.n),
    (Column("Due"), lambda x, q, r: r.scheduled),
    (Column("Usable From"), lambda x, q, r: UNKNOWN if r.overdue else r.usable),
)

NOTES = (
    ("Scope", "Each raw material and consumable of each open order whose Start is in the period or before it, once and "
     "in the order of its order. Two equal lines of one order are two rows."),
    ("Quantities", "From stock, late, dated and uncovered add up to the need."),
    ("From stock", "Of the usable stock: on hand less the quality hold, given out by the turn of the orders."),
    ("Late, no date", f"{UNCONFIRMED}: deliveries whose day has passed. They are expected, and nobody knows the day."),
    ("Dated", "Deliveries on a known day, also those that come after the Start."),
    ("Uncovered", "What neither stock nor an open delivery gives."),
    ("Gap at Start", "What is missing on the day of the Start: neither a late delivery nor one that comes after it "
     "closes it. Not known where the Start was before the day of the files."),
    ("Deliveries", "Each PO with its share; the transfer where no PO is named. On the sheet “Sources” each stands by "
     "itself, with its transfer and its row in the file."),
)  # fmt: skip


def _of(who: str, name: str) -> Callable[[Row], Any]:
    say = (OF_ORDER if who == "order" else OF_MATERIAL)[name]
    return lambda x: say(x[who])


REQUIREMENTS = Report(
    id="requirements",
    name="Requirements",
    one="One material of one order, once",
    page="Material Plan, the panel of an order",
    whom="The planner who follows one figure to its source",
    noun=("requirement", "requirements"),
    rows=None,
    long=Lines,
    detail=_from,
    key=of("n"),
    opens="order",
    target=_of("order", "ref"),
    columns=(
        Col("ref", "Order", _of("order", "ref"), width=124, sheet=18,
            under=Under("Source Row", lambda x: Decimal(x["n"]), "The row of the line in the file of the orders.",
                        says="row {}", sheet=10)),
        Col("sec", "SEC item", _of("order", "sec"), width=76, sheet=18),
        Col("product", "Product", _of("order", "product"), width=180, sheet=44, hidden=True),
        Col("soLine", "Sales line", _of("order", "soLine"), width=92, sheet=16, hidden=True),
        Col("group", "Product group", _of("order", "group"), width=104, sheet=20, hidden=True),
        Col("start", "Start", _of("order", "start"), "date", 100),
        Col("code", "Material", _of("material", "code"), width=116, sheet=24),
        Col("name", "Description", _of("material", "name"), width=142, sheet=48),
        Col("qty", "Needs", lambda x: known(x["line"].qty), "number", 74,
            under=Under(TWICE, lambda x: x["line"].off or None,
                        "What the file asks for besides. It is written in another order too, and counts once.",
                        "{} taken off")),
        Col("stock", "From stock", _given("from_stock"), "number", 74, means="What the usable stock gives"),
        Col("late", LATE, _given("from_overdue"), "number", 74,
            means="What deliveries give whose day has passed. Nobody knows the new one"),
        Col("dated", DATED, _given("from_dated"), "number", 74, means="What deliveries on a known day give"),
        Col("uncovered", "Uncovered", _given("uncovered"), "number", 82,
            means="What neither stock nor an open delivery gives"),
        Col("gap", "Gap at Start", _gap, "number", 74, means="What is missing on the day of the Start"),
        Col("uom", "Unit", _of("material", "uom"), width=62, sheet=8),
        Col("state", "State", lambda x: STATE[x["line"].status], width=108, sheet=22,
            under=Under("Why", of("why"), "Why the line is to be checked, or what is said of its material.", sheet=40)),
        Col("deliveries", "Deliveries", lambda x: _deliveries(x["takes"]), width=114, sheet=30, sorts=False,
            means="Each PO with its share, the transfer where none is named"),
        Col("category", "Category", _of("material", "category"), width=160, sheet=26, hidden=True),
    ),
    filters=(Filter("state", "State", "All states"), BY_CATEGORY, BY_GROUP, BY_SEC),
    groups=GROUPS,
    grouped=False,
    notes=NOTES,
    later=(
        ("Scope", "Each raw material and consumable of each open order whose Start is in the period, once and in the "
         "order of its order. The orders that start before are left out, and what they took is gone from the stock."),
        *NOTES[1:],
    ),
)  # fmt: skip
