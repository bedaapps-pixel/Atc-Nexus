"""The reports changed by words (T152), one step after the other before the eyes of the person: what they are called,
their columns, order, headings and rows, figures and charts over the table, colours and bars; one taken off the list,
and one brought back. And one built from nothing (T153): a set, which is a question to one table of Nexus, becomes a
report of its own (`report_new.py`), and is changed like the others from then on. Where a report is taken off and
another one built in its place, the old one leaves the list last: whoever stops the steps has at least one of them.

What the provider asks for is worked out here first, on a copy and as a whole, so that nothing begins that cannot be
shown to its end. Each part becomes a step of the run (`steps.py`), and what the step does is kept beside the answer,
where no page sees it: the page only says to which step it has come (`carry_out`). It is theirs alone, and `Undo` on
the page takes the whole request back (`team/my_reports.py`).

No figure of a report comes from the provider. It says what is to be counted, `report_look.py` counts it. A number in
a limit or in a title is one that the person typed, zero, or the day of the files, and never one that sounded right.
"""

from __future__ import annotations

import re
import unicodedata
import uuid
from collections.abc import Callable, Iterable, Mapping, Sequence
from copy import deepcopy
from dataclasses import replace
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from itertools import pairwise
from typing import Any

from django.db import transaction

from ahead.said import MONTHS
from planning.kept import mine
from planning.lists_excel import ORIGIN
from planning.models import User
from planning.reports import FLAT, REPORTS, named, one_at_a_time
from planning.reports.frame import Ask as Asked
from planning.reports.frame import Report, Row
from planning.search import typed
from planning.web import Stop
from team import my_reports
from team.my_reports import Look, State, is_own

from . import makes
from .boards import drawn_as, kinds_of
from .ledger import LINK, SYMBOL, bare_symbol
from .looks import OF_WORD
from .models import Ask
from .names import in_words as names_in
from .query import CHOICES_MOST, HOWS, OPS, UNIT, Query, Refused, number_of, rows_of, test_of
from .report_look import (
    BARS_MOST,
    CHARTS_MOST,
    COUNTED,
    FIGURES_MOST,
    FILES,
    IN_UNITS,
    LONG_MOST,
    MONTH,
    NO_NUMBERS,
    RULES_MOST,
    TONES,
    Seen,
    called,
    in_turn,
    other_table,
    sorted_in_words,
)
from .report_new import Built, an_id, base_of, built, days_of, query_of
from .reports import name_of
from .steps import Walk, begins
from .tables import NAMELESS, TABLES, Field, Table, is_sent
from .tools import Desk, a_list, a_text, a_tool, an_object, set_of
from .unnamed import SAID as EXCLUDED

CHANGES_MOST = 12  # of one request; a report that is built in it needs more than one that is there
STEPS_MOST = 16  # with those that open a page
NAME_MOST, LINE_MOST, HEAD_MOST, TITLE_MOST, WORD_MOST = 60, 160, 40, 60, 80
DIGITS_MOST = 15  # of a number that somebody types: a longer one is no quantity
NEAR = timedelta(days=366)  # a day that is said without its year
WHERE_MOST, VALUES_MOST, SORTS_MOST = 5, 12, 3
SHOWN_MOST, SHOWN_LEAST = 30, 3  # bars of a chart that shows the largest ones
KINDS = ("bars", "lying", "stacked", "line", "area", "ring", "table")
# Where the parts of a set-up of which there can be several stand, and how many there may be.
SEVERAL = {"figures": FIGURES_MOST, "charts": CHARTS_MOST, "rules": RULES_MOST}
CALLED = {"figures": "figure", "charts": "chart", "rules": "colour"}
NOT_LONG = ("bars_on", "bars_off", "only")
NEW = "new"  # the report that the same request builds; with a number behind it when there are several

type Change = Mapping[str, Any]


# ------------------------------------------------------------------ one change of a set-up


def became(look: Look, op: Mapping[str, Any]) -> Look:
    """The set-up after this step. The same step twice leaves what it left the first time. A step says what it does and
    not what stands there then: it can be carried out later, when other requests have changed the rest."""
    out, do, key = deepcopy(look), op["do"], op.get("key", "")
    if do == "original":
        return {}
    if do == "build":
        # Of another table nothing stays: the words of before would stand over other numbers.
        same = out.get("base", {}).get("table") == op["base"]["table"]
        out = (_fitting(out, op["columns"]) if same else {"names": out.get("names", [])}) | {
            "base": op["base"],
            "name": op["value"],
        }
    if do == "set":
        out[key] = op["value"]
    elif do == "each":  # nothing: as Nexus has it
        out[key] = {k: v for k, v in (out.get(key, {}) | op["value"]).items() if v is not None}
    elif do == "item":
        there, item = out.get(key, []), op["value"]
        at = next((i for i, x in enumerate(there) if x["id"] == item["id"]), len(there))
        if at >= SEVERAL[key]:
            raise Refused(f"There are {SEVERAL[key]} of them at most, a {CALLED[key]} each. Take one off first.")
        out[key] = [*there[:at], item, *there[at + 1 :]]
    elif do == "move":
        some = op["value"]
        rest = [c for c in in_turn(out.get("order", op["every"]), op["every"]) if c not in some]
        at = rest.index(op["before"]) if op["before"] in rest else len(rest)
        out["order"] = [*rest[:at], *some, *rest[at:]]
    elif do == "bars":
        there = out.get("bars", [])
        if op["on"]:
            out["bars"] = [*there, *(c for c in op["value"] if c not in there)]
        else:
            out["bars"] = [c for c in there if c not in op["value"]]
        if len(out["bars"]) > BARS_MOST:
            raise Refused(f"{BARS_MOST} columns have bars at most, or none of them is read.")
    elif do == "off":
        for x in SEVERAL:
            out[x] = [y for y in out.get(x, []) if y["id"] != op["value"]]
    if names := op.get("names"):
        out["names"] = [*out.get("names", []), *(x for x in names if x not in out.get("names", []))]
    out = {k: v for k, v in out.items() if v}
    return out if out.keys() - {"names"} else {}


def _fitting(look: Look, columns: Sequence[str]) -> Look:
    """What a report that was built had on it, as far as it still says something once it asks another question."""
    there = {y for c in columns for y in (c, c + MONTH)}
    has = lambda where: all(f in there for f, _, _ in where)  # noqa: E731
    out = {k: v for k, v in look.items() if k != "line"}  # which says what the rows were
    for key in ("heads", "hidden"):
        out[key] = {c: x for c, x in look.get(key, {}).items() if c in there}
    for key in ("order", "bars"):
        out[key] = [c for c in look.get(key, ()) if c in there]
    out["sort"] = [x for x in look.get("sort", ()) if x["id"] in there]
    out["only"] = look.get("only", []) if has(look.get("only", [])) else []
    out["group"] = by if (by := look.get("group", "")) == FLAT or by in there else ""
    for key in ("figures", "charts"):
        named = lambda x: {x["column"], x.get("by", ""), x.get("split", "")} - {""}  # noqa: E731
        out[key] = [x for x in look.get(key, ()) if x.get("table") or (named(x) <= there and has(x["where"]))]
    out["rules"] = [x for x in look.get("rules", ()) if {*x["cells"]} <= there and has(x["where"])]
    return out


