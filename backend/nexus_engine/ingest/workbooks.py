"""Odoo workbook reading and validation (Data Center steps 2–4).

Roles are identified from headers, never file names. Continuation rows inherit
only the parent identity and header fields; component fields are never filled down.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, BinaryIO

from openpyxl import load_workbook

from ..model import Classification, ComponentLine, Order, ReceiptLine, SnapshotInput, StockRow

MO_HEADER = [
    "Reference", "Product Category", "Product", "Bill of Material", "Start", "End",
    "Lot/Serial Number", "Quantity To Produce", "Product Unit of Measure", "SO Line Serial No",
    "SO Line Serial No Manual", "Source", "State", "Quantity Produced",
]
MO_DETAIL = [
    "Components/BoM Line", "Components/BoM Line/Component", "Components/Product/Product Category",
    "Components/Product/Internal Reference", "Components/Product/Name", "Components/Real Quantity",
    "Components/Quantity To Consume", "Components/Quantity", "Components/UoM",
]
STOCK_COLUMNS = ["Product Category", "Internal Reference", "Name", "Quantity On Hand", "Unit of Measure", "Incoming"]
TRANSFER_HEADER = [
    "Reference", "Source Location", "Destination Location", "Source Document", "Scheduled Date",
    "Status", "Contact", "Contact/Country", "Contact/City",
]
TRANSFER_DETAIL = [
    "Operations/Product Category", "Operations/Product/Internal Reference", "Operations/Product/Name",
    "Operations/Product", "Operations/Quantity", "Operations/Unit of Measure",
]
CLASSIFICATION_COLUMNS = [
    "Odoo_Category", "Code", "Odoo_Desc.", "Main Product", "Porduct Type", "Product Category",
    "kVA", "SEC item", "Single/Dual", "kV",
]

ROLE_MO, ROLE_STOCK, ROLE_HOLD, ROLE_TRANSFER, ROLE_CLASSIFICATION = "mo", "stock", "hm01", "transfer", "classification"
ROLE_LABELS = {
    ROLE_MO: "Manufacturing Orders",
    ROLE_STOCK: "Inventory (On Hand)",
    ROLE_HOLD: "QC Hold (HM01)",
    ROLE_TRANSFER: "Incoming Transfers",
    ROLE_CLASSIFICATION: "Classification Reference",
}

MAX_FILE_BYTES = 32 * 1024 * 1024


@dataclass
class Issue:
    severity: str  # "critical" | "warning"
    role: str
    row: int | None
    column: str | None
    code: str
    message: str


@dataclass
class Sheet:
    name: str  # file name for display
    headers: list[str]
    rows: list[tuple[int, list[Any]]]  # (excel row number, values)
    sheet_title: str

    def col(self, header: str) -> int:
        return self.headers.index(header)


@dataclass
class ParsedWorkbook:
    filename: str
    role: str | None
    sheet: Sheet | None
    issues: list[Issue] = field(default_factory=list)


def _norm_header(v: Any) -> str:
    return re.sub(r"\s+", " ", str(v).replace("\xa0", " ")).strip() if v is not None else ""


def read_sheet(source: str | Path | BinaryIO, filename: str) -> Sheet:
    wb = load_workbook(source, read_only=True, data_only=False)
    try:
        ws = wb["Classification_Reference"] if "Classification_Reference" in wb.sheetnames else wb.worksheets[0]
        it = ws.iter_rows(values_only=True)
        headers = [_norm_header(h) for h in next(it, ())]
        while headers and headers[-1] == "":
            headers.pop()
        rows: list[tuple[int, list[Any]]] = []
        for i, values in enumerate(it, start=2):
            vals = list(values[: len(headers)]) + [None] * max(0, len(headers) - len(values))
            if all(v is None or (isinstance(v, str) and not v.strip()) for v in vals):
                continue
            rows.append((i, vals))
        return Sheet(filename, headers, rows, ws.title)
    finally:
        wb.close()


def detect_role(sheet: Sheet) -> str | None:
    h = set(sheet.headers)
    if set(MO_HEADER) | set(MO_DETAIL) <= h:
        return ROLE_MO
    if set(TRANSFER_HEADER) | set(TRANSFER_DETAIL) <= h:
        return ROLE_TRANSFER
    if {"Code", "SEC item", "Odoo_Category"} <= h:
        return ROLE_CLASSIFICATION
    if set(STOCK_COLUMNS) <= h:
        return ROLE_STOCK  # stock vs HM01 decided later by code subset
    return None


# ---------------------------------------------------------------- value parsing


class CellError(ValueError):
    pass


def text(v: Any) -> str | None:
    if v is None:
        return None
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    s = str(v).strip()
    return s or None


# Digits kept after the decimal point. Matches the database, so a recalculation from stored rows gives the same plan.
QUANTITY_PLACES = 10
_GROUPED = re.compile(r"[+-]?\d{1,3}(,\d{3})+(\.\d+)?")


def _trim(d: Decimal) -> Decimal:
    """Drops binary noise such as 0.30000000000000004, which would otherwise read as a shortage."""
    if not d.is_finite():
        raise CellError(f"not a number: {d}")
    if -int(d.as_tuple().exponent) <= QUANTITY_PLACES:
        return d
    fixed = f"{round(d, QUANTITY_PLACES):f}".rstrip("0").rstrip(".")
    return abs(Decimal(fixed)) if Decimal(fixed) == 0 else Decimal(fixed)


def decimal(v: Any) -> Decimal | None:
    if v is None or (isinstance(v, str) and not v.strip()):
        return None
    if isinstance(v, bool):
        raise CellError("not a number")
    if isinstance(v, int):
        return Decimal(v)
    if isinstance(v, float):
        return _trim(Decimal(repr(v)))
    s = str(v).strip()
    if "," in s:
        if not _GROUPED.fullmatch(s):  # "12,5" must not become 125
            raise CellError(f"unclear decimal or thousands separator: {v!r}")
        s = s.replace(",", "")
    try:
        return _trim(Decimal(s))
    except InvalidOperation as exc:
        raise CellError(f"not a number: {v!r}") from exc


# Text dates with slashes are day/month/year only. A month/day file is refused at its first day above 12
# instead of being read half one way and half the other.
_DATE_FORMATS = ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%d/%m/%Y %H:%M:%S", "%d/%m/%Y")


def day(v: Any) -> date | None:
    """Calendar date only; the time of day is ignored (C17)."""
    if v is None or (isinstance(v, str) and not v.strip()):
        return None
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    s = str(v).strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    raise CellError(f"invalid date: {v!r}")


def _is_formula(v: Any) -> bool:
    return isinstance(v, str) and v.startswith("=")


# ---------------------------------------------------------------- parsers


class _Collector:
    def __init__(self, role: str) -> None:
        self.role = role
        self.issues: list[Issue] = []

    def critical(self, row: int | None, column: str | None, code: str, msg: str) -> None:
        self.issues.append(Issue("critical", self.role, row, column, code, msg))

    def warning(self, row: int | None, column: str | None, code: str, msg: str) -> None:
        self.issues.append(Issue("warning", self.role, row, column, code, msg))


def _check_headers(sheet: Sheet, required: list[str], c: _Collector) -> bool:
    ok = True
    for h in required:
        n = sheet.headers.count(h)
        if n != 1:
            c.critical(1, h, "header", f"Required heading '{h}' found {n} times")
            ok = False
    return ok


def _get(sheet: Sheet, vals: list[Any], header: str) -> Any:
    return vals[sheet.col(header)]


def parse_mo(sheet: Sheet) -> tuple[list[Order], list[ComponentLine], list[Issue]]:
    c = _Collector(ROLE_MO)
    if not _check_headers(sheet, MO_HEADER + MO_DETAIL, c):
        return [], [], c.issues
    orders: list[Order] = []
    comps: list[ComponentLine] = []
    seen: set[str] = set()
    current: dict[str, Any] | None = None
    counts: dict[str, int] = {}
    mapped = MO_HEADER + MO_DETAIL
    for row, vals in sheet.rows:
        for h in mapped:
            if _is_formula(_get(sheet, vals, h)):
                c.critical(row, h, "formula", "Formula found in a mapped input")
        ref = text(_get(sheet, vals, "Reference"))
        if ref:
            if ref in seen:
                c.critical(row, "Reference", "duplicate_parent", f"Order {ref} appears twice")
            seen.add(ref)
            try:
                start = day(_get(sheet, vals, "Start"))
                end = day(_get(sheet, vals, "End"))
            except CellError as e:
                c.critical(row, "Start", "date", str(e))
                start = end = None
            if start is None:
                c.critical(row, "Start", "date", f"Order {ref} has no Start date")
            try:
                qtp = decimal(_get(sheet, vals, "Quantity To Produce"))
            except CellError as e:
                c.critical(row, "Quantity To Produce", "number", str(e))
                qtp = None
            product = text(_get(sheet, vals, "Product")) or ""
            m = re.match(r"^\s*\[([^\]]+)\]", product)
            current = dict(
                ref=ref,
                row=row,
                product=product,
                product_code=m.group(1) if m else None,
                product_category=text(_get(sheet, vals, "Product Category")) or "",
                start=start,
                end=end,
                state=text(_get(sheet, vals, "State")) or "",
                qty_to_produce=qtp,
                product_uom=text(_get(sheet, vals, "Product Unit of Measure")),
                so_line=text(_get(sheet, vals, "SO Line Serial No")),
                so_line_manual=text(_get(sheet, vals, "SO Line Serial No Manual")),
                source=text(_get(sheet, vals, "Source")),
                bom=text(_get(sheet, vals, "Bill of Material")),
                lot=text(_get(sheet, vals, "Lot/Serial Number")),
            )
            counts[ref] = 0
            orders.append(Order(**current))
        else:
            partial = [h for h in MO_HEADER if h != "Reference" and text(_get(sheet, vals, h))]
            if partial:
                c.critical(row, partial[0], "partial_header", "Continuation row carries header fields without a Reference")
        detail = {h: _get(sheet, vals, h) for h in MO_DETAIL}
        if all(text(v) is None for v in detail.values()):
            continue
        if current is None:
            c.critical(row, None, "orphan", "Component row before any order Reference")
            continue
        try:
            qty = decimal(detail["Components/Real Quantity"])
        except CellError as e:
            c.critical(row, "Components/Real Quantity", "number", str(e))
            continue
        code = text(detail["Components/Product/Internal Reference"])
        uom = text(detail["Components/UoM"])
        if qty is None:
            c.critical(row, "Components/Real Quantity", "number", "Missing component quantity")
        if uom is None:
            c.critical(row, "Components/UoM", "unit", "Missing component unit")
        if code is None:
            c.warning(row, "Components/Product/Internal Reference", "missing_code", "Component without Internal Reference (D54)")
        counts[current["ref"]] += 1
        comps.append(
            ComponentLine(
                id=f"mo:{row}",
                order_ref=current["ref"],
                row=row,
                category=text(detail["Components/Product/Product Category"]),
                code=code,
                name=text(detail["Components/Product/Name"]),
                uom=uom,
                qty=qty,
                bom_line=text(detail["Components/BoM Line"]),
                bom_component=text(detail["Components/BoM Line/Component"]),
            )
        )
    orders = [
        Order(**{**o.__dict__, "component_rows": counts.get(o.ref, 0)}) for o in orders
    ]
    return orders, comps, c.issues


def parse_stock(sheet: Sheet, role: str) -> tuple[list[StockRow], list[Issue]]:
    c = _Collector(role)
    if not _check_headers(sheet, STOCK_COLUMNS, c):
        return [], c.issues
    out: list[StockRow] = []
    keys: dict[tuple[str, str], int] = {}
    for row, vals in sheet.rows:
        for h in STOCK_COLUMNS:
            if _is_formula(_get(sheet, vals, h)):
                c.critical(row, h, "formula", "Formula found in a mapped input")
        code = text(_get(sheet, vals, "Internal Reference"))
        uom = text(_get(sheet, vals, "Unit of Measure"))
        try:
            on_hand = decimal(_get(sheet, vals, "Quantity On Hand"))
            incoming = decimal(_get(sheet, vals, "Incoming"))
        except CellError as e:
            c.critical(row, "Quantity On Hand", "number", str(e))
            continue
        if code is None:
            if role == ROLE_HOLD:
                c.critical(row, "Internal Reference", "missing_code", "QC hold row without Internal Reference")
            else:
                c.warning(row, "Internal Reference", "missing_code", "Inventory row without Internal Reference is ignored (C28)")
            continue
        if on_hand is None:
            c.critical(row, "Quantity On Hand", "number", "Missing On Hand quantity")
            continue
        if uom is None:
            c.critical(row, "Unit of Measure", "unit", "Missing unit")
            continue
        if role == ROLE_HOLD and on_hand < 0:
            c.critical(row, "Quantity On Hand", "negative_hold", "Negative QC hold quantity")
        if role == ROLE_STOCK and incoming is None:
            c.critical(row, "Incoming", "number", "Missing Incoming control value")
        if (code, uom) in keys:
            c.critical(row, "Internal Reference", "duplicate_key", f"{code} {uom} repeats row {keys[(code, uom)]}")
        keys[(code, uom)] = row
        out.append(StockRow(code, uom, text(_get(sheet, vals, "Name")), text(_get(sheet, vals, "Product Category")), on_hand, incoming, row))
    return out, c.issues


def parse_transfers(sheet: Sheet) -> tuple[list[ReceiptLine], list[Issue]]:
    c = _Collector(ROLE_TRANSFER)
    if not _check_headers(sheet, TRANSFER_HEADER + TRANSFER_DETAIL, c):
        return [], c.issues
    out: list[ReceiptLine] = []
    seen: set[str] = set()
    hdr: dict[str, Any] | None = None
    for row, vals in sheet.rows:
        for h in TRANSFER_HEADER + TRANSFER_DETAIL:
            if _is_formula(_get(sheet, vals, h)):
                c.critical(row, h, "formula", "Formula found in a mapped input")
        ref = text(_get(sheet, vals, "Reference"))
        if ref:
            if ref in seen:
                c.critical(row, "Reference", "duplicate_parent", f"Transfer {ref} appears twice")
            seen.add(ref)
            try:
                scheduled = day(_get(sheet, vals, "Scheduled Date"))
            except CellError as e:
                c.critical(row, "Scheduled Date", "date", str(e))
                scheduled = None
            hdr = dict(
                transfer_ref=ref,
                po=text(_get(sheet, vals, "Source Document")),
                scheduled=scheduled,
                status=text(_get(sheet, vals, "Status")),
                source_location=text(_get(sheet, vals, "Source Location")),
                dest_location=text(_get(sheet, vals, "Destination Location")),
                supplier=text(_get(sheet, vals, "Contact")),
                country=text(_get(sheet, vals, "Contact/Country")),
                city=text(_get(sheet, vals, "Contact/City")),
            )
            if not hdr["status"]:
                c.warning(row, "Status", "status", f"Transfer {ref} has no status")
        else:
            partial = [h for h in TRANSFER_HEADER if h != "Reference" and text(_get(sheet, vals, h))]
            if partial:
                c.critical(row, partial[0], "partial_header", "Continuation row carries header fields without a Reference")
        detail = {h: _get(sheet, vals, h) for h in TRANSFER_DETAIL}
        if all(text(v) is None for v in detail.values()):
            continue
        if hdr is None:
            c.critical(row, None, "orphan", "Operation row before any transfer Reference")
            continue
        try:
            qty = decimal(detail["Operations/Quantity"])
        except CellError as e:
            c.critical(row, "Operations/Quantity", "number", str(e))
            continue
        code = text(detail["Operations/Product/Internal Reference"])
        uom = text(detail["Operations/Unit of Measure"])
        if qty is None:
            c.critical(row, "Operations/Quantity", "number", "Missing operation quantity")
        elif qty < 0:
            c.critical(row, "Operations/Quantity", "number", "Negative operation quantity")
        if uom is None:
            c.critical(row, "Operations/Unit of Measure", "unit", "Missing operation unit")
        if code is None:
            c.warning(row, "Operations/Product/Internal Reference", "missing_code", "Operation without Internal Reference is excluded (C27)")
        out.append(
            ReceiptLine(
                id=f"tr:{row}",
                row=row,
                category=text(detail["Operations/Product Category"]),
                code=code,
                name=text(detail["Operations/Product/Name"]),
                uom=uom,
                qty=qty,
                **hdr,
            )
        )
    return out, c.issues


def parse_classification(sheet: Sheet) -> tuple[list[Classification], list[Issue]]:
    c = _Collector(ROLE_CLASSIFICATION)
    if not _check_headers(sheet, ["Odoo_Category", "Code", "SEC item"], c):
        return [], c.issues
    get = lambda vals, h: text(vals[sheet.col(h)]) if h in sheet.headers else None  # noqa: E731
    out: list[Classification] = []
    seen: dict[str, int] = {}
    for row, vals in sheet.rows:
        code = get(vals, "Code")
        if not code:
            continue
        if code in seen:
            c.warning(row, "Code", "duplicate_code", f"Code {code} repeats row {seen[code]}; first row kept")
            continue
        seen[code] = row
        out.append(
            Classification(
                code=code,
                odoo_category=get(vals, "Odoo_Category"),
                description=get(vals, "Odoo_Desc."),
                main_product=get(vals, "Main Product"),
                product_type=get(vals, "Porduct Type"),
                product_category=get(vals, "Product Category"),
                kva=get(vals, "kVA"),
                sec_item=get(vals, "SEC item"),
                single_dual=get(vals, "Single/Dual"),
                kv=get(vals, "kV"),
            )
        )
    return out, c.issues


# ---------------------------------------------------------------- batch


@dataclass
class BatchResult:
    snapshot: SnapshotInput | None
    roles: dict[str, str]  # role -> filename
    row_counts: dict[str, int]
    issues: list[Issue]

    @property
    def critical(self) -> list[Issue]:
        return [i for i in self.issues if i.severity == "critical"]

    @property
    def ok(self) -> bool:
        return self.snapshot is not None and not self.critical


def parse_batch(
    files: list[tuple[str, str | Path | BinaryIO]],
    snapshot_date: date,
    previous_classification: list[Classification] | None = None,
) -> BatchResult:
    """Validate a complete submission: four operational workbooks plus optional classification."""
    issues: list[Issue] = []
    sheets: list[tuple[str, Sheet, str]] = []
    for filename, src in files:
        try:
            sheet = read_sheet(src, filename)
        except Exception as exc:  # noqa: BLE001 - any unreadable workbook is a critical input error
            issues.append(Issue("critical", "unknown", None, None, "unreadable", f"{filename}: cannot be read ({exc})"))
            continue
        role = detect_role(sheet)
        if role is None:
            issues.append(Issue("critical", "unknown", 1, None, "unknown_role", f"{filename}: headers match no Odoo export"))
            continue
        sheets.append((filename, sheet, role))

    stock_like = [(f, s) for f, s, r in sheets if r == ROLE_STOCK]
    roles: dict[str, tuple[str, Sheet]] = {}
    for f, s, r in sheets:
        if r == ROLE_STOCK:
            continue
        if r in roles:
            issues.append(Issue("critical", r, None, None, "duplicate_role", f"Two files for {ROLE_LABELS[r]}: {roles[r][0]}, {f}"))
        roles[r] = (f, s)
    if len(stock_like) == 2:
        (fa, sa), (fb, sb) = stock_like
        codes = []
        for s in (sa, sb):
            i = s.col("Internal Reference")
            codes.append({text(v[i]) for _, v in s.rows if text(v[i])})
        if codes[0] < codes[1]:
            roles[ROLE_HOLD], roles[ROLE_STOCK] = (fa, sa), (fb, sb)
        elif codes[1] < codes[0]:
            roles[ROLE_HOLD], roles[ROLE_STOCK] = (fb, sb), (fa, sa)
        else:
            issues.append(Issue("critical", ROLE_STOCK, None, None, "ambiguous_stock", "Cannot tell inventory from QC hold: neither code list is a strict subset of the other"))
    elif len(stock_like) != 2:
        issues.append(Issue("critical", ROLE_STOCK, None, None, "stock_pair", f"Expected two inventory workbooks (On Hand and HM01), received {len(stock_like)}"))

    for r in (ROLE_MO, ROLE_STOCK, ROLE_HOLD, ROLE_TRANSFER):
        if r not in roles and not any(i.code in ("ambiguous_stock", "stock_pair") for i in issues if r in (ROLE_STOCK, ROLE_HOLD)):
            issues.append(Issue("critical", r, None, None, "missing_role", f"Missing workbook: {ROLE_LABELS[r]}"))
    if any(i.severity == "critical" for i in issues):
        return BatchResult(None, {r: f for r, (f, _) in roles.items()}, {}, issues)

    orders, comps, i1 = parse_mo(roles[ROLE_MO][1])
    stock, i2 = parse_stock(roles[ROLE_STOCK][1], ROLE_STOCK)
    holds, i3 = parse_stock(roles[ROLE_HOLD][1], ROLE_HOLD)
    receipts, i4 = parse_transfers(roles[ROLE_TRANSFER][1])
    issues += i1 + i2 + i3 + i4
    if ROLE_CLASSIFICATION in roles:
        classification, i5 = parse_classification(roles[ROLE_CLASSIFICATION][1])
        issues += i5
    else:
        classification = list(previous_classification or [])
        if not classification:
            issues.append(Issue("warning", ROLE_CLASSIFICATION, None, None, "no_classification", "No classification reference: SEC Items and product groups will be Unassigned"))

    stock_units: dict[str, set[str]] = {}
    for s in stock:
        stock_units.setdefault(s.code or "", set()).add(s.uom or "")
    for h in holds:
        units = stock_units.get(h.code or "")
        if units is None:
            issues.append(Issue("critical", ROLE_HOLD, h.row, "Internal Reference", "hold_not_in_stock", f"QC hold code {h.code} is not in the inventory file"))
        elif h.uom not in units:
            issues.append(Issue("critical", ROLE_HOLD, h.row, "Unit of Measure", "hold_unit", f"QC hold unit {h.uom} differs from inventory unit {', '.join(sorted(units))}"))

    counts = {
        ROLE_MO: len(roles[ROLE_MO][1].rows),
        ROLE_STOCK: len(roles[ROLE_STOCK][1].rows),
        ROLE_HOLD: len(roles[ROLE_HOLD][1].rows),
        ROLE_TRANSFER: len(roles[ROLE_TRANSFER][1].rows),
    }
    if ROLE_CLASSIFICATION in roles:
        counts[ROLE_CLASSIFICATION] = len(roles[ROLE_CLASSIFICATION][1].rows)
    snap = SnapshotInput(snapshot_date, orders, comps, stock, holds, receipts, classification)
    return BatchResult(snap, {r: f for r, (f, _) in roles.items()}, counts, issues)
