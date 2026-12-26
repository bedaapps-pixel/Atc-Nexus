"""What the plan in use says of the thing that a task is about (D028). It is asked of what the pages show themselves,
and nothing is worked out here. A thing goes by its own name, which holds in every plan:

    order       its reference
    material    its code and unit, `code|unit`, as in the addresses of the pages
    supplier    the key under which Procurement has it
    delivery    `transfer|code|unit`: one transfer brings many materials
    report      its id
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from django.utils import timezone

from planning import steps
from planning.buying import calls
from planning.models import Batch, Order, Receipt, Site, User
from planning.order import order_detail
from planning.reports import REPORTS
from planning.store import material_rows, not_requested, number
from planning.web import DEFAULT_MONTHS

from . import my_reports
from .models import Task
from .my_reports import is_own

About = Task.About
Found = tuple[str, dict[str, Any] | None]  # what it is called, and what the plan says; None: not known at the moment


def _ready(batch: Batch) -> bool:
    return steps.standing(batch) == "ready"


def _order(batch: Batch, ref: str) -> Found | None:
    n = Order.objects.filter(batch=batch, ref=ref).order_by("n").values_list("n", flat=True).first()
    if n is None or not ref:
        return None
    if not _ready(batch):
        return ref, None
    of = order_detail(batch, n, timezone.localdate())["order"]
    return ref, {k: of[k] for k in ("status", "start", "ready", "product", "qty", "uom")}


def _material(batch: Batch, key: str) -> Found | None:
    code, _, uom = key.rpartition("|")
    if of := next((m for m in material_rows(batch.pk, DEFAULT_MONTHS) if (m["code"], m["uom"]) == (code, uom)), None):
        return code, {k: of[k] for k in ("name", "uom", "conditions", "shortFrom", "waiting", "onHand")}
    for of in not_requested(batch.pk, code):  # in stock, and no open order asks for it
        if (of["code"], of["uom"]) == (code, uom):
            return code, {
                "name": of["name"], "uom": uom, "conditions": [], "shortFrom": None, "waiting": 0,
                "onHand": of["onHand"],
            }  # fmt: skip
    return None


def _supplier(batch: Batch, key: str) -> Found | None:
    kind, _, name = key.partition(":")
    column = {"supplier": "supplier", "po": "po", "transfer": "ref"}.get(kind)
    if not column or not name or not Receipt.shown.filter(batch=batch, **{column: name}).exists():
        return None
    if not _ready(batch):
        return name, None
    found = steps.answers(batch, DEFAULT_MONTHS)
    row = next(iter(calls(batch, {k: a for k, a in found.items() if k == key})), None)
    names = ("dates", "earlier", "oldest", "orders")
    return name, {k: row[k] for k in names} if row else {"dates": 0, "earlier": 0, "oldest": None, "orders": 0}


def _delivery(batch: Batch, key: str) -> Found | None:
    transfer, code, uom = key.rsplit("|", 2) if key.count("|") >= 2 else ("", "", "")
    rows = [*Receipt.shown.filter(batch=batch, ref=transfer, code=code, uom=uom).order_by("scheduled", "n")]
    if not rows or not transfer:
        return None
    first, qtys = rows[0], [r.qty for r in rows]
    return f"{transfer}, {code}", {
        "supplier": first.supplier,
        "po": first.po,
        "name": first.name,
        "uom": uom,
        "due": first.scheduled,
        "usable": first.usable,
        "overdue": first.overdue,
        "qty": None if None in qtys else number(sum(qtys)),
    }


def _report(batch: Batch, key: str) -> Found | None:
    return next(((r.name, {}) for r in REPORTS if r.id == key), None)


def _built_report(key: str, by: User) -> Found | None:
    """One that somebody had built: as whoever gives the task has it, and by the name that they gave it."""
    from ai.unnamed import Unnamed  # an excluded material is nowhere (R042)

    look = my_reports.look_of(by, key)
    return (Unnamed().of(look.get("name", "")), {}) if look else None


ASKED: dict[str, Callable[[Batch, str], Found | None]] = {
    About.ORDER: _order, About.MATERIAL: _material, About.SUPPLIER: _supplier,
    About.DELIVERY: _delivery, About.REPORT: _report,
}  # fmt: skip


def of(kind: str, key: str, by: User) -> dict[str, Any] | None:
    """`by`: who writes or wrote about it. None: there is no plan at all. `there`: whether the plan in use has it.
    `facts`: what it says of it; null when it is not there, or when what its orders wait for is still being worked
    out."""
    site = Site.objects.select_related("active").get(pk=1)
    if site.active is None:
        return None
    own = kind == About.REPORT and is_own(key)
    found = _built_report(key, by) if own else ASKED[kind](site.active, key)
    label, facts = found or ("", None)
    plan = {"revision": site.revision, "cutoff": site.active.cutoff}
    return plan | {"there": found is not None, "label": label, "facts": facts}