# ------------------------------------------------------------------ whose words and whose numbers

# “one” is a word like another. The others would say a figure that nobody counted.
_WORDS = {
    "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11,
    "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18,
    "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80,
    "ninety": 90, "hundred": 100, "thousand": 1000, "million": 1_000_000, "dozen": 12, "half": Decimal("0.5"),
}  # fmt: skip
_ARABIC = {
    1: "واحد واحده", 2: "اتنين اثنين اثنان تنين يومين", 3: "تلاته ثلاثه تلات ثلاث تلت", 4: "اربعه اربع",
    5: "خمسه خمس", 6: "سته ست", 7: "سبعه سبع", 8: "تمانيه ثمانيه تمن تمان ثماني", 9: "تسعه تسع", 10: "عشره عشر",
    11: "حداشر", 12: "اتناشر", 13: "تلتاشر تلاتاشر", 14: "اربعتاشر", 15: "خمستاشر", 16: "ستاشر",
    17: "سبعتاشر", 18: "تمنتاشر", 19: "تسعتاشر", 20: "عشرين عشرون", 30: "تلاتين ثلاثين", 40: "اربعين", 50: "خمسين",
    60: "ستين", 70: "سبعين", 80: "تمانين ثمانين", 90: "تسعين", 100: "ميه مايه مائه", 200: "ميتين مايتين مئتين",
    300: "تلتميه ثلاثمائه", 400: "ربعميه اربعمائه", 500: "خمسميه خمسمائه", 600: "ستميه ستمائه", 700: "سبعميه سبعمائه",
    800: "تمنميه ثمانمائه", 900: "تسعميه تسعمائه", 1000: "الف", 2000: "الفين", 1_000_000: "مليون",
}  # fmt: skip
_SAID = {"one": Decimal(1), **{w: Decimal(n) for w, n in _WORDS.items()}} | {
    typed(w): Decimal(n) for n, words in _ARABIC.items() for w in words.split()
}
_TIMES = {typed(w): n for n, words in {1000: "thousand k الف الاف", 1_000_000: "million m مليون"}.items()
          for w in words.split()}  # fmt: skip
_WEEKS = {typed(w): n for n, words in {1: "week weeks اسبوع اسابيع", 2: "fortnight اسبوعين"}.items()
          for w in words.split()}  # fmt: skip
# They say how many there are, and not which number: only whoever typed them may.
_HOW_MANY = ("zero", "couple", "dozens", "hundreds", "thousands", "millions")
_BROKEN = str.maketrans({"٫": ".", "٬": ",", "،": " ", "-": " ", "/": " "})
_DOTTED = re.compile(r"\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b")  # a day
_SPACED = re.compile(r"(?<![\d.,])\d{1,3}(?: \d{3})+(?![\d.,])")  # “12 500”
_TOKEN = re.compile(r"\d[\d,]*(?:\.\d+)?|[^\W\d_]+")
# A day and its month in signs, either first. “2-12 days” and “12.2 kg” are none: those signs need the year, or a word
# before them that a day follows.
_IN_SIGNS = (
    re.compile(r"(?<![\d.,/-])(?P<year>\d{4})[-/.](?P<a>\d{1,2})[-/.](?P<b>\d{1,2})(?!\d)"),
    re.compile(r"(?<![\d.,/-])(?P<a>\d{1,2})[-/.](?P<b>\d{1,2})[-/.](?P<year>\d{4}|\d{2})(?!\d)"),
    re.compile(r"(?<![\d.,/-])(?P<year>)(?P<a>\d{1,2})/(?P<b>\d{1,2})(?![\d/])"),
    re.compile(
        r"\b(?:before|since|until|till|on|قبل|يوم|لحد|لغايه) (?P<year>)(?P<a>\d{1,2})[-.](?P<b>\d{1,2})"
        r"(?![\d.-])(?! *(?:day|week|month|kg|pc|يوم|ايام|اسب|شه))"
    ),
)
_BESIDE_A_DAY = {"st", "nd", "rd", "th", "of", "the"}
_NUMBER_WORD = re.compile(rf"\b(?:{'|'.join((*_HOW_MANY, *_WORDS))})+\b", re.I)
_MONTHS = {typed(name): n for name, n in MONTHS.items()}


def numbers_in(said: Iterable[str]) -> set[Decimal]:
    """Every number in what a person typed, in digits of any writing or in the words of English and Egyptian Arabic:
    “more than thirty five days”, “٢ ألف”. Two weeks are fourteen days as well."""
    out: set[Decimal] = set()
    for text in said:
        before: Decimal | None = None  # the number that ends just before this word
        plain = _DOTTED.sub(r"\1 \2 \3", typed(SYMBOL.sub(" ", text)).translate(_BROKEN))
        out |= {Decimal(x.replace(" ", "")) for x in _SPACED.findall(plain) if len(x) <= DIGITS_MOST}
        for word in _TOKEN.findall(plain):
            bare = word[1:] if word.startswith("و") and word[1:] in _SAID else word
            now = _digits(word) if word[0].isdigit() else _SAID.get(bare)
            if before is not None and word in _TIMES:
                now = before * _TIMES[word]
            elif before is not None and now is not None:
                now = _together(before, now)
            if word in _WEEKS:
                out.add(7 * _WEEKS[word] * (before or 1))
            if now is not None:
                out.add(now)
            if word not in ("and", "و"):
                before = now
    return out


def _digits(word: str) -> Decimal | None:
    if len(bare := word.replace(",", "")) > DIGITS_MOST:
        return None
    try:
        return Decimal(bare)
    except InvalidOperation:
        return None


def _together(before: Decimal, now: Decimal) -> Decimal:
    """“thirty five”, “خمسة وتلاتين”, “two hundred”, “hundred and twenty five”: one after the other they are one
    number. Otherwise the second one is a number of its own."""
    ones, tens = before % 100, now >= 10 and now % 10 == 0 and now < 100
    if now == 100 and 1 < ones < 10:
        return before - ones + ones * 100
    if (tens and 0 < ones < 10) or (now < 10 <= before and before % 10 == 0) or (now < 100 <= before and not ones):
        return before + now
    return now


def _their_words(desk: Desk, said: str, what: str, most: int, there: Iterable[str] = ()) -> str:
    """A title, a head or a name. Letter for letter as the person typed it, or English without any number: whoever
    reads “300 late” over a chart takes it for a figure of Nexus. `there`: what the report is called by already, which
    may stay as it is."""
    said = " ".join(said.split())
    same = {typed(SYMBOL.sub(r"\1", desk.known(x))): x for x in there}
    if stays := same.get(typed(SYMBOL.sub(r"\1", said))):
        return stays
    if any(bare_symbol(m[0]) in desk.ledger.figures for m in SYMBOL.finditer(said)):
        raise Refused(f"{what} holds no figure: it stands there on other days as well. Put a figure over the table.")
    bare, theirs = typed(SYMBOL.sub(r"\1", said)), desk.ledger.typed
    if not any(bare in typed(x) for x in theirs):
        if LINK.search(said) or not said.isprintable():
            raise Refused(f"{what} holds words alone, and no address of a page.")
        words = {w for x in theirs for w in _TOKEN.findall(typed(x))}
        signs = [x for x in said if not x.isdecimal() and unicodedata.numeric(x, None) is not None]
        for word in (*signs, *_NUMBER_WORD.findall(SYMBOL.sub(" ", said))):
            now = numbers_in([word])
            if typed(word) not in words and not (now and now <= numbers_in(theirs)):
                raise Refused(f"{what} says “{word}”, and nobody counted that. Leave it out.")
    return name_of(desk, said, what, most)


