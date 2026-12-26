"""The orders and materials that somebody follows or writes about. They go by the name they have in every plan
(`says.py`), and an excluded material is not there (R042)."""

from __future__ import annotations

from collections.abc import Collection, Iterable, Mapping
from typing import Any

from django.db.models import Count, TextField, Value
from django.db.models.functions import Concat

from planning.models import Batch, Idle, Material, Order, Receipt
from planning.web import UNREADABLE, Stop, readable

from . import left_out
from .models import Remark, Thing
from .notices import short

ORDER, MATERIAL = Thing.Kind.ORDER, Thing.Kind.MATERIAL
KEY_MOST = 400  # letters
GONE = "The plan in use does not have this, so nothing was written."


def kind_of(given: Any) -> str:
    if given not in Thing.Kind.values:
        raise Stop(400, "bad_request", UNREADABLE)
    return given


def thing_of(given: Any) -> tuple[str, str]:
    """`{kind, key}`, as a page names what it speaks of."""
    if (
        not isinstance(given, Mapping)
        or not isinstance(key := given.get("key"), str)
        or not 0 < len(key) <= KEY_MOST
        or not readable(key)
    ):
        raise Stop(400, "bad_request", UNREADABLE)
    return kind_of(given.get("kind")), key


def there(batch: Batch, kind: str, keys: Collection[str]) -> set[str]:
    """Which of them the plan has: also a material that is in stock or on its way and that no order asks for."""
    if kind == ORDER:
        return set(Order.objects.filter(batch=batch, ref__in=keys).values_list("ref", flat=True))
    name = Concat("code", Value("|"), "uom", output_field=TextField())
    found = (
        table.shown.filter(batch=batch).annotate(key=name).filter(key__in=keys).values_list("key", flat=True)
        for table in (Material, Idle, Receipt)
    )
    return set(shown(kind, set().union(*found)))


def shown(kind: str, keys: Iterable[str]) -> list[str]:
    """Without the materials that are excluded by now, also while the plan is still judged with the list before."""
    if kind == ORDER:
        return [*keys]
    excluded = left_out.now()
    # What is on its way in another unit goes with its code, as a delivery does.
    return [k for k in keys if not excluded.has(kind, k) and k.rpartition("|")[0] not in excluded.codes]


def needs(batch: Batch, kind: str, keys: Collection[str]) -> None:
    if there(batch, kind, keys) != set(keys):
        raise Stop(404, "gone", GONE)


def notes(kind: str, keys: Collection[str] | None = None) -> dict[str, dict[str, Any]]:
    """Of each that the team wrote about: how many notes there are, and the last one. `keys`: of these alone."""
    rows = Remark.objects.filter(kind=kind, taken_at=None)
    if keys is not None:
        rows = rows.filter(key__in=keys)
    count = dict(rows.values_list("key").annotate(Count("pk")))
    last = {x.key: x for x in rows.select_related("by").order_by("key", "-pk").distinct("key")}
    return {key: told(last[key], count[key]) for key in shown(kind, last)}


def told(last: Remark, count: int) -> dict[str, Any]:
    """What stands beside a row."""
    return {"count": count, "words": short(last.words), "by": last.by.shown, "at": last.at}
