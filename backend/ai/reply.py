"""The two lines behind an answer that are not for reading: what the person may ask next, and what the conversation is
called. The provider writes them at its end, and Nexus takes them off again."""

from __future__ import annotations

import re
from typing import NamedTuple

NEXT_MOST = 3
NEXT_LETTERS = 120
TITLE_MOST = 70

_LINE = re.compile(r"^\W{0,4}(Next|Title)\W{0,4}:\s*(.*)$", re.I)


class Reply(NamedTuple):
    words: str
    next: list[str]
    title: str


def taken_apart(said: str) -> Reply:
    """Only the last lines are looked at: the same word further up belongs to the answer."""
    lines, found = said.rstrip().split("\n"), {"next": "", "title": ""}
    while lines and (not lines[-1].strip() or (m := _LINE.match(lines[-1].strip()))):
        last = lines.pop().strip()
        if last:
            found[m[1].lower()] = m[2]
    asks = [" ".join(x.replace("**", "").split()) for x in found["next"].split("|")]
    return Reply(
        "\n".join(lines).rstrip(),
        [x for x in dict.fromkeys(asks) if x][:NEXT_MOST],
        " ".join(found["title"].replace("**", "").split()).strip('“”".'),
    )