# ------------------------------------------------------------------ the report as it will be


class _One:
    """One report while its changes are laid down: the set-up as it will be by then, and its steps."""

    def __init__(
        self, desk: Desk, r: Report, look: Look, off: bool, others: Callable[[], Mapping[str, tuple[str, ...]]]
    ):
        self.desk, self.look, self.off = desk, look, off
        self.waits = False  # one of its figures counts only once a filter is on
        self.others = others  # what each report is called by then, this one too
        self._is(r)

    def _is(self, r: Report) -> None:
        self.r = r
        self.own = {c.id for c in r.columns}  # without the months of a plan, which others will not have
        self.asked = {c.id for c in r.columns if isinstance(r, Built) or is_sent(r.id, c)}

    @property
    def seen(self) -> Seen:
        return Seen(self.r, self.desk.source(Query(self.r.id)), self.look)

    # ------------------------------------------------------------- what a change names

    def column(self, x: str, of: Seen, *, any_month: bool = False) -> str:
        if x not in of.first:
            raise Refused(f"This report has no column “{x}”. It has: {', '.join(of.first)}.")
        if x not in self.own and not any_month:
            raise Refused(f"“{x}” is a month of this plan alone, and the next one will not have it. It can be "
                          "hidden or put elsewhere, no more.")  # fmt: skip
        return x

    def ask_of(self, x: str, of: Seen) -> str:
        """A column that something is asked of: a refusal could tell what stands in it."""
        if self.column(x, of) not in self.asked:
            raise Refused(f"What stands in “{x}” never leaves Nexus, so nothing can be asked of it. The column can be "
                          "shown, hidden, moved and named.")  # fmt: skip
        return x

    def one(self, x: Change, of: Seen) -> str:
        return self.column(_lone(x), of)

    def some(self, x: Change, of: Seen, **more: bool) -> list[str]:
        if not x["columns"]:
            raise Refused("Say which columns, in “columns”.")
        return [self.column(c, of, **more) for c in dict.fromkeys(x["columns"])]

    def item(self, x: Change, key: str) -> str:
        """Of one that is there its id, so that it stays in its place; otherwise a new one."""
        if not x["item"]:
            return f"{key[0]}{uuid.uuid4().hex[:8]}"
        if x["item"] not in [y["id"] for y in self.look.get(key, ())]:
            raise Refused(f"There is no {CALLED[key]} “{x['item']}” on this report. report_setup gives their ids.")
        return x["item"]

    def counted(self, x: Change, of: Seen) -> Table:
        """Whose rows a figure or a chart counts."""
        if not x["of"]:
            return of.table
        if not isinstance(self.r, Built):
            raise Refused("A report of Nexus counts its own rows alone, so leave “of” empty. For another table build a "
                          "report of its own.")  # fmt: skip
        return other_table(x["of"])

    def asks(self, name: str, of: Seen, table: Table) -> Field:
        if table is of.table:
            return table.by_id[self.ask_of(name, of)]
        if name not in table.by_id or name.endswith(MONTH):
            there = ", ".join(c for c in table.by_id if not c.endswith(MONTH))
            raise Refused(f"“{table.id}” has no column “{name}”. It has: {there}.")
        return table.by_id[name]

    def where(self, x: Change, of: Seen, table: Table | None = None) -> list[list[Any]]:
        if len(x["where"]) > WHERE_MOST:
            raise Refused(f"“where” holds {WHERE_MOST} conditions at most.")
        table = table or of.table
        where = [self._condition(w, of, table) for w in x["where"]]
        test_of(of.query(where, table), table)  # what cannot be compared so is refused now, not when it is opened
        return where

    def _condition(self, w: Mapping[str, Any], of: Seen, table: Table) -> list[Any]:
        f, op, given = self.asks(w["column"], of, table), w["op"], w["values"]
        if op in ("known", "not_known"):
            return [f.id, op, []]
        if not 1 <= len(given) <= VALUES_MOST:
            raise Refused(f"“{f.id} {op}” is compared with 1 to {VALUES_MOST} values.")
        if f.kind == "text":
            return [f.id, op, [*dict.fromkeys(y for v in given for y in self._words(f, op, v.strip(), table))]]
        if f.kind == "number":
            return [f.id, op, [self._number(f, v.strip()) for v in given]]
        values = [self._day(f, v.strip()) for v in given]
        months = [len(v) == 7 for v in values]
        if f.kind == "date" and any(months):  # “in January” is any day of it, and “after January” none of them
            if not all(months):
                raise Refused(f"“{f.id} {op}” is compared with days, or with months, and not with both at once.")
            return [f.id + MONTH, op, values]
        return [f.id, op, values]

    def _words(self, f: Field, op: str, said: str, table: Table) -> list[str]:
        """What stands in the report under this word: whoever only sends words can put none of their own into it."""
        if f.hides and said not in NAMELESS:
            there = self.desk.ledger.named(said)
            if there is None or there.get("part"):
                raise Refused(f"“{said}” is no symbol that was given. Use find first, and give the symbol.")
            if there["label"] == EXCLUDED:
                raise Refused("That one is an excluded material, which is nowhere in Nexus now. Leave it as it is.")
            return [there["label"]]
        if op not in ("is", "is_not"):
            return [_their_words(self.desk, said, "What is looked for", WORD_MOST, self._stands(f))]
        found = [x for x in self._in(f, table) if typed(f.sent(x)) == typed(said)] or [
            x for x in (*OF_WORD, *ORIGIN.values(), *NAMELESS, *self._stands(f)) if typed(x) == typed(said)
        ]
        if not found:
            there = sorted({f.sent(x) for x in self._in(f, table)})
            more = f" There are: {'; '.join(map(self.desk.said, there))}." if len(there) <= CHOICES_MOST else ""
            raise Refused(f"No “{f.id}” is called that.{more}")
        return found

    def _in(self, f: Field, table: Table) -> list[str]:
        """Every word of this column, in the whole report or the other table."""
        source = self.desk.source(Query(""))
        if self.r.long and table.id == self.r.id:  # on its page it comes in parts
            table = TABLES[table.id]
        words = lambda: [*dict.fromkeys(v for x in rows_of(table, source) if isinstance(v := f.of(x), str) and v)]  # noqa: E731
        # One request can build the same report twice, with other rows.
        return words() if is_own(table.id) else source.once(("words", table.id, f.id), words)

    def _stands(self, f: Field) -> list[str]:
        return [v for name, v in self._limits if name == f.id]

    @property
    def _limits(self) -> list[tuple[str, str]]:
        """What stands in the set-up already, and so was the person's once."""
        asked = [self.look.get("only", []), *(x["where"] for key in SEVERAL for x in self.look.get(key, ()))]
        asked.append(self.look.get("base", {}).get("where", []))
        return [(f.removesuffix(MONTH), v) for where in asked for f, _, values in where for v in values]

    @property
    def called(self) -> list[str]:
        """What the report, its columns, figures and charts are called already: words of the person, or taken once."""
        look = self.seen.look
        names = (look.get("name"), look.get("line"), *look.get("heads", {}).values())
        titles = (x["title"] for key in ("figures", "charts") for x in look.get(key, ()))
        return [x for x in (*names, *titles) if x]

    def _number(self, f: Field, said: str) -> str:
        try:
            number = number_of(said)
        except ValueError:
            raise Refused(f"“{f.id}” is compared with a number such as 250.5, not with “{said}”.") from None
        theirs = numbers_in(self.desk.ledger.typed) | numbers_in(v for g, v in self._limits if g == f.id)
        if number and abs(number) not in theirs:  # below zero: what they typed is read without its sign
            raise Refused(f"The person never said {said}, and a limit is theirs to choose. Ask them in one sentence "
                          f"from how much on “{self.desk.known(f.head)}” counts, and change nothing until they say "
                          "it.")  # fmt: skip
        return f"{number.normalize():f}"

    def _day(self, f: Field, said: str) -> str:
        if said == FILES and f.kind == "date":
            return said
        try:
            day = date.fromisoformat(f"{said}-01" if len(said) == 7 else said)
        except ValueError:
            raise Refused(f"“{f.id}” is compared with {FILES} for the day of the files, with a day such as 2026-12-31 "
                          f"or a month such as 2027-01, not with “{said}”.") from None  # fmt: skip
        if (f.id, said) in self._limits or self._said_day(day, whole=len(said) == 7):
            return said
        raise Refused(f"The person never said {said}, and a limit is theirs to choose. Ask them which day they mean, "
                      f"or take {FILES}, the day of the files.")  # fmt: skip

    def _said_day(self, day: date, *, whole: bool) -> bool:
        """The person named it, Nexus gave it, or the calendar does: today, tomorrow, the month that comes next."""
        ledger, today = self.desk.ledger, self.desk.today
        given = {str(x["value"])[: 7 if whole else 10] for x in ledger.figures.values() if x["kind"] != "number"}
        if day.isoformat()[: 7 if whole else 10] in given:
            return True
        near = [today, self.desk.batch.cutoff]
        if whole:
            months = (day.year - today.year) * 12 + day.month - today.month
            if -1 <= months <= 1 or any((day.year, day.month) == (x.year, x.month) for x in near):
                return True
        elif any(abs(day - x) <= timedelta(days=1) for x in near):
            return True
        numbers = numbers_in(ledger.typed)
        words = {w for x in ledger.typed for w in _TOKEN.findall(typed(x))}
        month = day.month in {_MONTHS.get(w) for w in words} or Decimal(day.month) in numbers
        year = Decimal(day.year) in numbers or any(abs(day - x) <= NEAR for x in near)
        # “From January on” and “before the end of November” name a day as well.
        ends = day.day == 1 or (day + timedelta(days=1)).day == 1
        return month and year and (whole or ends or Decimal(day.day) in numbers)

    def _named(self, day: date) -> bool:
        """The person wrote this very day, as “2 December”, “December 2nd”, “2/12” or “2026-12-02”."""
        for said in map(typed, self.desk.ledger.typed):
            at = [w for w in _TOKEN.findall(said) if w not in _BESIDE_A_DAY]
            for i, (one, other) in enumerate(pairwise(at)):
                beside = [x.strip(",") for x in (*at[max(i - 1, 0) : i], *at[i + 2 : i + 3])]
                years = [x for x in beside if re.fullmatch(r"(?:19|20)\d\d", x)]
                if any(_digits(x) == day.day and _MONTHS.get(y) == day.month for x, y in ((one, other), (other, one))
                       if x[0].isdigit()) and (not years or str(day.year) in years):  # fmt: skip
                    return True
            for m in (m for signs in _IN_SIGNS for m in signs.finditer(said)):
                if str(day.year).endswith(m["year"]) and (int(m["a"]), int(m["b"])) in (
                    (day.day, day.month),
                    (day.month, day.day),
                ):
                    return True
        return False

    # ------------------------------------------------------------- what becomes of it

    def then(self, op: dict[str, Any], *words: str) -> dict[str, Any]:
        """The change carried out on the copy. `words`: in which a name can stand."""
        if names := names_in([w for w in words if w], self.desk.names):
            op["names"] = names
        after = became(self.look, op)
        if after == self.look:
            raise Refused("It is like that already. If the person sees it otherwise, they hid, moved or sorted a "
                          "column by hand: “Columns” over the table shows it again. Tell them so.")  # fmt: skip
        self.look = after
        return op

    def base(self, x: Change) -> dict[str, Any]:
        """What a set asks, for a report that asks it of every plan from now on. A limit in it is the person's own, as
        everywhere: the provider may have looked at the first few alone."""
        query, files = set_of(self.desk, x["set"]), self.desk.batch.cutoff
        if not self._named(files):  # a day that they said stays that day
            query = days_of(query, files)
        for name, op, values in query.where:
            f = TABLES[query.table].by_id[name]
            for v in values:
                if f.kind == "number":
                    self._number(f, v)
                elif f.kind != "text":
                    self._day(f, v)
                elif op == "contains":
                    _their_words(self.desk, self.desk.known(v), "What is looked for", WORD_MOST)
        if query.limit and Decimal(query.limit) not in numbers_in(self.desk.ledger.typed):
            raise Refused(f"The set holds the first {query.limit} rows alone, and the person never said so. Ask the "
                          "table again with limit 0.")  # fmt: skip
        return base_of(query)

    def works(self, key: str, item: Mapping[str, Any]) -> dict[str, Any]:
        """What it shows, or why it cannot be shown: as the page will work it out. A state that nothing is in today
        may be counted: tomorrow something can be. Of a long report with too many rows none is read here: the page has
        it once a filter is on."""
        of = self.seen
        rows = self._whole(of) if self.r.long else of.rows
        if rows is None and not item.get("table"):
            self.waits = True
            if key == "charts" and self._in_units(of, item):
                raise Refused(IN_UNITS)
            rows = []
        found = of.item(key, item, rows)
        if "refused" in found:
            raise Refused(found["refused"])
        return found

    def _whole(self, of: Seen) -> list[Row] | None:
        """The rows of a long report. None: more than are counted at once."""

        def read() -> list[Row] | None:
            long = self.r.long(of.source, Asked())
            if long.count > LONG_MOST:
                return None
            with transaction.atomic():
                one_at_a_time()
                return long.part(0, LONG_MOST)

        return of.source.once(("long", self.r.id), read)

    def _in_units(self, of: Seen, item: Mapping[str, Any]) -> bool:
        """It draws quantities, and nothing says of which unit: no filter of the page could leave one alone."""
        one = any(f == UNIT and op == "is" and len(values) == 1 for f, op, values in item["where"])
        return bool(item["column"]) and item["how"] != "different" and of.table.by_id[item["column"]].adds and not one


