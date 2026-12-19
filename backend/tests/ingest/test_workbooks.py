from __future__ import annotations

from datetime import date

from nexus_engine.allocation import allocate
from nexus_engine.ingest.workbooks import ROLE_HOLD, ROLE_STOCK, parse_batch
from nexus_engine.model import Readiness
from nexus_engine.readiness import assess

from .synthetic import write_annex_d

SNAP = date(2026, 12, 1)


def _batch(tmp_path, **kw):
    files = write_annex_d(tmp_path, **kw)
    return parse_batch([(p.name, p) for p in files], SNAP)


def test_roles_detected_by_headers_not_names(tmp_path):
    b = _batch(tmp_path)
    assert b.ok, b.critical
    assert b.roles[ROLE_HOLD] == "aa_hold.xlsx" and b.roles[ROLE_STOCK] == "zz_inventory.xlsx"


def test_end_to_end_from_excel(tmp_path):
    b = _batch(tmp_path)
    assert b.snapshot is not None
    plan = allocate(b.snapshot)
    pool = plan.pools[("RM-01", "KG")]
    assert pool.opening == 10 and pool.transfer_total == 6 and not pool.supply_flags
    assert [r.receipt.transfer_ref for r in pool.lots] == ["TEST/IN/01", "TEST/IN/01"]  # continuation inherited header
    a = assess(plan, classification=b.snapshot.classification)
    mo = a.orders["P/MO/00002"]
    assert mo.status is Readiness.LATE and mo.sec_item == "TEST-01" and mo.sec_source == "Direct" and mo.product_group == "TX"


def test_missing_hold_file_is_critical(tmp_path):
    b = _batch(tmp_path, include_hold=False)
    assert not b.ok and any(i.code == "stock_pair" for i in b.critical)


def test_formula_in_mapped_input_rejected(tmp_path):
    b = _batch(tmp_path, formula=True)
    assert not b.ok and any(i.code == "formula" for i in b.critical)
