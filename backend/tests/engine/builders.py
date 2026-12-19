"""Tiny fixture builder for synthetic acceptance scenarios."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from nexus_engine.model import ComponentLine, Order, ReceiptLine, SnapshotInput, StockRow


def D(v: str | int | float) -> Decimal:
    return Decimal(str(v))


class Fixture:
    def __init__(self, snapshot: date) -> None:
        self.snapshot = snapshot
        self.orders: list[Order] = []
        self.components: list[ComponentLine] = []
        self.stock: list[StockRow] = []
        self.holds: list[StockRow] = []
        self.receipts: list[ReceiptLine] = []
        self._row = 1

    def _next(self) -> int:
        self._row += 1
        return self._row

    def order(
        self,
        ref: str,
        start: date | None,
        *lines: tuple,
        state: str = "Confirmed",
        category: str = "Finished Good / Transformer",
        product: str = "[FG-X] Test assembly",
        so_line: str | None = None,
        source: str | None = None,
    ) -> "Fixture":
        row = self._next()
        comps = []
        for i, spec in enumerate(lines):
            code, qty, *rest = spec
            uom = rest[0] if rest else "KG"
            cat = rest[1] if len(rest) > 1 else "Raw Material / Wire"
            r = row if i == 0 else self._next()
            comps.append(ComponentLine(f"mo:{r}", ref, r, cat, code, f"name {code}", uom, None if qty is None else D(qty)))
        self.components.extend(comps)
        code = product[1:].split("]")[0] if product.startswith("[") else None
        self.orders.append(
            Order(ref, row, product, code, category, start, None, state, D(1), "PC", so_line, None, source, component_rows=len(comps))
        )
        return self

    def on_hand(self, code: str, qty, uom: str = "KG", incoming=None) -> "Fixture":
        self.stock.append(StockRow(code, uom, f"name {code}", "Raw Material / Wire", D(qty), None if incoming is None else D(incoming), self._next()))
        return self

    def hold(self, code: str, qty, uom: str = "KG") -> "Fixture":
        self.holds.append(StockRow(code, uom, f"name {code}", "Raw Material / Wire", D(qty), D(0), self._next()))
        return self

    def receipt(
        self,
        code: str,
        qty,
        scheduled: date,
        uom: str = "KG",
        po: str = "PO-01",
        status: str = "Ready",
        source: str = "Partner Locations/Vendors",
        country: str | None = "Saudi Arabia",
        ref: str = "TEST/IN/01",
    ) -> "Fixture":
        r = self._next()
        self.receipts.append(
            ReceiptLine(f"tr:{r}", r, ref, po, scheduled, status, source, "RM01/Input", "Test Vendor", country, None, "Raw Material / Wire", code, f"name {code}", uom, D(qty))
        )
        return self

    def build(self) -> SnapshotInput:
        return SnapshotInput(self.snapshot, self.orders, self.components, self.stock, self.holds, self.receipts)
