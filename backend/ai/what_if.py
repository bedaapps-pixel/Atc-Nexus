"""What if a day or a quantity were another one: the files of the plan in use are worked out once more in memory, with
one to five things changed, and held against the plan. The calculation is the one of every plan, and nothing is written.

It takes some seconds and some memory, so one is done at a time.
"""

from __future__ import annotations

import threading
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import replace
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from engine.allocate import plan
from engine.model import SEVERITY, ZERO, Inputs, OrderResult, Plan, Receipt, Status
from engine.rules import READY_STATUS
from planning import jobs
from planning.lists_excel import STATE
from planning.models import Batch, Order

from .ledger import lines_of
from .query import Refused
from .tools import READ_MOST, Desk

MOST = 5
_one = threading.Lock()
KINDS = ("order_starts", "order_left_out", "delivery_comes", "new_delivery", "hold_released")


def what_if(desk: Desk, given: Mapping[str, Any]) -> str:
    if not 1 <= len(given["changes"]) <= MOST:
        raise Refused(f"One to {MOST} changes at a time.")
    asked = [_asked(desk, x) for x in given["changes"]]
    if not _one.acquire(timeout=60):
        raise Refused("Another question of this kind is being worked out. Say that it can be asked again in a minute.")
    try:
        inputs = _inputs(desk.batch)
        words = [_change(inputs, desk.batch, *x) for x in asked]
        then = plan(inputs)
    finally:
        _one.release()
    return _told(desk, words, then, {x[1] for x in asked if x[0] in ("new_delivery", "hold_released")})


def _asked(desk: Desk, x: Mapping[str, Any]) -> tuple[str, str, str, date | None, Decimal | None]:
    kind, there = x["what"], desk.ledger.named(x["of"])
    wants = {"order_starts": ("order",), "order_left_out": ("order",), "delivery_comes": ("po", "transfer"),
             "new_delivery": ("material",), "hold_released": ("material",)}.get(kind)  # fmt: skip
    if wants is None:
        raise Refused(f"There is no change “{kind}”. There are: {', '.join(KINDS)}.")
    if there is None or there["kind"] not in wants:
        raise Refused(f"{kind} is of {' or '.join(wants)}: give its symbol. Use find first.")
    day = quantity = None
    if kind in ("order_starts", "delivery_comes", "new_delivery"):
        try:
            day = date.fromisoformat(x["day"])
        except ValueError:
            raise Refused(f"{kind} needs a day such as 2026-12-31.") from None
        if not 2000 <= day.year < 2100:
            raise Refused("That day is too far away.")
        if kind != "order_starts" and day < desk.batch.cutoff:
            raise Refused("A delivery cannot come before the day of the files.")
    if kind == "new_delivery":
        try:
            quantity = Decimal(x["quantity"].replace(",", ""))
        except InvalidOperation:
            quantity = Decimal("NaN")
        if not quantity.is_finite() or quantity <= 0:
            raise Refused("new_delivery needs a quantity above 0, as the person said it.")
    return kind, there["label"], there["kind"], day, quantity


def _inputs(batch: Batch) -> Inputs:
    """As they were when the plan was worked out: they have to give the plan itself first."""
    read, base = jobs.read_again(batch)
    there = Counter(Order.objects.filter(batch=batch).values_list("ref", "status", "ready"))
    if there != Counter((x.order.ref, x.status.value, x.ready) for x in base.orders):
        raise Refused("The plan in use cannot be worked out again from its files, so nothing can be tried on it.")
    for order in read.inputs.orders:
        for c in order.components:
            c.off = ZERO  # what was written twice is taken off once more, and not twice
    return read.inputs


# ------------------------------------------------------------------ the changes


