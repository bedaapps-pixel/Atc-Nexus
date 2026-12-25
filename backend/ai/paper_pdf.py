"""A file of the assistant as a PDF. The page is set by typst (`paper.typ`), which joins Arabic letters by itself; the
places of the marks of a chart are worked out here."""

from __future__ import annotations

import json
import math
from collections.abc import Mapping, Sequence
from itertools import pairwise
from pathlib import Path
from typing import Any

import typst

from planning.excel import UNKNOWN

from .looks import BRAND, BRAND_TINT, INK, LINE, LOOKS, MUTED, OF_WORD, STRIPE, TINTS, colours
from .names import ARABIC
from .paper_excel import label_of
from .papers import Content, Section, shown

HERE = Path(__file__).parent
ROWS_MOST = 300  # of one part: more is nothing to read on paper
COLUMNS_MOST = 11
NAME_MOST = 34  # letters beside a bar
_fonts: list[typst.Fonts] = []  # read once


def draw(of: Content) -> bytes:
    if not _fonts:
        folder = str(HERE / "fonts")
        _fonts.append(typst.Fonts(include_system_fonts=False, include_embedded_fonts=True, font_paths=[folder]))
    said = {
        "title": _words(of.title),
        "made": f"Files of {of.cutoff:%d %b %Y}  ·  made {of.at:%d %b %Y %H:%M} for {of.by}",
        "words": [_words(x.strip()) for x in of.words.splitlines() if x.strip()],
        "sections": [_section(x) for x in of.sections],
        "ink": INK, "muted": MUTED, "brand": BRAND, "tint": BRAND_TINT, "line": LINE, "stripe": STRIPE,
        "unsure": TINTS["unsure"][1],
    }  # fmt: skip
    page = {"main.typ": (HERE / "paper.typ").read_bytes(), "paper.json": json.dumps(said).encode()}
    return typst.compile(page, format="pdf", font_paths=_fonts[0])


def _words(said: str) -> dict[str, Any]:
    return {"text": said, "rtl": bool(ARABIC.search(said))}


# ------------------------------------------------------------------ a table


def _section(of: Section) -> dict[str, Any]:
    columns = of.columns[:COLUMNS_MOST]
    some = of.rows[:ROWS_MOST]
    rows = [[_cell(v, c.kind) for c, v in zip(columns, row, strict=False)] for row in some]
    if foot := bool(of.sums and len(some) == len(of.rows) and any(i < len(columns) for i in of.sums)):
        plain = [_cell(of.sums.get(i), "number") for i in range(len(columns))]
        plain[0]["text"] = plain[0]["text"] or "Total"
        rows.append(plain)
    left = []
    if len(some) < len(of.rows):
        left.append(f"The first {len(some):,} of {len(of.rows):,} rows are here")
    if len(columns) < len(of.columns):
        left.append(f"{len(of.columns) - len(columns)} more columns are not")
    return {
        "title": _words(of.title),
        "shown": f"{of.shown}  ·  {of.many}  ·  {of.period}  ·  {of.page}",
        "heads": [c.head for c in columns],
        "right": [c.kind == "number" for c in columns],
        "widths": [_width(c.head, [row[i]["text"] for row in rows]) for i, c in enumerate(columns)],
        "rows": rows,
        "foot": foot,
        "note": f"{', and '.join(left)}. All of them stand in the Excel file." if left else "",
        "chart": _chart(of.chart) if of.chart else None,
    }


def _cell(value: Any, kind: str) -> dict[str, Any]:
    tone = TINTS[OF_WORD[value]] if isinstance(value, str) and value in OF_WORD else None
    said = shown(value, kind)
    return {"text": said, "tone": tone, "rtl": bool(ARABIC.search(said)), "unknown": value is UNKNOWN}


def _width(head: str, said: Sequence[str]) -> float:
    longest = max(map(len, said), default=0)
    word = max(map(len, head.split()), default=0)
    return max(6, min(32, max(longest, word + 2)))


# ------------------------------------------------------------------ a chart


def _chart(of: Mapping[str, Any]) -> dict[str, Any]:
    labels = [label_of(x, of["labelKind"]) for x in of["labels"]]
    looks, series, stacked = colours([x["look"] for x in of["series"]]), of["series"], of["kind"] == "stacked"
    line, months = of["kind"] == "line", of["labelKind"] == "month"
    values = [[None if v is None else float(v) for v in x["values"]] for x in series]
    # Of one series only, or of parts of a whole: bars side by side need the width of the page.
    lying = not line and not months and (len(series) == 1 or stacked) and (
        len(labels) > 6 or max(map(len, labels)) > 14) and not any(v and v < 0 for x in values for v in x)  # fmt: skip
    low, high, ticks = _axis(values, stacked)
    share = lambda v: (v - low) / (high - low)  # noqa: E731
    out = {
        "title": _words(of["title"] + (f" ({of['unit']})" if of["unit"] else "")),
        "labels": [_words(x if len(x) <= NAME_MOST else f"{x[: NAME_MOST - 1]}…") for x in labels],
        "keys": [{"name": x["name"], "colour": c} for x, c in zip(series, looks, strict=True)],
        "lying": lying,
        "ticks": [{"at": share(t), "text": _short(t, high), "zero": t == 0} for t in ticks],
        "room": 6 + 4.2 * max(len(_short(t, high)) for t in ticks),
        "names": 14 + 5.4 * min(NAME_MOST, max(map(len, labels))),
        "bars": [], "lines": [], "ends": [],
    }  # fmt: skip
    if line:
        for one, colour in zip(values, looks, strict=True):
            points = [None if v is None else {"at": i, "y": share(v)} for i, v in enumerate(one)]
            parts = [[a, b] for a, b in pairwise(points) if a and b]
            out["lines"].append({"colour": colour, "parts": parts, "points": [p for p in points if p]})
        return out
    alone = len(series) == 1
    for i in range(len(labels)):
        up = down = 0.0
        for nth, (one, colour) in enumerate(zip(values, looks, strict=True)):
            v = one[i]
            if not v:
                continue
            base = (up if v > 0 else down) if stacked else 0.0
            if stacked and v > 0:
                up += v
            elif stacked:
                down += v
            if alone and of.get("looks"):
                colour = LOOKS.get(of["looks"][i], BRAND)
            out["bars"].append({
                "at": i, "from": share(min(base, base + v)), "to": share(max(base, base + v)), "colour": colour,
                "below": v < 0, "whole": not stacked, "width": 0.6 if alone or stacked else 0.8 / len(series),
                "beside": 0 if stacked else nth - (len(series) - 1) / 2,
                "text": shown(v, "number") if alone and not lying and len(labels) <= 12 else "",
            })  # fmt: skip
        if lying:
            there = [x[i] for x in values if x[i] is not None]
            out["ends"].append({"at": share(up if stacked else max(there, default=0)),
                                "text": shown(sum(there), "number") if there else "not known"})  # fmt: skip
    return out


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
