"""The first page, from the server (T056, p17): how many orders and how many materials stand where, the readiness of the
orders by product group, the materials that hold the most orders, and the suppliers with the most late receipt lines.
Each figure is the number of rows of the list it opens, and is read where that list reads it."""

from __future__ import annotations

from collections import Counter
from collections.abc import Collection, Mapping, Sequence
from typing import Any

from django.db.models import QuerySet

from engine.model import Status

from .buying import Do, actions, calls, counts
from .models import Batch, Order
from .periods import firsts_of, range_of
from .steps import answers, in_period
from .store import by_affected, late_since, lines, number, to_do
from .web import Stop, call, with_steps

AND_THE_NEXT_TWO = 3  # what the figures of the materials cover when one month is asked for (p17)
SHOWN = 10  # rows of a list of this page; `count` says how many there are


@call("GET", right="read")
def overview(request):
    """`critical=all`: every critical material, in place of the first ten (p17: a figure opens its records). `from`: a
    range of one's own, and then every figure is of its months, also where it is a single one."""
    site = with_steps(request.GET.get("revision"))
    asked = request.GET.get("critical", "")
    if asked not in ("", "all"):
        raise Stop(400, "bad_request", "critical is all, or it is left out.")
    batch = site.active
    months, skip = range_of(request.GET, batch.cutoff)
    wide = AND_THE_NEXT_TWO if months == 1 and not request.GET.get("from") else months
    found = answers(batch, wide, skip)
    suppliers = calls(batch, found)
    pairs, needed, unsure = _pairs(actions(batch, wide, found, suppliers, skip))
    late = [x for x in suppliers if x["dates"]]
    readiness = _readiness(in_period(batch, months, skip), set().union(*(a.unsure for a in found.values())))
    state: Counter[str] = Counter()
    for x in readiness:
        state[x["state"]] += x["orders"]
    return {
        "revision": site.revision,
        "cutoff": batch.cutoff,
        "months": {part: firsts_of(batch.cutoff, n, skip) for part, n in (("orders", months), ("materials", wide))},
        "orders": {
            "all": state.total(),
            "ready": state[Status.READY],
            "short": state[Status.SHORT],
            "unconfirmed": sum(x["unconfirmed"] for x in readiness),
        },
        "pairs": pairs,
        "needed": needed,
        "unsure": unsure,
        "readiness": readiness,
        "critical": _critical(batch, wide, skip, None if asked else SHOWN),
        "suppliers": {
            "count": len(late),
            "rows": [
                {k: x[k] for k in ("key", "supplier", "country", "origin", "oldest", "ordersForLate")}
                | {"lines": x["dates"]}
                for x in late[:SHOWN]
            ],
        },
    }


def _pairs(rows: Sequence[Mapping[str, Any]]) -> tuple[dict[str, int], int, int]:
    """From the rows of Procurement: how many pairs of code and unit stand under each action; how many of the late ones
    an order of these months needs (R027: all of them are asked about, and that is said apart); and of how many that
    is not known, for a fault."""
    pairs = {action: n["pairs"] for action, n in counts(rows).items() if action != "all"}
    late = [x for x in rows if x["action"] == Do.LATE]
    needed = {(x["code"], x["uom"]) for x in late if x["qty"]}
    unsure = {(x["code"], x["uom"]) for x in late if x["qty"] is None}
    return pairs, len(needed), len(unsure)


def _readiness(orders: QuerySet[Order], unsure: Collection[int]) -> list[dict[str, Any]]:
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


def _critical(batch: Batch, months: int, skip: int, most: int | None) -> dict[str, Any]:
    """The materials that affect an order: the first `most` of them, or all. What is to be done about each is what
    Shortage Analysis says, in the same quantities."""
    found = [x for x in lines(batch.pk, months, skip) if x.waiting]
    found.sort(key=lambda x: by_affected(x.waiting, x.first, x.code, x.uom))
    since = late_since(batch.pk)
    return {
        "count": len(found),
        "rows": [
            {
                "n": x.n,
                "code": x.code,
                "uom": x.uom,
                "name": x.name,
                "actions": [{"kind": kind, "qty": number(qty)} for kind, qty in to_do(x, x.n in since).items()],
                "orders": x.waiting,
                "first": x.first,
            }
            | ({"off": number(x.off)} if x.off else {})
            for x in found[:most]
        ],
    }
