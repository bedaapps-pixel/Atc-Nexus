"""What a sentence itself says of days and quantities, without any AI. What the provider read of a supplier's words
counts only where the sentence it names holds it: a day or a quantity that is not there stays open for a person."""

from __future__ import annotations

import re
import textwrap
import unicodedata
from collections.abc import Iterator
from datetime import date, timedelta
from decimal import Decimal
from itertools import dropwhile, takewhile

PIECES_MOST = 400  # of one reply
PIECE_MOST = 600  # letters
# Where the older e-mails begin, below what was written now. Our own request stands there, with its own days.
_OLDER = re.compile(
    r"^\s*((?:-{2,}\s*|begin )(?P<forwarded>forwarded message)[ :-]*"
    r"|-{2,}\s*original message|_{10,}\s*$|on .{5,150} wrote:\s*$|في .{5,150} كتب.{0,80}:\s*$"
    r"|from:\s.+\n\s*(sent|date|to):\s|من:\s.+\n\s*(تاريخ|إلى|تم))",
    re.I | re.M,
)
# The head of a mail stands above its words, and is none of them. A line such as “Date: 10 January” alone is no head: it
# says who wrote.
_RULE = re.compile(r"\s*(?:_{10,}|-{2,}(?:.*(?:message|mail).*)?)?\s*", re.I)
_FROM = re.compile(r"[^\S\n]*(?:from|من)\s*:", re.I)
_HEAD = re.compile(
    r"\s*(?:from|sent|date|to|cc|bcc|subject|reply-to|importance|attachments?"
    r"|من|تاريخ[^:]{0,15}|تم[^:]{0,15}|التاريخ|إلى|نسخة|الموضوع)\s*:",
    re.I,
)
_MONTHS = {
    1: "january januar jan يناير كانون-الثاني",
    2: "february februar feb فبراير شباط",
    3: "march märz mar مارس آذار اذار",
    4: "april apr أبريل ابريل نيسان",
    5: "may mai مايو أيار ايار",
    6: "june juni jun يونيو يونيه حزيران",
    7: "july juli jul يوليو يوليه تموز",
    8: "august aug أغسطس اغسطس آب",
    9: "september sept sep سبتمبر أيلول ايلول",
    10: "october oktober oct okt أكتوبر اكتوبر تشرين-الأول",
    11: "november nov نوفمبر تشرين-الثاني",
    12: "december dezember dec dez ديسمبر كانون-الأول",
}  # fmt: skip
MONTHS = {name.replace("-", " "): n for n, names in _MONTHS.items() for name in names.split()}
_NAME = "|".join(sorted(map(re.escape, MONTHS), key=len, reverse=True))
_ENDS = re.compile(rf"(?<=[.!?؟;؛])\s+(?=[^\W\d_])(?!(?:{_NAME})(?!\w))", re.I)  # “4. January” is one day
_UNIT = (
    r"(?:(?:mm|cm|m|km|kg|g|t|tons?|tonnes?|kv|kva|l|lt|ltrs?|lit(?:er|re)s?|met(?:er|re)s?|pcs?|pieces?|ea|units?|nos"
    r"|sheets?|rolls?|coils?|drums?|sets?|stk|x|كجم|كيلو|طن|متر|لتر|قطع[ةه]?|حبة)[²³23]?(?!\w)|%)"
)
# “4 January 4,000 kg” and “4 January 25 pieces” name no year.
_MONTH = rf"(?:st|nd|rd|th)?[\s./-]{{0,3}}(?:of\s+)?(?:{_NAME})(?!\w)"  # “10 January, 28 January” are two days
_FULL = rf"(20\d\d)(?!\d|[.,]\d|\s*{_UNIT})"
_YEAR = rf"(?:[./-](?:{_FULL}|(\d\d)(?!\d|[.,]\d|\s*{_UNIT}|{_MONTH}))|\s?['’](\d\d)(?!\d)|[,\s]{{1,3}}{_FULL})?"
_NAMED = re.compile(rf"(?<!\d)(\d{{1,2}})(?:st|nd|rd|th)?[\s./-]{{0,3}}(?:of\s+)?({_NAME})(?!\w)\.?{_YEAR}", re.I)
_NAMED_FIRST = re.compile(
    rf"(?<!\w)({_NAME})\.?[\s-]{{1,3}}(\d{{1,2}})(?!\d|[.,]\d{{1,3}}(?!\d)|\s*{_UNIT})(?:st|nd|rd|th)?"
    rf"(?:[,\s]{{1,3}}{_FULL})?",
    re.I,
)
_ISO = re.compile(
    r"(?<!\d)(?:(?<!\d[/.-])|(?<=20\d\d[/.-]\d\d[/.-]\d\d[/.-]))(20\d\d)([-/.])(\d{1,2})\2(\d{1,2})(?!\d)"
)
_FIGURES = re.compile(
    rf"(?<![\d.,/-])(\d{{1,2}})([./-])(\d{{1,2}})(?:\2(20\d\d|\d\d))?(?![\d/-]|[.,]\d)(?!\s*{_UNIT})",
    re.I,
)
# The marks of Arabic between digits: of thousands, of the whole ones, and its comma.
_MARKS = str.maketrans("\u066c\u066b\u060c", ",.,")
# A year that the pattern above does not take for one, since it can be a quantity: “4 Jan 28”, “4 January 2028 set”.
_BEHIND = re.compile(
    rf"(?:st|nd|rd|th)?[\s,.]{{1,3}}(?:(20\d\d)(?!\d|[.,]\d)|(\d\d)(?!\d|[.,]\d|\s*{_UNIT}|{_MONTH}))", re.I
)
_YEARS = 5  # so far ahead a figure can be one
_KINDS = {
    "kg": "kg kgs kilo kilos kilogram kilograms كجم كيلو كيلوجرام كيلوغرام",
    "t": "t ton tons tonne tonnes mt طن أطنان اطنان",
    "g": "g gr gram grams جرام غرام",
    "pc": "pc pcs piece pieces ea each nos unit units stk قطعة قطعه قطع حبة",
    "m": "m mtr mtrs meter meters metre metres متر",
    "l": "l lt ltr ltrs liter liters litre litres لتر",
    "roll": "roll rolls", "sheet": "sheet sheets", "set": "set sets", "drum": "drum drums", "coil": "coil coils",
    "bag": "bag bags", "box": "box boxes", "pallet": "pallet pallets",
}  # fmt: skip
_COUNTED = {"pc", "roll", "sheet", "set", "drum", "coil"}  # a drum can be the piece that is counted
_KIND = {word: kind for kind, words in _KINDS.items() for word in words.split()}
_WORD_BEHIND = re.compile(r"\s*([^\W\d_]+)")
_NUMBER = re.compile(r"(?<![\w.,])\d(?:[\d.,'’  ]*\d)?")


