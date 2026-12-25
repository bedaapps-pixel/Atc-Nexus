"""The frame of the eight reports (T110; R047, R048): which there are, Monthly shortages against the files of Shortage
Analysis and Material Explorer, the period of one's own, and what is refused. The three of T089 have `test_reports.py`,
Projection and the reports for purchasing files of their own; the made-up plans of all of them are made here."""

import io
import random
from collections import Counter
from datetime import timedelta

import openpyxl
import pytest

from engine.model import Reference
from engine.rules import months_from
from engine.workbooks import Upload, read_batch
from planning import bulk, store
from planning.excel import CONDITIONS
from planning.lists_excel import LATER, UNITS
from planning.models import BATCH_TABLES, Event
from planning.reports import REPORTS
from planning.reports.frame import Under
from tests.make import CUTOFF, day, line, order, receipt, stock
from tests.test_buying import NOV, clock, keep, use  # noqa: F401
from tests.test_pairs import with_offs
from tests.test_reports import get
from tests.test_server import person, post
from tests.test_steps import made_up
from tools.sample import plant, write

pytestmark = pytest.mark.django_db
FIRSTS = months_from(CUTOFF, 12)
# Page 19, in its order.
EIGHT = ["Monthly shortages", "MO readiness", "Requirements", "Projection", "Procurement meeting", "Overdue incoming",
         "Expedite delivery", "Purchase review"]  # fmt: skip


@pytest.fixture
def c():
    return person()


def spread(r: random.Random):
    """Orders over the twelve months of a plan and a little before, and deliveries near them."""
    inputs = made_up(r)
    for o in inputs.orders:
        if o.start:
            o.start = CUTOFF + timedelta(days=r.randint(-40, 200))
    starts = [o.start for o in inputs.orders if o.start]
    for x in inputs.receipts:
        if starts and r.random() < 0.7:
            x.scheduled = r.choice(starts) + timedelta(days=r.randint(-10, 40))
    for x in inputs.stock:
        if r.random() < 0.12:
            x.on_hand = None  # so nothing of it is known
    return inputs


def in_use(seed: int):
    """A made-up plan, most with needs that were taken off, every third with materials left out."""
    r = random.Random(f"T110 {seed}")
    inputs, off = with_offs(seed, spread)
    if seed % 4:
        inputs.deductions = off
    if seed % 3 == 0:
        inputs.excluded = frozenset({(r.choice(["RM-01", "RM-02", "RM-03"]), "KG")})
    store.lines.cache_clear()
    return keep(inputs), inputs


