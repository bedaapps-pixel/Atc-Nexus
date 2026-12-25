"""The names of the company in what a person types: each is put behind its symbol before the question leaves Nexus.

A name counts when it is written as the plan has it, in large or small letters, or, of a supplier or a person, by its
first word where nothing else begins with that. One that is spelt otherwise is not known here, and goes out as it was
typed: the owner was told so (docs/ai.md).
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Iterator
from functools import lru_cache

from planning.models import Batch, Idle, Material, Order, Receipt, User
from planning.search import typed

from .ledger import Ledger
from .tables import NAMELESS

PARTS_MOST = 16  # of one name, which can hold a few of the signs that part it
FIRST_LEAST = 4  # letters of a first word that stands for the whole name
_ARABIC = "\u0600-\u06ff"
ARABIC = re.compile(f"[{_ARABIC}]")
# Arabic joins its small words to what follows, also to a code: “للRM-01”. So a word ends where the writing changes.
_WORD = re.compile(rf"[{_ARABIC}]+|[^\s{_ARABIC}]+")
_JOINED = ("ال", "و", "ف", "ب", "ل", "ك")
# “supplier:Northwind” and “RM-01/RM-02” are words of a sentence, and hold names all the same.
_PARTS = re.compile(r"[^:/=|;+&@#]+")
_AROUND = " \t\"'“”«»()[]{}<>،,;؛:؟?!.…*`"

type Name = tuple[str, str]  # the letter of its symbol, and the name as the plan has it


@lru_cache(maxsize=2)
def _of_plan(batch_id: int, written: int) -> dict[str, Name]:
    """Every name of a plan, as `typed` writes it. What stands first wins: a code is a code, also when an order bears
    the same."""
    out: dict[str, Name] = {}

    def add(letter: str, names: Iterable[str]) -> None:
        for name in names:
            key = _key(name)
            if _is_name(key) and name not in NAMELESS:
                out.setdefault(key, (letter, name))

    of = {"batch": batch_id}
    suppliers = [*Receipt.objects.filter(**of).values_list("supplier", flat=True).distinct()]
    for table in (Material, Idle, Receipt):
        add("M", table.objects.filter(**of).values_list("code", flat=True).distinct())
    add("O", Order.objects.filter(**of).values_list("ref", flat=True))
    add("S", suppliers)
    add("P", Receipt.objects.filter(**of).values_list("po", flat=True).distinct())
    add("T", Receipt.objects.filter(**of).values_list("ref", flat=True).distinct())
    add("K", Order.objects.filter(**of).values_list("sec", flat=True).distinct())
    said = Material.objects.filter(**of).values_list("name", "category")
    common = {w for pair in said for w in typed(" ".join(pair)).split()}
    _first_words(out, "S", suppliers, common)
    return out


def _key(name: str) -> str:
    """Without the signs around it, as it is looked for: “Northwind Co.” ends like a sentence."""
    return typed(name).strip(_AROUND)


def _is_name(key: str) -> bool:
    """“250” in a question is a quantity, whatever bears that number."""
    return len(key) >= (5 if key.isdigit() else 2) and any(c.isalnum() for c in key)


def _first_words(out: dict[str, Name], letter: str, names: Iterable[str], common: Iterable[str]) -> None:
    """“Northwind” for “Northwind Trading Co.”, when one alone begins so and no material is called that."""
    begins: dict[str, set[str]] = {}
    for name in names:
        if words := typed(name).split():
            begins.setdefault(words[0].strip(_AROUND), set()).add(name)
    for word, those in begins.items():
        if len(word) >= FIRST_LEAST and len(those) == 1 and word not in common:
            out.setdefault(word, (letter, next(iter(those))))


def _people() -> dict[str, Name]:
    out: dict[str, Name] = {}
    names = [x.shown for x in User.objects.filter(is_active=True)]
    for name in names:
        if len(_key(name)) > 2:
            out.setdefault(_key(name), ("U", name))
    _first_words(out, "U", names, ())
    return out


def hidden(said: str, batch: Batch, ledger: Ledger, *, people: bool = True) -> str:
    """The same words with a symbol in the place of each name. What a file says of a material names no account, so
    `people` are looked for only in what a person typed."""
    out, at = [], 0
    for begin, end, (letter, name) in _found(said, _of_plan(batch.pk, batch.written), _people() if people else {}):
        out += [said[at:begin], ledger.name(letter, name)]
        at = end
    return "".join([*out, said[at:]])


def _found(said: str, *known: dict[str, Name]) -> Iterator[tuple[int, int, Name]]:
    """The longest name at each place."""
    words = [(m.start() + p.start(), m.start() + p.end()) for m in _WORD.finditer(said) for p in _PARTS.finditer(m[0])]
    i = 0
    while i < len(words):
        for n in range(min(PARTS_MOST, len(words) - i), 0, -1):
            begin, end = words[i][0], words[i + n - 1][1]
            text = said[begin:end]
            inner = text.strip(_AROUND)
            if not inner:
                continue
            start = begin + text.index(inner)
            keys = [(0, typed(inner)), *((len(x), typed(inner[len(x) :])) for x in _JOINED if inner.startswith(x))]
            if hit := next(((cut, k[key]) for cut, key in keys for k in known if key in k), None):
                cut, name = hit
                inner, start = inner[cut:], start + cut
                yield start, start + len(inner), name
                i += n - 1
                break
        i += 1
