"""What stands between Nexus and the provider: the figures and the names of one conversation, each behind a symbol.

A figure goes out with its number, `a7=596.83`, so that it can be compared, and comes back only as `[[a7]]`: Nexus puts
the figure in. A name of the company goes out as `M3` or `S1` alone, and never with what it stands for. An answer that
holds a digit of its own, or a symbol that was never given, is no answer (`faults`).
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Iterator, Mapping
from datetime import date
from decimal import Decimal
from typing import Any

SYMBOL = re.compile(r"\[\[\s*([a-zA-Z]{1,2}\d+)(\.name)?\s*\]\]")
LISTED = re.compile(r"^(\s*)\d{1,2}[.)]\s", re.M)  # the numbers of a list are no figures
# Neither the words of a file nor the provider may lead a person out of Nexus, with real names in the address.
LINK = re.compile(r"\]\(|\w://|\bwww\.", re.I)
DIGIT = re.compile(r"\d")  # of every writing: also the Arabic ones
KINDS = {"M": "material", "O": "order", "S": "supplier", "P": "po", "T": "transfer", "K": "sec", "U": "person",
         "R": "report", "G": "page"}  # fmt: skip


def plain(value: Any) -> str | int | float | None:
    """As it is kept, and as the page gets it."""
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, Decimal):
        value = float(value)
    return int(value) if isinstance(value, float) and value.is_integer() else value


def written(value: Any) -> str:
    """As the provider reads it: never cut, and without the noise of a float."""
    value = plain(value)
    return f"{value:.6f}".rstrip("0").rstrip(".") if isinstance(value, float) else str(value)


def bare_symbol(said: str) -> str:
    """The provider writes one with its brackets now and then, also where they do not belong."""
    return said.strip().strip("[]")


class Ledger:
    """`figures`: by its symbol the value, its unit, what it is of, and the set it stands in. `names`: by its symbol the
    kind and the name. `sets`: what was asked of the tables. `shown`: charts, files and proposals of the answers.
    `texts`: what was sent with a digit in it, such as “Copper wire, 2.5 mm”, which an answer may say again. `typed`:
    the words of the person, with symbols for the names: what they call a report is taken from there."""

    def __init__(self, kept: Mapping[str, Any] | None = None):
        kept = kept or {}
        self.figures: dict[str, dict[str, Any]] = dict(kept.get("figures", {}))
        self.names: dict[str, dict[str, Any]] = dict(kept.get("names", {}))
        self.sets: dict[str, dict[str, Any]] = dict(kept.get("sets", {}))
        self.shown: dict[str, dict[str, Any]] = dict(kept.get("shown", {}))
        self.texts: dict[str, None] = dict.fromkeys(kept.get("texts", ()))
        self.typed: list[str] = [*kept.get("typed", ())]
        self._by_name = {(x["kind"], x["label"]): symbol for symbol, x in self.names.items()}

    def kept(self) -> dict[str, Any]:
        return {"figures": self.figures, "names": self.names, "sets": self.sets, "shown": self.shown,
                "texts": [*self.texts], "typed": self.typed}  # fmt: skip

    # ------------------------------------------------------------- what goes out

    def figure(self, value: Any, kind: str, of: str, unit: str = "", source: str = "", without: int = 0) -> str:
        """`without`: how many rows are not in a total, since nobody knows their figure."""
        symbol = f"a{len(self.figures) + 1}"
        self.figures[symbol] = {"value": plain(value), "kind": kind, "of": of, "unit": unit, "set": source} | (
            {"without": without} if without else {}
        )
        left_out = f" (without {without} rows that are not known)" if without else ""
        return f"{symbol}={written(value)}{left_out}"

    def name(self, letter: str, label: str, **more: Any) -> str:
        """`more`: what a link needs besides, such as the unit of a material; and its description."""
        kind = KINDS[letter]
        symbol = self._by_name.get((kind, label))
        if symbol is None:
            symbol = f"{letter}{sum(x['kind'] == kind for x in self.names.values()) + 1}"
            self.names[symbol] = {"kind": kind, "label": label}
            self._by_name[kind, label] = symbol
        for k, v in more.items():
            if v:
                self.names[symbol].setdefault(k, v)
        return symbol

    def text(self, said: str, *, again: bool = True) -> str:
        """What a file says is data. It cannot look like a symbol of ours, nor end its cell or its line. `again`: an
        answer may repeat it with the digits that it holds. Not so what somebody only set up: it says no figure."""
        said = " ".join(said.replace("[[", "[ [").replace("|", "/").split())
        if again and DIGIT.search(said) and sum(c.isalpha() for c in said) >= 2:  # “36” alone would let every 36 pass
            self.texts[said] = None
        return said

    def keep(self, asked: Mapping[str, Any]) -> str:
        symbol = f"d{len(self.sets) + 1}"
        self.sets[symbol] = dict(asked)
        return symbol

    def show(self, letter: str, what: Mapping[str, Any]) -> str:
        symbol = f"{letter}{sum(x.startswith(letter) for x in self.shown) + 1}"
        self.shown[symbol] = dict(what)
        return symbol

    # ------------------------------------------------------------- what comes back

    def named(self, symbol: str) -> dict[str, Any] | None:
        return self.names.get(bare_symbol(symbol))

    def faults(self, said: str) -> list[str]:
        """Why these words cannot be shown. Empty: they can."""
        out = []
        strange = [x for x in dict.fromkeys(m[1] for m in SYMBOL.finditer(said)) if not self._is(x)]
        if strange:
            out.append(f"These symbols were never given: {', '.join(strange)}.")
        rest = LISTED.sub(r"\1", SYMBOL.sub(" ", said))
        for text in sorted(self.texts, key=len, reverse=True):
            rest = rest.replace(text, " ")
        if found := DIGIT.search(rest):
            near = rest[max(0, found.start() - 20) : found.end() + 20].strip()
            out.append(f"A figure is written by hand near “{near}”. Every figure and every day stands as its symbol.")
        if LINK.search(SYMBOL.sub("", said)):  # a chart leaves nothing in its place, and so could hide one
            out.append("An answer holds no link and no address of a page. Nexus puts one on every symbol by itself.")
        if "[[" in SYMBOL.sub(" ", said):
            out.append("A symbol is not written as [[a1]].")
        return out

    def _is(self, symbol: str) -> bool:
        return symbol in self.figures or symbol in self.names or symbol in self.shown

    def places(self, said: str) -> dict[str, dict[str, Any]]:
        """What the page puts in the place of each symbol of an answer."""
        out = {}
        for symbol in _symbols(said):
            for part in (self.figures, self.names, self.shown):
                if symbol in part:
                    out[symbol] = part[symbol]
        return out

    def used(self, said: str) -> list[str]:
        """The sets that the answer took a figure from, in the order in which they are named."""
        sets = (self.figures.get(x, {}).get("set") or self.shown.get(x, {}).get("set") for x in _symbols(said))
        return [x for x in dict.fromkeys(sets) if x]


def _symbols(said: str) -> Iterator[str]:
    yield from dict.fromkeys(m[1] for m in SYMBOL.finditer(said))


def lines_of(rows: Iterable[Iterable[str]]) -> str:
    return "\n".join(" | ".join(x) for x in rows)
