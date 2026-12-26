"""What every report shares (T110, R047, R048): which answers of the pages it can read, and what a report has to say of
itself. A report has no figure of its own: its rows are those of its page, asked for where the page asks, on the same
plan and the same months. It only says which of them, in which columns, and how they can be filtered and grouped."""

from __future__ import annotations

from collections.abc import Callable, Iterator, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date
from decimal import Decimal
from functools import cached_property
from typing import Any, Literal, Protocol

from engine.months import View

from ..buying import Do, actions, calls
from ..excel import Column, Sheet, material_sheet
from ..models import Batch, Receipt
from ..orders import order_rows
from ..periods import firsts_of
from ..steps import Answer, answers
from ..store import Line, cut, lines, shortages

type Row = Mapping[str, Any]


class Source:
    """The answers of the pages for one plan and one period, each asked for once and only when a report needs it.

    `skip`: so many months lie between that of the files and the first of these (T080). `end`: the month whose end
    somebody chose, for a report that looks at one (R052)."""

    def __init__(self, batch: Batch, months: int, skip: int = 0, end: date | None = None):
        self.batch, self.months, self.skip, self.end = batch, months, skip, end
        self.firsts = firsts_of(batch.cutoff, months, skip)
        self._once: dict[Any, Any] = {}

    def once[T](self, key: Any, make: Callable[[], T]) -> T:
        """What was worked out of these answers, for whoever asks for the same again. A failure is not kept."""
        if key not in self._once:
            self._once[key] = make()
        return self._once[key]

    @cached_property
    def lines(self) -> tuple[Line, ...]:
        """The materials of Material Explorer, in its order."""
        return lines(self.batch.pk, self.months, self.skip)

    @cached_property
    def orders(self) -> list[dict[str, Any]]:
        """The rows of MO Readiness."""
        return order_rows(self.batch, self.months, skip=self.skip)

    @cached_property
    def _found(self) -> dict[str, Answer]:
        return answers(self.batch, self.months, self.skip)

    @cached_property
    def suppliers(self) -> list[dict[str, Any]]:
        """Whom to call, as Procurement has them."""
        return calls(self.batch, self._found)

    @cached_property
    def actions(self) -> list[dict[str, Any]]:
        """The rows of Procurement, each with what Material Explorer says of its material."""
        rows = actions(self.batch, self.months, self._found, self.suppliers, self.skip)
        by_n = {x.n: x for x in self.lines}
        lots = Receipt.objects.filter(batch=self.batch, n__in={x["row"] for x in rows if x["row"]})
        says = dict(lots.values_list("n", "category"))
        return [x | {"line": by_n.get(x["n"]), "says": says.get(x["row"], "")} for x in rows]

    def under(self, action: Do) -> list[dict[str, Any]]:
        return [x for x in self.actions if x["action"] == action]

    @cached_property
    def _shortages(self) -> dict[str, Any]:
        return shortages(self.batch.pk, self.months, self.skip)

    @property
    def asks(self) -> tuple[list[dict[str, str]], dict[int, list[int]]]:
        """Which product groups and SEC items ask for a material, as Shortage Analysis filters by them: every pair that
        there is, and by the `n` of a material its places in that list."""
        return self._shortages["asks"], {x["n"]: x["asks"] for x in self._shortages["rows"]}

    @cached_property
    def sheet(self) -> tuple[list[Column], list[dict[str, Any]]]:
        """The Excel file of Shortage Analysis: its columns, and by their ids what stands in them, for each material
        that the page shows. From a later month on, as Material Explorer has that file (p20)."""
        by_n = {x.n: x for x in self.lines}
        return self.sheet_of([by_n[x["n"]] for x in self._shortages["rows"] if x["actions"]])

    def sheet_of(self, rows: Sequence[Line]) -> tuple[list[Column], list[dict[str, Any]]]:
        """The same of these materials."""
        view = View(self.firsts[0], self.months) if self.skip else None
        periods = {x.n: series for x, series in cut(self.batch, view)} if view else None
        columns, cells = material_sheet(self.batch, rows, self.months, view, periods)
        ids = [c.id for c in columns]
        return columns, [{"n": x.n, **dict(zip(ids, cells(x), strict=True))} for x in rows]


@dataclass(frozen=True, slots=True)
class Under:
    """What a cell says besides, in small letters under it: on the page it needs no width of its own. In the file it is
    a column beside that one, with what it `means` in the notes. Both only where a row has it. `of`: None where there
    is nothing to say. `says`: the words around it on the page."""

    head: str
    of: Callable[[Row], str | Decimal | None]
    means: str
    says: str = "{}"
    sheet: int = 13


@dataclass(frozen=True, slots=True)
class Col:
    """A column, on the page and in the file. `of` gives a text, a quantity or a day; None: the row does not have this;
    `UNKNOWN`: it has, and nobody knows it. A `month` is given by its first day."""

    id: str
    head: str
    of: Callable[[Row], Any]
    kind: Literal["text", "number", "date", "month"] = "text"
    width: int = 110  # on the page
    sheet: int = 13  # in the file
    means: str = ""
    hidden: bool = False  # until somebody chooses it: the others then stand side by side on a screen of 1440
    under: Under | None = None
    sorts: bool = True  # False: the rows cannot be put in the order of this one