def plain(said: str) -> str:
    """Arabic digits as ours, and one kind of space. As long as before, so that a place in it stays the same place."""
    return "".join(str(unicodedata.decimal(c, c)) for c in said).translate(_MARKS)


def newest(said: str) -> tuple[str, bool]:
    """What was written now, and whether something older stood below it or between."""
    said = said.replace("\r\n", "\n").replace("\r", "\n")
    now, cut = _above(said)
    lines = now.split("\n")
    own = [x for x in lines if not x.lstrip().startswith(">")]
    kept = "\n".join(own).strip()
    return (kept, cut or len(own) < len(lines)) if kept else (said.strip(), False)


def _above(said: str) -> tuple[str, bool]:
    """Without the older mails under it. What was forwarded is what somebody wants to have read, and counts whole."""
    for mark in _OLDER.finditer(said):
        above = said[: mark.start()]
        if mark["forwarded"]:
            below, cut = _above(said[mark.end() :])
            return f"{above}\n{below}", cut
        if _has_words(above, inside=bool(_FROM.match(mark[0]))):
            return above, True
    return said, False


def _has_words(said: str, *, inside: bool) -> bool:
    """Whether anything stands there but the head of a mail. `inside`: it ends where a head names who wrote, so the
    lines right above that belong to the same head."""
    lines = said.removesuffix("\n").split("\n")
    while inside and lines and _HEAD.match(lines[-1]):
        lines.pop()
    lines = [*dropwhile(_RULE.fullmatch, lines)]
    head = [*takewhile(str.strip, lines)]
    if any(map(_FROM.match, head)) and _HEAD.match(head[0]):
        lines = lines[1 + max(n for n, x in enumerate(head) if _HEAD.match(x)) :]
    return not all(map(_RULE.fullmatch, lines))


