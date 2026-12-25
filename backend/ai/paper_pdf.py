"""A file of the assistant as a PDF. The page is set by typst (`paper.typ`); the places of the marks of a chart, and
which rows and columns stand on paper, are worked out here."""

from __future__ import annotations

import json
import math
import subprocess
import sys
import threading
from collections.abc import Mapping, Sequence
from datetime import date
from decimal import Decimal
from itertools import pairwise
from pathlib import Path
from typing import Any

from planning.excel import UNKNOWN

from . import looks
from .looks import BRAND, INKS, LOOKS, OF_WORD, TINTS, colours
from .names import ARABIC
from .papers import AS_FITS, EXCEL, Content, Decision, Figure, Section, label_of, lies, shown
from .query import UNIT

HERE = Path(__file__).parent
SHORT = 20  # rows of a part without headings, when nobody said how many
SHORT_GROUPS, SHORT_IN_GROUP = 8, 6  # and of one with headings
WHOLE_LEAST = 4  # rows that are left over: so few are not worth a line that says so
COLUMNS_MOST = 12
LETTERS_ACROSS = 104  # of a page that stands
NAME_MOST = 34  # letters beside a bar
# Two columns that are read as one: the second stands under the first.
PAIRS = {"code": "name", "ref": "product"}
CELLS_MOST = 9_000  # of all the tables on paper: about 450 MB while it is set
SECONDS_MOST = 120
_one = threading.Lock()


def draw(of: Content) -> bytes:
    has_excel, room = EXCEL in of.files, _room(of.sections)
    sections = [_section(x, has_excel, rows) for x, rows in zip(of.sections, room, strict=True)]
    wide = max((x["across"] for x in sections if x["table"]), default=0) > LETTERS_ACROSS
    said = {
        "title": _words(of.title),
        "day": f"Files of {shown(of.cutoff, 'date')}",
        "made": of.made,
        "headline": _words(of.headline or of.title),
        "below": [_words(x) for x in (of.below, of.period) if x],
        "words": [_words(x.strip()) for x in of.words.splitlines() if x.strip()],
        "figures": [_figure(x) for x in of.figures],
        "decide": [_decision(x) for x in of.decide],
        "sections": sections,
        "wide": wide if of.sheet == AS_FITS else of.sheet == "landscape",
        "looks": {x: getattr(looks, x) for x in ("BRAND", "DEEP", "ON_DEEP", "INK", "MUTED", "TINT", "LINE")}
        | {"HEAD": looks.HEAD_TINT},
        "unsure": INKS["unsure"],
    }
    return _set(json.dumps(said).encode())


