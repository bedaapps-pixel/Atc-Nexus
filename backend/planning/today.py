"""What to do first, from the server (T056): the four figures of Today, the answers that let the most orders start, and
how ready the orders are by product group (p17). It counts what Buying and Orders count, in the default months."""

from __future__ import annotations

from collections import Counter
from collections.abc import Mapping, Sequence
from typing import Any

from engine.model import Status
from engine.rules import DEFAULT_MONTHS
from engine.steps import Kind, Step, still_needed

from .buying import bought, calls, most_first
from .models import Batch, Order, Wait
from .steps import answers, in_period
from .web import call, with_steps


@call("GET")
def today(request):
    batch = with_steps(request.GET.get("revision")).active
    found = answers(batch, DEFAULT_MONTHS)
    asked, buy = calls(batch, found), bought(batch, DEFAULT_MONTHS, found)
    orders = list(in_period(batch, DEFAULT_MONTHS).only("start", "group", "status", "step", "held", "n"))
    come = [o.start for o in orders if o.step == Step.READY and o.start and o.start <= batch.cutoff]
    return {
        "start": {"ready": len(come), "old": sum(still_needed(start, batch.cutoff) for start in come)},
        "call": {
            "suppliers": len(asked),
            "deliveries": sum(x["dates"] + x["earlier"] for x in asked),
            "waited": sum(len(found[x["key"]].waited) for x in asked),
            "orders": len(set().union(*(found[x["key"]].orders for x in asked))),
        },
        "buy": len(buy),
        "check": sum(o.step == Step.CHECK for o in orders),
        "held": sum(o.held > 0 for o in orders),
        "answers": _answers(asked, buy),
        "readiness": _readiness(batch, orders),
    }


def _answers(asked: list[dict[str, Any]], buy: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Those an order waits for. A fault in the files is not among them: what the order waits for after it is not
    known (R024)."""
    rows = [x | {"who": "supplier", "name": x["supplier"], "qty": None, "uom": None} for x in asked if x["orders"]]
    rows += [
        x | {"who": "buy", "name": x["code"], "materials": [_named(x)], "oldest": None, "dates": 0, "earlier": 0}
        for x in buy
    ]
    return [
        {
            "key": x["key"],
            "who": x["who"],
            "name": x["name"],
            "about": {"materials": x["materials"], "oldest": x["oldest"]},
            "ask": {k: x[k] for k in ("dates", "earlier", "qty", "uom")},
            "soon": x["soon"],
            "later": x["frees"] - x["soon"],
            "wait": x["orders"],
            "first": x["first"],
        }
        for x in sorted(rows, key=most_first)
    ]


def _named(x: Mapping[str, Any]) -> dict[str, str]:
    return {k: x[k] for k in ("code", "uom", "name")}


def _readiness(batch: Batch, orders: Sequence[Order]) -> list[dict[str, Any]]:
    """The orders of each product group by their state of page 12. A state that none has is left out; the orders
    without a group stand last, under an empty name."""
    late = set(Wait.objects.filter(batch=batch, kind=Kind.CONFIRM.value).values_list("order_n", flat=True))
    counted = Counter((o.group, o.status) for o in orders)
    unconfirmed = Counter(o.group for o in orders if o.status == Status.DATA and o.n in late)
    severity = {state.value: i for i, state in enumerate(Status)}
    return [
        {"group": group, "state": state, "orders": n, "unconfirmed": unconfirmed[group] * (state == Status.DATA)}
        for (group, state), n in sorted(counted.items(), key=lambda x: (not x[0][0], x[0][0], severity[x[0][1]]))
    ]
