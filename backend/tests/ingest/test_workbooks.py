from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from nexus_engine.allocation import allocate
from nexus_engine.ingest.workbooks import ROLE_HOLD, ROLE_STOCK, CellError, day, decimal, parse_batch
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


@pytest.mark.parametrize("value,expected", [
    (0.1 + 0.2, "0.3"), (100.00000000000001, "100"), (-1e-17, "0"), (0.0000000001, "0.0000000001"), (7, "7"),
    ("1,234.5", "1234.5"), ("1,234,567", "1234567"), (" 12.50 ", "12.50"),
])
def test_quantities_are_read_as_written(value, expected):
    assert str(decimal(value)) == expected or decimal(value) == Decimal(expected)
    assert "E" not in str(decimal(100.00000000000001))


@pytest.mark.parametrize("value", ["12,5", "1.234,56", "1,23,456", "nan", "many"])
def test_unclear_quantities_are_refused(value):
    with pytest.raises(CellError):
        decimal(value)


def test_text_dates_have_one_meaning():
    assert day("05/12/2026") == day("2026-12-05 08:00:00") == date(2026, 12, 5)
    with pytest.raises(CellError):
        day("12/22/2026")
