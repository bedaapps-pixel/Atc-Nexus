"""The reports changed by words (T152), one step after the other before the eyes of the person: what they are called,
their columns, order, headings and rows, figures and charts over the table, colours and bars; one taken off the list,
and one brought back.

What the provider asks for is worked out here first, on a copy and as a whole, so that nothing begins that cannot be
shown to its end. Each part becomes a step of the run (`steps.py`), and what the step does is kept beside the answer,
where no page sees it: the page only says to which step it has come (`carry_out`). It is theirs alone, and `Undo` on
the page takes the whole request back (`team/my_reports.py`).

No figure of a report comes from the provider. It says what is to be counted, `report_look.py` counts it. A number in
a limit or in a title is one that the person typed, zero, or the day of the files, and never one that sounded right.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from contextlib import contextmanager
from copy import deepcopy
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from django.db import transaction

from planning.models import User
from planning.reports import FLAT, REPORTS, named
from planning.reports.frame import Report
from planning.search import typed
from planning.web import Stop
from team import my_reports
from team.my_reports import Look

from . import makes
from .boards import kinds_of
from .ledger import SYMBOL, bare_symbol
from .models import Ask
from .names import in_words as names_in
from .query import HOWS, OPS, Query, Refused, called_otherwise, number_of, test_of
from .report_look import (
    BARS_MOST,
    CHARTS_MOST,
    FIGURES_MOST,
    FILES,
    NO_NUMBERS,
    RULES_MOST,
    TONES,
    Seen,
    sorted_in_words,
)
from .reports import name_of
from .steps import MOST, Walk, begins
from .tables import NAMELESS, Field
from .tools import Desk, a_list, a_text, a_tool, an_object

CHANGES_MOST = MOST - 1  # the page is opened first
NAME_MOST, LINE_MOST, HEAD_MOST, TITLE_MOST = 60, 160, 40, 60
WHERE_MOST, VALUES_MOST, SORTS_MOST = 5, 12, 3
SHOWN_MOST, SHOWN_LEAST = 30, 3  # bars of a chart that shows the largest ones
KINDS = ("bars", "lying", "stacked", "line", "area", "ring", "table")
# Where the parts of a set-up of which there can be several stand, and how many there may be.
SEVERAL = {"figures": FIGURES_MOST, "charts": CHARTS_MOST, "rules": RULES_MOST}
CALLED = {"figures": "figure", "charts": "chart", "rules": "colour"}
NOT_LONG = ("figure", "chart", "bars_on", "bars_off", "only")

type Change = Mapping[str, Any]


# ------------------------------------------------------------------ one change of a set-up


def became(look: Look, op: Mapping[str, Any]) -> Look:
    """The set-up after this step. The same step twice leaves what it left the first time."""
    out, do, key = deepcopy(look), op["do"], op.get("key", "")
    if do == "original":
        return {}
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
    elif do == "off":
        for x in SEVERAL:
            out[x] = [y for y in out.get(x, []) if y["id"] != op["value"]]
    if names := op.get("names"):
        out["names"] = [*out.get("names", []), *(x for x in names if x not in out.get("names", []))]
    out = {k: v for k, v in out.items() if v}
    return out if out.keys() - {"names"} else {}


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
_BROKEN = str.maketrans({"٫": ".", "٬": ",", "،": " ", "-": " ", "/": " "})
_TOKEN = re.compile(r"\d[\d,]*(?:\.\d+)?|[^\W\d_]+")
_NUMBER_WORD = re.compile(rf"\b(?:{'|'.join(_WORDS)})\b", re.I)
_MONTHS = {typed(w): n for n, words in enumerate((
    "january jan يناير", "february feb فبراير", "march mar مارس", "april apr ابريل", "may مايو", "june jun يونيو يونيه",
    "july jul يوليو يوليه", "august aug اغسطس", "september sep sept سبتمبر", "october oct اكتوبر",
    "november nov نوفمبر", "december dec ديسمبر"), 1) for w in words.split()}  # fmt: skip


def numbers_in(said: Iterable[str]) -> set[Decimal]:
    """Every number in what a person typed, in digits of any writing or in the words of English and Egyptian Arabic:
    “more than thirty five days”, “٢ ألف”. Two weeks are fourteen days as well."""
    out: set[Decimal] = set()
    for text in said:
        before: Decimal | None = None  # the number that ends just before this word
        for word in _TOKEN.findall(typed(SYMBOL.sub(" ", text)).translate(_BROKEN)):
            bare = word[1:] if word.startswith("و") and word[1:] in _SAID else word
            now = _digits(word) if word[0].isdigit() else _SAID.get(bare)
            if before is not None and word in _TIMES:
                now = before * _TIMES[word]
            elif before is not None and now is not None and _goes_on(before, now):
                now += before
            if word in _WEEKS:
                out.add(7 * _WEEKS[word] * (before or 1))
            if now is not None:
                out.add(now)
            if word not in ("and", "و"):
                before = now
    return out


def _digits(word: str) -> Decimal | None:
    try:
        return Decimal(word.replace(",", ""))
    except InvalidOperation:
        return None


def _goes_on(before: Decimal, now: Decimal) -> bool:
    """“thirty five”, “خمسة وتلاتين”, “hundred twenty”: said one after the other they are one number."""
    small, large = sorted((before, now))
    return (small < 10 <= large < 100 and large % 10 == 0) or (now < 100 <= before and before % 100 == 0)


def _their_words(desk: Desk, said: str, what: str, most: int) -> str:
    """A title, a head or a name. Letter for letter as the person typed it, or English without any number: whoever
    reads “300 late” over a chart takes it for a figure of Nexus."""
    said = " ".join(said.split())
    if any(bare_symbol(m[0]) in desk.ledger.figures for m in SYMBOL.finditer(said)):
        raise Refused(f"{what} holds no figure: it stands there on other days as well. Put a figure over the table.")
    bare, theirs = typed(SYMBOL.sub(r"\1", said)), desk.ledger.typed
    if not any(bare in typed(x) for x in theirs):
        for word in _NUMBER_WORD.findall(SYMBOL.sub(" ", said)):
            if not numbers_in([word]) <= numbers_in(theirs):
                raise Refused(f"{what} says “{word}”, and nobody counted that. Leave it out.")
    return name_of(desk, said, what, most)


# ------------------------------------------------------------------ the report as it will be


class _One:
    """One report while its changes are laid down: the set-up as it will be by then, and its steps."""

    def __init__(self, desk: Desk, r: Report, look: Look, off: bool):
        self.desk, self.r, self.look, self.off = desk, r, look, off
        self.own = {c.id for c in r.columns}  # without the months of a plan, which others will not have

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

    def one(self, x: Change, of: Seen) -> str:
        if len(x["columns"]) != 1:
            raise Refused("This takes one column in “columns”.")
        return self.column(x["columns"][0], of)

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

    def where(self, x: Change, of: Seen) -> list[list[Any]]:
        if len(x["where"]) > WHERE_MOST:
            raise Refused(f"“where” holds {WHERE_MOST} conditions at most.")
        return [self._condition(w, of) for w in x["where"]]

    def _condition(self, w: Mapping[str, Any], of: Seen) -> list[Any]:
        f, op = of.table.by_id[self.column(w["column"], of)], w["op"]
        if op in ("known", "not_known"):
            return [f.id, op, []]
        if not 1 <= len(w["values"]) <= VALUES_MOST:
            raise Refused(f"“{f.id} {op}” is compared with 1 to {VALUES_MOST} values.")
        return [f.id, op, [self._value(f, v) for v in w["values"]]]

    def _value(self, f: Field, said: str) -> str:
        said = said.strip()
        if f.kind == "text":
            if not f.hides or said in NAMELESS:
                return said
            there = self.desk.ledger.named(said)
            if there is None or there.get("part"):
                raise Refused(f"“{said}” is no symbol that was given. Use find first, and give the symbol.")
            return there["label"]
        if f.kind == "number":
            return self._number(f, said)
        return self._day(f, said)

    @property
    def _limits(self) -> list[tuple[str, str]]:
        """What stands in the set-up already, and so was the person's once."""
        asked = [self.look.get("only", []), *(x["where"] for key in SEVERAL for x in self.look.get(key, ()))]
        return [(f, v) for where in asked for f, _, values in where for v in values]

    def _number(self, f: Field, said: str) -> str:
        try:
            number = number_of(said)
        except ValueError:
            raise Refused(f"“{f.id}” is compared with a number such as 250.5, not with “{said}”.") from None
        theirs = numbers_in(self.desk.ledger.typed) | numbers_in(v for g, v in self._limits if g == f.id)
        if number and number not in theirs:
            raise Refused(f"The person never said {said}, and a limit is theirs to choose. Ask them in one sentence "
                          f"from how much on “{f.head}” counts, and change nothing until they say it.")  # fmt: skip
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
        return month and (whole or Decimal(day.day) in numbers)

    # ------------------------------------------------------------- what becomes of it

    def then(self, op: dict[str, Any], *words: str) -> dict[str, Any]:
        """The change carried out on the copy. `words`: in which a name can stand."""
        if names := names_in([w for w in words if w], self.desk.names):
            op["names"] = names
        after = became(self.look, op)
        if after == self.look:
            raise Refused("It is like that already.")
        self.look = after
        return op

    def works(self, key: str, item: Mapping[str, Any]) -> dict[str, Any]:
        """What it shows, or why it cannot be shown: as the page will work it out."""
        of = self.seen
        out = (of.figures if key == "figures" else of.charts)(of.rows)
        found = next(x for x in out if x["id"] == item["id"])
        if "refused" in found:
            raise Refused(found["refused"])
        self.fits(item["where"], of)
        return found

    def fits(self, where: Sequence[Sequence[Any]], of: Seen) -> None:
        """A word that no row has is perhaps another one in Nexus."""
        if where and not self.r.long:
            query = of.query(where)
            if not any(map(test_of(query, of.table), self.r.rows(of.source))):
                called_otherwise(query, of.source, self.desk.said, of.table)


