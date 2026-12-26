"""The names of the company in what a person types, and in what a file says: each is put behind its symbol before the
words leave Nexus.

A name counts when it is written as the plan has it, whatever stands around it: in large or small letters, with another
dash or with Arabic digits. A supplier or a person counts by a part of the name, too (`_parts`). One that is spelt
otherwise is not known here, and goes out as it was typed: docs/ai.md says so.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable, Iterator, Sequence, Set
from dataclasses import dataclass, field
from functools import lru_cache

from planning.changes import NoneBefore, before
from planning.models import Batch, Excluded, Idle, Material, Order, Receipt, User
from planning.search import typed

from .ledger import KINDS, Ledger
from .tables import NAMELESS, TABLES

FIRST_LEAST = 4  # letters of the first word of a supplier that stands for the whole; a shorter one only in capitals
PERSON_LEAST = 3  # letters of any word of a person's name
_ARABIC = "\u0600-\u06ff"
ARABIC = re.compile(f"[{_ARABIC}]")
# Letters and digits. All else parts two words, and so does the change of the writing: Arabic joins its small words to
# what follows, also to a code (“للRM-01”).
_WORD = re.compile(rf"(?:(?=[{_ARABIC}])[^\W_]|[\u064b-\u065f\u0670])+|(?:(?![{_ARABIC}])[^\W_])+")
# What Arabic writes together with the word that follows: “and”, then “for”, “with” or “as”, then “the”.
_JOINED = re.compile("([وف]?)([بكل]?)(ال)?")
# Words that a part of a name is not looked for by: those of Nexus itself, and what stands in every other sentence.
# Who is called one of them is hidden by the whole name.
_EVERYDAY = frozenset(
    {"planning", "purchasing", "management", "stores", "quality", "factory", "admin", "engineer", "eng", "manager"}
    | {"new", "general", "first", "best", "modern", "total", "full", "next", "last", "other", "main", "high", "low"}
    | {"jan", "january", "feb", "february", "mar", "march", "apr", "april", "may", "jun", "june", "jul", "july", "aug"}
    | {"august", "sep", "september", "oct", "october", "nov", "november", "dec", "december", "day", "sun", "sunday"}
    | {"one", "two", "will", "long", "short", "young", "rich", "mark", "bill", "grant", "hope", "art", "miss", "major"}
    | {typed(x) for x in ("على", "أمل", "كل", "من", "بعد", "قبل", "يوم", "اول", "مهندس", "مدير", "مخزن", "جديد")}
)
# “Al Fanar Co.” is asked for as “Fanar”, and “شركة النور” as “النور”.
_BEGINS_NOTHING = frozenset({"al", "el", "the", "company", "messrs", *(typed(x) for x in (
    "شركة", "الشركة", "مؤسسة", "مصنع", "مجموعة", "مكتب"))})  # fmt: skip
# They come along with what is copied, and nobody sees them.
_UNSEEN = re.compile("[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufe00-\ufe0f\ufeff]")
# Behind a code, without a space: “RM-01-B” is another thing than “RM-01”.
_LONGER = re.compile(r"(?:-(?:[A-Z0-9]{1,4}|[a-z]|[0-9]{1,4}[a-z])|\.[0-9]{1,4})(?![^\W_])")
_CUT = re.compile(r"(?<=[^\W_][-/])\n")  # inside a word, where a line was too short for it
_CODES = {"M", "O", "P", "T"}
_SAME = str.maketrans("‐‑‒–—−’‘ʼ٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "------'''01234567890123456789")

# The letter of its symbol, the name as the plan has it, and whether it is only a part that several have.
type Name = tuple[str, str, bool]


@dataclass
class Names:
    """By how each is looked for (`_key`). What is put in first wins: a code is a code, also when an order bears the
    same."""

    of: dict[str, Name] = field(default_factory=dict)
    longest: dict[str, int] = field(default_factory=dict)  # by its first word: how many words a name has at most
    loud: set[str] = field(default_factory=set)  # they count only in capitals
    strict: set[str] = field(default_factory=set)  # everyday words that are the whole name of a person
    # By the key: names with signs around it, what stands before it and after it. “RM-01+” is not “RM-01”.
    signed: dict[str, list[tuple[str, str, Name]]] = field(default_factory=dict)

    def add(self, letter: str, name: str, stands_for: str = "", *, loud: bool = False, part: bool = False) -> None:
        said = _even(name)
        words = [*_WORD.finditer(said)]
        key = _key(said)
        if not _is_name(key) or name in NAMELESS:
            return
        of = letter, stands_for or name, part
        begins, ends = said[: words[0].start()].strip(), said[words[-1].end() :].strip()
        if begins or ends:
            self.signed.setdefault(key, []).append((begins, ends, of))
        if key in self.of:
            only_signed = any(self.of[key] == x for *_, x in self.signed.get(key, ()))
            if not only_signed or begins or ends:
                return
        self.of[key] = of
        first = typed(words[0][0])
        self.longest[first] = max(self.longest.get(first, 0), len(words))
        if loud:
            self.loud.add(key)
        if letter == "U" and key in _EVERYDAY:
            self.strict.add(key)

    def has(self, key: str, text: str) -> bool:
        if key not in self.of or (key in self.loud and not text.isupper()):
            return False
        # “على” is a word, and “علي” may be somebody. So may “MARK”, and “mark” is a word.
        return key not in self.strict or text.isupper() or text == _even(self.of[key][1])

    def at(self, said: str, begin: int, end: int, key: str) -> tuple[int, int, Name]:
        """What stands there, with its signs where they are typed."""
        for begins, ends, of in sorted(self.signed.get(key, ()), key=lambda x: -len(x[0] + x[1])):
            if said[:begin].endswith(begins) and said.startswith(ends, end):
                return begin - len(begins), end + len(ends), of
        return begin, end, self.of[key]


def _seen(said: str) -> str:
    return unicodedata.normalize("NFC", _UNSEEN.sub("", said))


def _even(said: str) -> str:
    """Letter for letter as it is looked for: a letter with its mark is one, however a computer stores it."""
    return _seen(said).translate(_SAME)


def _key(said: str) -> str:
    """Without the signs around it: “Northwind Co.” ends like a sentence."""
    words = [*_WORD.finditer(said)]
    return typed(said[words[0].start() : words[-1].end()]) if words else ""


def _is_name(key: str) -> bool:
    """“250” in a question is a quantity, whatever bears that number."""
    return len(key) >= 2 if any(c.isalpha() for c in key) else sum(c.isdigit() for c in key) >= 5


# ------------------------------------------------------------------ which there are


def of_excluded() -> Names:
    """No page names them, and one who asks for one back does, or a supplier: they go out as symbols like every other
    code, also when no file has them any more."""
    return of_kept(("M", code) for code in Excluded.objects.values_list("code", flat=True))


def of_files(batch: Batch) -> list[Names]:
    """Of this plan and of the one before: what is gone since then is still spoken of."""
    try:
        return [of_plan(batch), of_plan(before(batch))]
    except NoneBefore:
        return [of_plan(batch)]


def of_plan(batch: Batch) -> Names:
    return _of_plan(batch.pk, batch.written)


@lru_cache(maxsize=4)
def _of_plan(batch_id: int, written: int) -> Names:
    out, of = Names(), {"batch": batch_id}
    for letter, table, column in (
        ("M", Material, "code"), ("M", Idle, "code"), ("M", Receipt, "code"), ("O", Order, "ref"),
        ("S", Receipt, "supplier"), ("P", Receipt, "po"), ("T", Receipt, "ref"), ("K", Order, "sec"),
    ):  # fmt: skip
        for name in table.objects.filter(**of).order_by(column).values_list(column, flat=True).distinct():
            out.add(letter, name)
    said = Material.objects.filter(**of).values_list("name", "category")
    common = _own_words() | {_key(w) for pair in said for w in _words(" ".join(pair))}
    for table, column in ((Receipt, "country"), (Order, "product"), (Order, "group")):
        for name in table.objects.filter(**of).order_by(column).values_list(column, flat=True).distinct():
            common |= {_key(w) for w in _words(name)}
    suppliers = Receipt.objects.filter(**of).order_by("supplier").values_list("supplier", flat=True).distinct()
    begins = [(x, w) for x in suppliers for w in _begins(x) if _key(w) not in common]
    _parts(out, "S", [(x, w) for x, w in begins if len(_key(w)) >= FIRST_LEAST])
    _parts(out, "S", [(x, w) for x, w in begins if len(_key(w)) < FIRST_LEAST and w.isupper()], loud=True)
    return out


def _words(said: str) -> list[str]:
    return [m[0] for m in _WORD.finditer(_even(said))]


@lru_cache(maxsize=1)
def _own_words() -> frozenset[str]:
    said = [x for t in TABLES.values() for x in (t.page, *t.noun, *(f.head for f in t.fields))]
    return _EVERYDAY | {typed(w) for w in _words(" ".join(said))}


def _begins(name: str) -> list[str]:
    """What a supplier is called by: its first word, and with an “Al” before it both. “Al-Fanar” is “Al Fanar” too."""
    out = []
    for said in dict.fromkeys((name, _even(name).replace("-", " "))):
        words = [w for w in said.split() if _key(w)]
        i = next((i for i, w in enumerate(words) if _key(w) not in _BEGINS_NOTHING), None)
        if i is None:
            continue
        out.append(words[i])
        if i and not (_key(words[0]) == "the" and _key(words[i]) in _EVERYDAY):  # “the best” is no name
            out.append(" ".join(words[: i + 1]))
    return [*dict.fromkeys(out)]


def of_people() -> Names:
    """Also of those whose account is closed: they are named all the same."""
    out = Names()
    people = [(x.shown, x.is_active) for x in User.objects.order_by("-is_active", "pk")]
    for name, _ in people:
        if _key(name) in _EVERYDAY or _key(name) not in _own_words():  # “Orders” names nobody
            out.add("U", name)
    words = [(name, w, here) for name, here in people for w in _of_person(name)]
    words = [x for x in words if len(_key(x[1])) >= PERSON_LEAST and _key(x[1]) not in _own_words()]
    here = [(name, w) for name, w, there in words if there]
    _parts(out, "U", here)
    _parts(out, "U", [(name, w) for name, w, there in words if not there])
    return out


def _of_person(name: str) -> list[str]:
    """“Abdel-Rahman” is a word of the name, and so is “Rahman”."""
    return [*dict.fromkeys([*name.split(), *_even(name).replace("-", " ").split()])]


def of_kept(names: Iterable[Sequence[str]]) -> Names:
    out = Names()
    for letter, name in names:
        out.add(letter, name)
    return out


def of_card(names: Iterable[Sequence[str]]) -> Names:
    """What a card of a dashboard was filtered by, months ago perhaps, and a supplier also by its first word: the title
    of the card can call it so."""
    names = [*names]
    out = of_kept(names)
    begins = [(name, w) for letter, name in names if letter == "S" for w in _begins(name)]
    _parts(out, "S", [(name, w) for name, w in begins if len(_key(w)) >= FIRST_LEAST and _key(w) not in _own_words()])
    return out


def _parts(out: Names, letter: str, some: Iterable[tuple[str, str]], *, loud: bool = False) -> None:
    """“Northwind” for “Northwind Trading Co.”. Where several have that word it is hidden as well, and stands for none
    of them: it is asked for as it was typed."""
    whose: dict[str, tuple[str, set[str]]] = {}
    for name, word in some:
        whose.setdefault(_key(_even(word)), (word, set()))[1].add(name)
    for word, names in whose.values():
        out.add(letter, word, next(iter(names)) if len(names) == 1 else word, loud=loud, part=len(names) > 1)


# ------------------------------------------------------------------ putting them away


def hidden(said: str, known: Sequence[Names], ledger: Ledger) -> str:
    """The same words with a symbol in the place of each name."""
    said = _seen(said)
    out, at = [], 0
    for begin, end, (letter, name, part) in _found(said.translate(_SAME), known):
        out += [said[at:begin], ledger.name(letter, name, part=part)]
        at = end
    return "".join([*out, said[at:]])


def hidden_lines(lines: Sequence[str], known: Sequence[Names], ledger: Ledger) -> list[str]:
    """Of words that a mail or a PDF broke into lines. A name that goes over the end of one is found all the same, also
    one that was cut behind its dash (“P/2026-” and “0012”). Its symbol stands where it begins."""
    said = _seen("\n".join(lines))
    whole = said.translate(_SAME)
    cuts = [m.start() for m in _CUT.finditer(whole)]
    gone = {*cuts}
    where = [i for i in range(len(whole)) if i not in gone]
    joined = {at - n for n, at in enumerate(cuts)}
    out, at = [], 0
    for begin, end, (letter, name, part) in _found("".join(whole[i] for i in where), known, joined):
        begin, end = where[begin], where[end - 1] + 1
        out += [said[at:begin], ledger.name(letter, name, part=part), "\n" * said.count("\n", begin, end)]
        at = end
    return "".join([*out, said[at:]]).split("\n")


def in_words(said: Iterable[str], known: Sequence[Names]) -> list[list[str]]:
    """The names that stand in these words, to be kept beside them: a later plan may not have them any more."""
    ledger = Ledger()
    for x in said:
        hidden(x, known, ledger)
    letters = {kind: letter for letter, kind in KINDS.items()}
    return [[letters[x["kind"]], x["label"]] for x in ledger.names.values()]


def _cuts(word: str) -> list[tuple[int, str]]:
    """Where the name can begin in a word, and what was lost there: “للنجار” is “for” and “النجار”."""
    out = [(0, "")]
    if ARABIC.match(word):
        m = _JOINED.match(word)
        out += [(at, "") for at in (m.end(1), m.end(2), m.end()) if 0 < at < len(word)]
        if m[2] == "ل" and word.startswith("ل", m.end(2)):
            out += [(m.end(2) + 1, "ال"), (m.end(2) + 1, "")]
    return [*dict.fromkeys(x for x in out if x[0] < len(word))]


def _found(said: str, known: Sequence[Names], joined: Set[int] = frozenset()) -> Iterator[tuple[int, int, Name]]:
    """The longest name at each place. `joined`: where a line ended. Only a name that is known goes on behind that."""
    words = [m.span() for m in _WORD.finditer(said)]
    i = 0
    while i < len(words):
        there = _name_at(said, words, i, known)
        if there is None:
            i += 1
            continue
        start, end, name = there
        i = _after(words, i, end)
        more = _LONGER.match(said, end) if name[0] in _CODES else None
        if more and any(end < at < more.end() for at in joined):
            more = None  # “P02988-”, and in the next line “25 pieces”
        if more and not (i < len(words) and _name_at(said, words, i, known)):
            end = more.end()  # nothing of the plan, so it is looked up as it was typed, and not found
            name = name[0], said[start:end], False
            i = _after(words, i, end)
        yield start, end, name


def _after(words: Sequence[tuple[int, int]], i: int, end: int) -> int:
    """The first word that is not inside what ends there."""
    return next((j for j in range(i, len(words)) if words[j][0] >= end), len(words))


def _name_at(
    said: str, words: Sequence[tuple[int, int]], i: int, known: Sequence[Names]
) -> tuple[int, int, Name] | None:
    begin, end = words[i]
    word = said[begin:end]
    for cut, the in _cuts(word):
        first = typed(the + word[cut:])
        most = max((k.longest.get(first, 0) for k in known), default=0)
        for n in range(min(most, len(words) - i), 0, -1):
            end = words[i + n - 1][1]
            text = said[begin + cut : end]
            key = typed(the + text)
            if of := next((k for k in known if k.has(key, text)), None):
                return of.at(said, begin + cut, end, key)
    return None
