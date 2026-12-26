"""Small made-up plans for the tests. No name or figure here is the company's."""

from __future__ import annotations

import io
from datetime import date, datetime
from decimal import Decimal
from itertools import count

import xlsxwriter

from engine import workbooks as wb
from engine.allocate import plan
from engine.model import Component, Inputs, Order, Receipt, Reference, Stock

WIRE = "Raw Material / Wire"
CUTOFF = date(2026, 12, 1)
_row = count(2)


def day(n, month=12, year=2026):
    return date(year, month, n)


def d(v) -> Decimal | None:
    return None if v is None else Decimal(str(v))


def line(qty, code="RM-01", uom="KG", category=WIRE, row=None, bom=None) -> Component:
    return Component(row or next(_row), code, f"Name of {code}", category, uom, d(qty), code if bom is None else bom)


def order(
    ref,
    start,
    *lines,
    state="Confirmed",
    category="Finished Good / TX",
    product="[FG-X] Test assembly",
    so="S-1",
    source="",
) -> Order:
    lines = [line(x) if isinstance(x, (int, float, str)) else x for x in lines]
    return Order(next(_row), ref, category, product, start, state, d(1), "PC", so, source, lines)


def stock(on_hand, held=0, incoming=None, code="RM-01", uom="KG") -> Stock:
    return Stock(next(_row), code, f"Name of {code}", WIRE, uom, d(on_hand), d(incoming), d(held))


def receipt(
    qty,
    scheduled,
    code="RM-01",
    uom="KG",
    status="Ready",
    source="Partner Locations/Vendors",
    to="RM01/Input",
    ref="IN/1",
) -> Receipt:
    return Receipt(
        next(_row),
        ref,
        source,
        to,
        "PO-01",
        scheduled,
        status,
        "Test Vendor",
        "Saudi Arabia",
        WIRE,
        code,
        f"Name of {code}",
        d(qty),
        uom,
    )


def run(orders, stocks, receipts=(), cutoff=CUTOFF, references=()):
    """The plan. A stock line without an Incoming figure gets the one that agrees with its receipts."""
    p = plan(Inputs(cutoff, list(orders), list(stocks), list(receipts), list(references)))
    return p


def pool(p, code="RM-01", uom="KG"):
    return p.pools[code, uom]


def need(p, ref, code="RM-01"):
    return next(n for x in p.pools.values() for n in x.needs if n.order.ref == ref and n.component.code == code)


def result(p, ref):
    return next(r for r in p.orders if r.order.ref == ref)


# ---------------------------------------------------------------- workbooks

ORDER_COLUMNS = [
    "Reference", "Product Category", "Product", "Bill of Material", "Start", "End", "Lot/Serial Number",
    "Quantity To Produce", "Product Unit of Measure", "SO Line Serial No", "SO Line Serial No Manual", "Source", "State",
    "Components/BoM Line", "Components/BoM Line/Component", "Components/Product/Product Category",
    "Components/Product/Internal Reference", "Components/Product/Name", "Quantity Produced", "Components/Real Quantity",
    "Components/Quantity To Consume", "Components/Quantity", "Components/UoM",
]  # fmt: skip
STOCK_COLUMNS = [
    "Product Category", "Internal Reference", "Name", "Quantity On Hand", "Unit of Measure", "Forecasted Quantity",
    "Incoming", "Outgoing", "Free To Use Quantity", "Cost", "Sales\xa0Price",
]  # fmt: skip
RECEIPT_COLUMNS = [
    "Reference", "Source Location", "Destination Location", "Source Document", "Scheduled Date", "Status", "Contact",
    "Contact/Country", "Contact/City", "Operations/Product Category", "Operations/Product/Internal Reference",
    "Operations/Product/Name", "Operations/Product", "Operations/Quantity", "Operations/Unit of Measure",
]  # fmt: skip
REFERENCE_COLUMNS = [
    "Odoo_Category", "Code", "Odoo_Desc.", "Main Product", "Porduct Type", "Product Category", "kVA", "SEC item",
    "Single/Dual", "kV",
]  # fmt: skip


