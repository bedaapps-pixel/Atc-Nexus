"""An excluded material is nowhere in Nexus (R042), and so neither are the tasks about it or about a delivery of it.
They stay as they are and lie with whom they lay; no list, count or notice has them until the material counts again.
Only where an account is closed are they counted and handed over with the others: nothing may lie with nobody."""

from __future__ import annotations

from collections.abc import Collection, Iterable, Mapping
from typing import Any

from django.db.models import F, Func, Q, QuerySet, TextField, Value
from django.db.models.functions import Concat

from planning.models import Excluded

from .models import Notice, Task, Turn

About = Task.About
type Key = tuple[str, str]  # a whole code with its unit


def tasks() -> QuerySet[Task]:
    """Asked by the database inside the question of a page, so it is no question of its own. The name of a material is
    `code|unit`, and that of a delivery has its transfer before it (`says.py`)."""
    keys = Excluded.objects.values(key=Concat("code", Value("|"), "uom", output_field=TextField()))
    of_delivery = Func(F("about"), Value(r"[^|]*\|[^|]*$"), function="substring", output_field=TextField())
    return Task.objects.annotate(material=of_delivery).filter(
        Q(about_kind=About.MATERIAL, about__in=keys) | Q(about_kind=About.DELIVERY, material__in=keys)
    )


def about(kind: str, key: str) -> bool:
    """Whether this is an excluded material, or a delivery of one."""
    return _key(kind, key) in keys() if kind in (About.MATERIAL, About.DELIVERY) else False


def _key(kind: str, key: str) -> tuple[str, ...]:
    return tuple(key.rsplit("|", 1) if kind == About.MATERIAL else key.split("|")[-2:])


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
            return _key(x["kind"], x["key"]) in excluded
        return (x["label"] if x["kind"] == About.MATERIAL else x["label"].partition(", ")[2]) in codes

    return [x for x in things if not out(x)]
