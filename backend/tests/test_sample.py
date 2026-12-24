"""The made-up files that every change is tried on (tools/sample.py)."""

from datetime import date

from engine.allocate import plan
from engine.workbooks import Upload, read_batch
from tools.sample import MATERIALS, Size, plant, write

DAY = date(2030, 1, 15)


def read(folder, size):
    write(folder, DAY, size)
    return read_batch([Upload(f.name, f.read_bytes()) for f in sorted(folder.iterdir())], DAY).inputs


def test_the_large_one_has_as_many_rows_as_the_plants_files(tmp_path):
    files = read(tmp_path, plant())
    p = plan(files)
    # docs/compare.md and docs/release.md
    assert (len(p.orders), len(p.pools), len(files.receipts)) == (9_231, 1_669, 1_486)
    assert sum(len(x.needs) for x in p.pools.values()) == 112_841
    assert 1_200 < len(p.findings) < 2_200  # the plant's have 1,647
    most = max(abs(x.stock.on_hand - sum(n.component.qty for n in x.needs)) for x in p.pools.values())
    assert 1_000_000 < most < 10_000_000


def test_the_same_day_gives_the_same_files(tmp_path):
    small = Size(MATERIALS, orders=60)
    for folder in "ab":
        write(tmp_path / folder, DAY, small)
    a, b = ([f.read_bytes() for f in sorted((tmp_path / x).iterdir())] for x in "ab")
    assert a == b
    assert len(a) == 5