# ------------------------------------------------------------------ the changes, each a step

type Laid = tuple[dict[str, Any], str, str]  # what is kept, what the person reads, and what the page points at


def _heads(of: Seen, columns: Iterable[str]) -> str:
    said = [f"“{of.table.by_id[c].head}”" for c in columns]
    return ", ".join(said[:-1]) + f" and {said[-1]}" if len(said) > 1 else said[0]


def _name(one: _One, x: Change) -> Laid:
    text = _their_words(one.desk, x["text"], "The name", NAME_MOST)
    label = f"Call it “{text}”" if text else f"Call it “{one.r.name}” again"
    return one.then({"do": "set", "key": "name", "value": text}, text), label, "name"


def _line(one: _One, x: Change) -> Laid:
    text = _their_words(one.desk, x["text"], "The line under the name", LINE_MOST)
    label = f"Write under its name: {text}" if text else "Write under its name what Nexus has there"
    return one.then({"do": "set", "key": "line", "value": text}, text), label, "line"


def _head(one: _One, x: Change) -> Laid:
    of = one.seen
    c, text = one.one(x, of), _their_words(one.desk, x["text"], "The head of a column", HEAD_MOST)
    label = f"Call the column “{of.table.by_id[c].head}” “{text or of.first[c].head}”"
    if text and any(typed(y.head) == typed(text) for y in of.columns if y.id != c):
        raise Refused(f"Another column is called “{text}” already.")
    return one.then({"do": "each", "key": "heads", "value": {c: text or None}}, text), label, f"column:{c}"


