"""Reads the Odoo exports (pages 5 to 8). It says everything that is wrong at once, and never repairs a value."""

from __future__ import annotations

import hashlib
import io
import re
import zipfile
import zlib
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

from python_calamine import CalamineError, CalamineWorkbook

from .model import Component, Finding, Inputs, Order, Receipt, Reference, Stock
from .rules import OPEN_STATES, is_material, product_code

MAX_FILE = 32 * 1024 * 1024
MAX_OPENED = 300 * 1024 * 1024
MOST_PROBLEMS = 40
MOST = Decimal(10) ** 12  # no factory orders more of anything: it is a slip or a damaged cell
YEARS = range(2000, 2100)

ORDERS, STOCK, HOLD, RECEIPTS, REFERENCE = "orders", "stock", "hold", "receipts", "reference"
ROLES = (ORDERS, STOCK, HOLD, RECEIPTS, REFERENCE)
NAMES = {
    ORDERS: "Manufacturing orders",
    STOCK: "Stock on hand",
    HOLD: "Quality hold (HM01)",
    RECEIPTS: "Incoming transfers",
    REFERENCE: "Classification",
}

ORDER_HEAD = {
    "ref": "Reference",
    "category": "Product Category",
    "product": "Product",
    "start": "Start",
    "qty": "Quantity To Produce",
    "uom": "Product Unit of Measure",
    "so_line": "SO Line Serial No",
    "source": "Source",
    "state": "State",
}
# Read only to see that a continuation row does not carry a header of its own.
ORDER_EXTRA = ("Bill of Material", "End", "Lot/Serial Number", "SO Line Serial No Manual")
COMPONENT = {
    "bom": "Components/BoM Line/Component",
    "c_category": "Components/Product/Product Category",
    "c_code": "Components/Product/Internal Reference",
    "c_name": "Components/Product/Name",
    "c_qty": "Components/Real Quantity",
    "c_uom": "Components/UoM",
}
STOCK_HEAD = {
    "category": "Product Category",
    "code": "Internal Reference",
    "name": "Name",
    "on_hand": "Quantity On Hand",
    "uom": "Unit of Measure",
}
STOCK_INCOMING = {"incoming": "Incoming"}
RECEIPT_HEAD = {
    "ref": "Reference",
    "source": "Source Location",
    "destination": "Destination Location",
    "po": "Source Document",
    "scheduled": "Scheduled Date",
    "status": "Status",
    "supplier": "Contact",
    "country": "Contact/Country",
}
OPERATION = {
    "category": "Operations/Product Category",
    "code": "Operations/Product/Internal Reference",
    "name": "Operations/Product/Name",
    "qty": "Operations/Quantity",
    "uom": "Operations/Unit of Measure",
}
REFERENCE_HEAD = {"odoo": "Odoo_Category", "code": "Code", "group": "Main Product", "sec": "SEC item"}


class Refused(Exception):
    """The files cannot be taken. Every problem that was found, in the words the person reads."""

    def __init__(self, problems: list[str]):
        super().__init__(problems[0] if problems else "The files cannot be read.")
        self.problems = problems


@dataclass(slots=True)
class Upload:
    name: str
    data: bytes


@dataclass(slots=True)
class Source:
    role: str
    name: str
    data: bytes
    digest: str
    rows: int


@dataclass(slots=True)
class Batch:
    inputs: Inputs
    sources: list[Source]


class Problems(list[str]):
    def say(self, text: str) -> None:
        if len(self) < MOST_PROBLEMS:
            self.append(text)
        elif len(self) == MOST_PROBLEMS:
            self.append("There are more problems of this kind. Put these right first.")


@dataclass(slots=True)
class Sheet:
    name: str
    digest: str
    data: bytes
    heads: list[str]
    rows: list[list[Any]]
    problems: Problems
    whole: bool = True  # a missing quantity or unit stops the file

    def where(self, row: int) -> str:
        return f"{self.name}, row {row}"

    def columns(self, wanted: Iterable[str]) -> dict[str, int] | None:
        """Where each stands. None when one is not there, so that the other files are still read and told about."""
        wanted, out = list(wanted), {}
        for head in wanted:
            n = self.heads.count(head)
            if n != 1:
                self.problems.say(f"{self.name}: the column “{head}” is {'missing' if n == 0 else 'there twice'}.")
            else:
                out[head] = self.heads.index(head)
        return out if len(out) == len(wanted) else None