def _values(where: Iterable[Any]) -> list[str]:
    return [v for _, _, values in where for v in values]


# ------------------------------------------------------------------ the changes, each a step

type Laid = tuple[dict[str, Any], str, str]  # what is kept, what the person reads, and what the page points at


def _build(one: _One, x: Change) -> Laid:
    name, there = _called(one, x), one.look.get("name")
    base = one.base(x)
    r = built(one.r.id, one.look | {"base": base, "name": name})
    try:
        r.rows(one.desk.source(Query(r.id)))
    except Stop as e:
        raise Refused(e.body["message"]) from None
    op = {"do": "build", "base": base, "value": name, "columns": [c.id for c in r.columns]}
    op = one.then(op, name, *_values(base["where"]))
    one.off = False
    one._is(r)
    where = f", from {called(base['table'])}" if called(base["table"]) else ""
    return op, f"Build “{name}” anew{where}" if there else f"Build the new report “{name}”{where}", "new"


def _called(one: _One, x: Change) -> str:
    text = _their_words(one.desk, x["text"], "The name", NAME_MOST, one.called)
    if text and any(typed(text) in y[1:] for id, y in one.others().items() if id != one.r.id):
        raise Refused("Another report is called that. With two of one name nobody knows which is meant.")
    if not text and x["do"] == "build":
        raise Refused("A new report needs a name in “text”.")
    return text