def book(columns, rows, name="Sheet1", formula=None) -> bytes:
    """An .xlsx from dictionaries by column. `formula` puts one in the given cell."""
    out = io.BytesIO()
    w = xlsxwriter.Workbook(out, {"in_memory": True})
    w.set_properties({"created": datetime(2026, 1, 1)})  # or the same rows a second later are another file
    s = w.add_worksheet(name)
    day = w.add_format({"num_format": "yyyy-mm-dd hh:mm:ss"})
    s.write_row(0, 0, columns)
    for i, row in enumerate(rows, start=1):
        for j, head in enumerate(columns):
            v = row.get(head)
            if v is None:
                continue
            if isinstance(v, (date, datetime)):
                s.write_datetime(i, j, v if isinstance(v, datetime) else datetime(v.year, v.month, v.day, 9, 30), day)
            elif isinstance(v, str):
                s.write_string(i, j, v)
            else:
                s.write_number(i, j, v)
    if formula:
        s.write_formula(formula, "=1+1", None, 2)
    w.close()
    return out.getvalue()


def order_row(
    ref=None,
    start=None,
    qty=None,
    code="RM-01",
    uom="KG",
    category=WIRE,
    state="Confirmed",
    so="S-A",
    product="[FG-X] Test assembly",
    kind="Finished Good / TX",
    source=None,
):
    r = {}
    if ref:
        r |= {
            "Reference": ref,
            "Product Category": kind,
            "Product": product,
            "Start": start,
            "State": state,
            "SO Line Serial No": so,
            "Quantity To Produce": 1,
            "Product Unit of Measure": "PC",
            "Source": source,
        }
    if code is not None or qty is not None:
        r |= {
            "Components/Product/Product Category": category,
            "Components/Product/Internal Reference": code,
            "Components/Product/Name": "Test wire",
            "Components/Real Quantity": qty,
            "Components/UoM": uom,
        }
    return r


def stock_row(code, qty, incoming=0, uom="KG", free=0):
    return {
        "Product Category": WIRE,
        "Internal Reference": code,
        "Name": "Test wire",
        "Quantity On Hand": qty,
        "Unit of Measure": uom,
        "Incoming": incoming,
        "Free To Use Quantity": free,
    }


def receipt_row(ref=None, scheduled=None, qty=0, code="RM-01", uom="KG", status="Ready"):
    r = {
        "Operations/Product Category": WIRE,
        "Operations/Product/Internal Reference": code,
        "Operations/Product/Name": "Test wire",
        "Operations/Quantity": qty,
        "Operations/Unit of Measure": uom,
    }
    if ref:
        r |= {
            "Reference": ref,
            "Source Location": "Partner Locations/Vendors",
            "Destination Location": "RM01/Input",
            "Source Document": "PO-01",
            "Scheduled Date": scheduled,
            "Status": status,
            "Contact": "Test Vendor",
            "Contact/Country": "Saudi Arabia",
        }
    return r


def fixture(**change) -> dict[str, bytes]:
    """The example of page 41, as files. A key replaces the rows of one file."""
    rows = {
        "orders": [
            order_row("P/PCON/00001", date(2026, 12, 3), 8, so="S-A"),
            order_row("P/MO/00002", date(2026, 12, 5), 7, so="S-B"),
        ],
        "stock": [stock_row("RM-01", 12, 6), stock_row("RM-02", 0, 0)],
        "hold": [stock_row("RM-01", 2)],
        "receipts": [receipt_row("TEST/IN/01", date(2026, 12, 6), 4), receipt_row(None, None, 2)],
        "reference": [{"Odoo_Category": "Finished Good", "Code": "FG-X", "SEC item": "TEST-01", "Main Product": "TX"}],
    } | change
    return {
        "orders": book(ORDER_COLUMNS, rows["orders"]),
        "stock": book(STOCK_COLUMNS, rows["stock"]),
        "hold": book(STOCK_COLUMNS, rows["hold"]),
        "receipts": book(RECEIPT_COLUMNS, rows["receipts"]),
        "reference": book(REFERENCE_COLUMNS, rows["reference"], "Classification_Reference"),
    }


def uploads(files: dict[str, bytes]) -> list[wb.Upload]:
    return [wb.Upload(f"{k}.xlsx", v) for k, v in files.items()]


def ref(code="FG-X", sec="TEST-01", group="TX") -> Reference:
    return Reference(code, sec, group)
