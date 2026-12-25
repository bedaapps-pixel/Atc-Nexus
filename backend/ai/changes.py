"""What is another thing than in the plan before: two tables more for the assistant, so that it can be asked, drawn,
sent every morning and watched like every other one. Each figure is that of its page, read once from each plan."""

from __future__ import annotations

from collections.abc import Callable, Iterator, Mapping
from typing import Any

from engine.model import SEVERITY, Status
from planning.excel import UNKNOWN
from planning.jobs import plan_changes
from planning.lists_excel import STATE
from planning.models import Batch, Order
from planning.reports.frame import Source
from planning.steps import standing

BETTER, WORSE, NEW, GONE, OTHER = "Better", "Worse", "New", "Gone", "Another day"
# Of a material, by what is said of it first.
_TURN = ("To check", "Runs short", "Waits for a delivery", "Enough")


class NoneBefore(Exception):
    """There is nothing to compare with."""


def before(batch: Batch) -> Batch:
    """The plan that was in use before this one, while it is still kept."""
    change = plan_changes().first()
    there = Batch.objects.filter(pk=(change and change.detail.get("before")) or 0).exclude(pk=batch.pk).first()
    if there is None:
        raise NoneBefore("There is no plan before this one to compare with.")
    if standing(there) != "ready":
        raise NoneBefore("The plan before this one is still being worked out.")
    return there


def _orders(batch: Batch) -> dict[str, Order]:
    return {o.ref: o for o in Order.objects.filter(batch=batch).order_by("-n") if o.ref}


def orders(source: Source) -> Iterator[Mapping[str, Any]]:
    """Every open order of both plans, whatever the months: whose state, Start or day of all material is another one."""
    old, new = _orders(before(source.batch)), _orders(source.batch)
    for ref in sorted({*old, *new}):
        was, now = old.get(ref), new.get(ref)
        if was and now and _stands(was) == _stands(now):
            continue
        of = now or was
        yield {
            "ref": ref, "product": of.product, "sec": of.sec, "what": _what(was, now),
            "before": STATE[Status(was.status)] if was else "", "now": STATE[Status(now.status)] if now else "",
            "start_before": was and was.start, "start": now and now.start,
            "ready_before": was and was.ready, "ready": now and now.ready,
        }  # fmt: skip


def _stands(o: Order) -> tuple[Any, ...]:
    """What has to be the same. Of one that can start today the day of all material is that of its files, which is
    another one every morning and says nothing."""
    return o.status, o.start, None if o.status == Status.READY else o.ready


def _what(was: Order | None, now: Order | None) -> str:
    if was is None or now is None:
        return NEW if was is None else GONE
    if was.status == now.status:
        return OTHER
    return BETTER if SEVERITY[Status(now.status)] > SEVERITY[Status(was.status)] else WORSE


def materials(sheet: Callable[[Source], Any]) -> Callable[[Source], Iterator[Mapping[str, Any]]]:
    """`sheet`: the rows of Material Explorer of one plan. Each plan is read for as many months from its own first."""

    def rows(source: Source) -> Iterator[Mapping[str, Any]]:
        earlier = Source(before(source.batch), source.months, source.skip)
        old, new = ({(x["code"], x["uom"]): x for x in sheet(s)} for s in (earlier, source))
        for key in sorted({*old, *new}):
            was, now = old.get(key), new.get(key)
            if was and now and (was["state"], was["shortage"]) == (now["state"], now["shortage"]):
                continue
            of = now or was
            a, b = was and was["shortage"], now and now["shortage"]
            known = was and now and a is not UNKNOWN and b is not UNKNOWN and a is not None and b is not None
            yield {
                "code": key[0], "uom": key[1], "name": of["name"], "category": of["category"],
                "what": _of_material(was, now, b - a if known else None),
                "before": was["state"] if was else "", "now": now["state"] if now else "",
                "short_before": a, "short": b, "more": b - a if known else UNKNOWN if was and now else None,
            }  # fmt: skip

    return rows


def _of_material(was: Mapping[str, Any] | None, now: Mapping[str, Any] | None, more: Any) -> str:
    if was is None or now is None:
        return NEW if was is None else GONE
    a, b = (_TURN.index(s) if (s := x["state"].split(", ")[0]) in _TURN else -1 for x in (was, now))
    if a != b and min(a, b) >= 0:
        return BETTER if b > a else WORSE
    return (WORSE if more > 0 else BETTER) if more else OTHER