def _name(one: _One, x: Change) -> Laid:
    text = _called(one, x)
    if not text and isinstance(one.r, Built):
        raise Refused("Nexus has no name for a report that they had built, so give one in “text”.")
    label = f"Call it “{text}”" if text else f"Call it “{one.r.name}” again"
    return one.then({"do": "set", "key": "name", "value": text}, text), label, "name"


def _line(one: _One, x: Change) -> Laid:
    text = _their_words(one.desk, x["text"], "The line under the name", LINE_MOST, one.called)
    label = f"Write under its name: {text}" if text else "Write under its name what Nexus has there"
    return one.then({"do": "set", "key": "line", "value": text}, text), label, "line"


def _head(one: _One, x: Change) -> Laid:
    of = one.seen
    c, text = one.one(x, of), _their_words(one.desk, x["text"], "The head of a column", HEAD_MOST, one.called)
    head = text or of.first[c].head
    label = f"Call the column “{of.table.by_id[c].head}” “{head}”"
    if other := next((y.id for y in of.columns if y.id != c and typed(y.head) == typed(head)), ""):
        raise Refused(f"The column “{other}” is called so already.")
    return one.then({"do": "each", "key": "heads", "value": {c: text or None}}, text), label, f"column:{c}"


def _columns(one: _One, x: Change) -> Laid:
    of, hide = one.seen, x["do"] == "hide"
    some = one.some(x, of, any_month=True)
    if hide and some and next(iter(of.first)) in some:
        raise Refused(f"“{some[0]}” names the row and opens it, so it stays.")
    hidden = {of.lasts(c): None if of.first[c].hidden == hide else hide for c in some}
    label = f"{'Hide' if hide else 'Show'} the column{'s' * (len(some) > 1)} {of.heads(some)}"
    return one.then({"do": "each", "key": "hidden", "value": hidden}), label, "" if hide else f"column:{some[0]}"


def _move(one: _One, x: Change) -> Laid:
    of = one.seen
    some, before = one.some(x, of, any_month=True), x["before"]
    ids = [c.id for c in of.columns]
    if ids[0] in some or before == ids[0]:
        raise Refused(f"“{ids[0]}” names the row and opens it, so it stays the first.")
    if before:
        one.column(before, of, any_month=True)
        if before in some:
            raise Refused("A column cannot stand before itself.")
    label = f"Put {of.heads(some)} " + (f"before {of.heads([before])}" if before else "at the end")
    last = lambda some: [of.lasts(c) for c in some]  # noqa: E731
    op = {"do": "move", "value": last(some), "before": of.lasts(before), "every": last(of.first)}
    return one.then(op), label, f"column:{some[0]}"


def _group(one: _One, x: Change) -> Laid:
    by, there = (x["columns"] or [FLAT])[0], {g.id: g.label for g in one.r.groups}
    if by not in there and by != FLAT:
        raise Refused(f"The rows of this report can stand under: {', '.join(there) or 'no headings'}. For none of them "
                      "leave “columns” empty.")  # fmt: skip
    label = "Without headings between the rows" if by == FLAT else f"Put the rows under headings: {there[by]}"
    return one.then({"do": "set", "key": "group", "value": by}), label, "rows"


def _sort(one: _One, x: Change) -> Laid:
    of = one.seen
    some = one.some(x, of) if x["columns"] else []
    if len(some) > SORTS_MOST:
        raise Refused(f"The rows are sorted by {SORTS_MOST} columns at most.")
    if fixed := [c for c in some if not of.first[c].sorts]:
        raise Refused(f"The rows cannot be sorted by “{fixed[0]}”.")
    op = one.then({"do": "set", "key": "sort", "value": [{"id": c, "desc": x["largest_first"]} for c in some]})
    return op, f"Sort by {sorted_in_words(one.seen)}" if some else "Sort as Nexus does", "sorted" if some else "rows"


def _only(one: _One, x: Change) -> Laid:
    of = one.seen
    where = one.where(x, of)
    op = one.then({"do": "set", "key": "only", "value": where}, *_values(where))
    return op, f"Show only: {of.words(where)}" if where else "Show every row again", "only" if where else "rows"


def _figure(one: _One, x: Change) -> Laid:
    of = one.seen
    table = one.counted(x, of)
    item = {"id": one.item(x, "figures"), "title": _title(one, x), "how": _how(x), **_measured(one, x, of, table)}
    one.works("figures", item)
    op = one.then({"do": "item", "key": "figures", "value": item}, item["title"], *_values(item["where"]))
    return op, _put(x, "figure", item), f"item:{item['id']}"


def _chart(one: _One, x: Change) -> Laid:
    of = one.seen
    if not x["by"]:
        raise Refused("Say in “by” which column stands along the axis.")
    table = one.counted(x, of)
    by, split = one.asks(x["by"], of, table).id, one.asks(x["split"], of, table).id if x["split"] else ""
    if by == split:
        raise Refused("“split” is another column than “by”.")
    if x["kind"] not in KINDS:
        raise Refused(f"“kind” is one of: {', '.join(KINDS)}.")
    most = min(max(x["most"], SHOWN_LEAST), SHOWN_MOST) if x["most"] else 0
    if most and split and x["how"] not in COUNTED:
        raise Refused("Of a chart with split the largest are told by a total: count, different or sum. Leave “most” 0.")
    item = {"id": one.item(x, "charts"), "title": _title(one, x), "kind": x["kind"], "by": by, "split": split,
            "how": _how(x), "most": most, **_measured(one, x, of, table)}  # fmt: skip
    if chart := one.works("charts", item).get("chart"):
        item["kind"] = drawn_as(item["kind"], kinds_of(chart))
    op = one.then({"do": "item", "key": "charts", "value": item}, item["title"], *_values(item["where"]))
    return op, _put(x, "chart", item), f"item:{item['id']}"