def read_batch(files: list[Upload], cutoff: date, reference: Upload | None = None, *, whole: bool = True) -> Batch:
    """Four exports, and a fifth file when the classification changed. `reference` is the one kept from before.

    `whole=False` for the files of a published plan: one from before T100 may lack a quantity or a unit, and stays as
    it is.
    """
    problems = Problems()
    sheets = [s for f in files if (s := _open(f, problems))]
    for s in sheets:
        if sum(o.digest == s.digest for o in sheets) > 1:
            problems.say(f"{s.name} is there twice.")
    roles = _roles(sheets, problems)
    if REFERENCE not in roles and reference and not problems and (kept := _open(reference, problems)):
        roles[REFERENCE] = kept
    # A file that is missing or cannot be opened does not hide what is wrong in the others (p5: all at once).
    findings: list[Finding] = []
    for s in roles.values():
        s.whole = whole
    orders = _orders(roles[ORDERS]) if ORDERS in roles else []
    stock = _stock(roles[STOCK], roles.get(HOLD), findings) if STOCK in roles else []
    receipts = _receipts(roles[RECEIPTS]) if RECEIPTS in roles else []
    references = _references(roles[REFERENCE]) if REFERENCE in roles else []
    _categories(orders, problems)
    _stop(problems)
    sources = [Source(role, s.name, s.data, s.digest, len(s.rows)) for role, s in roles.items()]
    return Batch(Inputs(cutoff, orders, stock, receipts, references, findings), sources)


def _stop(problems: Problems) -> None:
    if problems:
        raise Refused(list(dict.fromkeys(problems)))


# ------------------------------------------------------------------ the file

_FORMULA = re.compile(rb"<f[ >/]")
_ERROR = re.compile(rb'<c [^>]*t="e"')
_CELL = re.compile(rb'<c [^>]*?r="[A-Z]+(\d+)"')


def _where_in(texts: list[bytes], what: re.Pattern[bytes]) -> str | None:
    """“, row 12” of the first cell that has it. None when no cell has; empty when the file does not name its cells."""
    for t in texts:
        if m := what.search(t):
            start = m.start() if m.group().startswith(b"<c ") else t.rfind(b"<c ", 0, m.start())
            cell = _CELL.match(t, start) if start >= 0 else None
            return f", row {int(cell.group(1))}" if cell else ""
    return None


def _open(f: Upload, problems: Problems) -> Sheet | None:
    if len(f.data) > MAX_FILE:
        problems.say(f"{f.name} is larger than 32 MB.")
        return None
    try:
        with zipfile.ZipFile(io.BytesIO(f.data)) as z:
            if sum(i.file_size for i in z.infolist()) >= MAX_OPENED:
                problems.say(f"{f.name} is too large when opened.")
                return None
            pages = [i for i in z.infolist() if re.fullmatch(r"xl/worksheets/[^/]+\.xml", i.filename)]
            texts = [z.read(i) for i in pages]
            formula, error = (_where_in(texts, p) for p in (_FORMULA, _ERROR))
            del texts
        book = CalamineWorkbook.from_filelike(io.BytesIO(f.data))
        if len(book.sheet_names) != 1:
            problems.say(f"{f.name} has {len(book.sheet_names)} sheets. An Odoo export has one.")
            return None
        table = book.get_sheet_by_index(0).to_python(skip_empty_area=False)
    except (zipfile.BadZipFile, zlib.error, CalamineError, KeyError, ValueError, OSError, EOFError, RuntimeError):
        problems.say(f"{f.name} is not an Excel file (.xlsx) that can be opened.")
        return None
    if formula is not None:
        problems.say(f"{f.name}{formula}: a formula. Send the file as Odoo exported it.")
    if error is not None:
        problems.say(f"{f.name}{error}: a cell with an error in it, such as #N/A.")
    if not table:
        problems.say(f"{f.name} is empty.")
        return None
    heads = [" ".join(str(h).split()) for h in table[0]]
    return Sheet(f.name, hashlib.sha256(f.data).hexdigest(), f.data, heads, table[1:], problems)


