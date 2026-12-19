"""Run the engine on a folder of Odoo workbooks and print control totals.

Usage: python scripts/reconcile.py <folder> <snapshot YYYY-MM-DD>
Operational workbooks stay outside the repository.
"""

from __future__ import annotations

import sys
import time
from collections import Counter
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from nexus_engine.allocation import allocate  # noqa: E402
from nexus_engine.ingest.workbooks import parse_batch  # noqa: E402
from nexus_engine.procurement import material_actions  # noqa: E402
from nexus_engine.readiness import assess  # noqa: E402


def main(folder: str, snap: str) -> None:
    t0 = time.perf_counter()
    files = [(p.name, p) for p in sorted(Path(folder).glob("*.xlsx"))]
    batch = parse_batch(files, date.fromisoformat(snap))
    t1 = time.perf_counter()
    print(f"parse {t1 - t0:.1f}s roles={batch.roles} rows={batch.row_counts}")
    by = Counter((i.severity, i.role, i.code) for i in batch.issues)
    for k, v in sorted(by.items()):
        print("  issue", k, v)
    for i in batch.critical[:10]:
        print("  CRITICAL", i)
    if batch.snapshot is None:
        return
    plan = allocate(batch.snapshot)
    a = assess(plan, classification=batch.snapshot.classification)
    t2 = time.perf_counter()
    print(f"plan {t2 - t1:.1f}s pools={len(plan.pools)} active_orders={len(a.orders)}")
    print("pool status", Counter(p.status.value for p in plan.pools.values()))
    print("pools with supply flags", sum(1 for p in plan.pools.values() if p.supply_flags))
    print("order status", Counter(o.status.value for o in a.orders.values()))
    print("sec source", Counter(o.sec_source for o in a.orders.values()))
    print("linked children", sum(len(v) for v in a.children_of.values()), "overlap review", sum(o.overlap_review for o in a.orders.values()))
    acts = material_actions(plan, 0, 5)
    kinds = Counter(k for m in acts.values() for k in m.actions)
    print(f"6-month action materials={len(acts)} {dict(kinds)} action rows={sum(len(m.lines) for m in acts.values())}")
    print(f"receipt issues {Counter(i.reason.split(' ')[0] for i in plan.receipt_issues)} unplanned={len(plan.unplanned_receipts)}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
