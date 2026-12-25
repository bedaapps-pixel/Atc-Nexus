"""How a search compares, for every list that the server searches. The pages compare in the same way
(`wordsOf` in frontend/src/search.ts, `fold` of hadi-ui), so that one text finds the same in both."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Callable

LEAST = 2  # letters: one alone stands in nearly every code
_MARKS = re.compile("[\u0300-\u036f\u064b-\u065f\u0640]")
_LETTERS = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي", "ة": "ه"})


def fold(text: str) -> str:
    """Without what a person does not type the same each time: large letters, accents, the marks of Arabic."""
    if text.isascii():
        return text.lower()
    return _MARKS.sub("", unicodedata.normalize("NFKD", text.lower())).translate(_LETTERS)


def typed(text: str) -> str:
    """The same of what was typed, or of a name that is held against it, with one space between the words and none
    around them: a mark of Arabic that stood alone leaves nothing behind, and counts as no letter."""
    return " ".join(fold(text).split())


def wanted(text: str) -> Callable[..., bool]:
    """Whether every word that was typed is somewhere in what is said of a row, in any order."""
    words = fold(text).split()

    def fits(*within: str) -> bool:
        said = fold(" ".join(within))
        return all(word in said for word in words)

    return fits
