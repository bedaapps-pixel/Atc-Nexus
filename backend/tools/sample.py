"""Five made-up workbooks for looking at the pages. No name, code or figure is the company's.

python -m tools.sample FOLDER [DATE] [plant]     plant: as many rows as the plant's files have, not fifteen materials

As many rows, codes as long and figures of as many digits, two decimals among them, as in the plant's files of
16 December 2026 (docs/compare.md, docs/release.md); names and units at least as long. What they say is made up here.
"""

import random
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import NamedTuple
from zoneinfo import ZoneInfo

from tests.make import (
    ORDER_COLUMNS,
    RECEIPT_COLUMNS,
    REFERENCE_COLUMNS,
    STOCK_COLUMNS,
    book,
    order_row,
    receipt_row,
    stock_row,
)

MATERIALS = [
    ("COP-WIRE-2.5", "Round copper wire, 2.5 mm", "KG", 900, 40),
    ("COP-FOIL-0.8", "Copper foil, 0.8 mm", "KG", 1500, 55),
    ("STEEL-CORE-23", "Core steel, 0.23 mm", "KG", 5200, 160),
    ("STEEL-PL-6", "Steel plate, 6 mm", "KG", 2600, 75),
    ("OIL-MIN-01", "Mineral oil", "L", 9000, 210),
    ("PAPER-KRAFT-12", "Kraft paper, 0.12 mm", "KG", 160, 6),
    ("PRESSBOARD-3", "Pressboard, 3 mm", "KG", 310, 11),
    ("BUSH-MV-36", "Bushing, 36 kV", "PC", 42, 3),
    ("BUSH-LV-1", "Bushing, 1 kV", "PC", 88, 4),
    ("TAP-CH-5", "Tap changer, 5 positions", "PC", 9, 1),
    ("GASKET-NBR-8", "Rubber gasket, 8 mm", "M", 260, 9),
    ("PAINT-GREY-7", "Paint, light grey", "KG", 120, 4),
    ("BOLT-M12-45", "Bolt M12 x 45, galvanised", "PC", 4100, 60),
    ("GAUGE-OIL-T", "Oil temperature gauge", "PC", 14, 1),
    ("VALVE-DRAIN-1", "Drain valve, 1 inch", "PC", 33, 1),
]


type Material = tuple[str, str, str, int, int]  # code, name, unit, a usual delivery, what an order takes


class Size(NamedTuple):
    materials: list[Material]
    orders: int
    lines: int | None = None  # of all orders together; three to seven each when nothing is said
    receipts: int | None = None  # none to three for a material when nothing is said
    days: int = 150  # how far ahead the orders reach


def plant() -> Size:
    words = (
        "Insulation",
        "copper",
        "bushing",
        "for the high voltage side",
        "galvanised",
        "with washer and spring ring",
        "to the drawing of the customer",
    )
    # Half of the plant's codes have 16 letters or more, one in ten 23, the longest 30.
    middle, long, longest = "-MADE-UP25", "-LONG-CODE-2.5MMX", "-LONG-CODE-2.5MM-MADE-UP"
    rest = ("", middle, middle, long, "", middle, long, "", middle, longest)
    usual = (("KG", 400, 30), ("PC", 90, 5), ("M", 120_000, 900), ("Drum-of-metres of 500, made up", 14, 0.35))
    materials = [
        (f"Y-{i:04d}", f"Counted in millions, {i} mm", "PC", 900_000, 60_000)
        if i % 50 == 6
        else (f"Z-{i:04d}", f"Weighed by the ton, {i} mm", "KG", 300_000, 20_000)
        if i % 50 == 32
        else (
            f"{'XYZW'[i % 4]}-{i:04d}{rest[i % 10]}",
            f"{' '.join(words * 3 if i % 400 == 1 else words[: 1 + i % 7])}, {i} mm",
            *usual[i % 4],
        )
        for i in range(1669)
    ]
    return Size(materials, orders=9230, lines=112_841, receipts=1486, days=330)


