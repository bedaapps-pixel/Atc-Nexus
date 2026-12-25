"""An excluded material is nowhere in Nexus (R042), and so neither are the tasks about it or about a delivery of it.
They stay as they are and lie with whom they lay; no list, count or notice has them until the material counts again.
Only where an account is closed are they counted and handed over with the others: nothing may lie with nobody."""

from __future__ import annotations

from collections.abc import Collection, Iterable, Mapping
from typing import Any

from django.db.models import F, Func, QuerySet, TextField, Value
from django.db.models.functions import Concat

from planning.models import Excluded

from .models import Notice, Task, Turn

About = Task.About
type Key = tuple[str, str]  # a whole code with its unit


def tasks() -> QuerySet[Task]:
    """Asked by the database inside the question of a page, so it is no question of its own. The name of a material is
    `code|unit`, and that of a delivery has its transfer before it (`says.py`)."""
    keys = Excluded.objects.values(key=Concat("code", Value("|"), "uom", output_field=TextField()))
    material = Func(F("about"), Value(r"[^|]*\|[^|]*$"), function="substring", output_field=TextField())
    rows = Task.objects.filter(about_kind__in=(About.MATERIAL, About.DELIVERY))
    return rows.annotate(material=material).filter(material__in=keys)


def shown[T: (Turn, Notice)](rows: QuerySet[T]) -> QuerySet[T]:
    """Without what is of one of these tasks."""
    return rows.exclude(task__in=tasks().values("pk"))


def keys() -> set[Key]:
    return set(Excluded.objects.values_list("code", "uom"))


def unnamed(things: Iterable[Mapping[str, Any]], excluded: Collection[Key]) -> list[dict[str, Any]]:
    """What a notice of before names, without what is excluded by now. The key of a thing is for this alone. One that
    was written before it had a key says the code of a material, and that of a delivery after its transfer."""
    codes = {code for code, _ in excluded}

    def out(x: Mapping[str, Any]) -> bool:
        if x["kind"] not in (About.MATERIAL, About.DELIVERY):
            return False
        if "key" in x:
            return tuple(x["key"].split("|")[-2:]) in excluded
        return (x["label"] if x["kind"] == About.MATERIAL else x["label"].partition(", ")[2]) in codes

    return [{k: v for k, v in x.items() if k != "key"} for x in things if not out(x)]
