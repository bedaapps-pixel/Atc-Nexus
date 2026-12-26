"""Purchase review (T089): what nobody has ordered."""

from __future__ import annotations

from decimal import Decimal

from ..buying import Do
from ..excel import TWICE, known
from ..lists_excel import SOON, target_of
from .frame import (
    BY_CATEGORY,
    CATEGORY,
    CODE,
    NAME,
    NO_CATEGORY,
    PLANT_WIDE,
    UNIT,
    WHO_ASKS,
    Col,
    Group,
    Report,
    Row,
    Under,
    last,
    of,
)


def _taken_off(x: Row) -> Decimal | None:
    """As Procurement marks it: these orders would need so much more by the files (R046)."""
    return x["line"].off or None


BUY = Report(
    id="buy",
    name="Purchase review",
    one="One material in one unit that nobody has ordered enough of",
    page="Procurement, Purchase required",
    whom="Purchasing, to place the orders",
    noun=("material", "materials"),
    rows=lambda s: s.under(Do.PURCHASE),
    key=of("key"),
    opens="material",
    target=lambda x: f"{x['code']}|{x['uom']}",
    columns=(
        CODE,
        NAME,
        Col("qty", "Buy", of("qty"), "number", 104, means="What no stock and no open delivery covers",
            under=Under(TWICE, _taken_off, "It stands in an order and in a reservation, and somebody showed that it is "
                        "one need. It counts once, and is not to be bought twice.", "{} taken off")),
        UNIT,
        Col("target", "Arrive by", target_of, "date", 124, 18, "The last day that is in time for the first Start"),
        Col("first", "First start", of("first"), "date", 104, means="The first Start that is affected"),
        Col("orders", "Orders", of("orders"), "number", 84, means="The orders that miss it"),
        Col("held", "On quality hold", lambda x: known(x["line"].held), "number", 124,
            means="It never counts until it is released. Ask first"),
        CATEGORY,
        Col("supplier", "Supplier", of("supplier"), width=116, sheet=16),
    ),
    filters=(BY_CATEGORY, *WHO_ASKS),
    groups=(Group("category", "By category", last(NO_CATEGORY)),),
    notes=(
        ("Scope", "One row for each material and unit that has to be bought for the orders of the period."),
        PLANT_WIDE,
        ("Buy", "What no stock and no open delivery covers."),
        ("Arrive by", f"The last day that is in time for the first Start. Where it has passed: “{SOON}”."),
        ("On quality hold", "Stock on hold never counts as supply until it is released."),
        ("Supplier", "What is still to be ordered has none yet."),
        ("Orders", "One order can miss several materials, so they are never added."),
    ),
)  # fmt: skip
