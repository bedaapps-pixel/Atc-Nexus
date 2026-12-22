#!/usr/bin/env python3
"""Write artificial Odoo-style workbooks for browser and smoke checks (no customer data).

Usage: python scripts/make-sample-workbooks.py OUT_DIR
Creates OUT_DIR/set1 (five workbooks) and OUT_DIR/set2 (four workbooks, classification reused).
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(ROOT))

from tests.ingest.synthetic import write_annex_d  # noqa: E402


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    out = Path(sys.argv[1])
    write_annex_d(out / "set1", variant=1, d54=True, overlap=True)
    write_annex_d(out / "set2", variant=2, d54=False, include_classification=False, overlap=True)
    print(out)


if __name__ == "__main__":
    main()
