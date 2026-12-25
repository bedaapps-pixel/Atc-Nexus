"""An excluded material is nowhere in Nexus (R042), and so neither are the tasks about it or about a delivery of it.
They stay as they are and lie with whom they lay; no list, count or notice has them until the material counts again.
Only where an account is closed are they counted and handed over with the others: nothing may lie with nobody."""

from __future__ import annotations

from collections.abc import Collection, Iterable, Mapping
from typing import Any

from django.db.models import F, Func, Q, QuerySet, TextField, Value
from django.db.models.functions import Concat

from planning.models import Excluded, Receipt, Site

from .models import Notice, Task, Turn

About = Task.About
type Key = tuple[str, str]  # a whole code with its unit
type Keys = Mapping[str, Collection[Key]]  # by what a thing is, the materials that no page names of it


def tasks() -> QuerySet[Task]:
    """Asked by the database inside the question of a page, so it is no question of its own. The name of a material is
    `code|unit`, and that of a delivery has its transfer before it (`says.py`)."""
    name = Concat("code", Value("|"), "uom", output_field=TextField())
    keys = Excluded.objects.values(key=name)
    of_deliveries = _deliveries().values(key=name)
    of_delivery = Func(F("about"), Value(r"[^|]*\|[^|]*$"), function="substring", output_field=TextField())
    return Task.objects.annotate(material=of_delivery).filter(
        Q(about_kind=About.MATERIAL, about__in=keys)
        | Q(Q(material__in=keys) | Q(material__in=of_deliveries), about_kind=About.DELIVERY)
    )


def _deliveries() -> QuerySet[Receipt]:
    """Those of the plan in use that go with an excluded material: also in a unit that nobody asks for, which is not on
    the list (`engine.allocate`)."""
    return Receipt.objects.filter(batch__in=Site.objects.values("active"), excluded=True)


def about(kind: str, key: str) -> bool:
    """Whether this is an excluded material, or a delivery of one."""
    return _key(kind, key) in keys().get(kind, ())


def _key(kind: str, key: str) -> tuple[str, ...]:
    return tuple(key.rsplit("|", 1) if kind == About.MATERIAL else key.split("|")[-2:])


def shown[T: (Turn, Notice)](rows: QuerySet[T]) -> QuerySet[T]:
    """Without what is of one of these tasks."""
    return rows.exclude(task__in=tasks().values("pk"))


def keys() -> Keys:
    those = set(Excluded.objects.values_list("code", "uom"))
    return {About.MATERIAL: those, About.DELIVERY: those | set(_deliveries().values_list("code", "uom").distinct())}


def unnamed(things: Iterable[Mapping[str, Any]], excluded: Keys) -> list[dict[str, Any]]:
    """What a notice of before names, without what is excluded by now. The key of a thing is for this alone. One that
    was written before it had a key says the code of a material, and that of a delivery after its transfer."""

    def out(x: Mapping[str, Any]) -> bool:
        those = excluded.get(x["kind"], ())
        if "key" in x:
            return _key(x["kind"], x["key"]) in those
        code = x["label"] if x["kind"] == About.MATERIAL else x["label"].partition(", ")[2]
        return code in {code for code, _ in those}

    return [x for x in things if not out(x)]
