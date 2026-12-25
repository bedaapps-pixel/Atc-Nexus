"""The made-up files that every change is tried on (tools/sample.py)."""

from datetime import date

from engine.allocate import plan
from engine.workbooks import Upload, read_batch
from tools.sample import MATERIALS, Size, plant, write

DAY = date(2030, 1, 15)


def read(folder, size):
    write(folder, DAY, size)
    return read_batch([Upload(f.name, f.read_bytes()) for f in sorted(folder.iterdir())], DAY).inputs


def test_the_large_one_has_the_rows_of_a_plant(tmp_path):
    files = read(tmp_path, plant())
    p = plan(files)
    assert (len(p.orders), len(p.pools), len(files.receipts)) == (9_300, 1_700, 1_500)
    assert sum(len(x.needs) for x in p.pools.values()) == 113_000
    assert 1_200 < len(p.findings) < 2_200
    most = max(abs(x.stock.on_hand - sum(n.component.qty for n in x.needs)) for x in p.pools.values())
    assert 1_000_000 < most < 10_000_000


def test_the_same_day_gives_the_same_files(tmp_path):
    small = Size(MATERIALS, orders=60)
    for folder in "ab":
        write(tmp_path / folder, DAY, small)
    a, b = ([f.read_bytes() for f in sorted((tmp_path / x).iterdir())] for x in "ab")
    assert a == b
    assert len(a) == 5