def _title(one: _One, x: Change) -> str:
    title = _their_words(one.desk, x["text"], "The title", TITLE_MOST, one.called)
    if not title:
        raise Refused("It needs a title in “text”: what it shows, in a few words.")
    return title


def _how(x: Change) -> str:
    if x["how"] not in HOWS:
        raise Refused(f"“how” is one of: {', '.join(HOWS)}.")
    return x["how"]


def _measured(one: _One, x: Change, of: Seen, table: Table) -> dict[str, Any]:
    column = "" if x["how"] == "count" else one.asks(_lone(x), of, table).id
    if x["how"] == "average" and table.by_id[column].sums is False:
        raise Refused(f"“{column}” is worked out of several rows already, and an average of such is not the average of "
                      f"them all. Count the table itself, with “of”: {one.r.table}.")  # fmt: skip
    if column in NO_NUMBERS and x["how"] != "different":
        raise Refused(f"“{column}” is a number that names a row, and no quantity.")
    other = {"table": table.id} if table is not of.table else {}
    return {"column": column, "where": one.where(x, of, table)} | other


def _lone(x: Change) -> str:
    if len(x["columns"]) != 1:
        raise Refused("This takes one column in “columns”.")
    return x["columns"][0]


def _put(x: Change, what: str, item: Mapping[str, Any]) -> str:
    return f"{'Change' if x['item'] else 'Add'} the {what} “{item['title']}”"


def _colour(one: _One, x: Change) -> Laid:
    of = one.seen
    if x["tone"] not in TONES:
        raise Refused(f"“tone” is one of: {', '.join(TONES)}.")
    where = one.where(x, of)
    if len(where) != 1:
        raise Refused("A colour has one condition in “where”. For another one add another colour.")
    cells = one.some(x, of) if x["columns"] else []
    item = {"id": one.item(x, "rules"), "tone": x["tone"], "cells": cells, "where": where}
    op = one.then({"do": "item", "key": "rules", "value": item}, *_values(where))
    what = f"in {of.heads(cells)}" if cells else "the whole row"
    return op, f"{TONES[x['tone']]}, {what}: {of.words(where)}", f"item:{item['id']}"


def _bars(one: _One, x: Change) -> Laid:
    of, on = one.seen, x["do"] == "bars_on"
    some = one.some(x, of)
    if wrong := [c for c in some if of.first[c].kind != "number" or c in NO_NUMBERS]:
        raise Refused(f"“{wrong[0]}” is no quantity, so it has no bar.")
    label = f"{'Bars' if on else 'No bars'} in {of.heads(some)}"
    return one.then({"do": "bars", "on": on, "value": some}), label, f"column:{some[0]}"


def _off(one: _One, x: Change) -> Laid:
    of = one.seen  # its words are those without an excluded material, or the step would not be carried out
    there = {y["id"]: (key, y) for key in SEVERAL for y in of.look.get(key, ())}
    if x["item"] not in there:
        raise Refused(f"There is no “{x['item']}” on this report. report_setup gives the ids.")
    key, item = there[x["item"]]
    what = f"“{item['title']}”" if "title" in item else of.words(item["where"]) if of.has(item["where"]) else ""
    return one.then({"do": "off", "value": x["item"]}), f"Take the {CALLED[key]} off: {what}".rstrip(": "), ""


def _original(one: _One, _: Change) -> Laid:
    if isinstance(one.r, Built):
        raise Refused("They had this report built, so Nexus has none in its place. What was changed on it goes with "
                      "Undo, or with changes of its own.")  # fmt: skip
    if not one.look:
        raise Refused("It is as Nexus has it already.")
    return one.then({"do": "original"}), "Back to the report as Nexus has it", ""


def _remove(one: _One, _: Change) -> Laid:
    if one.off:
        raise Refused("It is off their list already.")
    one.off = True
    return {"do": "remove"}, f"Take “{one.seen.name}” off your reports", ""


def _back(one: _One, _: Change) -> Laid:
    if not one.off:
        raise Refused("It stands in their list.")
    one.off = False
    return {"do": "bring_back"}, f"Bring “{one.seen.name}” back", ""


DOES: dict[str, Callable[[_One, Change], Laid]] = {
    "build": _build, "name": _name, "line": _line, "head": _head, "show": _columns, "hide": _columns, "move": _move,
    "group": _group, "sort": _sort, "only": _only, "figure": _figure, "chart": _chart, "colour": _colour,
    "bars_on": _bars, "bars_off": _bars, "take_off": _off, "original": _original, "remove": _remove,
    "bring_back": _back,
}  # fmt: skip
# These are done on the page Reports, the others on that of the report.
ON_LIST = ("remove", "bring_back", "build")


def change_report(desk: Desk, given: Mapping[str, Any]) -> str:
    title, changes = _their_words(desk, given["title"], "The title", makes.TITLE_MOST), given["changes"]
    if not title:
        raise Refused("Say in “title” what it does as a whole.")
    if not 1 <= len(changes) <= CHANGES_MOST:
        raise Refused(f"One to {CHANGES_MOST} changes are carried out at once. Do the most important ones, and say "
                      "what is left for the next time.")  # fmt: skip
    now, walk, at = my_reports.of(desk.user), Walk(desk), [*enumerate(changes, 1)]
    ones: dict[str, _One] = {}
    new: dict[str, str] = {}  # what the request calls a report that it builds, and the id that it has
    if any(x["do"] == "build" for x in changes):  # whoever stops the steps is never left with neither
        at.sort(key=lambda nth: nth[1]["do"] == "remove")
    leave = [_id_of(now, x["report"]) for x in changes if x["do"] == "remove"]
    others = lambda: _names(now, {id: one.look for id, one in ones.items()}, {*leave, *now.off_list})  # noqa: E731
    give: dict[str, Any] = {}
    for i, x in at:
        try:
            if x["do"] not in DOES:
                raise Refused(f"There is no change “{x['do']}”. There are: {', '.join(DOES)}.")
            new_ = _to_build(now, new, leave, x) if x["do"] == "build" else new.get(typed(x["report"]))
            id = new_ or _id_of(now, x["report"])
            if id not in ones:
                look = now.look(id)
                desk.learns(look.get("names", ()))
                ones[id] = _One(desk, _as_it_is(id, look), look, now.off(id), others)
            one = ones[id]
            if one.r.long and x["do"] in NOT_LONG:
                raise Refused(f"{one.r.name} is a very long report: bars, and only some of its rows, are not there for "
                              "it. Tell the person so; the rest can be done.")  # fmt: skip
            op, label, shows = DOES[x["do"]](one, x)
        except Refused as e:
            raise Refused(f"Nothing is done yet. Change {i}, {x['do']}: {desk.known(str(e))}") from None
        page = "reports" if x["do"] in ON_LIST else f"report-{id}"
        if walk.page != page:
            if id in new.values():
                walk.own[f"report-{id}"] = one.r
            walk.open({"do": "open", "on": [page], "to": "as_it_is"})
        do = x["do"] if x["do"] in ON_LIST else "look"
        walk.put(do, label, report=id, **({"shows": shows} if shows else {}))
        give[str(len(walk.steps) - 1)] = [id, op]
    if walk.steps[-1]["do"] == "build":  # nothing else is on it, so it is shown as it is
        walk.own[f"report-{id}"] = one.r
        walk.open({"do": "open", "on": [f"report-{id}"], "to": "as_it_is"})
    if len(walk.steps) > STEPS_MOST:
        raise Refused(f"Nothing is done yet. On the page these become {len(walk.steps)} steps, and {STEPS_MOST} are "
                      "carried out at once. Do one report now, and say which comes next.")  # fmt: skip
    symbol = desk.ledger.show("g", {"what": "run", "title": title, "steps": walk.steps, "give": give})
    said = f" The new report has the id {', '.join(new.values())}." if new else ""
    if any(one.waits for one in ones.values()):
        said += (f" What stands over it is counted once a filter leaves {LONG_MOST:,} rows or fewer: tell the person "
                 "so.")  # fmt: skip
    return (f"{begins(symbol)}{said} It changes only what this person sees, and Undo over the report takes all of it "
            "back: say that in a few words when it is the first time.")  # fmt: skip


