"""MO readiness (T089): what holds each order."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from engine.model import Status

from ..excel import known
from ..lists_excel import LATER, NO_GROUP, NO_SEC, STATE, WHY
from ..steps import in_period
from .frame import BY_GROUP, BY_SEC, Col, Filter, Group, Report, Row, Under, last, of


def _no_lines(x: Row) -> str | None:
    """Why an order has no material lines, as MO Readiness says it. What holds any other has columns of its own."""
    if x["status"] != Status.NONE:
        return None
    if x["why"] == "written_twice" and x.get("twiceWith"):
        return f"Written twice with {', '.join(x['twiceWith'])}"
    return WHY[x["why"]]


def _held_first(x: Row) -> str | None:
    if not x["held"]:
        return None
    first = x["held"][0]
    return first["material"] or WHY.get(first["cause"])


def _unless_none(name: str) -> Callable[[Row], Any]:
    """An order that asks for no material has no such day; for every other one it is there, or nobody knows it."""
    return lambda x: None if x["status"] == Status.NONE else known(x[name])


NOTES = (
    ("Scope", "Every open order whose Start is in the period or before it, and those without a Start."),
    ("State", "Whether the material is there. It says nothing about machines, people or finished parts."),
    ("Can start", "The day the last of its material can be used. No day is promised where something is missing, "
     "unclear or late without a new date."),
    ("Days late", "From the Start to that day. Not known where the Start has passed and stock covers the order."),
    ("Held by", "How many things hold the order; “First of them” is the one that gives it its state."),
    ("Excluded materials", "How many of its materials are excluded: they hold no order."),
)  # fmt: skip


READINESS = Report(
    id="readiness",
    name="MO readiness",
    one="One open order",
    page="MO Readiness",
    whom="Production, before the week begins",
    noun=("order", "orders"),
    rows=lambda s: s.orders,
    many=lambda s: in_period(s.batch, s.months, s.skip).count(),
    key=of("n"),
    opens="order",
    target=of("ref"),
    columns=(
        Col("sec", "SEC item", lambda x: x["sec"] or NO_SEC, width=124, sheet=18),
        Col("ref", "Order", of("ref"), width=124, sheet=18),
        Col("state", "State", lambda x: STATE[x["status"]], width=144, sheet=22,
            under=Under("Why No Material Lines", _no_lines, "Why nothing has to be there for the order.", sheet=32)),
        Col("product", "Product", of("product"), width=152, sheet=44),
        Col("soLine", "Sales line", of("soLine"), width=92, sheet=16),
        Col("group", "Product group", lambda x: x["group"] or NO_GROUP, width=100, sheet=20),
        Col("start", "Start", lambda x: known(x["start"]), "date", 100),
        Col("ready", "Can start", _unless_none("ready"), "date", 100,
            means="The day the last of its material can be used"),
        Col("late", "Days late", _unless_none("lateDays"), "number", 66, means="From the Start to that day"),
        Col("held", "Held by", lambda x: len(x["held"]), "number", 60, means="How many things hold it"),
        Col("first", "First of them", _held_first, width=116, sheet=24, means="What holds it most"),
        Col("leftOut", "Excluded materials", of("leftOut"), "number", 78, means="Its materials that are excluded"),
        Col("row", "Row", of("n"), "number", 78, 9, "Its row in the file of the orders"),
    ),
    filters=(Filter("state", "State", "All states"), BY_GROUP, BY_SEC),
    groups=(
        Group("state", "By state", list(STATE.values()).index),
        Group("group", "By product group", last(NO_GROUP)),
        Group("sec", "By SEC item", last(NO_SEC)),
    ),
    notes=NOTES,
    later=(("Scope", LATER), *NOTES[1:]),
)  # fmt: skip