def _change(inputs: Inputs, batch: Batch, kind: str, label: str, of: str, day: Any, quantity: Any) -> str:
    if kind in ("order_starts", "order_left_out"):
        some = [o for o in inputs.orders if o.ref == label]
        if len(some) != 1:
            raise Refused("This order stands in the files more than once, or not at all.")
        if kind == "order_starts":
            some[0].start = day
            return f"{label} starts on {day:%d %b %Y}"
        if {c.row for c in some[0].components} & {n for x in inputs.deductions for n in (x.keep, x.reduce)}:
            raise Refused("A need of this order was written twice and taken off, so it cannot be left out here.")
        inputs.orders.remove(some[0])
        return f"{label} is left out"
    if kind == "delivery_comes":
        some = [r for r in inputs.receipts if (r.po if of == "po" else r.ref) == label]
        if not some:
            raise Refused("Nothing of this is still to come.")
        for r in some:
            r.scheduled = day
        return f"{label} comes on {day:%d %b %Y}"
    stock = [s for s in inputs.stock if s.code == label]
    if kind == "hold_released":
        if not stock or not any(s.held for s in stock):
            raise Refused("Nothing of this material is on quality hold.")
        for s in stock:
            s.held = ZERO if s.held is not None else None
        return f"The quality hold of {label} is released"
    units = {c.uom for o in inputs.orders for c in o.components if c.code == label and c.uom}
    if len(units) != 1:
        raise Refused("No open order asks for this material, or in two units.")
    uom = units.pop()
    pattern = next((r for r in inputs.receipts if r.code == label), None)
    row = max((r.row for r in inputs.receipts), default=1) + 1
    if pattern:
        new = replace(pattern, row=row, ref=f"New {row}", po="", supplier="", scheduled=day, qty=quantity,
                      uom=uom, status=READY_STATUS, usable=None, overdue=False, counted=False, why_not="",
                      left=ZERO)  # fmt: skip
    else:
        base = next((r for r in inputs.receipts), None)
        if base is None:
            raise Refused("The files hold no delivery at all, so a new one cannot be made after their pattern.")
        name = next((s.name for s in stock), "")
        category = next((c.category for o in inputs.orders for c in o.components if c.code == label), base.category)
        new = Receipt(row=row, ref=f"New {row}", source=base.source, destination=base.destination, po="",
                      scheduled=day, status=READY_STATUS, supplier="", country="", category=category, code=label,
                      name=name, qty=quantity, uom=uom)  # fmt: skip
    inputs.receipts.append(new)
    for s in stock:  # the two files would say different totals, and nothing would be said of the material (C43)
        if s.incoming is not None and s.uom in ("", uom):
            s.incoming += quantity
    return f"{quantity:,f} {uom} of {label} come on {day:%d %b %Y}"


# ------------------------------------------------------------------ what comes of it


def _told(desk: Desk, words: Sequence[str], then: Plan, materials: set[str]) -> str:
    ledger = desk.ledger
    now = {o.ref: o for o in Order.objects.filter(batch=desk.batch).order_by("-n") if o.ref}
    after: dict[str, OrderResult] = {o.order.ref: o for o in reversed(then.orders) if o.order.ref}
    source = ledger.keep({"what_if": [*words]})
    changed = [(now[ref], x) for ref, x in after.items()
               if ref in now and (now[ref].status, now[ref].ready) != (x.status.value, x.ready)]  # fmt: skip
    better = [p for p in changed if SEVERITY[p[1].status] > SEVERITY[Status(p[0].status)]]
    worse = [p for p in changed if SEVERITY[p[1].status] < SEVERITY[Status(p[0].status)]]
    count = lambda many, of: ledger.figure(many, "number", of, "", source)  # noqa: E731
    out = [
        "Worked out in memory with these changes; nothing in Nexus or Odoo was changed. All open orders of the plan "
        "are looked at, whatever the months.",
        f"Orders in a better state: {count(len(better), 'Orders in a better state')}; in a worse state: "
        f"{count(len(worse), 'Orders in a worse state')}; the same state with another day of all material: "
        f"{count(len(changed) - len(better) - len(worse), 'Orders with another day')}",
    ]
    rows = [["state", "orders now", "orders then"]]
    for state in STATE:
        a, b = (sum(getattr(x, "status", "") == state.value for x in some) for some in (now.values(), after.values()))
        if a or b:
            rows.append([STATE[state], count(a, f"{STATE[state]}, now"), count(b, f"{STATE[state]}, then")])
    out.append(lines_of(rows))
    if changed:
        rows = [["order", "start", "state now", "state then", "all material now", "all material then"]]
        turn = sorted([*worse, *better], key=lambda p: (p[1].order.start or date.max, p[0].ref))
        rest = [p for p in changed if p not in turn] if len(turn) < READ_MOST else []
        for was, x in [*turn, *rest][:READ_MOST]:
            rows.append([
                ledger.name("O", was.ref), _day(desk, x.order.start, f"Start, {was.ref}", source),
                STATE[Status(was.status)], STATE[x.status],
                _day(desk, was.ready, f"All material now, {was.ref}", source),
                _day(desk, x.ready, f"All material then, {was.ref}", source),
            ])  # fmt: skip
        out.append(f"The first {READ_MOST} are here:" if len(changed) > READ_MOST else "All of them:")
        out.append(lines_of(rows))
    for (code, uom), pool in then.pools.items():
        if code in materials and pool.fault is None:
            left = sum((n.uncovered for n in pool.needs), ZERO)
            figure = ledger.figure(left, "number", f"Not covered then, {code}", uom, source)
            out.append(f"Of {ledger.name('M', code, uom=uom)} is not covered then, over all its open orders: {figure}")
    return "\n".join(out)


def _day(desk: Desk, day: date | None, of: str, source: str) -> str:
    return desk.ledger.figure(day, "date", of, "", source) if day else "not known"