def _roles(sheets: list[Sheet], problems: Problems) -> dict[str, Sheet]:
    """By what is in them, never by their names (p5). A missing column is told later, with the file it is missing in."""
    found: dict[str, list[Sheet]] = {r: [] for r in ROLES}
    told: tuple[str, ...] = ()
    known = not problems  # a file that could not be opened may be the one that seems to be missing
    for s in sheets:
        if any(h.startswith("Components/") for h in s.heads):
            found[ORDERS].append(s)
        elif any(h.startswith("Operations/") for h in s.heads):
            found[RECEIPTS].append(s)
        elif {"SEC item", "Odoo_Category"} & set(s.heads):
            found[REFERENCE].append(s)
        elif {"Internal Reference", "Quantity On Hand"} & set(s.heads):
            found[STOCK].append(s)
        else:
            known = False
            problems.say(f"{s.name} is not one of the five files. Its columns are not known.")
    if len(pair := found[STOCK]) == 2:
        # The hold is a part of the stock. A held code that the stock does not have is told by its row (_stock).
        whole, part = sorted(pair, key=lambda s: -len(_codes(s)))
        if len(_codes(whole)) == len(_codes(part)):
            problems.say(
                f"{pair[0].name} and {pair[1].name} look alike: they hold the same number of materials. "
                "One must be the whole stock and the other only the quality hold (HM01)."
            )
            found[STOCK], known = [], False  # the other files are still looked at
        else:
            found[STOCK], found[HOLD] = [whole], [part]
    elif len(pair) == 1 and known:
        # Nobody can say which of the two it is.
        problems.say(f"{NAMES[STOCK]} and {NAMES[HOLD]}: one of the two files is missing. Only {pair[0].name} is here.")
        told = (STOCK, HOLD)
    for role in ROLES:
        if len(found[role]) > 1:
            problems.say(f"{NAMES[role]}: {len(found[role])} files. Send one.")
        elif not found[role] and role != REFERENCE and known and role not in told:
            problems.say(f"{NAMES[role]}: the file is missing.")
        elif found[role] and role != HOLD and not found[role][0].rows:
            problems.say(f"{found[role][0].name} is empty.")
    return {role: s[0] for role, s in found.items() if s}


def _codes(s: Sheet) -> set[str]:
    if "Internal Reference" not in s.heads:
        return set()
    i = s.heads.index("Internal Reference")
    return {c for r in s.rows if (c := _text(r[i]))}


# ------------------------------------------------------------------ the values


def _text(v: Any) -> str:
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def _empty(v: Any) -> bool:
    """A cell with nothing but blanks in it looks empty, so it is."""
    return v is None or (isinstance(v, str) and not v.strip())


def _number(s: Sheet, row: int, head: str, v: Any, *, negative: bool = False) -> Decimal | None:
    """None when the cell is empty. A word in place of a number stops the file."""
    if _empty(v):
        return None
    try:
        # Fifteen digits is all that Excel keeps. What stands after them (60.00000000000001) is the noise of a
        # binary number, not a quantity of Odoo's, and it would make a shortage out of nothing.
        q = Decimal(format(v, ".15g") if isinstance(v, float) else str(v).strip())
        if not q.is_finite() or isinstance(v, bool) or abs(q) > MOST or "_" in str(v):
            raise InvalidOperation
    except InvalidOperation:
        s.problems.say(f"{s.where(row)}: “{v}” in “{head}” is not a number that can be used.")
        return None
    if q < 0 and not negative:
        s.problems.say(f"{s.where(row)}: “{head}” is below zero ({v}).")
        return None
    return q


def _day(s: Sheet, row: int, head: str, v: Any) -> date | None:
    """None when the cell is empty. The hour is dropped (C17)."""
    if _empty(v):
        return None
    try:
        day = v if isinstance(v, date) else datetime.fromisoformat(str(v).strip())
        if day.year not in YEARS:
            raise ValueError
    except ValueError:
        s.problems.say(f"{s.where(row)}: “{v}” in “{head}” is not a date that can be used.")
        return None
    return day.date() if isinstance(day, datetime) else day