def pieces(said: str) -> list[str]:
    """Its sentences, in their turn. A line of a table is one, and a very long one falls into several."""
    out = []
    for line in said.split("\n"):
        if line := " ".join(line.split()):
            out += [line] if "|" in line else _ENDS.split(line)
    return [part for x in out for part in textwrap.wrap(x, PIECE_MOST, break_on_hyphens=False)]


def days_in(said: str, today: date) -> dict[date, date | None]:
    """Every day it names. Beside it the other day that the same figures can mean, such as 4/1. Without a year it is the
    one that comes next: a supplier speaks of what is to come."""
    said, out = plain(said), {}
    for m in _ISO.finditer(said):
        out |= dict.fromkeys(_day(int(m[1]), int(m[3]), int(m[4])))
    rest = _ISO.sub(" ", said)
    for m in _FIGURES.finditer(rest):
        a, b, year = int(m[1]), int(m[3]), _year(m[4])
        one, other = (next(iter(x), None) for x in (_next(year, b, a, today), _next(year, a, b, today)))
        out |= {x: y if y != x else None for x, y in ((one, other), (other, one)) if x}
    for day, month, year in _by_name(rest):  # in words it is plain, so this stands last
        out |= dict.fromkeys(_next(year, month, day, today))
    return out


def years_behind(said: str, day: date, today: date) -> set[int]:
    """What stands behind this day and can be its year, though `days_in` leaves that open."""
    said, out = plain(said), set()
    for named, n, month in ((_NAMED, 1, 2), (_NAMED_FIRST, 2, 1)):
        for m in named.finditer(said):
            alone = (int(m[n]), MONTHS[m[month].lower()]) == (day.day, day.month) and not any(m.groups()[2:])
            if alone and (behind := _BEHIND.match(said, m.end())):
                out.add(_year(behind[1] or behind[2]))
    return {x for x in out if today.year - 1 <= x <= today.year + _YEARS}


def _by_name(said: str) -> Iterator[tuple[int, int, int | None]]:
    for m in _NAMED.finditer(said):
        yield int(m[1]), MONTHS[m[2].lower()], _year(next(filter(None, m.groups()[2:]), None))
    for m in _NAMED_FIRST.finditer(_NAMED.sub(" ", said)):
        yield int(m[2]), MONTHS[m[1].lower()], _year(m[3])


def _year(said: str | None) -> int | None:
    return None if not said else int(said) + (2000 if len(said) == 2 else 0)


def _day(year: int, month: int, day: int) -> set[date]:
    try:
        return {date(year, month, day)}
    except ValueError:
        return set()


def _next(year: int | None, month: int, day: int, today: date) -> set[date]:
    if year:
        return _day(year, month, day)
    near = [x for y in (today.year, today.year + 1) for x in _day(y, month, day) if x >= today - timedelta(days=30)]
    return {min(near)} if near else set()


def numbers_in(said: str) -> set[Decimal]:
    """Every quantity it can mean: “4,000” is four thousand, and in some countries four."""
    said, out = plain(said), set()
    for m in _NUMBER.finditer(said):
        for part in {m[0], *re.split(r"[  ](?!\d{3}(?!\d))", m[0])}:
            out |= _readings(re.sub(r"[  '’]", "", part))
    return out


def other_unit(said: str, qty: Decimal, uom: str) -> bool:
    """Whether the words count this quantity in another unit than the plan: “4 tons” of what is counted in KG."""
    said, own = plain(said), _KIND.get(uom.lower().strip("."))
    units = {
        _KIND.get(behind[1].lower())
        for m in _NUMBER.finditer(said)
        if (behind := _WORD_BEHIND.match(said, m.end())) and qty in numbers_in(m[0])
    } - {None}
    same = _COUNTED if own == "pc" else {own, "pc"} if own in _COUNTED else {own}
    return bool(own and units and not units & same)


def _readings(said: str) -> set[Decimal]:
    said = said.strip(".,")
    if not said:
        return set()
    marks = [c for c in said if c in ".,"]
    if not marks:
        return {Decimal(said)}
    last = marks[-1]
    out = set()
    if marks.count(last) == 1:  # it can end the whole ones
        whole, _, part = said.rpartition(last)
        out.add(Decimal(re.sub(r"[.,]", "", whole) + "." + part))
    if len(set(marks)) == 1 and re.fullmatch(rf"\d{{1,3}}(\{last}\d{{3}})+", said):
        out.add(Decimal(re.sub(r"[.,]", "", said)))
    return out