def _columns(one: _One, x: Change) -> Laid:
    of, hide = one.seen, x["do"] == "hide"
    some = one.some(x, of, any_month=True)
    if hide and some and next(iter(of.first)) in some:
        raise Refused(f"“{some[0]}” names the row and opens it, so it stays.")
    hidden = {c: None if of.first[c].hidden == hide else hide for c in some}
    label = f"{'Hide' if hide else 'Show'} the column{'s' * (len(some) > 1)} {_heads(of, some)}"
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
    rest = [c for c in ids if c not in some]
    at = rest.index(before) if before else len(rest)
    label = f"Put {_heads(of, some)} " + (f"before {_heads(of, [before])}" if before else "at the end")
    order = [*rest[:at], *some, *rest[at:]]
    return one.then({"do": "set", "key": "order", "value": order}), label, f"column:{some[0]}"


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
    return op, f"Sort by {sorted_in_words(one.seen)}" if some else "Sort as Nexus does", "sorted"


def _only(one: _One, x: Change) -> Laid:
    of = one.seen
    where = one.where(x, of)
    one.fits(where, of)
    op = one.then({"do": "set", "key": "only", "value": where})
    return op, f"Show only: {of.words(where)}" if where else "Show every row again", "only"


def _figure(one: _One, x: Change) -> Laid:
    of = one.seen
    item = {"id": one.item(x, "figures"), "title": _title(one, x), "how": _how(x), **_measured(one, x, of)}
    op = one.then({"do": "item", "key": "figures", "value": item}, item["title"])
    one.works("figures", item)
    return op, _put(x, "figure", item), f"item:{item['id']}"


