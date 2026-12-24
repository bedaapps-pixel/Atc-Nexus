"""The first page, from the server (T056, p17): how many orders and how many materials stand where, the readiness of the
orders by product group, the materials that hold the most orders, and the suppliers with the most late receipt lines.
Each figure is the number of rows of the list it opens, and is read where that list reads it."""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Mapping
from datetime import date
from decimal import Decimal
from typing import Any

from django.db.models import Q, QuerySet

from engine.advice import Action
from engine.model import Status
from engine.rules import months_from
from engine.steps import Kind

from .buying import DIFFERS, bought, calls
from .models import Batch, Need, Order, Receipt, Wait
from .steps import answers, in_period
from .store import lines, number
from .web import call, months_of, with_steps

AND_THE_NEXT_TWO = 3  # what the figures of the materials cover when one month is asked for (p17)
SHOWN = 10  # rows of a list of this page; `count` says how many there are
AFFECTED = Q(uncovered__gt=0) | Q(late__gt=0) | Q(from_overdue__gt=0)

type Pair = tuple[str, str]  # code and unit


@call("GET")
def overview(request):
    site, months = with_steps(request.GET.get("revision")), months_of(request)
    batch = site.active
    wide = AND_THE_NEXT_TWO if months == 1 else months
    starts = dict(in_period(batch, wide).values_list("n", "start"))
    unsure = _unsure(batch)
    pairs, beside, suppliers = _procurement(batch, wide)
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
        "pairs": {kind: len(found) for kind, found in pairs.items()},
        "beside": beside,
        "readiness": readiness,
        "critical": _critical(batch, wide, starts, pairs),
        "suppliers": {
            "count": len(suppliers),
            "rows": [
                {k: x[k] for k in ("key", "supplier", "country", "origin", "oldest")}
                | {"lines": x["dates"], "orders": len(unsure[x["key"]] & starts.keys())}
                for x in suppliers[:SHOWN]
            ],
        },
    }


def _procurement(batch: Batch, months: int) -> tuple[dict[str, dict[Pair, Decimal | None]], int, list[dict[str, Any]]]:
    """All that this page takes from Materials and Procurement, in one place.

    The pairs of code and unit under each action of page 14, with the quantity Materials gives; how many of the late
    ones Materials does not name, because no open order asks for them or their data has a fault; and the suppliers with
    a late delivery, the most lines first, then the oldest.
    """
    found = answers(batch, months)
    said = {(x.code, x.uom): dict(x.advice.actions) for x in lines(batch.pk, months)}
    named = {kind: {pair: a[kind] for pair, a in said.items() if kind in a} for kind in Action}
    # Neither while the two figures of a supply differ (p14). Verify is that difference alone: a fault is none.
    buy = {(x["code"], x["uom"]) for x in bought(batch, months, found)}
    differ = {pair for pair in said if (a := found.get(DIFFERS + "|".join(pair))) and a.own}
    lots = Receipt.objects.filter(batch=batch, overdue=True, counted=True).values_list("code", "uom").distinct()
    late = named[Action.CONFIRM]
    pairs = {
        "purchase": {pair: qty for pair, qty in named[Action.BUY].items() if pair in buy},
        "expedite": named[Action.ADVANCE],
        "late": dict.fromkeys(lots) | late,  # every one that is past its day, whoever needs it (p14, R027)
        "hold": named[Action.HOLD],
        "verify": dict.fromkeys(differ),
    }
    suppliers = [x for x in calls(batch, found) if x["dates"]]
    suppliers.sort(key=lambda x: (-x["dates"], -x["oldest"]))
    return pairs, len(pairs["late"].keys() - late.keys()), suppliers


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
    batch: Batch, months: int, starts: Mapping[int, date | None], pairs: Mapping[str, Mapping[Pair, Decimal | None]]
) -> dict[str, Any]:
    """The materials that affect the most orders, then the earliest need. An order is affected when it lacks some of
    the material, gets some of it after its Start, or counts on a late delivery of it."""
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
                "actions": [
                    {"kind": kind, "qty": number(of[x.code, x.uom])}
                    for kind, of in pairs.items()
                    if (x.code, x.uom) in of
                ],
                "orders": len(orders[x.n]),
                "first": first[x.n],
            }
            for x in found[:SHOWN]
        ],
    }
