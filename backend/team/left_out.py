"""An excluded material is nowhere in Nexus (R042), and so neither are the tasks about it or about a delivery of it.
They stay as they are and lie with whom they lay; no list, count or notice has them until the material counts again."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import Any

from django.db.models import Exists, ExpressionWrapper, OuterRef, Q, QuerySet, TextField, Value
from django.db.models.functions import Concat

from planning.models import Excluded

from .models import Task

About = Task.About


def tasks() -> QuerySet[Task]:
    """Asked by the database inside the question of a page, so it is no question of its own. The name of a material is
    `code|unit`, and that of a delivery has its transfer before it (`says.py`)."""
    keys = Excluded.objects.annotate(key=Concat("code", Value("|"), "uom", output_field=TextField()))
    about = ExpressionWrapper(OuterRef("about"), output_field=TextField())
    end = keys.annotate(about=about).filter(about__endswith=Concat(Value("|"), "key", output_field=TextField()))
    return Task.objects.filter(
        Q(about_kind=About.MATERIAL, about__in=keys.values("key")) | Q(Exists(end), about_kind=About.DELIVERY)
    )


def unnamed(things: Iterable[Mapping[str, Any]]) -> list[Mapping[str, Any]]:
    """What a notice of before names, without what is excluded by now. It has the label of a thing alone (`says.py`):
    the code of a material, and that of a delivery after its transfer."""
    codes = set(Excluded.objects.values_list("code", flat=True))
    return [
        x
        for x in things
        if not (x["kind"] == About.MATERIAL and x["label"] in codes)
        and not (x["kind"] == About.DELIVERY and x["label"].partition(", ")[2] in codes)
    ]
