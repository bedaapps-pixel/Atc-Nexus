"""The first page, from the server (T056, p17): how many orders and how many materials stand where, the readiness of the
orders by product group, the materials that hold the most orders, and the suppliers with the most late receipt lines.
Each figure is the number of rows of the list it opens, and is read where that list reads it."""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Mapping
from datetime import date
from decimal import Decimal
from typing import Any

from django.db.models import QuerySet

from engine.model import ZERO, Status
from engine.rules import months_from
from engine.steps import Kind

from .buying import Do, actions, calls, counts
from .models import Batch, Need, Order, Wait
from .steps import AFFECTED, answers, in_period
from .store import lines, number
from .web import Stop, call, months_of, with_steps

AND_THE_NEXT_TWO = 3  # what the figures of the materials cover when one month is asked for (p17)
SHOWN = 10  # rows of a list of this page; `count` says how many there are

type ToDo = dict[str, Decimal | None]  # by action of page 14: how much. None: totals to verify


@call("GET")
def overview(request):
    """`critical=all`: every critical material, in place of the first ten (p17: a figure opens its records)."""
    site, months = with_steps(request.GET.get("revision")), months_of(request)
    asked = request.GET.get("critical", "")
    if asked not in ("", "all"):
        raise Stop(400, "bad_request", "critical is all, or it is left out.")
    batch = site.active
    wide = AND_THE_NEXT_TWO if months == 1 else months
    starts = dict(in_period(batch, wide).values_list("n", "start"))
    unsure = _unsure(batch)
    pairs, beside, todo, suppliers = _procurement(batch, wide)
    readiness = _readiness(in_period(batch, months), set().union(*unsure.values()))
    state: Counter[str] = Counter()
    for x in readiness:
        state[x["state"]] += x["orders"]
    return {
        "revision": site.revision,
        "cutoff": batch.cutoff,
        "months": {"orders": months_from(batch.cutoff, months), "materials": months_from(batch.cutoff, wide)},
        "orders": {
            "all": state.total(),
            "ready": state[Status.READY],
            "short": state[Status.SHORT],
            "unconfirmed": sum(x["unconfirmed"] for x in readiness),
        },
        "pairs": pairs,
        "beside": beside,
        "readiness": readiness,
        "critical": _critical(batch, wide, starts, todo, None if asked else SHOWN),
        "suppliers": {
            "count": len(suppliers),
            "rows": [
                {k: x[k] for k in ("key", "supplier", "country", "origin", "oldest")}
                | {"lines": x["dates"], "orders": len(unsure[x["key"]] & starts.keys())}
                for x in suppliers[:SHOWN]
            ],
        },
    }


def _procurement(batch: Batch, months: int) -> tuple[dict[str, int], int, dict[int, ToDo], list[dict[str, Any]]]:
    """All that this page takes from Procurement, counted from its rows.

    How many pairs of code and unit stand under each action; how many of the late ones Material Explorer does not name,
    because no open order asks for them or their data has a fault; what is to be done about each material, and how
    much; and the suppliers with a late delivery, in the order of page 17.
    """
    found = answers(batch, months)
    suppliers = calls(batch, found)
    rows = actions(batch, months, found, suppliers)
    pairs = {action: n["pairs"] for action, n in counts(rows).items() if action != "all"}
    beside = {(x["code"], x["uom"]) for x in rows if x["action"] == Do.LATE and (x["n"] is None or x["qty"] is None)}
    todo: dict[int, ToDo] = defaultdict(dict)
    for x in sorted((x for x in rows if x["n"]), key=lambda x: list(Do).index(x["action"])):
        of, qty = todo[x["n"]], x["qty"]
        of[x["action"]] = None if qty is None else (of.get(x["action"]) or ZERO) + qty
    return pairs, len(beside), todo, [x for x in suppliers if x["dates"]]


def _unsure(batch: Batch) -> dict[str, set[int]]:
    """By supplier: the orders that count on a late delivery without a confirmed date, their own or that of a part."""
    out: dict[str, set[int]] = defaultdict(set)
    for key, n in Wait.objects.filter(batch=batch, kind=Kind.CONFIRM.value).values_list("key", "order_n"):
        out[key].add(n)
    return out


def _readiness(orders: QuerySet[Order], unsure: set[int]) -> list[dict[str, Any]]:
    """The orders of each product group by their state of page 12. A state that none has is left out; the orders
    without a group stand last, under an empty name."""
    counted: Counter = Counter()
    waiting: Counter = Counter()
    for n, group, state in orders.values_list("n", "group", "status"):
        counted[group, state] += 1
        waiting[group, state] += state == Status.DATA and n in unsure
    severity = {state.value: i for i, state in enumerate(Status)}
    return [
        {"group": group, "state": state, "orders": n, "unconfirmed": waiting[group, state]}
        for (group, state), n in sorted(counted.items(), key=lambda x: (not x[0][0], x[0][0], severity[x[0][1]]))
    ]


def _critical(
    batch: Batch, months: int, starts: Mapping[int, date | None], todo: Mapping[int, ToDo], most: int | None
) -> dict[str, Any]:
    """The materials that affect the most orders, then the earliest need: the first `most`, or all of them. An order is
    affected when it lacks some of the material, gets some of it after its Start, or counts on a late delivery of it."""
    orders: dict[int, set[int]] = defaultdict(set)
    for material, n in Need.objects.filter(AFFECTED, batch=batch).values_list("material_n", "order_n"):
        if n in starts:
            orders[material].add(n)
    first = {n: min(starts[o] for o in asks) for n, asks in orders.items()}  # who asks for a material has a Start
    found = [x for x in lines(batch.pk, months) if x.n in orders]
    found.sort(key=lambda x: (-len(orders[x.n]), first[x.n], x.code, x.uom))
    return {
        "count": len(found),
        "rows": [
            {
                "n": x.n,
                "code": x.code,
                "uom": x.uom,
                "name": x.name,
                "actions": [{"kind": kind, "qty": number(qty)} for kind, qty in todo[x.n].items()],
                "orders": len(orders[x.n]),
                "first": first[x.n],
            }
            for x in found[:most]
        ],
    }