def spread(r: random.Random, total: int, among: int, most: int) -> list[int]:
    """A total over so many places, at least one in each, uneven, and exact to the last one."""
    out = [r.randint(1, most) for _ in range(among)]
    while over := sum(out) - total:
        for i in r.sample(range(among), min(abs(over), among)):
            if over < 0 or out[i] > 1:
                out[i] -= 1 if over > 0 else -1
    return out


def write(folder: Path, today: date, size: Size) -> None:
    r = random.Random(7)  # noqa: S311
    materials = size.materials
    lines = spread(r, size.lines, size.orders, 23) if size.lines else [0] * size.orders
    orders, need = [], dict.fromkeys((m[0] for m in materials), 0.0)
    for i, k in enumerate(lines, 1):
        start = today + timedelta(days=r.randint(-25, size.days))
        for first, (code, name, uom, _, per) in enumerate(r.sample(materials, k or r.randint(3, 7))):
            qty = per * r.uniform(0.6, 1.5)
            qty = max(1, round(qty)) if uom == "PC" else round(qty, 2 if per >= 10_000 else 1 if per >= 1 else 3)
            need[code] += qty
            head = {
                "ref": f"P/MO/{i:05d}",
                "start": start,
                "so": f"SO-{i:03d}",
                "product": f"[FG-{i % 6}] Transformer type {i % 6}",
            }
            row = order_row(**(head if first == 0 else {}), qty=qty, code=code, uom=uom)
            if size.lines and r.randrange(70):  # the small sample says it of no line, the plant's files of most
                row["Components/BoM Line/Component"] = f"[{code}] {name}"
            orders.append(row | {"Components/Product/Name": name})
    code, _, uom, *_ = materials[11]
    orders.append(order_row("P/PCON/00061", None, 4, code=code, uom=uom))
    stocks, hold, receipts, n = [], [], [], 0
    arrivals = [(0, 2, 3, 1, 2)[i % 5] for i in range(len(materials))]
    if size.receipts:
        arrivals = [0] * len(materials)
        for i in r.choices(range(len(materials)), k=size.receipts):
            arrivals[i] += 1
    for i, (code, name, uom, base, _) in enumerate(materials):
        incoming, own = 0.0, []
        for _ in range(arrivals[i]):
            n += 1
            qty = round(base * r.uniform(0.2, 0.6))
            incoming += qty
            when = today + timedelta(days=r.choice((-34, -12, 8, 20, 41, 60, 88)))
            own.append(
                receipt_row(f"RM01/IN/{n:05d}", when, qty, code, uom)
                | {
                    "Source Document": f"PO-{n:04d}",
                    "Operations/Product/Name": name,
                    "Contact": f"Supplier {'ABCDE'[n % 5]}",
                }
            )
        receipts += own
        on_hand = round(need[code] * r.uniform(0.25, 1.15))
        wrong = 25 if i == 6 else 0
        stocks.append(stock_row(code, on_hand, incoming + wrong, uom) | {"Name": name})
        if i % 7 == 2:
            hold.append(stock_row(code, round(on_hand * 0.1), 0, uom) | {"Name": name})
    codes = [
        {"Odoo_Category": "Finished Good", "Code": f"FG-{i}", "SEC item": f"ITEM-{i}", "Main Product": "TX"}
        for i in range(6)
    ]
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "orders.xlsx").write_bytes(book(ORDER_COLUMNS, orders))
    (folder / "stock.xlsx").write_bytes(book(STOCK_COLUMNS, stocks))
    (folder / "hold.xlsx").write_bytes(book(STOCK_COLUMNS, hold))
    (folder / "receipts.xlsx").write_bytes(book(RECEIPT_COLUMNS, receipts))
    (folder / "reference.xlsx").write_bytes(book(REFERENCE_COLUMNS, codes, "Classification_Reference"))


if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[3:] not in ([], ["plant"]):
        sys.exit(__doc__)
    on = date.fromisoformat(sys.argv[2]) if len(sys.argv) > 2 else datetime.now(ZoneInfo("Asia/Riyadh")).date()
    write(Path(sys.argv[1]), on, plant() if sys.argv[3:] == ["plant"] else Size(MATERIALS, orders=60))