def _chart(one: _One, x: Change) -> Laid:
    of = one.seen
    if not x["by"]:
        raise Refused("Say in “by” which column stands along the axis.")
    by, split = one.column(x["by"], of), one.column(x["split"], of) if x["split"] else ""
    if by == split:
        raise Refused("“split” is another column than “by”.")
    if x["kind"] not in KINDS:
        raise Refused(f"“kind” is one of: {', '.join(KINDS)}.")
    most = min(max(x["most"], SHOWN_LEAST), SHOWN_MOST) if x["most"] else 0
    item = {"id": one.item(x, "charts"), "title": _title(one, x), "kind": x["kind"], "by": by, "split": split,
            "how": _how(x), "most": most, **_measured(one, x, of)}  # fmt: skip
    op = one.then({"do": "item", "key": "charts", "value": item}, item["title"])
    found = one.works("charts", item)
    if chart := found.get("chart"):
        there = kinds_of(chart)
        if item["kind"] == "bars" and "stacked" in there:
            item["kind"] = "stacked"  # the parts of a bar stand on each other
        if item["kind"] not in there:
            raise Refused(f"What is in it cannot be drawn as {item['kind']}. It can be: {', '.join(there)}.")
        one.look = became(one.look, op)
    return op, _put(x, "chart", item), f"item:{item['id']}"


def _title(one: _One, x: Change) -> str:
    title = _their_words(one.desk, x["text"], "The title", TITLE_MOST)
    if not title:
        raise Refused("It needs a title in “text”: what it shows, in a few words.")
    return title


def _how(x: Change) -> str:
    if x["how"] not in HOWS:
        raise Refused(f"“how” is one of: {', '.join(HOWS)}.")
    return x["how"]


def _measured(one: _One, x: Change, of: Seen) -> dict[str, Any]:
    column = "" if x["how"] == "count" else one.one(x, of)
    if column in NO_NUMBERS and x["how"] != "different":
        raise Refused(f"“{column}” is a number that names a row, and no quantity.")
    return {"column": column, "where": one.where(x, of)}


def _put(x: Change, what: str, item: Mapping[str, Any]) -> str:
    return f"{'Change' if x['item'] else 'Add'} the {what} “{item['title']}”"


def _colour(one: _One, x: Change) -> Laid:
    of = one.seen
    if x["tone"] not in TONES:
        raise Refused(f"“tone” is one of: {', '.join(TONES)}.")
    where = one.where(x, of)
    if len(where) != 1:
        raise Refused("A colour has one condition in “where”. For another one add another colour.")
    one.fits(where, of)
    cells = one.some(x, of) if x["columns"] else []
    item = {"id": one.item(x, "rules"), "tone": x["tone"], "cells": cells, "where": where}
    op = one.then({"do": "item", "key": "rules", "value": item})
    what = f"in {_heads(of, cells)}" if cells else "the whole row"
    return op, f"{TONES[x['tone']]}, {what}: {of.words(where)}", f"item:{item['id']}"


