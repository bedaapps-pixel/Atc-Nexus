"""Procurement meeting and Expedite delivery, with the two ready-made views of the first (T113): QC hold impact and
Verify supply. Their rows are the actions of Procurement."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import replace
from decimal import Decimal
from typing import Any

from engine.advice import freed, release

from ..buying import Do, quantity
from ..excel import UNCONFIRMED, UNKNOWN, known
from ..lists_excel import ACTIONS, COME, NO_SUPPLIER, ORIGIN, SOON, UNTIL, hidden, target_of
from ..store import number
from .frame import (
    BY_CATEGORY,
    CATEGORY,
    CODE,
    NAME,
    NO_CATEGORY,
    NO_COUNTRY,
    PLANT_WIDE,
    UNIT,
    WHO_ASKS,
    Col,
    Filter,
    Group,
    Report,
    Row,
    Source,
    Under,
    last,
    of,
    pair_of,
)

LINES_MOST = 200  # of one material in one cell: Excel takes some 30,000 letters there and drops a longer text


def _of_delivery(name: str, none: Any = UNKNOWN) -> Any:
    """What only a delivery has. One that does not say it: not known."""
    return lambda x: (x[name] or none) if x["row"] else None


def _origin(x: Row) -> str:
    """Of what nobody has ordered, and of a material, there is no supplier to be local or not."""
    return ORIGIN[x["origin"]] if x["row"] else NO_SUPPLIER


ACTION_TURN = list(ACTIONS.values())
FIRST = Col("first", "Needed by", lambda x: UNKNOWN if hidden(x) else x["first"], "date", 98,
            means="The first Start that is affected")  # fmt: skip
ORDERS = Col("orders", "Orders", lambda x: known(x["orders"]), "number", 64, means="The orders this is for")
TARGET = Col("target", "Target day", target_of, "date", 106, 18,
             "The last scheduled day that is in time for that Start",
             under=Under("Days Earlier", lambda x: None if x["passed"] else x["daysEarlier"],
                         "From the target day to the scheduled one.", "days earlier: {}"))  # fmt: skip
SUPPLIER = Col("supplier", "Supplier", lambda x: x["supplier"] or NO_SUPPLIER, width=126, sheet=30)
ORIGIN_IS = Col("origin", "Local or import", _origin, width=76, sheet=13)
COUNTRY = Col("country", "Country", _of_delivery("country", NO_COUNTRY), width=130, sheet=16, hidden=True)
PO = Col("po", "PO", _of_delivery("po"), width=84, sheet=14)
TRANSFER = Col("transfer", "Transfer", _of_delivery("transfer"), width=130, sheet=16, hidden=True)
ROW = Col("row", "Row", of("row"), "number", 64, 9, "Its row in the file of the transfers", hidden=True)
OPEN = Col("open", "Open", of("open"), "number", 76, means="The whole line of the delivery that has not arrived")
USABLE = Col("usable", "Usable from", lambda x: UNKNOWN if x["action"] == Do.LATE else x["usable"], "date", 98,
             means="The day the goods can be used")  # fmt: skip

BY_SUPPLIER = Filter("supplier", "Supplier", "All suppliers")
BY_ORIGIN = Filter("origin", "Local or import", "Local and import")
BY_COUNTRY = Filter("country", "Country", "All countries")
GROUP_SUPPLIER = Group("supplier", "By supplier")
GROUP_ORIGIN = Group("origin", "By local or import", [*ORIGIN.values(), NO_SUPPLIER].index)
GROUP_CATEGORY = Group("category", "By category", last(NO_CATEGORY))

TARGET_NOTE = ("Target day", "The last scheduled day that is in time for the Start in “Needed by”. One that has passed "
               f"is not named: “{SOON}”. Where the delivery's own day has come since the files: “{COME}”.")  # fmt: skip
ON_HOLD = ("Quality hold", "Stock on hold is counted nowhere as supply until it is released.")

MEETING = Report(
    id="meeting",
    name="Procurement meeting",
    one="One action on one delivery line, or on one material in one unit",
    page="Procurement",
    whom="Planning and purchasing, together",
    noun=("action", "actions"),
    rows=lambda s: s.actions,
    key=of("key"),
    opens="action",
    target=pair_of,
    columns=(
        CODE,
        replace(NAME, width=122),
        Col("action", "Action", lambda x: ACTIONS[x["action"]], width=112, sheet=20),
        SUPPLIER,
        ORIGIN_IS,
        COUNTRY,
        PO,
        TRANSFER,
        ROW,
        OPEN,
        Col("qty", "Action quantity", lambda x: UNKNOWN if hidden(x) else x["qty"], "number", 84,
            means="The part that the action is about"),
        UNIT,
        FIRST,
        Col("due", "Scheduled", of("due"), "date", 100,
            under=Under("Days Late", of("days"), "On the day of the files.", "days late: {}")),
        USABLE,
        TARGET,
        ORDERS,
        replace(CATEGORY, hidden=True),
    ),
    filters=(Filter("action", "Action", "All actions"), BY_SUPPLIER, BY_ORIGIN, BY_COUNTRY, BY_CATEGORY, *WHO_ASKS),
    groups=(GROUP_SUPPLIER, Group("action", "By action", ACTION_TURN.index), Group("code", "By material"),
            GROUP_ORIGIN, GROUP_CATEGORY),
    notes=(
        ("Scope", "One row is one action on one line of a delivery, or on one material. A material can stand under "
         "several actions."),
        PLANT_WIDE,
        ("Open", "The whole line of the delivery that has not arrived."),
        ("Action quantity", "The part of it that the orders of the period need; what no stock and no open delivery "
         "covers; or what of the quality hold would cover the deficit. 0: no order of the period needs it now."),
        ("Needed by", "The first Start that is affected."),
        TARGET_NOTE,
        ("Late delivery", f"{UNCONFIRMED}. Ask for the new day also when no order needs it."),
        ON_HOLD,
        ("Verify Supply", f"The deliveries and the stock report say different totals. {UNTIL}."),
        ("Orders", "One order can stand in several rows, so they are never added."),
    ),
)  # fmt: skip

EXPEDITE = Report(
    id="expedite",
    name="Expedite delivery",
    one="One dated delivery line that comes too late for an order",
    page="Procurement, Expedite delivery",
    whom="Purchasing, to ask for an earlier day",
    noun=("delivery line", "delivery lines"),
    rows=lambda s: s.under(Do.EXPEDITE),
    key=of("key"),
    opens="supplier",
    target=of("supplierKey"),
    columns=(
        SUPPLIER,
        ORIGIN_IS,
        COUNTRY,
        PO,
        replace(TRANSFER, width=110, hidden=False),
        ROW,
        CODE,
        replace(NAME, width=118),
        OPEN,
        Col("qty", "To bring forward", lambda x: known(x["qty"]), "number", 90,
            means="The part of it that comes after the Start of its order"),
        UNIT,
        FIRST,
        Col("due", "Scheduled", of("due"), "date", 100),
        USABLE,
        TARGET,
        ORDERS,
        replace(CATEGORY, hidden=True),
    ),
    filters=(BY_SUPPLIER, BY_ORIGIN, BY_COUNTRY, BY_CATEGORY, *WHO_ASKS),
    groups=(GROUP_SUPPLIER, GROUP_ORIGIN, GROUP_CATEGORY),
    notes=(
        ("Scope", "Every delivery line with a day to come that can be used only after the Start of an order. One whose "
         "day has passed is in Overdue incoming."),
        PLANT_WIDE,
        ("Open", "The whole line of the delivery that has not arrived."),
        ("To bring forward", "The part of it that comes after the Start of its order. The rest may come as planned."),
        ("Usable from", "The day after the scheduled one; from the 25th on, the first day of the next month."),
        TARGET_NOTE,
        ("Orders", "One order can wait for several lines, so they are never added."),
    ),
)  # fmt: skip


# ------------------------------------------------------------------ the two ready-made views


def _holds(source: Source) -> list[dict[str, Any]]:
    """What Procurement says of the month end that runs lowest; or the same of the one that somebody chose (R052)."""
    rows = source.under(Do.HOLD)
    if source.end is None:
        return rows
    i, out = source.firsts.index(source.end), []
    for x in rows:
        line = x["line"]
        short, relief, rest = release(line.advice.months[i].closing, freed(line.on_hand, line.opening))
        then = {"month": source.end, "short": number(short), "rest": number(rest)}
        out.append(x | {"qty": relief, "hold": x["hold"] | then})
    return out


def _within(part: str, name: str) -> Any:
    return lambda x: known(x[part][name])


def _less_than_held(x: Row) -> float | None:
    adds, held = x["hold"]["adds"], x["hold"]["held"]
    return adds if adds < held else None


HOLD = Report(
    id="hold",
    of="meeting",
    name="QC hold impact",
    one="One material in one unit with stock on quality hold, while orders wait for it",
    page="Procurement, QC hold review",
    whom="Quality, to decide which release helps first",
    noun=("material", "materials"),
    rows=_holds,
    key=of("key"),
    opens="action",
    target=pair_of,
    ends=True,
    columns=(
        CODE,
        NAME,
        Col("held", "On quality hold", _within("hold", "held"), "number", 116,
            means="It is counted nowhere as supply until it is released",
            under=Under("A Release Would Add", _less_than_held,
                        "Less than is on hold: there is not so much on hand.", "adds {}")),
        Col("month", "Month end", lambda x: x["hold"]["month"], "month", 100,
            means="The one that was chosen, or the one that runs lowest. Empty: none is below zero"),
        Col("short", "Short then", _within("hold", "short"), "number", 116,
            means="The balance below zero at that month end"),
        Col("qty", "A release covers", of("qty"), "number", 124, means="The smaller of the two"),
        Col("rest", "Stays short", _within("hold", "rest"), "number", 116,
            means="Short then, less what a release covers"),
        UNIT,
        Col("first", "First start", of("first"), "date", 104, means="The first Start that is affected"),
        Col("orders", "Orders", of("orders"), "number", 84,
            means="Those of the period that miss it, wait for a late delivery of it or get it too late"),
        replace(CATEGORY, hidden=True),
    ),
    filters=(BY_CATEGORY, *WHO_ASKS),
    groups=(GROUP_CATEGORY,),
    grouped=False,
    notes=(
        ("Scope", "Every material with stock on quality hold that orders of the period miss, get too late, or wait for "
         "from a late delivery."),
        PLANT_WIDE,
        ON_HOLD,
        ("Short then", "What the balance is below zero at the end of that month. 0: a release is worth a look all the "
         "same, since an order waits."),
        ("A release covers", "The smaller of what a release would add and what is short then. It is a view: no figure "
         "of any page counts it."),
        ("Orders", "One order can miss several materials, so they are never added."),
    ),
)  # fmt: skip


def _lines(x: Row) -> str:
    """The delivery lines that the total is made of."""
    all_ = x["check"]["receipts"]
    said = [_line(r) for r in all_[:LINES_MOST]]
    if len(all_) > LINES_MOST:
        said.append(f"and {len(all_) - LINES_MOST} more")
    return "; ".join(said) or "No open delivery"


def _line(r: Mapping[str, Any]) -> str:
    day = r["due"]
    named = ", ".join(filter(None, (r["po"], r["transfer"], f"row {r['row']}")))
    return f"{named}: {quantity(Decimal(str(r['open'])))}, {day.day} {day:%b %Y}"


VERIFY = Report(
    id="verify",
    of="meeting",
    name="Verify supply",
    one="One material in one unit whose deliveries and stock report say different totals",
    page="Procurement, Verify Supply",
    whom="Whoever finds out which of two totals is right",
    noun=("material", "materials"),
    rows=lambda s: s.under(Do.VERIFY),
    key=of("key"),
    opens="action",
    target=pair_of,
    columns=(
        CODE,
        NAME,
        Col("report", "The stock report says", _within("check", "stockReport"), "number", 116,
            means="Incoming in the stock file. It is compared and never added"),
        Col("deliveries", "The deliveries say", _within("check", "deliveries"), "number", 116,
            means="The open lines of the transfers, added up. Every page counts with these"),
        Col("difference", "Difference", _within("check", "difference"), "number", 100,
            means="The deliveries less the stock report"),
        UNIT,
        Col("first", "First start", of("first"), "date", 104, means="The first Start that is affected"),
        Col("orders", "Orders", of("orders"), "number", 72, means="The orders that hang on it"),
        Col("lines", "Delivery lines", _lines, width=320, sheet=80,
            means="What the total of the deliveries is made of: PO, transfer, row, quantity and scheduled day"),
        replace(CATEGORY, hidden=True),
    ),
    filters=(BY_CATEGORY, *WHO_ASKS),
    groups=(GROUP_CATEGORY,),
    grouped=False,
    notes=(
        ("Scope", "Every material whose two totals differ while an order of the period hangs on it."),
        ("Advice", f"{UNTIL}. No report says either of these materials before."),
        ("The two totals", "They are the same goods, said by two files. Every page counts with the deliveries, and "
         "never with both."),
        ("Difference", "The deliveries less the stock report. Below zero: the stock report knows of more."),
        ("Delivery lines", "PO, transfer, row in the file of the transfers, open quantity and scheduled day of each."),
        ("Orders", "One order can hang on several materials, so they are never added."),
    ),
)  # fmt: skip
