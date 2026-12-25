"""Overdue incoming (T089): what a supplier has not brought."""

from __future__ import annotations

from dataclasses import replace

from ..buying import Do
from ..excel import UNCONFIRMED, UNKNOWN, known
from ..lists_excel import ORIGIN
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
    last,
    of,
)

LATE = Report(
    id="late",
    name="Overdue incoming",
    one="One delivery line whose day has passed",
    page="Procurement, Late delivery",
    whom="Purchasing, to ask for new dates",
    noun=("delivery line", "delivery lines"),
    rows=lambda s: s.under(Do.LATE),
    key=of("key"),
    opens="supplier",
    target=of("supplierKey"),
    columns=(
        Col("supplier", "Supplier", of("supplier"), width=160, sheet=30),
        Col("origin", "Local or import", lambda x: ORIGIN[x["origin"]], width=88, sheet=11),
        Col("country", "Country", lambda x: x["country"] or NO_COUNTRY, width=130, sheet=16, hidden=True),
        Col("po", "PO", lambda x: x["po"] or UNKNOWN, width=90, sheet=14),
        Col("transfer", "Transfer", lambda x: x["transfer"] or UNKNOWN, width=130, sheet=16),
        Col("row", "Row", of("row"), "number", 64, 9, "Its row in the file of the transfers"),
        CODE,
        NAME,
        Col("open", "Open", of("open"), "number", 84, means="The whole line of the delivery that has not arrived"),
        Col("qty", "Counted for orders", lambda x: known(x["qty"]), "number", 116,
            means="The part of it that the orders of these months count on"),
        UNIT,
        Col("due", "Was due", of("due"), "date", 104),
        Col("days", "Days late", of("days"), "number", 72, means="On the day of the files"),
        replace(CATEGORY, hidden=True),
    ),
    filters=(
        Filter("supplier", "Supplier", "All suppliers"),
        Filter("origin", "Local or import", "Local and import"),
        Filter("country", "Country", "All countries"),
        BY_CATEGORY,
        *WHO_ASKS,
    ),
    groups=(
        Group("supplier", "By supplier"),
        Group("origin", "By local or import", list(ORIGIN.values()).index),
        Group("category", "By category", last(NO_CATEGORY)),
    ),
    notes=(
        ("Scope", "Every delivery line whose day has passed, also one that no order asks for. Those of an excluded "
         "material are not here: nobody is asked about them."),
        PLANT_WIDE,
        ("Open", "The whole line of the delivery that has not arrived."),
        ("Counted for orders", "The part of it that the orders of the period count on. 0: no order needs it now."),
        ("Was due", f"{UNCONFIRMED}: nobody knows the new day."),
        ("Days late", "On the day of the files."),
    ),
)  # fmt: skip
