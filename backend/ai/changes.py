"""What is another thing than in the plan before: two tables more for the assistant, so that it can be asked, drawn,
sent every morning and watched like every other one. Each figure is that of its page, read once from each plan. Which
plan that is, and what of an order is better or worse, is said for all of Nexus in `planning/changes.py` (R071)."""

from __future__ import annotations

from collections.abc import Callable, Iterator, Mapping
from typing import Any

from engine.model import Status
from planning import changes
from planning.changes import before
from planning.excel import UNKNOWN
from planning.lists_excel import STATE
from planning.models import Batch, Order
from planning.reports.frame import Source

BETTER, WORSE, NEW, GONE, OTHER = "Better", "Worse", "New", "Gone", "Another day"  # the first two: another state
_WHAT = {
    changes.BETTER: BETTER, changes.WORSE: WORSE, changes.NEW: NEW, changes.GONE: GONE, changes.OTHER: OTHER,
}  # fmt: skip
MORE, LESS = "More missing", "Less missing"  # in the same state
# Of a material, by what is said of it first.
IDLE = "No open order asks for it"
_TURN = {"To check": 0, "Runs short": 1, "Waits for a delivery": 2, "Enough": 3, IDLE: 3}


def orders_of(batch: Batch) -> dict[str, Order]:
    return {o.ref: o for o in Order.objects.filter(batch=batch).order_by("-n") if o.ref}


def orders(source: Source) -> Iterator[Mapping[str, Any]]:
    """Every open order of both plans, whatever the months: whose state, Start or day of all material is another one."""
    earlier = before(source.batch)
    found = changes.orders(earlier, source.batch)
    old, new = orders_of(earlier), orders_of(source.batch)
    for ref in sorted(found):
        was, now = old.get(ref), new.get(ref)
        of = now or was
        yield {
            "ref": ref, "product": of.product, "sec": of.sec, "what": _WHAT[found[ref].what],
            "before": STATE[Status(was.status)] if was else "", "now": STATE[Status(now.status)] if now else "",
            "start_before": was and was.start, "start": now and now.start,
            "ready_before": was and was.ready, "ready": now and now.ready,
        }  # fmt: skip


def materials(source: Source, sheet: Callable[[Source], Any]) -> Iterator[Mapping[str, Any]]:
    """`sheet`: the rows of Material Explorer of one plan. Each plan is read for as many months from its own first."""
    earlier = Source(before(source.batch), source.months, source.skip)
    old, new = ({(x["code"], x["uom"]): x for x in sheet(s)} for s in (earlier, source))
    no_order = [changes.not_asked(s.batch.pk) for s in (earlier, source)]
    for key in sorted({*old, *new}):
        was, now = old.get(key), new.get(key)
        if was and now and (was["state"], was["shortage"]) == (now["state"], now["shortage"]):
            continue
        of = now or was
        states = [
            x["state"] if x else IDLE if "|".join(key) in none else ""
            for x, none in zip((was, now), no_order, strict=True)
        ]
        a, b = was and was["shortage"], now and now["shortage"]
        known = was and now and a is not UNKNOWN and b is not UNKNOWN and a is not None and b is not None
        yield {
            "code": key[0], "uom": key[1], "name": of["name"], "category": of["category"],
            "what": _of_material(*states, b - a if known else None),
            "before": states[0], "now": states[1],
            "short_before": a, "short": b, "more": b - a if known else UNKNOWN if was and now else None,
        }  # fmt: skip


def _of_material(was: str, now: str, more: Any) -> str:
    """By their states. Empty: that plan does not have it. One that orders begin or cease to ask for is better or worse
    by what it lacks, as on the pages; where that is nothing, it has come to the list or left it."""
    if not was or not now:
        return NEW if not was else GONE
    a, b = (_TURN.get(state.split(", ")[0], -1) for state in (was, now))
    if a != b and min(a, b) >= 0:
        return BETTER if b > a else WORSE
    if IDLE in (was, now):
        return NEW if was == IDLE else GONE
    return (MORE if more > 0 else LESS) if more else OTHER
