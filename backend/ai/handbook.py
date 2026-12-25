"""What Nexus says of itself: what each page is for, what a column, a state or a button on it means, and how a task is
done. `handbook.json` is gathered from the words of the pages (`frontend/src/words/handbook.ts`), and a test there holds
the two together, so what is told here is what the pages say. Beside it stand the reports, as the server has them.

A person hears only of what their account may do; of the rest, which right it needs.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterable, Iterator, Mapping
from functools import cache
from pathlib import Path
from typing import Any, NamedTuple

from planning.reports import REPORTS
from team.rights import NO, RIGHT_WORDS, RIGHTS, may, role

from .query import Refused
from .tools import Desk, a_list, a_text, a_tool

BOOK: dict[str, Any] = json.loads(Path(__file__).with_name("handbook.json").read_text(encoding="utf-8"))
PAGES: dict[str, dict[str, Any]] = BOOK["pages"]
TASKS: dict[str, dict[str, Any]] = {x["title"]: x for x in BOOK["tasks"]}
ONE_REPORT = "/reports/"  # the page of any of them; each has its own address under it
_BY_NAME = {x["name"]: at for at, x in PAGES.items()}

WORDS_MOST = 8  # words asked for at once
EACH_MOST = 5  # things told of one of them
NUMBER = re.compile(r"(?<![\w-])\d+(?:\.\d+)?(?![\w-])")
CODE = re.compile(r"\b[^\W\d_]{2,}\d+\b")  # such as a store in Odoo: it stays as it is
EXAMPLE = re.compile(r", such as [^.,]*\d[^.,]*")
WORD = re.compile(r"[a-z]+")
SMALL = frozenset(("a", "an", "and", "are", "at", "button", "by", "column", "do", "does", "for", "from", "how", "i",
                   "in", "is", "it", "its", "me", "mean", "means", "my", "of", "on", "or", "page", "the", "this", "to",
                   "what", "when", "where", "which", "who", "why", "with", "you", "your"))  # fmt: skip


class Thing(NamedTuple):
    """Something with a name, that can be asked about."""

    name: str
    what: str
    means: str
    right: str = ""
    at: str = ""  # the address it leads to, or that of the page it stands on
    on: str = ""  # what that address is called


# ------------------------------------------------------------------ where the person is


def page_name(page: str) -> str:
    """What the page of an address is called, as `Ask.place` has it: without the first stroke. Empty: there is none."""
    at = f"/{page}"
    if at in PAGES and at != ONE_REPORT:
        return PAGES[at]["name"]
    report = next((r.name for r in REPORTS if at == f"{ONE_REPORT}{r.id}"), "")
    return f"{PAGES[ONE_REPORT]['name']}, “{report}”" if report else ""


# ------------------------------------------------------------------ what is told


def explain(desk: Desk, given: Mapping[str, Any]) -> str:
    out: list[str] = []
    if given["page"]:
        out += _page(desk, _BY_NAME[given["page"]])
    if given["task"]:
        out += _task(desk, TASKS[given["task"]])
    for asked in given["words"][:WORDS_MOST]:
        out += _word(desk, asked)
    if not out:
        raise Refused("Name a page, a task or a word.")
    return "\n".join(out)


def _page(desk: Desk, at: str) -> list[str]:
    page = PAGES[at]
    if refused := _refused(desk, page.get("right", "")):
        return [f"## {page['name']}", refused]
    link = f" ({_link(desk, at, page['name'])})" if at and at != ONE_REPORT else ""
    parts = [x for x in page["parts"] if _allowed(desk, x)]
    return [f"## {page['name']}{link}", _told(desk, page["is"]),
            *(f"- {desk.ledger.text(x['name'])}: {_told(desk, x['means'])}" for x in parts)]  # fmt: skip


def _task(desk: Desk, task: Mapping[str, Any]) -> list[str]:
    if refused := _refused(desk, task.get("right", "")):
        return [f"## {task['title']}", refused]
    link = _link(desk, f"/guide#{task['id']}", task["title"])
    return [f"## {task['title']} (in the guide: {link})",
            *(f"- {_told(desk, x['says'])}" for x in task["steps"] if _allowed(desk, x))]  # fmt: skip


def _word(desk: Desk, asked: str) -> list[str]:
    head = f"## “{desk.said(asked)}”"
    found = _fitting(asked)
    if not found:
        return [head, "Nexus says nothing of this. Say so, and guess nothing."]
    out = [head]
    for x in found:
        where = f" {_link(desk, x.at, x.on)}, {x.on}" if x.at else ""
        said = _refused(desk, x.right) or _told(desk, x.means)
        out.append(f"- {desk.ledger.text(x.name)} ({x.what}{where}): {said}")
    return out


def _told(desk: Desk, said: str) -> str:
    """A number in it, such as the day of a rule, is a symbol like every other figure."""
    said = EXAMPLE.sub("", said)
    for code in CODE.findall(said):
        desk.ledger.text(code)
    return NUMBER.sub(lambda m: desk.ledger.figure(_number(m[0]), "number", "how Nexus works"), said)


def _number(said: str) -> int | float:
    return float(said) if "." in said else int(said)


def _link(desk: Desk, at: str, name: str) -> str:
    return f"[[{desk.ledger.name('G', name, href=at)}]]"


def _allowed(desk: Desk, x: Mapping[str, Any]) -> bool:
    return not x.get("right") or may(desk.user, x["right"])


def _refused(desk: Desk, right: str) -> str:
    if not right or may(desk.user, right):
        return ""
    needs = f"This account may not do this. It needs the right “{RIGHT_WORDS[right]}”"
    if RIGHTS[right][role(desk.user)] == NO:
        return f"{needs}, which the role of this account can never have. A Super Admin can change the role."
    return f"{needs}, which a Super Admin can give."


# ------------------------------------------------------------------ finding a word


@cache
def _things() -> tuple[Thing, ...]:
    return tuple(_all())


def _all() -> Iterator[Thing]:
    for x in BOOK["words"]:
        yield Thing(x["name"], x["is"], x["means"])
    for at, page in PAGES.items():
        right, name = page.get("right", ""), page["name"]
        there = (at, name) if at not in ("", ONE_REPORT) else ("", "")
        yield Thing(name, "a page", page["is"], right, *there)
        for x in page["parts"]:
            what = "on the page" if there[0] else f"in {name}" if at else "on many pages"
            yield Thing(x["name"], what, x["means"], x.get("right") or right, *there)
    for title, task in TASKS.items():
        means = "To read its steps, give it to explain as the task."
        yield Thing(title, "a task of the guide", means, task.get("right", ""), f"/guide#{task['id']}", title)
    for r in REPORTS:
        what = f"{r.one}. Its figures are those of {r.page}." + (f" For: {r.whom}." if r.whom else "")
        yield Thing(r.name, "a report", what, "", f"{ONE_REPORT}{r.id}", r.name)
        for c in r.columns:
            if c.means:
                yield Thing(c.head, f"a column of the report {r.name}", f"{c.means}.")


def _stems(said: str) -> frozenset[str]:
    """Its words, one and many alike, without those that say nothing."""
    return frozenset(x if len(x) < 4 else x.removesuffix("s") for x in WORD.findall(said.lower()) if x not in SMALL)


def _plain(said: str) -> str:
    return " ".join(said.casefold().split()).strip(' ?.!“”"')


def _fitting(asked: str) -> list[Thing]:
    """What has this name first, then what has it in its name, then what speaks of all of it."""
    if named := [x for x in _things() if _plain(x.name) == _plain(asked)]:  # also “What to do”, all of small words
        return _once(named)
    wanted = _stems(asked)
    if not wanted:
        return []

    def fits(x: Thing) -> float:
        name = _stems(x.name)
        if name == wanted:
            return 4
        if wanted <= name:
            return 2 + len(wanted) / len(name)
        if name and name <= wanted:
            return 1 + len(name) / len(wanted)
        return 1 if wanted <= name | _stems(x.means) else 0

    rated = sorted(((fits(x), -i) for i, x in enumerate(_things())), reverse=True)[: EACH_MOST * 4]
    return _once(_things()[-i] for fit, i in rated if fit)


def _once(some: Iterable[Thing]) -> list[Thing]:
    out: dict[tuple[str, str], Thing] = {}
    for x in some:
        out.setdefault((x.name, x.means), x)
    return [*out.values()][:EACH_MOST]


TOOL = a_tool(
    "explain", "How Nexus itself works: what a page is for and what stands on it, what a column, a state, a button, a "
    "figure or a colour means, by which rule Nexus counts, and how something is done step by step. It has the words of "
    "Nexus, in English, and says when it has none.",
    page=a_text("A whole page, such as the one the person is on. Else empty", enum=["", *_BY_NAME]),
    task=a_text("How this is done. Else empty", enum=["", *TASKS]),
    words=a_list("Single things to look up, each by its name in English as it stands in Nexus, or by an English "
                 "word for it, such as Closing balance, Data Issue, ribbon. Empty when the page or the task is enough")
)  # fmt: skip
