"""Synthetic Odoo exports for the Annex D end-to-end fixture (artificial names only)."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

from openpyxl import Workbook

from nexus_engine.ingest.workbooks import MO_DETAIL, MO_HEADER, TRANSFER_DETAIL, TRANSFER_HEADER

MO_COLUMNS = MO_HEADER[:13] + MO_DETAIL[:4] + ["Components/Product/Name", "Quantity Produced"] + MO_DETAIL[5:]
STOCK_HEADERS = [
    "Product Category", "Internal Reference", "Name", "Quantity On Hand", "Unit of Measure",
    "Forecasted Quantity", "Incoming", "Outgoing", "Free To Use Quantity", "Cost", "Sales\xa0Price",
]


def _save(path: Path, headers: list[str], rows: list[dict], title: str = "Sheet1") -> Path:
    wb = Workbook()
    ws = wb.active
    ws.title = title
    ws.append(headers)
    for r in rows:
        ws.append([r.get(h) for h in headers])
    wb.save(path)
    return path


def write_annex_d(folder: Path, *, include_hold: bool = True, formula: bool = False,
                  include_classification: bool = True, variant: int = 0, d54: bool | None = None,
                  overlap: bool = False) -> list[Path]:
    """Annex D workbooks. `variant` changes an unrelated stock quantity (a distinct but valid batch).
    `d54` adds a second material line to P/MO/00002: True with a blank code (D54), False with code RM-02.
    `overlap` adds a PCON and an MO for one sale line that share RM-03; the PCON also waits for RM-04."""
    folder.mkdir(parents=True, exist_ok=True)
    mo_rows = []
    for ref, start, so, qty in [("P/PCON/00001", datetime(2026, 12, 3, 9, 30), "S-A", 8), ("P/MO/00002", datetime(2026, 12, 5, 14, 0), "S-B", 7)]:
        mo_rows.append(
            {
                "Reference": ref, "Product Category": "Finished Good / TX", "Product": "[FG-X] Test assembly",
                "Start": start, "Quantity To Produce": 1, "Product Unit of Measure": "PC", "SO Line Serial No": so,
                "State": "Confirmed", "Components/Product/Product Category": "Raw Material / Wire",
                "Components/Product/Internal Reference": "RM-01", "Components/Product/Name": "Test wire",
                "Components/Real Quantity": "=8" if formula and qty == 8 else qty, "Components/UoM": "KG",
            }
        )
    if d54 is not None:
        mo_rows.append({"Components/Product/Product Category": "Raw Material / Wire",
                        "Components/Product/Internal Reference": None if d54 else "RM-02",
                        "Components/Product/Name": "Other wire", "Components/Real Quantity": 3, "Components/UoM": "KG"})
    if overlap:
        for ref, start, lines in [("P/PCON/00003", datetime(2026, 12, 8), [("RM-03", 6), ("RM-04", 1)]),
                                  ("P/MO/00004", datetime(2026, 12, 10), [("RM-03", 4)])]:
            for i, (code, qty) in enumerate(lines):
                order = {} if i else {"Reference": ref, "Product Category": "Finished Good / TX",
                                      "Product": "[FG-Y] Shared assembly", "Start": start, "Quantity To Produce": 1,
                                      "Product Unit of Measure": "PC", "SO Line Serial No": "S-C", "State": "Confirmed"}
                mo_rows.append({**order, "Components/Product/Product Category": "Raw Material / Wire",
                                "Components/Product/Internal Reference": code, "Components/Product/Name": f"Wire {code}",
                                "Components/Real Quantity": qty, "Components/UoM": "KG"})
    files = [_save(folder / "orders.xlsx", MO_COLUMNS, mo_rows)]
    stock = [
        {"Product Category": "Raw Material / Wire", "Internal Reference": "RM-01", "Name": "Test wire", "Quantity On Hand": 12, "Unit of Measure": "KG", "Incoming": 6, "Free To Use Quantity": 999},
        {"Product Category": "Raw Material / Wire", "Internal Reference": "RM-02", "Name": "Other wire", "Quantity On Hand": variant, "Unit of Measure": "KG", "Incoming": 0},
    ]
    if overlap:
        stock += [{"Product Category": "Raw Material / Wire", "Internal Reference": code, "Name": f"Wire {code}",
                   "Quantity On Hand": qty, "Unit of Measure": "KG", "Incoming": 0} for code, qty in (("RM-03", 6), ("RM-04", 0))]
    files.append(_save(folder / "zz_inventory.xlsx", STOCK_HEADERS, stock))
    if include_hold:
        files.append(_save(folder / "aa_hold.xlsx", STOCK_HEADERS, [{**stock[0], "Quantity On Hand": 2, "Incoming": 0}]))
    transfers = [
        {"Reference": "TEST/IN/01", "Source Location": "Partner Locations/Vendors", "Destination Location": "RM01/Input", "Source Document": "PO-01",
         "Scheduled Date": datetime(2026, 12, 6, 3, 0), "Status": "Ready", "Contact": "Test Vendor", "Contact/Country": "Saudi Arabia",
         "Operations/Product Category": "Raw Material / Wire", "Operations/Product/Internal Reference": "RM-01", "Operations/Product/Name": "Test wire",
         "Operations/Product": "[RM-01] Test wire", "Operations/Quantity": 4, "Operations/Unit of Measure": "KG"},
        {"Operations/Product Category": "Raw Material / Wire", "Operations/Product/Internal Reference": "RM-01", "Operations/Product/Name": "Test wire",
         "Operations/Product": "[RM-01] Test wire", "Operations/Quantity": 2, "Operations/Unit of Measure": "KG"},
    ]
    files.append(_save(folder / "transfers.xlsx", TRANSFER_HEADER + TRANSFER_DETAIL, transfers))
    if not include_classification:
        return files
    ref_headers = ["Odoo_Category", "Code", "Odoo_Desc.", "Main Product", "Porduct Type", "Product Category", "kVA", "SEC item", "Single/Dual", "kV"]
    files.append(_save(folder / "classification.xlsx", ref_headers, [{"Odoo_Category": "Finished Good", "Code": "FG-X", "Main Product": "TX", "SEC item": "TEST-01"}], "Classification_Reference"))
    return files