def _bars(one: _One, x: Change) -> Laid:
    of, on = one.seen, x["do"] == "bars_on"
    some, there = one.some(x, of), one.look.get("bars", [])
    if wrong := [c for c in some if of.first[c].kind != "number" or c in NO_NUMBERS]:
        raise Refused(f"“{wrong[0]}” is no quantity, so it has no bar.")
    bars = [*there, *(c for c in some if c not in there)] if on else [c for c in there if c not in some]
    if len(bars) > BARS_MOST:
        raise Refused(f"{BARS_MOST} columns have bars at most, or none of them is read.")
    label = f"{'Bars' if on else 'No bars'} in {_heads(of, some)}"
    return one.then({"do": "set", "key": "bars", "value": bars}), label, f"column:{some[0]}"


def _off(one: _One, x: Change) -> Laid:
    there = {y["id"]: (key, y) for key in SEVERAL for y in one.look.get(key, ())}
    if x["item"] not in there:
        raise Refused(f"There is no “{x['item']}” on this report. report_setup gives the ids.")
    key, item = there[x["item"]]
    of = one.seen
    what = f"“{item['title']}”" if "title" in item else of.words(item["where"]) if of.has(item["where"]) else ""
    return one.then({"do": "off", "value": x["item"]}), f"Take the {CALLED[key]} off: {what}".rstrip(": "), ""


def _original(one: _One, _: Change) -> Laid:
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
    return {"do": "back"}, f"Bring “{one.seen.name}” back", ""


DOES: dict[str, Callable[[_One, Change], Laid]] = {
    "name": _name, "line": _line, "head": _head, "show": _columns, "hide": _columns, "move": _move, "group": _group,
    "sort": _sort, "only": _only, "figure": _figure, "chart": _chart, "colour": _colour, "bars_on": _bars,
    "bars_off": _bars, "take_off": _off, "original": _original, "remove": _remove, "bring_back": _back,
}  # fmt: skip
ON_LIST = ("remove", "bring_back")  # these are done on the page Reports, the others on that of the report


def change_report(desk: Desk, given: Mapping[str, Any]) -> str:
    title, changes = _their_words(desk, given["title"], "The title", makes.TITLE_MOST), given["changes"]
    if not title:
        raise Refused("Say in “title” what it does as a whole.")
    if not 1 <= len(changes) <= CHANGES_MOST:
        raise Refused(f"One to {CHANGES_MOST} changes are carried out at once. Do the most important ones, and say "
                      "what is left for the next time.")  # fmt: skip
    now, walk = my_reports.of(desk.user), Walk(desk)
    ones: dict[str, _One] = {}
    give: dict[str, Any] = {}
    for i, x in enumerate(changes, 1):
        try:
            if x["do"] not in DOES:
                raise Refused(f"There is no change “{x['do']}”. There are: {', '.join(DOES)}.")
            r = _report(now, x["report"])
            if r.id not in ones:
                look = now["looks"].get(r.id, {})
                desk.learns(look.get("names", ()))
                ones[r.id] = _One(desk, r, look, r.id in now["removed"])
            if r.long and x["do"] in NOT_LONG:
                raise Refused(f"{r.name} is a very long report: figures, charts, bars, and only some of its rows, are "
                              "not there for it yet. Tell the person so; the rest can be done.")  # fmt: skip
            op, label, shows = DOES[x["do"]](ones[r.id], x)
        except Refused as e:
            raise Refused(f"Nothing is done yet. Change {i}, {x['do']}: {e}") from None
        page = "reports" if x["do"] in ON_LIST else f"report-{r.id}"
        if walk.page != page:
            walk.open({"do": "open", "on": [page], "to": "as_it_is"})
        do = x["do"] if x["do"] in ON_LIST else "look"
        walk.put(do, label, report=r.id, **({"shows": shows} if shows else {}))
        give[str(len(walk.steps) - 1)] = [r.id, op]
    if len(walk.steps) > MOST:
        raise Refused(f"Nothing is done yet. On the page these become {len(walk.steps)} steps, and {MOST} are carried "
                      "out at once. Do one report now, and say which comes next.")  # fmt: skip
    symbol = desk.ledger.show("g", {"what": "run", "title": title, "steps": walk.steps, "give": give})
    return (f"{begins(symbol)} It changes only what this person sees, and Undo over the report takes all of it back: "
            "say that in a few words when it is the first time.")  # fmt: skip