def _to_build(now: State, new: dict[str, str], leave: Sequence[str], x: Change) -> str:
    """The id of the report that is built: a new one, or one that they had built and that asks something else from now
    on."""
    word = typed(x["report"]) or NEW
    if not word.startswith(NEW):
        id = _id_of(now, x["report"])
        if not is_own(id):
            raise Refused(f"“{id}” is a report of Nexus, which stays what it is. Build a new one, with “{NEW}” in "
                          "“report”, and take this one off their list if they want it gone.")  # fmt: skip
        return id
    if word in new:
        raise Refused(f"“{word}” is built already in this request. Call the second one “{NEW}2”.")
    gone = sum(is_own(id) and id in now.looks and not now.off(id) for id in leave)
    id = an_id()
    if full := my_reports.no_room(now, id, more=len(new), off=gone):
        raise Refused(full)
    new[word] = id
    return id


def _nothing(id: str) -> Report:
    """A report that is only going to be built: it has an id, and no name and no column yet."""
    return replace(REPORTS[0], id=id, name="", columns=(), filters=(), groups=(), long=None, by_month=None)


def _as_it_is(id: str, look: Look) -> Report:
    if not is_own(id):
        return named(id)
    return built(id, look) if look else _nothing(id)


def _names(now: State, looks: Mapping[str, Look], leave: Iterable[str] = ()) -> dict[str, tuple[str, str, str]]:
    """What each report is called: by its id, by Nexus, and by the person. Those on their list first. `looks`: as they
    are by then, `leave`: those that are off the list or leave it, whose names are free again."""
    there = now.all | {id: look for id, look in looks.items() if look}
    of = {r.id: r.name for r in REPORTS} | {id: look["name"] for id, look in there.items() if is_own(id)}
    said = {id: (id, typed(name), typed(there.get(id, {}).get("name") or name)) for id, name in of.items()}
    return dict(sorted(((id, x) for id, x in said.items() if id not in leave), key=lambda x: now.off(x[0])))


def _id_of(now: State, said: str) -> str:
    """By its id, or by its name: that of Nexus, or the one that the person gave it. An id comes before every name."""
    word, names = typed(said).removeprefix("report-"), _names(now, {})
    for at in range(3):
        if found := next((id for id, x in names.items() if x[at] == word), None):
            return found
    raise Refused(f"There is no report “{said}”. There are: {', '.join(names)}.")


# ------------------------------------------------------------------ what stands there now


def report_setup(desk: Desk, given: Mapping[str, Any]) -> str:
    now = my_reports.of(desk.user)
    if not given["report"]:
        lines = [_of_list(desk, now, id, name) for id, name in _listed(now)]
        return "\n".join(["The reports of the page Reports, each by its id:", *lines])
    id = _id_of(now, given["report"])
    look = now.look(id)
    desk.learns(look.get("names", ()))
    r = _as_it_is(id, look)
    of = Seen(r, desk.source(Query(r.id)), look)
    own = {c.id for c in r.columns}
    out = [_of_list(desk, now, id, r.name)]
    if "base" in look:
        out.append(_asked(desk, look["base"]))
    out.append("Its columns in their order: id = head, kind")
    for c in of.columns:
        marks = f"{c.kind}{', hidden' if c.hidden else ''}{'' if c.id in own else ', a month of this plan'}"
        was = f", “{of.first[c.id].head}” in Nexus" if c.head != of.first[c.id].head else ""
        out.append(f"- {c.id} = {_said(desk, c.head)} ({marks}{was})")
    under = "none" if of.group == FLAT else of.group or "as Nexus has them"
    out.append(f"Headings: {under}. There can be: {', '.join(g.id for g in r.groups) or 'none'}.")
    out.append(f"Sorted by: {', '.join(s['id'] for s in of.sort) or 'as Nexus does'}.")
    if of.only:
        out.append(f"Shows only the rows where {_conditions(desk, of.table, of.only)}.")
    for key in SEVERAL:
        for x in of.look.get(key, ()):
            out.append(f"- {CALLED[key]} {x['id']}: {_item(desk, of, x)}")
    if of.look.get("bars"):
        out.append(f"Bars in: {', '.join(of.look['bars'])}.")
    if not look:
        out.append("Nothing of it was changed yet.")
    out.append("What they hid, moved or sorted by hand on the page itself is not known here.")
    return "\n".join(out)


def _listed(now: State) -> list[tuple[str, str]]:
    return [*((id, look["name"]) for id, look in now.built.items()), *((r.id, r.name) for r in REPORTS)]


def _of_list(desk: Desk, now: State, id: str, name: str) -> str:
    look = now.look(id)
    desk.learns(look.get("names", ()))
    if is_own(id):
        said = f"- {id} = {_said(desk, name)}, " + ("built for everyone" if now.follows(id) else "which they had built")
    else:
        said = f"- {id} = {name}"
        said += f", which they call “{_said(desk, look['name'])}”" if look.get("name") else ""
        said += ", set up for everyone" if now.follows(id) else ", changed by them" if look else ""
    return said + (", off their list" if now.off(id) else "")


def _asked(desk: Desk, base: Mapping[str, Any]) -> str:
    """What a report that they had built asks, in the words of ask_table."""
    query = query_of(base)
    said = [f"Built of the table {query.table}"]
    said += [f"the rows where {_conditions(desk, TABLES[query.table], query.where)}"] if query.where else []
    said += [f"put together by {', '.join(query.by)}"] if query.by else []
    said += [f"with {', '.join(f'{how} {of}'.strip() for how, of in query.measures)}"] if query.measures else []
    said += [f"by {query.sort}, {'the largest' if query.down else 'the smallest'} first"] if query.sort else []
    said += [f"the first {query.limit} alone"] if query.limit else []
    return "; ".join(said) + "."


