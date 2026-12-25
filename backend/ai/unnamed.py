"""An excluded material is nowhere in Nexus (R042), so what the assistant said, drew and set up before it was excluded
does not name it either, as long as it is excluded. What is kept stays as it is: once it counts again it is there.

A file that was made is what it was on its day, as one that somebody took to their own computer. One that is made now is
written without them, also by a set-up of before (`papers.content`)."""

from __future__ import annotations

import re
from typing import Any

from planning.models import Idle, Material, Site
from team import left_out

SAID = "an excluded material"
LISTS = ("exclude", "count_again")  # proposals that change the list itself: whoever pressed reads what they did


class Unnamed:
    """`but`: words in which a person named it: what they typed is theirs."""

    def __init__(self, but: str = ""):
        gone = {x for x in left_out.now().codes if x}
        if gone and but:
            gone -= {*_whole(gone).findall(but)}
        self.codes = _whole(gone) if gone else None
        self.names = _names(gone) if gone else set()

    def of(self, value: Any) -> Any:
        """The same without the names of such a material, however deep they stand in it."""
        if self.codes is None:
            return value
        if isinstance(value, str):
            # A description is an everyday word as well, so it counts only where it stands alone, as under a bar.
            return SAID if value in self.names else self.codes.sub(SAID, value)
        if isinstance(value, list):
            return [self.of(x) for x in value]
        if not isinstance(value, dict) or value.get("act") in LISTS:
            return value
        if value.get("what") == "run":
            return self._steps(value)
        if value.get("kind") == "material" and self.codes.fullmatch(value.get("label", "")):
            return {"value": SAID, "kind": "text", "unit": "", "of": ""}  # nothing to press: no page has it
        if value.get("what") == "step" and self._leads_to(value.get("open") or {}):
            value = value | {"open": None}
        return {k: self.of(v) for k, v in value.items()}

    def _steps(self, run: dict[str, Any]) -> dict[str, Any]:
        """Steps on the pages: those that lead to such a material are not carried out any more."""
        if any(x.get("form") in LISTS for x in run["steps"]):
            return run
        said = {k: self.of(v) for k, v in run.items()}
        return run if said == run else said | {"over": True}

    def things(self, there: list[dict[str, str]]) -> list[dict[str, str]]:
        """Orders, materials and suppliers as the pages name them, without such a material."""
        return there if self.codes is None else [x for x in there if not self._leads_to({"key": x["id"], **x})]

    def questions(self, there: list[str]) -> list[str]:
        """What may be asked next: one that would name it is not offered."""
        return [x for x in there if self.of(x) == x]

    def _leads_to(self, page: dict[str, Any]) -> bool:
        return page.get("kind") == "material" and bool(self.codes.fullmatch(page["key"].rpartition("|")[0]))


def _whole(some: Any) -> re.Pattern[str]:
    """“RM-01” is not “RM-01-B”, “RM-01.5” or “XRM-01”, and at the end of a sentence it is."""
    longest = sorted(some, key=len, reverse=True)
    return re.compile(rf"(?<![\w-])(?<!\w[./])(?:{'|'.join(map(re.escape, longest))})(?![\w-]|[./]\w)")


def _names(codes: set[str]) -> set[str]:
    """What they are called in the plan in use, where no other material is called the same."""
    of = {"batch__in": Site.objects.values("active")}
    tables = (Material, Idle)
    names = {n for t in tables for n in t.objects.filter(**of, code__in=codes).values_list("name", flat=True) if n}
    return names - {n for t in tables for n in t.shown.filter(**of, name__in=names).values_list("name", flat=True)}