def _given(s: Sheet, row: int, r: dict[str, Any], heads: Iterable[str], of: str) -> None:
    """A quantity or a unit that is not there stops the file: nothing is worked out from what nobody knows (p8)."""
    for head in heads:
        if s.whole and _empty(r[head]):
            s.problems.say(f"{s.where(row)}: “{head}” is empty for {of}. Fill it in in Odoo and export the file again.")


def _rows(s: Sheet, columns: dict[str, int]) -> Iterator[tuple[int, dict[str, Any]]]:
    for n, r in enumerate(s.rows, start=2):
        yield n, {k: r[i] for k, i in columns.items()}


def _blank(r: dict[str, Any], heads: Iterable[str]) -> bool:
    return all(_empty(r[h]) for h in heads)


# ------------------------------------------------------------------ the five files


def _orders(s: Sheet) -> list[Order]:
    if (columns := s.columns([*ORDER_HEAD.values(), *ORDER_EXTRA, *COMPONENT.values()])) is None:
        return []
    head_cells = [*(h for k, h in ORDER_HEAD.items() if k != "ref"), *ORDER_EXTRA]
    out: list[Order] = []
    seen: set[str] = set()
    for n, r in _rows(s, columns):
        ref = _text(r["Reference"])
        if ref:
            if ref in seen:
                s.problems.say(f"{s.where(n)}: the order {ref} is there twice.")
            seen.add(ref)
            out.append(
                Order(
                    n,
                    ref,
                    _text(r["Product Category"]),
                    _text(r["Product"]),
                    _day(s, n, "Start", r["Start"]),
                    _text(r["State"]),
                    _number(s, n, "Quantity To Produce", r["Quantity To Produce"]),
                    _text(r["Product Unit of Measure"]),
                    _text(r["SO Line Serial No"]),
                    _text(r["Source"]),
                )
            )
        elif not _blank(r, head_cells):
            s.problems.say(f"{s.where(n)}: details of an order without its Reference.")
        if _blank(r, COMPONENT.values()):
            continue
        if not out:
            s.problems.say(f"{s.where(n)}: a component before the first order.")
            continue
        code = _text(r[COMPONENT["c_code"]])
        if code:  # without one the line is left out whole, and its order is marked (D54)
            _given(s, n, r, (COMPONENT["c_qty"], COMPONENT["c_uom"]), f"{code} in the order {out[-1].ref}")
        bom = _text(r[COMPONENT["bom"]])
        out[-1].components.append(
            Component(
                n,
                code,
                _text(r[COMPONENT["c_name"]]),
                _text(r[COMPONENT["c_category"]]),
                _text(r[COMPONENT["c_uom"]]),
                _number(s, n, COMPONENT["c_qty"], r[COMPONENT["c_qty"]]),
                product_code(bom) or bom,
            )
        )
    return out


