"""What stands otherwise than in the plan before (R071): which plan that is, how an order or a material stood in it, and
whether it stands better now. The marks of the pages, the notices of what somebody follows, the Excel files and the
assistant all ask here, so none of them says another thing. Two plans that are kept are read; nothing is worked out."""

from __future__ import annotations

from collections.abc import Callable, Collection, Mapping
from datetime import date
from functools import lru_cache
from typing import NamedTuple

from engine.model import SEVERITY, Status

from . import store
from .jobs import plan_changes
from .models import Batch, Order, Site
from .steps import judging, standing

BETTER, WORSE, NEW, GONE, OTHER = "Better", "Worse", "New", "Gone", "Another day"
# Of a material, by what is said of it first (`material_state`).
TURN = ("check", "short", "wait", "enough")


class NoneBefore(Exception):
    """There is nothing to compare with. `why`: `none`, `pending` or `never`."""

    def __init__(self, why: str, words: str):
        super().__init__(words)
        self.why = why


class Stand(NamedTuple):
    """How something stands in one plan. Of a material the state alone."""

    state: str
    start: date | None = None
    ready: date | None = None


class Change(NamedTuple):
    what: str
    before: Stand | None
    now: Stand | None


type Changes = Mapping[str, Change]  # by the reference of an order, or by `code|unit`


def before(batch: Batch) -> Batch:
    """The plan that was in use before this one, while it is still kept. Both have to be judged with the list of
    excluded materials as it is now, or a change of that list would look like one of the files."""
    change = plan_changes().first()
    there = Batch.objects.filter(pk=(change and change.detail.get("before")) or 0).exclude(pk=batch.pk).first()
    if there is None:
        raise NoneBefore("none", "There is no plan before this one to compare with.")
    exclusions = Site.objects.values_list("exclusions", flat=True).get(pk=1)
    stand = {f(x) for x in (batch, there) for f in (standing, lambda b: judging(b, exclusions))}
    if "never" in stand:
        raise NoneBefore("never", "The plan before this one cannot be compared with it.")
    if stand != {"ready"}:
        raise NoneBefore("pending", "The plan before this one is still being worked out.")
    return there


# ------------------------------------------------------------------ orders


def orders(was: Batch, now: Batch, refs: Collection[str] | None = None) -> Changes:
    """Every open order of both plans, whatever the months: whose state, Start or day of all material is another one.
    `refs`: these alone, for the moment in which a plan is published."""
    if refs is None:
        return _orders(was.pk, was.written, now.pk, now.written)
    return _compared(_stands(was.pk, refs), _stands(now.pk, refs), _of_order)


@lru_cache(maxsize=4)
def _orders(was: int, was_written: int, now: int, now_written: int) -> Changes:
    """Rows stay as they are until their plan is written again, so an answer stays good."""
    return _compared(_stands(was), _stands(now), _of_order)


def _stands(batch: int, refs: Collection[str] | None = None) -> dict[str, Stand]:
    """Of one that can start today the day of all material is that of its files, which is another one every morning and
    says nothing."""
    rows = Order.objects.filter(batch=batch).exclude(ref="").order_by("-n")
    if refs is not None:
        rows = rows.filter(ref__in=refs)
    return {
        ref: Stand(status, start, None if status == Status.READY else ready)
        for ref, status, start, ready in rows.values_list("ref", "status", "start", "ready")
    }


def _of_order(was: Stand, now: Stand) -> str:
    if was.state == now.state:
        return OTHER
    return BETTER if SEVERITY[Status(now.state)] > SEVERITY[Status(was.state)] else WORSE


# ------------------------------------------------------------------ materials


def material_state(x: store.Line) -> str:
    """What is said of it first. The pages have one name for the two that wait for a delivery. `idle`: nothing is."""
    first = str(x.advice.conditions[0]) if x.advice.conditions else "idle"
    return "wait" if first == "risk" else first


def materials(was: Batch, now: Batch, months: int) -> Changes:
    """Those that open orders ask for, in another state. Each plan is read for as many months from its own first."""
    return _materials(was.pk, was.written, now.pk, now.written, months)


@lru_cache(maxsize=8)
def _materials(was: int, was_written: int, now: int, now_written: int, months: int) -> Changes:
    old, new = (
        {f"{x.code}|{x.uom}": Stand(material_state(x)) for x in rows}
        for rows in (store.lines_once(was, months), store.lines(now, months))
    )
    return _compared(old, new, _of_material)


def between(old: Mapping[str, str], new: Mapping[str, str]) -> Changes:
    """Of materials whose states are known already (`team/changed.py`)."""
    old, new = ({key: Stand(state) for key, state in of.items()} for of in (old, new))
    return _compared(old, new, _of_material)


def _of_material(was: Stand, now: Stand) -> str:
    a, b = (TURN.index(x.state) if x.state in TURN else -1 for x in (was, now))
    return OTHER if min(a, b) < 0 else BETTER if b > a else WORSE


# ------------------------------------------------------------------ both


def _compared(old: Mapping[str, Stand], new: Mapping[str, Stand], judge: Callable[[Stand, Stand], str]) -> Changes:
    out = {}
    for key in {**old, **new}:
        was, now = old.get(key), new.get(key)
        if was != now:
            out[key] = Change(NEW if was is None else GONE if now is None else judge(was, now), was, now)
    return out