def period(seed: int, *, later: bool = True) -> dict[str, object]:
    """Of 1, 3, 6 or 12 months, or of some months that begin later."""
    r = random.Random(f"period {seed}")
    if not later or seed % 2:
        return {"months": (1, 3, 6, 12)[seed // 2 % 4]}
    skip = r.randint(1, 8)
    return {"from": f"{FIRSTS[skip]:%Y-%m}", "months": r.randint(1, 12 - skip)}


def table(c, name, **asked):
    """The rows of a report by the names of its columns, `_` the row as it was sent."""
    r = get(c, f"reports/{name}", **asked)
    ids = [x["id"] for x in r["columns"]]
    return [dict(zip(ids, x["cells"], strict=True)) | {"_": x} for x in r["rows"]]


def workbook(c, name, asked, **more):
    """The file of a report with all its columns, as Excel opens it."""
    r = get(c, f"reports/{name}", **asked)
    data = {
        "revision": r["revision"],
        "rows": [x["key"] for x in r["rows"]],
        "columns": [x["id"] for x in r["columns"]],
    }
    if r["long"]:  # it says what it asks for, and not which rows it got
        data["ask"] = {"by": more.pop("group", None)}
    return opened(post(c, f"/api/reports/{name}.xlsx", **(data | asked | more)))


def opened(answer):
    assert answer.status_code == 200, answer.content[:300]
    book = openpyxl.load_workbook(io.BytesIO(answer.content))
    assert book.sheetnames in (["Data", "Report Notes"], ["Data", "Sources", "Report Notes"])  # p20
    heads, *rows = book["Data"].values
    return heads, rows, {k: v for k, v in book["Report Notes"].values if k}


def monthly_is_the_file_of_its_page(c, asked) -> int:
    """Cell by cell, with the same heads in the same order: the file of Shortage Analysis; from a later month on, that
    of Material Explorer, for Shortage Analysis always begins with the month of the files."""
    r = get(c, "reports/shortages", **asked)
    keys = [x["key"] for x in r["rows"]]
    heads, rows, notes = workbook(c, "shortages", asked)
    page = "materials" if "from" in asked else "shortages"
    if "from" not in asked:
        assert keys == [x["n"] for x in get(c, "shortages", **asked)["rows"] if x["actions"]]
    if not keys:
        return 0
    theirs = opened(post(c, f"/api/{page}.xlsx", revision=r["revision"], rows=keys, shown="", **asked))
    assert heads == theirs[0]
    assert rows == theirs[1]
    assert notes["Period"] == theirs[2]["Period"] and notes["Report"] == "Monthly shortages"
    # And on the page what is in the file: None is unknown there, and an empty text here is nothing.
    for x, cells in zip(r["rows"], rows, strict=True):
        for column, value, cell in zip(r["columns"], x["cells"], cells, strict=True):
            if column["kind"] == "number":
                assert (value, cell) in ((None, "unknown"), ("", None)) or value == cell
            elif column["kind"] == "text":
                assert value == (cell or "")
            else:
                assert value == (f"{cell:%Y-%m-%d}" if cell else "")
    return len(keys)


def test_t110_c5_monthly_shortages_is_the_file_of_its_page_over_many_made_up_plans(c):
    seen = Counter()
    for seed in range(90):
        in_use(seed)
        for asked in (period(seed), period(seed + 1)):
            seen["later" if "from" in asked else "from the files on"] += monthly_is_the_file_of_its_page(c, asked) > 0
            if any("off" in x["id"] for x in get(c, "reports/shortages", **asked)["columns"]):
                seen["taken off"] += 1
    assert min(seen[k] for k in ("later", "from the files on", "taken off")) >= 5, seen


@pytest.fixture(scope="module")
def of_the_plant(tmp_path_factory):
    folder, when = tmp_path_factory.mktemp("plant"), day(15, 1, 2030)
    write(folder, when, plant())
    return read_batch([Upload(f.name, f.read_bytes()) for f in sorted(folder.iterdir())], when).inputs


def plant_in_use(inputs):
    store.lines.cache_clear()
    batch = keep(inputs)
    bulk.count(BATCH_TABLES)  # as the worker does after every upload
    return batch


def test_t110_c5_monthly_shortages_is_the_file_of_its_page_at_the_size_of_the_plant(c, of_the_plant):
    plant_in_use(of_the_plant)
    assert monthly_is_the_file_of_its_page(c, {"months": 12}) > 300
    assert monthly_is_the_file_of_its_page(c, {"months": 3, "from": "2030-04"}) > 100


# ------------------------------------------------------------ what each line of “Done when” says


def small():
    """Two of one category, in kilograms and in pieces, that both run short, one that waits for a late delivery, one that has enough."""
    return use(
        [
            order("MO/1", day(20), line(5, "KILO"), line(4, "PIECE", "PC"), line(1, "THERE")),
            order("MO/2", day(9), line(6, "LATE")),
            order("MO/3", day(9, 2, 2027), line(3, "KILO")),
        ],
        [stock(4, code="KILO"), stock(0, code="PIECE", uom="PC"), stock(0, code="LATE"), stock(5, code="THERE")],
        [receipt(9, NOV, "LATE")],
    )


def test_t110_p19_the_list_names_the_reports_in_the_order_of_the_book_each_with_its_rows(c):
    small()
    for asked in ({"months": 6}, {"months": 2, "from": "2027-02"}):
        said = get(c, "reports", **asked)
        assert [x["name"] for x in said["reports"]] == EIGHT
        views = {x["id"]: [v["name"] for v in x["views"]] for x in said["reports"] if x["views"]}
        assert views == {"meeting": ["QC hold impact", "Verify supply"]}  # beside the eight, and none of them (p19)
        for x in [*said["reports"], *(v for one in said["reports"] for v in one["views"])]:
            of = get(c, f"reports/{x['id']}", **asked)
            assert x["rows"] == len(of["rows"]) and x["one"] == of["one"] and x["name"] == of["name"]
            assert said["months"] == of["months"]


def test_t110_p20_the_months_stand_in_their_order_and_the_actions_after_them(c):
    small()
    r = get(c, "reports/shortages", months=2)
    of_month = [x["head"] for x in r["columns"] if x["head"].startswith(("Dec 2026", "Jan 2027"))]
    assert of_month == ["Dec 2026 Demand + Backlog", "Dec 2026 Incoming", "Dec 2026 Balance",
                        "Jan 2027 Demand", "Jan 2027 Incoming", "Jan 2027 Balance"]  # fmt: skip
    ids = [x["id"] for x in r["columns"]]
    assert ids[:10] == ["code", "name", "onHand", "held", "d0", "i0", "b0", "d1", "i1", "b1"]
    assert {"first", "purchase", "expedite", "late", "hold"} <= set(ids[10:])  # p19
    heads, rows, _ = workbook(c, "shortages", {"months": 2})
    assert heads[:7] == ("Material Code", "Material Description", "On Hand", "QC Hold Qty",
                         "Dec 2026 Demand + Backlog", "Dec 2026 Incoming", "Dec 2026 Balance")  # fmt: skip
    assert "THERE" not in {x[0] for x in rows} and len(rows) == 3  # one that needs nothing stands in no shortage


def test_t110_c46_two_units_are_two_rows_and_no_total_is_anywhere(c):
    small()
    rows = {(x["code"], x["uom"]): x for x in table(c, "shortages", months=6)}
    assert (rows["KILO", "KG"]["shortage"], rows["PIECE", "PC"]["shortage"]) == (4, 4)
    for r in REPORTS:
        said = get(c, f"reports/{r.id}", months=6)
        assert not {"total", "totals", "sum"} & {*said, *(k for x in said["columns"] for k in x)}
        for group in (None, *(g.id for g in r.groups)):
            _, in_file, notes = workbook(c, r.id, {"months": 6}, group=group)
            assert len(in_file) == len(said["rows"]) and notes["Adding up"] == UNITS


def test_t110_t080_a_period_that_begins_later_is_that_of_every_page(c):
    small()
    asked = {"months": 2, "from": "2027-02"}
    r = get(c, "reports/shortages", **asked)
    assert r["months"] == ["2027-02-01", "2027-03-01"]
    (kg,) = [x for x in table(c, "shortages", **asked) if x["code"] == "KILO"]
    assert (kg["carried"], kg["d0"], kg["b0"], kg["orders"], kg["first"]) == (-1, 3, -4, 1, "2027-02-09")
    # Nobody who starts earlier asks for it in these months.
    assert [x["ref"] for x in table(c, "readiness", **asked)] == ["MO/3"]
    heads, _, notes = workbook(c, "readiness", asked)
    assert notes["Scope"] == LATER and notes["Period"] == "Feb 2027 to Mar 2027" and heads[0] == "SEC item"
    assert "Carried In" in workbook(c, "shortages", asked)[2]
    for bad in ({"from": "2026-11"}, {"from": "2027-12"}, {"from": "no"}, {"months": 12, "from": "2027-02"}):
        for path in ("reports", "reports/shortages"):
            assert c.get(f"/api/{path}", {"months": 1} | bad).status_code == 400, bad
        answer = post(c, "/api/reports/shortages.xlsx", revision=r["revision"], rows=[], columns=["code"],
                      **({"months": 1} | bad))  # fmt: skip
        assert answer.status_code == 400


def test_t110_who_asks_is_who_starts_in_these_months(c):
    use(
        [order("MO/1", day(5), 5, product="[A] One"), order("MO/2", day(5, 3, 2027), 5, product="[B] Two")],
        [stock(0)], references=[Reference("A", "SEC-A", "TX"), Reference("B", "SEC-B", "TX")],
    )  # fmt: skip
    who = lambda **asked: {  # noqa: E731
        x["sec"] for r in [get(c, "reports/shortages", **asked)] for i in r["rows"][0]["asks"] for x in [r["asks"][i]]
    }
    assert who(months=1) == {"SEC-A"} and who(months=6) == {"SEC-A", "SEC-B"}
    assert who(months=1, **{"from": "2027-03"}) == {"SEC-B"}


def test_t110_i02_an_older_plan_is_told_to_read_again(c):
    small()
    now = get(c, "revision")["revision"]
    for r in REPORTS:
        assert c.get(f"/api/reports/{r.id}", {"revision": now - 1}).json()["code"] == "stale"
        answer = post(c, f"/api/reports/{r.id}.xlsx", revision=now - 1, months=6, rows=[], columns=["code"])
        assert (answer.status_code, answer.json()["code"]) == (409, "stale")
    assert c.get("/api/reports", {"revision": now - 1}).status_code == 409


def test_t110_a_file_that_is_taken_stays_written_down_with_its_plan_period_and_filter(c):
    small()
    now = get(c, "revision")["revision"]
    workbook(c, "shortages", {"months": 2, "from": "2027-02"}, shown="Category: Wire")
    e = Event.objects.latest("pk")
    assert (e.what, e.who, e.target) == ("exported", "planner", "report-shortages")
    assert e.detail == {
        "report": "Monthly shortages", "revision": now, "rows": 2, "shown": "Category: Wire",
        "period": "Feb 2027 to Mar 2027",
    }  # fmt: skip


def test_t110_every_report_is_declared_whole(c):
    small()
    ids = [r.id for r in REPORTS]
    assert len(set(ids)) == len(ids) and {r.of for r in REPORTS} <= {"", *ids}
    for r in REPORTS:
        said = get(c, f"reports/{r.id}", months=6)
        there = {x["id"] for x in said["columns"]}
        assert {f.id for f in r.filters if not f.asks} | {g.id for g in r.groups} <= there
        assert "end" not in {f.id for f in r.filters}  # the name of the month end in the address
        # A month end is not judged in the words of the page, or in one that Nexus does not know.
        for x in said["columns"]:
            assert x["kind"] in ("text", "number", "date", "month") and x["head"] and x["width"] >= 50
        for x in r.columns:
            assert not isinstance(x.under, Under) or x.under.means.endswith(".")
        assert all(head and words.endswith((".", "”")) for head, words in (*r.notes, *r.later)), r.id
    states = {x["state"] for x in table(c, "shortages", months=6)}
    assert states <= {", ".join(x) for x in [[a] for a in CONDITIONS.values()]} | {
        f"{a}, {b}" for a in CONDITIONS.values() for b in CONDITIONS.values()
    }