def _stock(s: Sheet, hold: Sheet | None, findings: list[Finding]) -> list[Stock]:
    columns = s.columns([*STOCK_HEAD.values(), *STOCK_INCOMING.values()])
    held_columns = hold and hold.columns(STOCK_HEAD.values())
    out: dict[str, Stock] = {}
    for n, r in _rows(s, columns) if columns else ():
        if _blank(r, columns):
            continue
        code = _text(r["Internal Reference"])
        line = Stock(
            n,
            code,
            _text(r["Name"]),
            _text(r["Product Category"]),
            _text(r["Unit of Measure"]),
            _number(s, n, "Quantity On Hand", r["Quantity On Hand"], negative=True),
            _number(s, n, "Incoming", r["Incoming"], negative=True),
        )
        if not code:  # C28
            findings.append(Finding("stock_no_code", STOCK, n, "", "", line.name))
            continue
        if code in out:
            s.problems.say(f"{s.where(n)}: the material {code} is there twice.")
        # Without “Incoming” its deliveries cannot be held against anything (p7).
        _given(s, n, r, ("Quantity On Hand", "Unit of Measure", "Incoming"), code)
        out[code] = line
        if line.incoming is None:
            findings.append(Finding("stock_no_incoming", STOCK, n, "", code, line.name))
        if line.on_hand is not None and line.on_hand < 0:  # C29
            findings.append(Finding("stock_negative", STOCK, n, "", code, f"{line.on_hand} {line.uom}"))
    if not hold or not held_columns:
        return list(out.values())
    seen: set[str] = set()
    for n, r in _rows(hold, held_columns):
        if _blank(r, held_columns):
            continue
        code, uom = _text(r["Internal Reference"]), _text(r["Unit of Measure"])
        if not code:
            hold.problems.say(f"{hold.where(n)}: a held quantity without a material code.")
            continue
        if code in seen:
            hold.problems.say(f"{hold.where(n)}: the material {code} is there twice.")
        seen.add(code)
        _given(hold, n, r, ("Quantity On Hand", "Unit of Measure"), code)
        line = out.get(code)
        if line is None:
            if columns:  # otherwise nothing of the stock could be read, and that is told already
                hold.problems.say(f"{hold.where(n)}: {code} is held, and is not in the stock file.")
            continue
        if uom and line.uom and uom != line.uom:
            hold.problems.say(f"{hold.where(n)}: {code} is in {uom} here and in {line.uom} in the stock file.")
        line.hold_row = n
        line.held = _number(hold, n, "Quantity On Hand", r["Quantity On Hand"])
        if not uom:  # so much of what is not said, and nobody guesses it (p7): usable is not known
            line.held = None
        if line.held is not None and line.on_hand is not None and line.held > max(line.on_hand, Decimal(0)):
            findings.append(Finding("hold_above_stock", HOLD, n, "", code, f"{line.held} of {line.on_hand} {line.uom}"))
    return list(out.values())


def _receipts(s: Sheet) -> list[Receipt]:
    if (columns := s.columns([*RECEIPT_HEAD.values(), *OPERATION.values()])) is None:
        return []
    head: dict[str, Any] = {}
    seen: set[str] = set()
    out: list[Receipt] = []
    for n, r in _rows(s, columns):
        ref = _text(r["Reference"])
        if ref:
            if ref in seen:
                s.problems.say(f"{s.where(n)}: the transfer {ref} is there twice.")
            seen.add(ref)
            head = {k: _text(r[h]) for k, h in RECEIPT_HEAD.items() if k != "scheduled"}
            head["scheduled"] = _day(s, n, "Scheduled Date", r["Scheduled Date"])
        elif not _blank(r, (h for k, h in RECEIPT_HEAD.items() if k != "ref")):
            s.problems.say(f"{s.where(n)}: details of a transfer without its Reference.")
        if _blank(r, OPERATION.values()):
            continue
        if not head:
            s.problems.say(f"{s.where(n)}: a material before the first transfer.")
            continue
        code = _text(r[OPERATION["code"]])
        if code:  # a line without a code is left out whole, and stays to be seen (C27)
            _given(s, n, r, (OPERATION["qty"], OPERATION["uom"]), f"{code} in the transfer {head['ref']}")
        out.append(
            Receipt(
                n,
                **head,
                category=_text(r[OPERATION["category"]]),
                code=code,
                name=_text(r[OPERATION["name"]]),
                qty=_number(s, n, OPERATION["qty"], r[OPERATION["qty"]]),
                uom=_text(r[OPERATION["uom"]]),
            )
        )
    return out


def _references(s: Sheet) -> list[Reference]:
    if (columns := s.columns(REFERENCE_HEAD.values())) is None:
        return []
    return [
        Reference(code, _text(r["SEC item"]), _text(r["Main Product"]))
        for _, r in _rows(s, columns)
        if (code := _text(r["Code"]))
    ]


def _categories(orders: list[Order], problems: Problems) -> None:
    """One material stands in one category, or it could be counted in one order and left out in another (p8).

    Only what is planned: a closed order asks for nothing, and parts that are made here are never counted.
    """
    seen: dict[tuple[str, str], str] = {}
    for c in (c for o in orders if o.state in OPEN_STATES for c in o.components if c.code and c.category):
        first = seen.setdefault((c.code, c.uom), c.category)
        if first != c.category and (is_material(first) or is_material(c.category)):
            problems.say(f"{c.code} is in two categories: “{first}” and “{c.category}”.")
