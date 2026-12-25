"""Projection (T112, R051): the months that Material Explorer reads, under each other."""

from __future__ import annotations

from typing import Any

from engine.months import Month

from ..excel import CONDITIONS, UNKNOWN, Condition, exceptions, known
from ..store import Line
from .frame import (
    BY_CATEGORY,
    CODE,
    NO_CATEGORY,
    PLANT_WIDE,
    UNIT,
    WHO_ASKS,
    Col,
    Filter,
    Group,
    Report,
    Row,
    Source,
    last,
    of,
    pair_of,
)

BELOW, NOBODY_KNOWS = "Below zero", "Not known"


def _rows(source: Source) -> list[dict[str, Any]]:
    """Each material in the order of its page, and its months in theirs."""
    return [
        {"n": x.n, "i": i, "code": x.code, "uom": x.uom, "name": x.name, "line": x, "month": m}
        for x in source.lines
        for i, m in enumerate(x.advice.months)
    ]


def _ends(x: Row) -> str:
    """As Material Explorer says it of the whole material."""
    m: Month = x["month"]
    if m.closing is None:
        return NOBODY_KNOWS
    return BELOW if m.closing < 0 else CONDITIONS[Condition.RISK if m.hangs else Condition.ENOUGH]


def _stock(x: Row) -> Any:
    line: Line = x["line"]
    return line.from_stock[x["i"]] if line.from_stock else UNKNOWN


PROJECTION = Report(
    id="projection",
    name="Projection",
    one="One material in one unit in one month",
    page="Material Explorer",
    whom="Whoever draws the months or compares them",
    noun=("month of a material", "months of materials"),
    rows=_rows,
    key=lambda x: f"{x['n']}|{x['i']}",
    opens="material",
    target=pair_of,
    columns=(
        CODE,
        Col("name", "Description", of("name"), width=176, sheet=48),
        Col("month", "Month", lambda x: x["month"].first, "month", 84),
        Col("onHand", "On hand, day of the files", lambda x: known(x["line"].on_hand), "number", 96,
            means="The same in every month of the material, so it is never added up. The quality hold is in it"),
        Col("held", "On quality hold", lambda x: known(x["line"].held), "number", 90, hidden=True,
            means="On the day of the files. It is in no balance"),
        Col("opening", "Opening", lambda x: known(x["month"].before), "number", 90,
            means="What the month opens with: the closing of the one before. The first one opens with what is usable"),
        Col("before", "Demand from before", lambda x: UNKNOWN if x["line"].blind else x["month"].backlog, "number", 90,
            means="The part of the demand whose Start was before the month of the files"),
        Col("demand", "Demand", lambda x: known(x["month"].demand), "number", 90,
            means="All of it, with what is from before"),
        Col("stock", "From stock", _stock, "number", 90, means="What the orders of the month have from the stock"),
        Col("dated", "Incoming, dated", lambda x: known(x["month"].dated), "number", 90,
            means="Deliveries that can be used in the month"),
        Col("late", "Incoming, late", lambda x: known(x["month"].credit), "number", 90,
            means="Past its day, and nobody knows the new one. It is added once, in the month of the files"),
        Col("gap", "Gap of the month", lambda x: known(x["month"].gap), "number", 90,
            means="What the orders of that month alone miss at its end"),
        Col("closing", "Closing", lambda x: known(x["month"].closing), "number", 90,
            means="Opening, plus incoming, less demand"),
        UNIT,
        Col("category", "Category", lambda x: x["line"].category, width=160, sheet=26, hidden=True),
        Col("ends", "The month ends", _ends, width=140, sheet=20, hidden=True,
            means="Below zero, or only not so if a late delivery still comes"),
        Col("exceptions", "Exceptions", lambda x: exceptions(x["line"], False), width=120, sheet=26, hidden=True,
            means="Why these figures are not certain"),
    ),
    filters=(Filter("month", "Month", "All months"), Filter("ends", "The month ends", "However it ends"), BY_CATEGORY,
             *WHO_ASKS),
    groups=(Group("code", "By material"), Group("category", "By category", last(NO_CATEGORY))),
    grouped=False,
    notes=(
        ("Scope", "One row for each material, unit and month: raw materials and consumables of the open orders."),
        PLANT_WIDE,
        ("On hand, day of the files", "As in Odoo, with the held quantity in it. It stands in each row of a material "
         "and is one stock: never add it up over the months."),
        ("Opening", "The closing of the month before. The month of the files opens with the usable stock: on hand less "
         "the quality hold, and never below zero. A later first month opens with the balance before it."),
        ("Demand", "“Demand from before” is a part of it, in the month of the files alone: the open orders whose Start "
         "was before that month."),
        ("Incoming, late", "Deliveries whose day has passed. They count once, in the month of the files, and nobody "
         "knows the day. In a range that begins later they are in its first opening."),
        ("Gap of the month", "What the orders of that month alone miss at its end."),
        ("Closing", "Opening, plus both kinds of incoming, less demand. It is carried on, so it is never added up."),
        ("Exceptions", "Not certain: the deliveries and the stock report say different totals, or something about the "
         "material or a line that asks for it cannot be read."),
    ),
)  # fmt: skip
