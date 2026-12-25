"""Monthly shortages (T110): the Excel file of Shortage Analysis, on the page too. Its columns are those of page 20 of
the specification, in their order, and follow the months; the actions and the first affected Start stand after them."""

from __future__ import annotations

from dataclasses import replace
from datetime import date

from engine.months import View

from ..excel import MONTH_NOTES, ON_A_DAY, TWICE, UNCONFIRMED, period_notes
from .frame import BY_CATEGORY, PLANT_WIDE, WHO_ASKS, Col, Group, Report, Source, of, pair_of

_FIXED = (
    Col("code", "Material Code", of("code"), width=124),
    Col("name", "Material Description", of("name"), width=200),
    Col("onHand", "On Hand", of("onHand"), "number", 80, means="As in Odoo, with the held quantity in it"),
    Col("held", "QC Hold Qty", of("held"), "number", 80, means="It never counts until it is released"),
    # The months stand here.
    Col("uom", "UoM", of("uom"), width=60),
    Col("category", "Category", of("category"), width=170),
    Col("carried", "Carried In", of("carried"), "number", 90, means="The balance of the month before the first one"),
    Col("opening", "Usable Opening", of("opening"), "number", 90, means="On hand less the quality hold"),
    Col("demand", "Demand of the Period", of("demand"), "number", 100),
    Col("incoming", "Incoming of the Period", of("incoming"), "number", 100),
    Col("shortage", "Shortage of the Period", of("shortage"), "number", 100,
        means="What the orders of each month miss at its end, added up over the months"),
    Col("closing", "Closing Balance", of("closing"), "number", 90, means="At the end of the last month"),
    Col("state", "State", of("state"), width=150),
    Col("shortFrom", "Short From", of("shortFrom"), "month", 90, means="The first month that ends below zero"),
    Col("orders", "Orders Affected", of("orders"), "number", 84),
    Col("first", "First Affected Start", of("first"), "date", 104),
    Col("older", "Overdue Demand", of("older"), "number", 100, means="The part of the first Demand from before it"),
    Col("purchase", "Purchase Required", of("purchase"), "number", 90, means="What no open delivery covers"),
    Col("expedite", "Expedite Delivery", of("expedite"), "number", 90,
        means="What comes on a known day, and after the Start of its order"),
    Col("late", "Late Delivery", of("late"), "number", 90, means="What the orders take from overdue deliveries"),
    Col("credit", UNCONFIRMED, of("credit"), "number", 170, means="It is in the balance, and nobody knows the day"),
    Col("oldest", "Oldest Was Due", of("oldest"), "date", 104),
    Col("days", "Days Overdue", of("days"), "number", 84),
    Col("hold", "QC Hold Review", of("hold"), "number", 90,
        means="What of the quality hold would cover the lowest balance"),
    Col("exceptions", "Exceptions", of("exceptions"), width=120),
    Col("off", TWICE, of("off"), "number", 100, means="By the files the orders would need so much more"),
)  # fmt: skip
_BY_ID = {c.id: c for c in _FIXED}
_OF_MONTH = {"d": "Demand", "i": "Incoming", "b": "Balance"}


def _columns(source: Source) -> tuple[Col, ...]:
    """Those of the file, in its order and with its words."""
    out = []
    for c in source.sheet[0]:
        if there := _BY_ID.get(c.id):
            out.append(replace(there, head=c.head, sheet=c.width))
            continue
        kind, i = c.id[0], int(c.id[1:])
        month = f"{source.firsts[i]:%b %Y}"
        head = c.head.removeprefix(month).strip() if kind in _OF_MONTH else ON_A_DAY
        out.append(Col(c.id, head, of(c.id), "number", 96, c.width, over=month, file=c.head))
    return tuple(out)


_SCOPE = (
    ("Scope", "Raw materials and consumables of the open orders that need something: they run short, wait for a "
     "delivery, or have to be checked. One that has enough stands in Material Explorer."),
    PLANT_WIDE,
)  # fmt: skip
_AFTER = (
    ("Shortage of the Period", "What the orders of each month miss at its end, added up over the months. Each need "
     "counts in its own month, so nothing is counted twice, as it would be if the balances were added."),
    ("Actions", "Each quantity is the one of Procurement. Of the quality hold it is what a release would cover: what "
     "is on hold is in no balance."),
)  # fmt: skip

SHORTAGES = Report(
    id="shortages",
    name="Monthly shortages",
    one="One material in one unit that needs something, its months side by side",
    page="Shortage Analysis",
    noun=("material", "materials"),
    rows=lambda s: s.sheet[1],
    key=of("n"),
    opens="material",
    target=pair_of,
    columns=tuple(c for c in _FIXED if c.id not in ("carried", "older", "off")),
    by_month=_columns,
    filters=(BY_CATEGORY, *WHO_ASKS),
    groups=(Group("category", "By category", str.casefold), Group("state", "By state")),
    grouped=False,
    notes=(*_SCOPE, *MONTH_NOTES, *_AFTER),
    later=(*_SCOPE, *period_notes(View(date.min), True), *_AFTER),
)