def _report(now: Mapping[str, Any], said: str) -> Report:
    """By its id, or by its name: that of Nexus, or the one that the person gave it."""
    word = typed(said).removeprefix("report-")
    for r in REPORTS:
        if word in (r.id, typed(r.name), typed(now["looks"].get(r.id, {}).get("name") or r.name)):
            return r
    raise Refused(f"There is no report “{said}”. There are: {', '.join(r.id for r in REPORTS)}.")


# ------------------------------------------------------------------ what stands there now


def report_setup(desk: Desk, given: Mapping[str, Any]) -> str:
    now = my_reports.of(desk.user)
    if not given["report"]:
        lines = [_of_list(desk, now, r) for r in REPORTS]
        return "\n".join(["The reports of the page Reports, each by its id:", *lines])
    r = _report(now, given["report"])
    look = now["looks"].get(r.id, {})
    desk.learns(look.get("names", ()))
    of = Seen(r, desk.source(Query(r.id)), look)
    for x in _named_by_person(look):  # theirs also in a conversation in which they did not type it
        if (said := desk.known(x)) not in desk.ledger.typed:
            desk.ledger.typed.append(said)
    own = {c.id for c in r.columns}
    out = [_of_list(desk, now, r), "Its columns in their order: id = head, kind"]
    for c in of.columns:
        marks = f"{c.kind}{', hidden' if c.hidden else ''}{'' if c.id in own else ', a month of this plan'}"
        was = f", “{of.first[c.id].head}” in Nexus" if c.head != of.first[c.id].head else ""
        out.append(f"- {c.id} = {desk.ledger.text(desk.known(c.head))} ({marks}{was})")
    under = "none" if of.group == FLAT else of.group or "as Nexus has them"
    out.append(f"Headings: {under}. There can be: {', '.join(g.id for g in r.groups) or 'none'}.")
    out.append(f"Sorted by: {', '.join(s['id'] for s in of.sort) or 'as Nexus does'}.")
    if of.only:
        out.append(f"Shows only the rows where {_conditions(desk, of, of.only)}.")
    for key in SEVERAL:
        for x in of.look.get(key, ()):
            out.append(f"- {CALLED[key]} {x['id']}: {_item(desk, of, x)}")
    if of.look.get("bars"):
        out.append(f"Bars in: {', '.join(of.look['bars'])}.")
    if not look:
        out.append("Nothing of it was changed yet.")
    return "\n".join(out)


def _of_list(desk: Desk, now: Mapping[str, Any], r: Report) -> str:
    look, said = now["looks"].get(r.id, {}), f"- {r.id} = {r.name}"
    if look.get("name"):
        desk.learns(look.get("names", ()))
        said += f", which they call “{desk.ledger.text(desk.known(look['name']))}”"
    said += ", changed by them" if look else ""
    return said + (", off their list" if r.id in now["removed"] else "")


def _named_by_person(look: Look) -> Iterator[str]:
    yield from (x for x in (look.get("name"), look.get("line"), *look.get("heads", {}).values()) if x)
    yield from (x["title"] for key in ("figures", "charts") for x in look.get(key, ()))


def _item(desk: Desk, of: Seen, x: Mapping[str, Any]) -> str:
    said = [f"“{desk.ledger.text(desk.known(x['title']))}”"] if "title" in x else []
    if "tone" in x:
        said += [x["tone"], f"columns {', '.join(x['cells'])}" if x["cells"] else "the whole row"]
    else:
        said.append(f"{x['how']} {x['column']}".strip())
    said += [f"{k} {x[k]}" for k in ("kind", "by", "split", "most") if x.get(k)]
    if x["where"]:
        said.append(f"where {_conditions(desk, of, x['where'])}")
    return "; ".join(said)


