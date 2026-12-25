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
from planning.models import Batch
from planning.orders import order_rows
from planning.web import DEFAULT_MONTHS, active, call, months_of, with_steps

from . import follows, things
from .things import MATERIAL, ORDER

WHAT = {
    changes.BETTER: "better", changes.WORSE: "worse", changes.NEW: "new", changes.GONE: "gone", changes.OTHER: "other",
}  # fmt: skip


def _stand(of: Stand | None) -> dict[str, Any] | None:
    return of and {"state": of.state, "start": of.start, "ready": of.ready}


def said(of: Change) -> dict[str, Any]:
    return {"what": WHAT[of.what], "before": _stand(of.before), "now": _stand(of.now)}


def _than(batch: Batch, kind: str, months: int) -> tuple[Changes, dict[str, Any]]:
    """What stands otherwise, and which plan it is held against; or why there is none."""
    try:
        was = changes.before(batch)
    except NoneBefore as e:
        return {}, {"than": None, "why": e.why}
    found = changes.orders(was, batch) if kind == ORDER else changes.materials(was, batch, months)
    return found, {"than": {"cutoff": was.cutoff, "publishedAt": was.published_at}, "why": None}


@call("GET", right="read")
def listed(request: HttpRequest) -> dict[str, Any]:
    """Of every row of one kind. What stands in no plan any more is only counted, since no list has a row for it.
    `months=0`: other periods than whole months from the first, for which a state of before means nothing."""
    kind = things.kind_of(request.GET.get("kind"))
    site = active(request.GET.get("revision"))
    if kind == MATERIAL and request.GET.get("months") == "0":
        found, than = {}, {"than": None, "why": "period"}
    else:
        found, than = _than(site.active, kind, months_of(request))
    count = Counter(WHAT[x.what] for x in found.values())
    return than | {
        "revision": site.revision,
        "counts": {what: count[what] for what in WHAT.values()},
        "changed": {key: said(found[key]) for key in things.shown(kind, found) if found[key].now},
        "follows": follows.of(request.user, kind),
        "notes": things.notes(kind),
    }


# ------------------------------------------------------------------ the page of what somebody follows


def _rows(keys: Collection[str], kind: str, found: Changes, rows: Mapping[str, Any]) -> list[dict[str, Any]]:
    """`row`: as the list of its page has it. None: the plan in use does not have it."""
    notes = things.notes(kind, keys)
    return [
        {
            "key": key,
            "row": rows.get(key),
            "change": said(found[key]) if key in found else None,
            "note": notes.get(key),
        }
        for key in keys
    ]


@call("GET", right="read")
def following(request: HttpRequest) -> dict[str, Any]:
    site = with_steps(request.GET.get("revision"))
    batch, out = site.active, {}
    orders, materials = (follows.of(request.user, kind) for kind in (ORDER, MATERIAL))
    than: dict[str, Any] = {"than": None, "why": "none"}
    for name, kind, keys, read in (("orders", ORDER, orders, _orders), ("materials", MATERIAL, materials, _materials)):
        found, than = _than(batch, kind, DEFAULT_MONTHS)
        out[name] = _rows(keys, kind, found, read(batch, set(keys)) if keys else {})
    return than | {"revision": site.revision} | out


def _orders(batch: Batch, keys: Collection[str]) -> dict[str, Any]:
    return {x["ref"]: x for x in reversed(order_rows(batch, MAX_MONTHS, refs=keys))}


def _materials(batch: Batch, keys: Collection[str]) -> dict[str, Any]:
    """One that is in stock and that no open order asks for has no figures of any month: `conditions` is empty."""
    idle = {key: x | {"conditions": []} for x in store.not_requested(batch.pk, "") if (key := _key(x)) in keys}
    return idle | {key: x for x in store.material_rows(batch.pk, DEFAULT_MONTHS) if (key := _key(x)) in keys}


def _key(x: Mapping[str, Any]) -> str:
    return f"{x['code']}|{x['uom']}"
