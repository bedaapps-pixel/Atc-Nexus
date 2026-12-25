"""Whom another plan concerns (T124, T130): asked when a plan is published or brought back, of the plan before and of
the new one. Each person hears in one notice of their own open tasks that speak of something that stands otherwise now,
and in another one of what they follow (R072).

Only a state is compared, and one that a person would act on: no quantity, and nothing that is another one every day.
Of an order that somebody follows its days count too. It is asked for all at once, since the plan in use is locked
meanwhile. Without such a task and without a star nothing is asked.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Callable, Collection
from datetime import datetime
from typing import Any

from django.db.models import Q

from planning import changes
from planning.models import Batch, Idle, Order, Receipt, User
from planning.steps import LATE
from planning.store import lines
from planning.web import DEFAULT_MONTHS

from . import left_out, notices, things
from .models import Follow, Task, Turn

About = Task.About
States = dict[str, str]  # by the key of the thing (`says.py`); one that is not in it is not in that plan
GONE = "gone"


def _orders(batch: Batch, keys: Collection[str]) -> States:
    """The state of page 12."""
    return dict(Order.objects.filter(batch=batch, ref__in=keys).order_by("-n").values_list("ref", "status"))


def _materials(batch: Batch, keys: Collection[str]) -> States:
    """What is said of it first; `idle`: it is in stock, and no open order asks for it."""
    wanted = {*keys}
    out = {
        key: "idle"
        for c, u in Idle.shown.filter(batch=batch).values_list("code", "uom")
        if (key := f"{c}|{u}") in wanted
    }
    for x in lines(batch.pk, DEFAULT_MONTHS):
        if (key := f"{x.code}|{x.uom}") in wanted:
            out[key] = changes.material_state(x)
    return out


def _suppliers(batch: Batch, keys: Collection[str]) -> States:
    """Whether something of it is late."""
    rows, names = Receipt.shown.filter(batch=batch), defaultdict(set)
    for key in keys:
        kind, _, name = key.partition(":")
        names[kind].add(name)
    out: States = {}
    for kind, column in (("supplier", "supplier"), ("po", "po"), ("transfer", "ref")):
        if not names[kind]:
            continue
        of = rows.filter(**{f"{column}__in": names[kind]})
        out |= {f"{kind}:{name}": "on_time" for name in of.values_list(column, flat=True).distinct()}
        late = of.filter(LATE)
        out |= {f"{kind}:{name}": "late" for name in late.values_list(column, flat=True).distinct()}
    return out


def _deliveries(batch: Batch, keys: Collection[str]) -> States:
    """Late, or its day: another day is what somebody waits to hear."""
    which = Q()
    for key in keys:
        ref, code, uom = key.rsplit("|", 2)
        which |= Q(ref=ref, code=code, uom=uom)
    rows = Receipt.shown.filter(which, batch=batch).order_by("-scheduled", "-n")
    return {f"{r.ref}|{r.code}|{r.uom}": "late" if r.overdue else f"day {r.scheduled}" for r in rows}


STATES: dict[str, Callable[[Batch, Collection[str]], States]] = {
    About.ORDER: _orders, About.MATERIAL: _materials, About.SUPPLIER: _suppliers, About.DELIVERY: _deliveries,
}  # fmt: skip


def tell(by: User, did: str, before: Batch | None, after: Batch, at: datetime) -> None:
    """`did`: `published` or `used_again`."""
    if before is None:
        return
    _of_tasks(by, did, before, after, at)
    _of_stars(by, did, before, after, at)


def _of_tasks(by: User, did: str, before: Batch, after: Batch, at: datetime) -> None:
    """A report is the same in every plan, so nobody hears of one."""
    turns = Turn.objects.filter(until=None, task__about_kind__in=STATES).exclude(person=by)
    rows = [*left_out.shown(turns).select_related("task", "person").order_by("since", "pk")]
    if not rows:
        return
    asked: dict[str, set[str]] = defaultdict(set)
    for turn in rows:
        asked[turn.task.about_kind].add(turn.task.about)
    now: dict[tuple[str, str], str] = {}
    for kind, keys in asked.items():
        old, new = STATES[kind](before, keys), STATES[kind](after, keys)
        now |= {(kind, k): new.get(k, GONE) for k in keys if old.get(k, GONE) != new.get(k, GONE)}
    theirs: dict[int, list[Turn]] = defaultdict(list)
    for turn in rows:
        if (turn.task.about_kind, turn.task.about) in now:
            theirs[turn.person_id].append(turn)
    for some in theirs.values():
        labels = {(t.task.about_kind, t.task.about): t.task.then.get("label") or t.task.about for t in some}
        of_each = Counter((t.task.about_kind, t.task.about) for t in some)
        notices.tell(
            [some[0].person], by, notices.PLAN, at, some[0].task if len(some) == 1 else None,
            did=did, cutoff=after.cutoff.isoformat(),
            things=[
                {"kind": key[0], "key": key[1], "label": label, "now": now[key].split()[0], "tasks": of_each[key]}
                for key, label in labels.items()
            ],
            tasks=len(some), more=0,  # for the version before, which counts nothing itself
        )  # fmt: skip


# ------------------------------------------------------------------ what somebody follows

# In the order in which a person should see them: a notice names the first ones, and counts the others.
FIRST = (changes.WORSE, changes.GONE, changes.BETTER, changes.NEW, changes.OTHER)


def _of_stars(by: User, did: str, before: Batch, after: Batch, at: datetime) -> None:
    """Whoever published hears of theirs too: they do not know what the new files say of them."""
    stars: dict[int, set[tuple[str, str]]] = defaultdict(set)
    keys: dict[str, set[str]] = defaultdict(set)
    for user, kind, key in (
        Follow.objects.filter(user__is_active=True).order_by("pk").values_list("user", "kind", "key")
    ):
        stars[user].add((kind, key))
        keys[kind].add(key)
    now: list[tuple[str, str, changes.Change]] = []
    if refs := keys.get(things.ORDER):
        now += [(things.ORDER, *x) for x in changes.orders(before, after, refs).items()]
    if names := set(things.shown(things.MATERIAL, keys.get(things.MATERIAL, ()))):
        old, new = _materials(before, names), _materials(after, names)
        now += [(things.MATERIAL, *x) for x in changes.between(old, new).items()]
    now.sort(key=lambda x: (FIRST.index(x[2].what), x[0], x[1]))
    for user, theirs in stars.items():
        some = [_said(*x) for x in now if x[:2] in theirs]
        if some:
            notices.write(
                user, by, notices.FOLLOWED, at, did=did, cutoff=after.cutoff.isoformat(),
                things=some, tasks=0, more=0,
            )  # fmt: skip


def _said(kind: str, key: str, of: changes.Change) -> dict[str, Any]:
    """`now` is empty where the plan does not have it any more. Of the days those that are other ones."""
    days = {
        name: [x and x.isoformat() for x in two]
        for name in ("start", "ready")
        if of.before and of.now and (two := (getattr(of.before, name), getattr(of.now, name)))[0] != two[1]
    }
    label = key if kind == things.ORDER else key.rpartition("|")[0]
    states = {"before": of.before.state if of.before else "", "now": of.now.state if of.now else ""}
    return {"kind": kind, "key": key, "label": label} | states | days