def _conditions(desk: Desk, of: Seen, where: Iterable[Sequence[Any]]) -> str:
    """As the provider gives them, with a symbol for every name."""
    said = []
    for name, op, values in where:
        f = of.table.by_id.get(name)
        words = [desk.ledger.name(f.hides, v) if f and f.hides else desk.ledger.text(desk.known(v)) for v in values]
        said.append(f"{name} {op} {' or '.join(words)}".strip())
    return " and ".join(said)


# ------------------------------------------------------------------ the page has come to a step


def carry_out(user: User, ask: Ask, symbol: str, step: int) -> None:
    """What was laid down for this step, and only while the page carries the run out. One request is one Undo; asked for
    once more by the person it is another one."""
    with transaction.atomic(), _in_words():
        ask, put = makes.held(ask, symbol, "run", "These steps are not there any more.")
        at = ask.did.get(symbol, {})
        if at.get("ran") != "begun":
            raise Stop(409, "gone", "These steps are not being carried out any more.")
        there = put.get("give", {}).get(str(step))
        if there is None:
            raise Stop(404, "gone", "This step is not there any more.")
        report, op = named(there[0]).id, there[1]
        request = f"{ask.key} {symbol} {at['at']}"  # the page finds its answer by the first two
        if op["do"] == "remove":
            my_reports.remove(user, report, request, put["title"])
        elif op["do"] == "back":
            my_reports.bring_back(user, report, request, put["title"])
        else:
            my_reports.change(user, report, lambda look: became(look, op), request, put["title"])


@contextmanager
def _in_words() -> Iterator[None]:
    """Between the answer and this step the report can have been changed in another window."""
    try:
        yield
    except Refused as e:
        raise Stop(409, "full", str(e)) from None


# ------------------------------------------------------------------ how it is offered

WHERE = a_list(
    "Which rows, all of these at once. Of colour exactly one. Else nothing",
    an_object(
        column=a_text("A column of the report"),
        op=a_text("How it is compared", enum=[*OPS]),
        values=a_list("With one of these: a symbol in a column of names; a word as the report has it; a day as "
                      f"2026-12-31, a month as 2027-01, or {FILES} for the day of the files; or a number. A number is "
                      "one that the person said, or 0. Did they say none, as in “colour the late ones”, take 0 where "
                      "that says it, else ask them. Nothing for known and not_known"),
    ),
)  # fmt: skip
TOOLS = [
    a_tool("report_setup", "How a report of the page Reports is set up for this person: its columns, headings, order, "
           "figures, charts, colours and bars with their ids. Look before you change one.",
           report=a_text("Its id, such as expedite; or empty for the list of them, also those that they took off")),
    a_tool("change_report", f"Changes the reports of the page Reports for this person, before their eyes and at once: "
           f"one to {CHANGES_MOST} changes, one step after the other. For “add a chart to the report”, “colour the "
           "late ones red”, “hide this column”, “call it…”, “take this report off”, “bring it back”. All that they "
           "asked for goes into one call.",
           title=a_text("What it does as a whole, in a few words of English: Undo is called so"),
           changes=a_list("In their order", an_object(
               do=a_text("name: of the report. line: what stands under the name. head: of a column. show, hide: "
                         "columns. move: columns to another place. group: the rows under headings. sort. only: which "
                         "rows it shows, for good. figure: one over the table. chart: over the table. colour: rows or "
                         "cells. bars_on, bars_off: a bar beside each number of a column. take_off: a figure, chart or "
                         "colour. original: all of it as Nexus has it. remove: the report off their list; it is not "
                         "deleted. bring_back", enum=[*DOES]),
               report=a_text("The id of the report, such as expedite"),
               text=a_text("name, line, head, and the title of a figure or chart: letter for letter as the person said "
                           "it, or in English without any number. Empty for name, line and head: as Nexus has it. Else "
                           "empty"),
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
               most={"type": "integer", "description": "chart of names: only so many of the largest, 3 to 30. 0: all"},
               tone=a_text("colour: which. Else empty", enum=["", *TONES]),
               largest_first={"type": "boolean", "description": "sort: the largest or latest first"},
               where=WHERE))),
]  # fmt: skip
DO = {"report_setup": report_setup, "change_report": change_report}
