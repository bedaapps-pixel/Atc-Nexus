"""An excluded material is nowhere in Nexus (R042), and so neither are the tasks about it or about a delivery of it.
They stay as they are and lie with whom they lay; no list, count or notice has them until the material counts again.
Only where an account is closed are they counted and handed over with the others: nothing may lie with nobody."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any

from django.contrib.postgres.expressions import ArraySubquery
from django.db.models import F, Func, JSONField, Q, QuerySet, TextField, Value
from django.db.models.functions import Concat

from planning.models import Excluded, Idle, Material, Site

from .models import Notice, Task, Turn

About = Task.About
type Key = tuple[str, str]  # a whole code with its unit


@dataclass(frozen=True, slots=True)
class Unnamed:
    """What no page names now. `codes`: those that are excluded and stand in the plan in no other unit. A delivery of
    one goes with it whatever its unit, as in the calculation (`engine.allocate`), also when it has arrived."""

    keys: frozenset[Key]
    codes: frozenset[str]
    names: frozenset[str]  # of `keys`, whole: a unit may have a line in it too

    def has(self, kind: str, key: str) -> bool:
        """`key`: the name of a thing (`says.py`)."""
        if kind == About.MATERIAL:
            return key in self.names
        if kind != About.DELIVERY:
            return False
        return self.delivers(*key.split("|")[-2:])

    def delivers(self, code: str, uom: str) -> bool:
        return (code, uom) in self.keys or code in self.codes


def now() -> Unnamed:
    keys = frozenset(Excluded.objects.values_list("code", "uom"))
    return Unnamed(
        keys,
        frozenset(_codes().values_list("code", flat=True)) if keys else frozenset(),
        frozenset(f"{code}|{uom}" for code, uom in keys),
    )


def code_list() -> Func:
    """Those `codes` as a JSON list, inside the question of a page."""
    return Func(ArraySubquery(_codes().values("code")), function="to_jsonb", output_field=JSONField())


def _codes() -> QuerySet[Excluded]:
    """Two lists, each read once. Asked again for every excluded material (`Exists`), PostgreSQL takes the question for
    so dear that it compiles it first, which takes seconds in a plan of some thousand materials."""
    there = {"batch__in": Site.objects.values("active")}
    return Excluded.objects.exclude(
        Q(code__in=Material.shown.filter(**there).values("code"))
        | Q(code__in=Idle.shown.filter(**there).values("code"))
    )


def tasks() -> QuerySet[Task]:
    """Asked by the database inside the question of a page, so it is no question of its own. The name of a material is
    `code|unit`, and that of a delivery has its transfer before it (`says.py`). One that Nexus wrote about an order says
    which materials it is for (`then.names`): it goes when all of them are excluded."""
    part = lambda which: Func(F("about"), Value(which), function="substring", output_field=TextField())  # noqa: E731
    keys = Excluded.objects.values(key=Concat("code", Value("|"), "uom", output_field=TextField()))
    named = Task.objects.annotate(material=part(r"[^|]*\|[^|]*$"), code=part(r"([^|]*)\|[^|]*$"))
    return named.filter(
        Q(about_kind=About.MATERIAL, about__in=keys)
        | Q(Q(material__in=keys) | Q(code__in=_codes().values("code")), about_kind=About.DELIVERY)
        | Q(then__names__contained_by=code_list())
    )


def shown[T: (Turn, Notice)](rows: QuerySet[T]) -> QuerySet[T]:
    """Without what is of one of these tasks."""
    return rows.exclude(task__in=tasks().values("pk"))


def unnamed(things: Iterable[Mapping[str, Any]], excluded: Unnamed) -> list[dict[str, Any]]:
    """What a notice of before names, without what is excluded by now. The key of a thing is for this alone. One that
    was written before it had a key says the code of a material, and that of a delivery after its transfer."""
    codes = {code for code, _ in excluded.keys}

    def out(x: Mapping[str, Any]) -> bool:
        if "key" in x:
            return excluded.has(x["kind"], x["key"])
        if x["kind"] not in (About.MATERIAL, About.DELIVERY):
            return False
        return (x["label"] if x["kind"] == About.MATERIAL else x["label"].partition(", ")[2]) in codes

    return [x for x in things if not out(x)]
