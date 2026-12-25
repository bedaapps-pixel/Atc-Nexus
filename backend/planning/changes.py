"""What stands otherwise than in the plan before (R071): which plan that is, how an order or a material stood in it, and
whether it stands better now. The marks of the pages, the notices of what somebody follows, the Excel files and the
assistant all ask here, so none of them says another thing. Two plans that are kept are read; nothing is worked out."""

from __future__ import annotations

from collections.abc import Callable, Collection, Mapping
from datetime import date
from functools import lru_cache
from typing import NamedTuple

from engine.advice import Advice
from engine.model import SEVERITY, Status
from engine.rules import MAX_MONTHS
from engine.steps import material_key

from . import store
from .jobs import plan_changes
from .models import Batch, Idle, Order, Receipt, Site
from .steps import judging, standing

BETTER, WORSE, NEW, GONE, OTHER = EVERY = "better", "worse", "new", "gone", "other"
# An order without a raw material waits for nothing, as one that is ready.
RANK = SEVERITY | {Status.NONE: SEVERITY[Status.READY]}
# Of a material, by what is said of it first (`material_state`). One that no open order asks for lacks nothing either.
TURN = {"check": 0, "short": 1, "wait": 2, "enough": 3, "idle": 3}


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
    """The plan that was in use before this one, while it is still kept."""
    change = plan_changes().first()
    there = Batch.objects.filter(pk=(change and change.detail.get("before")) or 0).exclude(pk=batch.pk).first()
    if there is None:
        raise NoneBefore("none", "There is no plan before this one to compare with.")
    comparable(there, batch)
    return there


def comparable(was: Batch, now: Batch) -> None:
    """Both have to be judged with the list of excluded materials as it is now, or a change of that list would look like
    one of the files."""
    exclusions = Site.objects.values_list("exclusions", flat=True).get(pk=1)
    stand = {f(x) for x in (now, was) for f in (standing, lambda b: judging(b, exclusions))}
    if "never" in stand:
        raise NoneBefore("never", "The plan before this one cannot be compared with it.")
    if stand != {"ready"}:
        raise NoneBefore("pending", "The plan before this one is still being worked out.")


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
    return _judged(RANK[Status(was.state)], RANK[Status(now.state)])


# ------------------------------------------------------------------ materials


def material_state(of: Advice) -> str:
    """What is said of it first. The pages have one name for the two that wait for a delivery."""
    first = str(of.conditions[0])
    return "wait" if first == "risk" else first


def materials(was: Batch, now: Batch, months: int, keys: Collection[str] | None = None) -> Changes:
    """Every material in another state. Each plan is read for as many months from its own first. `keys`: these alone."""
    if keys is None:
        return _materials(was.pk, was.written, now.pk, now.written, months)
    return _compared(material_stands(was.pk, months, keys), material_stands(now.pk, months, keys), _of_material)


@lru_cache(maxsize=MAX_MONTHS)
def _materials(was: int, was_written: int, now: int, now_written: int, months: int) -> Changes:
    return _compared(material_stands(was, months), material_stands(now, months), _of_material)


def material_stands(batch: int, months: int, keys: Collection[str] | None = None) -> dict[str, Stand]:
    """`idle`: it is in stock or on its way, and no open order asks for it."""
    codes = None if keys is None else codes_of(keys)
    out = dict.fromkeys(not_asked(batch, codes), Stand("idle"))
    out |= {material_key(m): Stand(material_state(of)) for m, of in store.conditions(batch, months, codes)}
    return out if keys is None else {key: out[key] for key in keys if key in out}


def not_asked(batch: int, codes: Collection[str] | None = None) -> set[str]:
    """What the files have of materials, by name: where an open order asks for one too, that says more."""
    out: set[str] = set()
    for table in (Receipt, Idle):
        rows = table.shown.filter(batch=batch)
        rows = rows if codes is None else rows.filter(code__in=codes)
        out |= {f"{code}|{uom}" for code, uom in rows.values_list("code", "uom").distinct()}
    return out


def codes_of(keys: Collection[str]) -> set[str]:
    """Every code that such a name may begin with: a unit may have a line in it too."""
    return {key[:i] for key in keys for i, letter in enumerate(key) if letter == "|"}


def _of_material(was: Stand, now: Stand) -> str:
    return _judged(TURN[was.state], TURN[now.state])


# ------------------------------------------------------------------ both


def _judged(was: int, now: int) -> str:
    return OTHER if was == now else BETTER if now > was else WORSE


def _compared(old: Mapping[str, Stand], new: Mapping[str, Stand], judge: Callable[[Stand, Stand], str]) -> Changes:
    out = {}
    for key in {**old, **new}:
        was, now = old.get(key), new.get(key)
        if was != now:
            out[key] = Change(NEW if was is None else GONE if now is None else judge(was, now), was, now)
    return out