@dataclass(frozen=True, slots=True)
class Filter:
    """One choice that leaves rows out and changes no figure in them (I05). By default it goes by the column of its
    name. `asks`: by who asks for the material; the quantities stay those of the whole plant then."""

    id: str
    label: str
    all: str
    asks: bool = False


@dataclass(frozen=True, slots=True)
class Group:
    """The column whose words stand over the rows. `turn`: in which order, when it is not that of the rows."""

    id: str
    label: str
    turn: Callable[[str], Any] | None = None


@dataclass(frozen=True, slots=True)
class Ask:
    """Which rows of a long report, and in which order: what stands on its page in place of a list of their keys."""

    text: str = ""
    chosen: Mapping[str, Sequence[str]] = field(default_factory=dict)  # by the name of a filter: any of these
    sort: Sequence[tuple[str, bool]] = ()  # columns, and whether the largest comes first
    group: str = ""


class Long(Protocol):
    """The rows of a report that are too many for a browser (T111). The server searches, filters, sorts and counts them
    as the page does with every other one, and gives them out in parts. In the file they are written row by row."""

    ask: Ask

    @property
    def every(self) -> int:
        """How many there are in these months, whatever is asked for."""

    @property
    def count(self) -> int:
        """How many of them are asked for."""

    @property
    def choices(self) -> Mapping[str, Sequence[str]]:
        """What each filter can say."""

    @property
    def groups(self) -> Mapping[str, int]:
        """How many rows stand under each heading, in the order of the headings."""

    def part(self, first: int, most: int) -> list[Row]: ...
    def all(self) -> Iterator[Row]: ...
    def beside(self) -> Sheet:
        """What the file has on a sheet of its own."""

    @property
    def said(self) -> str:
        """What is not here, in a sentence; empty when nothing is."""


@dataclass(frozen=True, slots=True)
class Report:
    id: str
    name: str
    one: str  # what a row is
    page: str  # where its figures stand
    noun: tuple[str, str]
    rows: Callable[[Source], Sequence[Row]] | None  # None: it is a `long` one
    key: Callable[[Row], int | str]
    opens: Literal["material", "supplier", "order", "action", ""]  # what a row leads to, if to anything
    target: Callable[[Row], str]  # the key of that, as the addresses of the pages have it
    columns: tuple[Col, ...]  # the first names what the row is about, and opens it
    filters: tuple[Filter, ...]
    groups: tuple[Group, ...]
    notes: tuple[tuple[str, str], ...]
    of: str = ""  # a ready-made view of this report (p19): it stands with it, and is no report beside it
    grouped: bool = True  # it opens under the first of its groups, or under none
    later: tuple[tuple[str, str], ...] = ()  # in place of its notes, where the months begin later than the files
    ends: bool = False  # it looks at one month end, which can be chosen (R052)
    by_month: Callable[[Source], tuple[Col, ...]] | None = None  # all its columns, where they follow the months
    long: Callable[[Source, Ask], Long] | None = None
    detail: Callable[[Row], Any] | None = None  # what is opened under a row of a long one
    whom: str = ""  # who has a use for it, in the list of the reports
    many: Callable[[Source], int] | None = None  # how many rows it has, where that is known without making them
    figures: str = ""  # where they come from, in place of the usual sentence

    def shown(self, source: Source) -> tuple[Col, ...]:
        return self.by_month(source) if self.by_month else self.columns

    def count(self, source: Source) -> int:
        if self.long:
            return self.long(source, Ask()).every
        return self.many(source) if self.many else len(self.rows(source))


# ------------------------------------------------------------------ the columns that several have

NO_CATEGORY, NO_COUNTRY = "Not known", "Country not named"


def of(name: str) -> Callable[[Row], Any]:
    return lambda x: x[name]


def category_of(x: Row) -> str:
    """As every page has it of what an open order asks for. Of a delivery that no order asks for, as its own file."""
    line: Line | None = x["line"]
    return (line and line.category) or x["says"] or NO_CATEGORY


def pair_of(x: Row) -> str:
    """A material, as the addresses of the pages have it."""
    return f"{x['code']}|{x['uom']}"


def last(none: str) -> Callable[[str], Any]:
    """By the alphabet, and those without one after the others."""
    return lambda said: (said == none, said.casefold())


CATEGORY = Col("category", "Category", category_of, width=160, sheet=26)
CODE = Col("code", "Material", of("code"), width=124, sheet=24)
NAME = Col("name", "Description", of("name"), width=230, sheet=48)
UNIT = Col("uom", "Unit", of("uom"), width=72, sheet=8)

BY_CATEGORY = Filter("category", "Category", "All categories")
BY_GROUP = Filter("group", "Product group", "All product groups")
BY_SEC = Filter("sec", "SEC item", "All SEC items")
WHO_ASKS = (replace(BY_GROUP, asks=True), replace(BY_SEC, asks=True))

PLANT_WIDE = ("Quantities", "Of the whole plant. A filter chooses which rows are here and never changes a quantity.")
