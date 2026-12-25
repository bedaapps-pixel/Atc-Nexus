"""What stands beside a row of the lists: that it stands otherwise than in the plan before (R071), the star of whoever
asks (R072), and the notes of the team (R073). It is asked for beside the rows, which therefore stay what they were."""

from __future__ import annotations

from collections import Counter
from collections.abc import Collection, Mapping
from typing import Any

from django.http import HttpRequest

from engine.rules import MAX_MONTHS
from planning import changes, store
from planning.changes import Change, Changes, NoneBefore, Stand
from planning.models import Batch, Receipt
from planning.orders import order_rows
from planning.reports.frame import pair_of
from planning.web import DEFAULT_MONTHS, active, call, months_of, with_steps

from . import follows, things
from .things import MATERIAL, ORDER


def _stand(of: Stand | None) -> dict[str, Any] | None:
    return of and {"state": of.state, "start": of.start, "ready": of.ready}


def said(of: Change) -> dict[str, Any]:
    return {"what": of.what, "before": _stand(of.before), "now": _stand(of.now)}


def _before(batch: Batch) -> tuple[Batch | None, dict[str, Any]]:
    """Which plan it is held against, or why there is none."""
    try:
        was = changes.before(batch)
    except NoneBefore as e:
        return None, {"than": None, "why": e.why}
    return was, {"than": {"cutoff": was.cutoff}, "why": None}


def _found(was: Batch | None, now: Batch, kind: str, months: int, keys: Collection[str] | None = None) -> Changes:
    if was is None:
        return {}
    return changes.orders(was, now, keys) if kind == ORDER else changes.materials(was, now, months, keys)


def _listed(of: Stand | None) -> bool:
    return of is not None and of.state != "idle"


@call("GET", right="read")
def listed(request: HttpRequest) -> dict[str, Any]:
    """Of every row of one kind. What stands in no plan any more is only counted, since no list has a row for it.
    `months=0`: other periods than whole months from the first, for which a state of before means nothing."""
    kind = things.kind_of(request.GET.get("kind"))
    site = active(request.GET.get("revision"))
    if kind == MATERIAL and request.GET.get("months") == "0":
        than, found = {"than": None, "why": "period"}, {}
    else:
        months = months_of(request)
        was, than = _before(site.active)
        found = _found(was, site.active, kind, months)
    # The list of materials has what orders ask for. What none asks for any more has left it.
    count = Counter(
        x.what if _listed(x.now) else changes.GONE for x in found.values() if _listed(x.now) or _listed(x.before)
    )
    return than | {
        "revision": site.revision,
        "counts": {what: count[what] for what in changes.EVERY},
        "changed": {key: said(found[key]) for key in things.shown(kind, found) if found[key].now},
        "follows": follows.of(request.user, kind),
        "notes": things.notes(kind),
    }


# ------------------------------------------------------------------ the page of what somebody follows


@call("GET", right="read")
def following(request: HttpRequest) -> dict[str, Any]:
    """The last one first. The notes stand in `listed`, which this page asks too."""
    site = with_steps(request.GET.get("revision"))
    batch = site.active
    orders, materials = (follows.of(request.user, kind) for kind in (ORDER, MATERIAL))
    was, than = _before(batch)
    return than | {
        "revision": site.revision,
        "orders": _rows(orders, _orders(batch, orders), _found(was, batch, ORDER, DEFAULT_MONTHS, orders)),
        "materials": _rows(
            materials, _materials(batch, materials), _found(was, batch, MATERIAL, DEFAULT_MONTHS, materials)
        ),
    }


def _rows(keys: Collection[str], rows: Mapping[str, Any], found: Changes) -> list[dict[str, Any]]:
    """`row`: as the list of its page has it. None: the plan in use does not have it."""
    return [{"key": k, "row": rows.get(k), "change": said(found[k]) if k in found else None} for k in keys]


def _orders(batch: Batch, refs: Collection[str]) -> dict[str, Any]:
    return {x["ref"]: x for x in reversed(order_rows(batch, MAX_MONTHS, refs=refs))} if refs else {}


def _materials(batch: Batch, keys: Collection[str]) -> dict[str, Any]:
    """One that no open order asks for has no figures of any month: `conditions` is empty. One that is only on its way
    has none of the stock file either."""
    if not keys:
        return {}
    coming = Receipt.shown.filter(batch=batch, code__in={key.rpartition("|")[0] for key in keys})
    none = {"conditions": [], "onHand": None, "held": None}
    idle = {pair_of(x): x | none for x in coming.order_by("-n").values("code", "uom", "name")}
    idle |= {pair_of(x): x | {"conditions": []} for x in store.not_requested(batch.pk, "")}
    return {key: idle[key] for key in keys if key in idle} | {
        pair_of(x): x for x in store.material_rows(batch.pk, DEFAULT_MONTHS, {*keys})
    }
