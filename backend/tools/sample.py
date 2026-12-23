"""Five made-up workbooks for looking at the pages. No name or figure is the company's.

python -m tools.sample FOLDER [DATE] [MATERIALS]     MATERIALS: that many in place of fifteen, some with long names
"""

import random
import sys
from datetime import date, timedelta
from pathlib import Path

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


def many(count: int) -> list[tuple[str, str, str, int, int]]:
    """As large as a plant's: codes and names of every length."""
    words = (
        "Insulation",
        "copper",
        "bushing",
        "for the high voltage side",
        "galvanised",
        "with washer and spring ring",
    )
    return [
        (f"{'XYZW'[i % 4]}-{i:04d}{'-LONG-CODE-2.5MM' * (i % 40 == 3)}", " ".join(words[: 1 + i % 6]) + f", {i} mm", *x)
        for i in range(count)
        for x in [(("KG", 400, 30), ("PC", 90, 5), ("M", 120_000, 9_000))[i % 3]]
    ]


def write(folder: Path, today: date, materials: list[tuple[str, str, str, int, int]] = MATERIALS) -> None:
    r = random.Random(7)  # noqa: S311
    orders, need = [], dict.fromkeys((m[0] for m in materials), 0.0)
    for i in range(1, 1 + max(60, len(materials))):
        start = today + timedelta(days=r.randint(-25, 150))
        for k, (code, name, uom, _, per) in enumerate(r.sample(materials, r.randint(3, 7))):
            qty = (
                round(per * r.uniform(0.6, 1.5), 1) if uom not in ("PC",) else max(1, round(per * r.uniform(0.6, 1.5)))
            )
            need[code] += qty
            head = {
                "ref": f"P/MO/{i:05d}",
                "start": start,
                "so": f"SO-{i:03d}",
                "product": f"[FG-{i % 6}] Transformer type {i % 6}",
            }
            row = order_row(**(head if k == 0 else {}), qty=qty, code=code, uom=uom)
            orders.append(row | {"Components/Product/Name": name})
    orders.append(
        order_row("P/PCON/00061", today + timedelta(days=9), None, code=materials[min(11, len(materials) - 1)][0])
    )
    stocks, hold, receipts, n = [], [], [], 0
    for i, (code, name, uom, base, _) in enumerate(materials):
        incoming, own = 0.0, []
        for _ in range((0, 2, 3, 1, 2)[i % 5]):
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
    on = date.fromisoformat(sys.argv[2]) if len(sys.argv) > 2 else date.today()
    write(Path(sys.argv[1]), on, many(int(sys.argv[3])) if len(sys.argv) > 3 else MATERIALS)