def _room(sections: Sequence[Section]) -> list[int]:
    """How many rows of each part may stand on paper. When all of them together are too many, those that ask for little
    have it all, and the others the same share each."""
    out, left = [x.most for x in sections], CELLS_MOST
    wide = [max(1, min(COLUMNS_MOST, len(_places(x)))) for x in sections]
    asked = {i: min(x.most, len(x.rows)) * wide[i] for i, x in enumerate(sections) if x.table and x.most}
    for n, i in enumerate(sorted(asked, key=asked.__getitem__)):
        share = left // (len(asked) - n)
        if asked[i] > share:
            out[i] = max(SHORT, share // wide[i])
        left -= min(asked[i], share)
    return out


def _set(page: bytes) -> bytes:
    """One at a time: each may take half of the memory that there is."""
    with _one:
        done = subprocess.run(  # noqa: S603  our own program, and nothing of a person in the command
            [sys.executable, "-I", str(HERE / "typesetter.py")], input=page, capture_output=True, timeout=SECONDS_MOST
        )
    if done.returncode or not done.stdout.startswith(b"%PDF"):
        raise RuntimeError("no PDF came")  # what it said may have names of the plan in it
    return done.stdout


def _words(said: str) -> dict[str, Any]:
    """A name that the person gave can be Arabic, and is read from its own side."""
    return {"text": said, "rtl": bool(ARABIC.search(said))}


def _figure(x: Figure) -> dict[str, Any]:
    left = f". {x.without:,} rows are not known, and not in it" if x.without else ""
    said = shown(x.value, x.kind) or "none"
    return {"text": said, "unit": x.unit, "long": len(said) > 9, "label": _words(x.label + left),
            "ink": INKS.get(x.look, looks.INK)}  # fmt: skip


def _decision(x: Decision) -> dict[str, Any]:
    known = isinstance(x.orders, (int, float, Decimal))
    first = f" Needed by {shown(x.first, 'date')}." if isinstance(x.first, date) else ""
    return {"do": x.do, "why": x.why + first, "many": shown(x.orders, "number") if known else "",
            "waits": "order waits" if x.orders == 1 else "orders wait", "ink": INKS.get(x.look, looks.INK)}  # fmt: skip


# ------------------------------------------------------------------ a table


def _section(of: Section, has_excel: bool, room: int) -> dict[str, Any]:
    """`room`: how many rows may stand on paper; 0: a short list."""
    places = _places(of)
    left = len(places) - COLUMNS_MOST
    places = places[:COLUMNS_MOST]
    groups, notes = _some(of, room)
    drawn = [
        {
            "head": _group(of, name, len(whole)) if of.under is not None else None,
            "rows": [[_cell(of, row, at) for at in places] for row in some],
            "more": f"and {of.many(len(whole) - len(some))} more" if len(some) < len(whole) else "",
        }
        for name, some, whole in groups
    ]
    foot = [_total(of, i, at) for i, at in enumerate(places)] if of.sums and not notes and of.under is None else []
    if left > 0:
        notes.append(f"{left} more columns are left out")
    widths = [_width(of, at, [row[i] for g in drawn for row in g["rows"]] + ([foot[i]] if foot else []))
              for i, at in enumerate(places)]  # fmt: skip
    all_of_it = "All of it" if of.total <= len(of.rows) else f"The first {len(of.rows):,}"
    where = f"{all_of_it} {'stand' if all_of_it[0] == 'T' else 'stands'} in the Excel file."
    if not has_excel:
        where = f"An Excel file has {all_of_it[0].lower()}{all_of_it[1:]}."
    note = f"Which rows: {of.shown}, {of.period}. "
    return {
        "title": _words(of.title),
        "about": _words(of.about),
        "front": of.front and of.chart is not None,
        "chart": _chart(of.chart) if of.chart else None,
        "table": of.table,
        "heads": [of.columns[at.first].head for at in places],
        "right": [of.columns[at.first].kind == "number" for at in places],
        "widths": widths,
        "across": sum(widths) + 2 * len(widths),
        "groups": drawn,
        "foot": foot,
        "note": note + (f"{'; '.join(notes)}. {where}" if notes else "") if of.table else "",
        "empty": not of.rows,
    }


class _Place:
    """A column on paper: with the one that stands under it, or with its unit."""

    def __init__(self, first: int, under: int | None = None, unit: int | None = None):
        self.first, self.under, self.unit = first, under, unit


def _places(of: Section) -> list[_Place]:
    at = {c.id: i for i, c in enumerate(of.columns) if i != of.under}
    quantities = [i for i in at.values() if (c := of.columns[i]).field and c.field.adds and c.how != "different"]
    # With one quantity its unit stands beside it, and needs no column.
    unit = at.get(UNIT) if len(quantities) == 1 else None
    pairs = {at[a]: at[b] for a, b in PAIRS.items() if a in at and b in at}
    gone = {*pairs.values(), unit}
    return [_Place(i, pairs.get(i), unit if i in quantities else None) for i in at.values() if i not in gone]


def _some(of: Section, most_rows: int) -> tuple[list[tuple[Any, list[list[Any]], list[list[Any]]]], list[str]]:
    """The rows that stand on paper, by their heading, and what is left out. A list that is cut says so."""
    groups, notes = of.groups if of.rows else [], []
    if of.under is None:
        most = most_rows or (SHORT if len(of.rows) > SHORT + WHOLE_LEAST else len(of.rows))
        if len(of.rows) > most or of.total > len(of.rows):
            notes.append(f"The first {min(most, len(of.rows)):,} of {of.many(of.total)} stand here")
        return [(None, of.rows[:most], of.rows)] if groups else [], notes
    if not most_rows:
        few = groups if len(groups) <= SHORT_GROUPS + 2 else groups[:SHORT_GROUPS]
        each = max(SHORT_IN_GROUP, 2 * SHORT // max(1, len(few)))
        some = [(name, rows if len(rows) <= each + WHOLE_LEAST else rows[:each], rows) for name, rows in few]
    else:
        some, room = [], most_rows
        for name, rows in groups:
            if room <= 0:
                break
            some.append((name, rows[:room], rows))
            room -= len(rows)
    if len(some) < len(groups):
        head = of.columns[of.under].head
        rest = sum(len(rows) for _, rows in groups[len(some) :])
        notes.append(f"{len(some)} of {len(groups):,} headings ({head}) stand here, without {of.many(rest)}")
    return some, notes


def _group(of: Section, name: Any, many: int) -> dict[str, Any]:
    said = shown(name, of.columns[of.under].kind) or "None"
    tone = OF_WORD.get(name) if isinstance(name, str) else None
    return {
        "name": _words(said),
        "called": of.called.get(name, ""),
        "many": of.many(many),
        "ink": INKS[tone] if tone else None,
    }


def _cell(of: Section, row: Sequence[Any], at: _Place) -> dict[str, Any]:
    column, value = of.columns[at.first], row[at.first]
    tone = TINTS[OF_WORD[value]] if isinstance(value, str) and value in OF_WORD else None
    text = shown(value, column.kind)
    known = isinstance(value, (int, float, Decimal, date))
    return {
        **_words(text),
        "tone": tone,
        "unknown": value is UNKNOWN,
        "sub": _words(shown(row[at.under], "text")) if at.under is not None else None,
        "unit": shown(row[at.unit], "text") if at.unit is not None and known else "",
        "strong": at.under is not None or (column.how != "" and column.kind == "number"),
    }


def _total(of: Section, i: int, at: _Place) -> dict[str, Any]:
    text = shown(of.sums.get(at.first), "number")
    unit = shown(of.rows[0][at.unit], "text") if text and at.unit is not None else ""
    plain = {"tone": None, "unknown": False, "sub": None, "unit": unit, "strong": True}
    return _words("All together" if i == 0 and not text else text) | plain


def _width(of: Section, at: _Place, cells: Sequence[Mapping[str, Any]]) -> float:
    head = of.columns[at.first].head
    word = max(map(len, head.split()), default=0)
    longest = max((len(x["text"]) + (len(x["unit"]) + 1 if x["unit"] else 0) for x in cells), default=0)
    under = max((len(x["sub"]["text"]) for x in cells if x["sub"]), default=0)
    # Long words go onto a second line; what stands under them is set smaller.
    return max(6, word + 1, min(30, longest), min(34, 0.8 * under))


# ------------------------------------------------------------------ a chart


def _chart(of: Mapping[str, Any]) -> dict[str, Any]:
    labels = [label_of(x, of["labelKind"]) for x in of["labels"]]
    looks_, series, kind = colours([x["look"] for x in of["series"]]), of["series"], of["kind"]
    stacked = kind in ("stacked", "lying_stacked", "area")
    values = [[None if v is None else float(v) for v in x["values"]] for x in series]
    marks = [LOOKS.get(x, BRAND) for x in of["looks"]] if of.get("looks") and kind != "ring" else None
    out = {
        "unit": of["unit"],
        "labels": [_words(x if len(x) <= NAME_MOST else f"{x[: NAME_MOST - 1]}…") for x in labels],
        "keys": [{"name": x["name"], "colour": c} for x, c in zip(series, looks_, strict=True)],
        "kind": "ring" if kind == "ring" else "lying" if lies(of, labels, values) else "standing",
        "bars": [], "lines": [], "areas": [], "ends": [], "ticks": [], "room": 0, "names": 0,
    }  # fmt: skip
    if kind == "ring":
        return out | _ring(of, labels, values[0])
    low, high, ticks = _axis(values, stacked)
    share = lambda v: (v - low) / (high - low)  # noqa: E731
    out |= {
        "ticks": [{"at": share(t), "text": _short(t, high), "zero": t == 0} for t in ticks],
        "room": 6 + 4.6 * max(len(_short(t, high)) for t in ticks),
        "names": 12 + 5.3 * min(NAME_MOST, max(map(len, labels))),
    }
    if kind == "line":
        for one, colour in zip(values, looks_, strict=True):
            points = [None if v is None else {"at": i, "y": share(v)} for i, v in enumerate(one)]
            parts = [[a, b] for a, b in pairwise(points) if a and b]
            out["lines"].append({"colour": colour, "parts": parts, "points": [p for p in points if p]})
        return out
    if kind == "area":
        base = [0.0] * len(labels)
        for one, colour in zip(values, looks_, strict=True):
            top = [b + (v or 0) for b, v in zip(base, one, strict=True)]
            out["areas"].append({"colour": colour, "low": [share(v) for v in base], "high": [share(v) for v in top]})
            base = top
        return out
    return out | _bars(labels, values, looks_, marks, share, stacked=stacked, high=high)


def _bars(
    labels: Sequence[str], values: Sequence[Sequence[float | None]], colour_of: Sequence[str],
    marks: Sequence[str] | None, share: Any, *, stacked: bool, high: float,
) -> dict[str, Any]:  # fmt: skip
    bars, ends, alone = [], [], len(values) == 1
    for i in range(len(labels)):
        up = down = 0.0
        for nth, (one, colour) in enumerate(zip(values, colour_of, strict=True)):
            v = one[i]
            if not v:
                continue
            base = (up if v > 0 else down) if stacked else 0.0
            if stacked and v > 0:
                up += v
            elif stacked:
                down += v
            bars.append({
                "at": i, "from": share(min(base, base + v)), "to": share(max(base, base + v)),
                "colour": marks[i] if marks else colour, "below": v < 0, "whole": not stacked, "nth": nth,
                "of": 1 if alone or stacked else len(values), "beside": 0 if stacked else nth - (len(values) - 1) / 2,
                "text": shown(v, "number") if alone and len(labels) <= 12 else "",
                # A figure inside a part, where it has the room.
                "inside": _short(v, high) if stacked and not alone and v / (high or 1) > 0.035 else "",
            })  # fmt: skip
        there = [x[i] for x in values if x[i] is not None]
        ends.append({"at": share(up if stacked else max(there, default=0)),
                     "text": shown(sum(there) if stacked or alone else max(there), "number") if there else "not known",
                     "each": [shown(x[i], "number") if x[i] is not None else "" for x in values]})  # fmt: skip
    return {"bars": bars, "ends": ends}


def _ring(of: Mapping[str, Any], labels: Sequence[str], values: Sequence[float | None]) -> dict[str, Any]:
    whole = sum(v or 0 for v in values)
    tones = of.get("looks")
    several = [LOOKS[x] for x in tones] if tones and len(set(tones)) == len(tones) else [
        looks.PARTS[i] for i in range(len(labels))]  # fmt: skip
    slices, at = [], 0.0
    for label, v, colour in zip(labels, values, several, strict=True):
        part = (v or 0) / whole if whole else 0
        slices.append({"name": _words(label), "from": at, "to": at + part, "colour": colour,
                       "text": "not known" if v is None else shown(v, "number"),
                       "share": f"{shown(round(part * 100, 1), 'number')}%"})  # fmt: skip
        at += part
    return {"slices": slices, "whole": shown(whole, "number"), "keys": []}


def _axis(values: Sequence[Sequence[float | None]], stacked: bool) -> tuple[float, float, list[float]]:
    """From round step to round step, with 0 on it."""
    if stacked:
        of_label = [[v for v in some if v is not None] for some in zip(*values, strict=True)]
        ends = [sum(v for v in some if (v > 0) == up) for some in of_label for up in (True, False)]
    else:
        ends = [v for x in values for v in x if v is not None]
    low, high = min(0.0, *ends, 0.0), max(0.0, *ends, 0.0)
    raw = (high - low or 1) / 4
    ten = 10.0 ** math.floor(math.log10(raw))
    step = next((m * ten for m in (1, 2, 5) if m * ten >= raw), 10 * ten)
    first, last = math.floor(low / step), max(1 if high >= 0 and low == 0 else 0, math.ceil(high / step))
    ticks = [float(f"{i * step:.12g}") for i in range(first, last + 1)]
    return ticks[0], ticks[-1], ticks


def _short(value: float, high: float) -> str:
    """Written out under ten thousand, and all of an axis in one way."""
    for size, sign in ((1e9, "B"), (1e6, "M"), (1e3, "K")):
        if high >= size and (size > 1e3 or high >= 10_000):
            return f"{shown(value / size, 'number')}{sign}" if value else "0"
    return shown(value, "number")
