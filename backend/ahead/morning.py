"""The three sentences above the first page: what changed since the plan before, the material that holds the most, and
whom to start with. Every figure is that of the page it leads to, and nobody but Nexus works it out: no assistant is
asked, so it is there for everyone who reads, and costs nothing."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date
from functools import lru_cache
from typing import Any

from ai.changes import NoneBefore, before
from engine.advice import Condition
from engine.model import Status
from engine.rules import DEFAULT_MONTHS, month_end, months_from
from engine.steps import Kind
from planning.buying import NOT_NAMED
from planning.models import Batch, Order
from planning.steps import Answer, answers
from planning.store import by_affected, late_since, lines
from planning.web import call, with_steps

MONTHS = DEFAULT_MONTHS  # of the whole plant, whatever months the page below shows; the sentences lead there


@call("GET", right="read")
def morning(request):
    site = with_steps(request.GET.get("revision"))
    batch = site.active
    try:
        earlier = before(batch)
    except NoneBefore:
        earlier = None
    was = (earlier.pk, earlier.written) if earlier else None
    return {"revision": site.revision, "months": MONTHS} | _said(batch.pk, batch.written, was)


@lru_cache(maxsize=2)
def _said(pk: int, written: int, was: tuple[int, int] | None) -> dict[str, Any]:
    """`written` and `was` belong to the key: a plan can be judged again, and the one before it be another one."""
    batch = Batch.objects.get(pk=pk)
    earlier = Batch.objects.get(pk=was[0]) if was else None
    # Read before those of the plan in use: those stay in memory for the pages.
    short_before = _short(earlier, MONTHS + months_between(earlier.cutoff, batch.cutoff)) if earlier else set()
    until = month_end(months_from(batch.cutoff, MONTHS)[-1])
    ready, short = _ready(batch, until), _short(batch)
    return {
        "cutoff": batch.cutoff,
        "ready": ready,
        "short": len(short),
        "before": earlier
        and {
            "cutoff": earlier.cutoff,
            "ready": _ready(earlier, until),
            "newlyShort": len(short - short_before),
        },
        "worst": _worst(batch),
        "start": start_of(answers(batch, MONTHS).values()),
    }


def _ready(batch: Batch, until: date) -> int:
    """Of both plans up to one and the same day, or a new month would look like more orders that are ready. One without
    a Start is never ready."""
    return Order.objects.filter(batch=batch, status=Status.READY, start__lte=until).count()


def months_between(before: date, now: date) -> int:
    return max(0, (now.year - before.year) * 12 + now.month - before.month)


def _short(batch: Batch, months: int = MONTHS) -> set[tuple[str, str]]:
    """The plan before is read up to the last month of this one, or a new month alone would look like new shortages."""
    return {(x.code, x.uom) for x in lines(batch.pk, months) if Condition.SHORT in x.advice.conditions}


def _worst(batch: Batch) -> dict[str, Any] | None:
    """The first critical material of the first page (R035), and for how long its oldest delivery is late."""
    found = [x for x in lines(batch.pk, MONTHS) if x.waiting]
    if not found:
        return None
    x = min(found, key=lambda x: by_affected(x.waiting, x.first, x.code, x.uom))
    since = late_since(batch.pk).get(x.n)
    days = (batch.cutoff - since).days if since else None
    return {"n": x.n, "code": x.code, "uom": x.uom, "name": x.name, "orders": x.waiting, "late": days}


def start_of(found: Iterable[Answer]) -> dict[str, Any] | None:
    """The one answer that frees the most orders (R024), and among equal ones that for which the most wait. When none
    frees an order by itself it is the one for which the most wait. What is to be put right in the files is no call."""
    asked = [a for a in found if a.orders and not a.kinds & {Kind.CHECK, Kind.START}]
    if not asked:
        return None
    a = min(asked, key=lambda a: (-len(a.frees), -len(a.orders), a.key))
    buy = Kind.BUY in a.kinds
    code, _, uom = a.key.removeprefix("buy:").rpartition("|") if buy else ("", "", "")
    return {
        "key": a.key, "buy": buy, "supplier": "" if buy else a.supplier or NOT_NAMED,
        "n": a.material_n if buy else None, "code": code, "uom": uom, "frees": len(a.frees), "orders": len(a.orders),
    }  # fmt: skip