def _said(desk: Desk, words: str) -> str:
    return desk.ledger.text(desk.known(words), again=False)


def _item(desk: Desk, of: Seen, x: Mapping[str, Any]) -> str:
    said = [f"“{_said(desk, x['title'])}”"] if "title" in x else []
    if "tone" in x:
        said += [x["tone"], f"columns {', '.join(x['cells'])}" if x["cells"] else "the whole row"]
    else:
        said.append(f"{x['how']} {x['column']}".strip())
    said += [f"{k} {x[k]}" for k in ("kind", "by", "split", "most") if x.get(k)]
    said += [f"of {x['table']}"] if x.get("table") else []
    if x["where"]:
        said.append(f"where {_conditions(desk, of.table_for(x), x['where'])}")
    return "; ".join(said)


def _conditions(desk: Desk, table: Table, where: Iterable[Sequence[Any]]) -> str:
    """As the provider gives them, with a symbol for every name."""
    said = []
    for name, op, values in where:
        f = table.by_id.get(name)
        words = [desk.ledger.name(f.hides, v) if f and f.hides else _said(desk, f.sent(v) if f else v) for v in values]
        said.append(f"{name.removesuffix(MONTH)} {op} {' or '.join(words)}".strip())
    return " and ".join(said)


# ------------------------------------------------------------------ the page has come to a step


def carry_out(user: User, ask: Ask, symbol: str, step: int) -> None:
    """What was laid down for this step, and only while the page carries the run out. One request is one Undo, also
    when it was stopped half way and begun again."""
    with transaction.atomic():
        mine(user)  # before the conversation, as everywhere, or two would wait for each other
        ask, put = makes.held(ask, symbol, "run", "These steps are not there any more.")
        if ask.did.get(symbol, {}).get("ran") != "begun":
            raise Stop(409, "gone", "These steps are not being carried out any more.")
        there = put.get("give", {}).get(str(step))
        if there is None:
            raise Stop(404, "gone", "This step is not there any more.")
        report, op = there[0] if is_own(there[0]) else named(there[0]).id, there[1]
        request = f"{ask.key} {symbol}"  # the page finds its answer by it
        if op["do"] == "remove":
            my_reports.remove(user, report, request, put["title"])
        elif op["do"] == "bring_back":
            my_reports.bring_back(user, report, request, put["title"])
        else:
            put_on = my_reports.build if op["do"] == "build" else my_reports.change
            try:
                put_on(user, report, lambda look: became(look, op), request, put["title"])
            except Refused as e:  # since the answer it was changed in another window
                raise Stop(409, "full", str(e)) from None


# ------------------------------------------------------------------ how it is offered

WHERE = a_list(
    "Which rows, all of these at once. Of colour exactly one. Else nothing",
    an_object(
        column=a_text("A column of the report"),
        op=a_text("How it is compared", enum=[*OPS]),
        values=a_list("With one of these: a symbol in a column of names; a word as the report has it; a day as "
                      f"2026-12-31, a month as 2027-01 for any day of it, or {FILES} for the day of the "
                      "files; or a number. A number is one that the person said, or 0. Did they say none, as in "
                      "“colour the late ones”, take 0 where that says it, else ask them. Nothing for known and "
                      "not_known"),
    ),
)  # fmt: skip
TOOLS = [
    a_tool("report_setup", "How a report of the page Reports is set up for this person: its columns, headings, order, "
           "figures, charts, colours and bars with their ids. Look before you change one.",
           report=a_text("Its id, such as expedite; or empty for the list of them, also those that they took off")),
    a_tool("change_report", f"Changes the reports of the page Reports for this person, and builds new ones there, "
           f"before their eyes and at once: one to {CHANGES_MOST} changes, one step after the other. For “add a chart "
           "to the report”, “colour the late ones red”, “hide this column”, “call it…”, “take this report off”, "
           "“bring it back”, “make me a report of…”, “delete this one and build it anew”. All that they asked for goes "
           "into one call. A new report asks a table of Nexus: ask it with ask_table first, and give the set to build. "
           "Nobody else sees any of it. To show a report to everyone, or to take one off for everyone, is a press of a "
           "Super Admin on the strip over the report: you cannot do it, so say where it stands.",
           title=a_text("What it does as a whole, in a few words of English: Undo is called so"),
           changes=a_list("In their order", an_object(
               do=a_text("build: a new report out of a set; its columns are those of the set, and it asks Nexus anew "
                         "each time, for the months of the page. name: of the report. line: what stands under the "
                         "name. head: of a column. show, hide: columns. move: columns to another place. group: the "
                         "rows under headings. sort. only: which rows it shows, for good. figure: one over the "
                         "table. chart: over the table. colour: rows or cells. bars_on, bars_off: a bar beside each "
                         "number of a column. take_off: a figure, chart or colour. original: all of it as Nexus has "
                         "it. remove: the report off their list; it is not deleted. bring_back", enum=[*DOES]),
               report=a_text(f"The id of the report, such as expedite. build: {NEW}, and {NEW} again for whatever else "
                             "is done to that report in this call; or the id of one that they had built, to have it "
                             "ask another set"),
               set=a_text("build: the set, such as d1, asked with ask_table with all of its rows (limit 0), but for a "
                          "number of rows that the person said. Else empty"),
               of=a_text("figure and chart of a report that they had built: another table that it counts in place of "
                         "the report's rows, as ask_table calls it. by, columns and where are of that table then. "
                         "Else empty"),
               text=a_text("build, name, line, head, and the title of a figure or chart: letter for letter as the "
                           "person said it, or in English without any number. Empty for name, line and head: as "
                           "Nexus has it. Else empty"),
               columns=a_list("The columns it is about, by their ids. figure and chart: the one that is counted, none "
                              "for count. colour: whose cells, or none for the whole row. group: under whose words, or "
                              "none for no headings. sort: none for the order of Nexus. Else nothing"),
               before=a_text("move: the column before which they stand then. Empty: at the end"),
               item=a_text("The id of a figure, chart or colour that is there: to take it off, or to change it. To "
                           "change one give all of its fields as they shall be. Empty: a new one"),
               how=a_text("figure and chart: what is worked out. Else empty", enum=["", *HOWS]),
               kind=a_text("chart: how it is drawn. lying: bars that lie, for names. Else empty", enum=["", *KINDS]),
               by=a_text("chart: the column along the axis. A column of days gives its months. Else empty"),
               split=a_text("chart: a column whose words divide each bar or line. Else empty"),
               most={"type": "integer", "description": "chart of names: only so many of the largest, 3 to 30. "
                     "0: all"},
               tone=a_text("colour: which. Else empty", enum=["", *TONES]),
               largest_first={"type": "boolean", "description": "sort: the largest or latest first"},
               where=WHERE))),
]  # fmt: skip
DO = {"report_setup": report_setup, "change_report": change_report}
