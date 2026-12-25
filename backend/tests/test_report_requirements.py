"""Requirements (T111, R050; p19, p23): each component line once, held against the panel of its order and that of its
material over made-up plans and once at the size of the plant; what the server searches, filters, sorts and counts
against a slow and simple copy of what a page does; and the file that is written row by row."""

import io
import random
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal

import openpyxl
import psycopg
import pytest
from django.db import connection

from engine.model import Reference
from planning.excel import UNCONFIRMED, UNKNOWN, Column, Sheet, long_workbook, workbook
from planning.lists_excel import STATE, UNITS, WHY
from planning.models import Event, Finding, Material, Need, Order, Receipt, Site
from planning.reports import LONG_FILE, PART, SAME
from planning.reports.frame import Ask, Source
from planning.reports.requirements import REQUIREMENTS, Lines, _signs
from planning.search import wanted
from planning.web import BETWEEN
from tests.make import day, line, order, receipt, stock
from tests.test_buying import NOV, clock, keep, use  # noqa: F401
from tests.test_left_out import BOLT, bolts, exclude
from tests.test_reports import get, in_time
from tests.test_reports_all import in_use, of_the_plant, period, plant_in_use  # noqa: F401
from tests.test_server import person, post, publish

pytestmark = pytest.mark.django_db
AT = "reports/requirements"
FIGURES = ("stock", "late", "dated", "uncovered")


@pytest.fixture
def c():
    return person()


def rows_of(said):
    """By the names of the columns, with what stands under a cell as `ref_`, and the row as it was sent as `_`."""
    ids = [x["id"] for x in said["columns"]]
    return [
        dict(zip(ids, x["cells"], strict=True)) | {f"{k}_": v for k, v in x.get("under", {}).items()} | {"_": x}
        for x in said["rows"]
    ]


def every(c, **asked):
    """All its pages, one after the other."""
    out, page = [], 1
    while len(got := rows_of(said := get(c, AT, page=page, **asked))) and page < 1000:
        out += got
        page += 1
        if len(out) >= said["long"]["total"]:
            break
    assert len(out) == said["long"]["total"]
    return out


def opened(answer):
    assert answer.status_code == 200, answer.content[:300]
    book = openpyxl.load_workbook(io.BytesIO(answer.content))
    assert book.sheetnames == ["Data", "Sources", "Report Notes"]
    named = [[dict(zip(heads, x, strict=True)) for x in rows] for heads, *rows in (book["Data"].values, book["Sources"].values)]  # fmt: skip
    return *named, {k: v for k, v in book["Report Notes"].values if k}


def file(c, asked, **ask):
    said = get(c, AT, **asked)
    columns = [x["id"] for x in said["columns"]]
    return opened(post(c, f"/api/{AT}.xlsx", revision=said["revision"], columns=columns, ask=ask, shown="", **asked))


# ------------------------------------------------------------------ C5: the figures of its pages


def held_against_its_pages(c, asked) -> Counter:
    seen = Counter()
    rows = every(c, **asked)
    assert len({x["_"]["key"] for x in rows}) == len(rows)  # none stands twice (p19)
    orders = [x for x in get(c, "orders", **asked)["rows"] if x["start"]]
    turn = {x["ref"]: i for i, x in enumerate(orders)}
    # In the order of MO Readiness, and in that of the file under each.
    assert [(turn[x["ref"]], x["_"]["key"]) for x in rows] == sorted((turn[x["ref"]], x["_"]["key"]) for x in rows)
    of_order = defaultdict(dict)
    for x in rows:
        of_order[x["ref"]][x["_"]["key"]] = x
    for o in orders:
        panel = {x["row"]: x for x in get(c, f"orders/{o['n']}")["lines"] if not x["via"]}
        seen["excluded"] += bool(o["leftOut"])
        assert panel.keys() == of_order[o["ref"]].keys(), o["ref"]
        for row, theirs in panel.items():
            x = of_order[o["ref"]][row]
            assert (x["code"], x["name"], x["uom"]) == (theirs["code"], theirs["name"], theirs["uom"])
            names = ("need", "stock", "overdue", "dated", "missing")
            assert [x[k] for k in ("qty", *FIGURES)] == [theirs[k] for k in names], (o["ref"], row)
            assert (x["sec"], x["start"], x["ref_"]) == (o["sec"] or "No SEC item", o["start"], row)
            if theirs["check"]:
                assert x.get("state_"), theirs  # the words why
                seen["to check"] += 1
            seen["taken off"] += bool(x.get("qty_"))
            seen["not known"] += x["stock"] is None
            assert (x["stock"] is None) == all(x[k] is None for k in (*FIGURES, "gap"))
    # And Material Plan says the same of the gap on the day of the Start.
    of_material = defaultdict(dict)
    for x in rows:
        of_material[x["code"], x["uom"]][x["_"]["key"]] = x
    for m in get(c, "materials", **asked)["rows"]:
        for need in get(c, f"materials/{m['n']}", **asked)["needs"]:
            x = of_material[m["code"], m["uom"]][need["n"]]
            assert (x["gap"], x["state"]) == (need["gapAtStart"], STATE[need["status"]])
            seen["gap"] += bool(x["gap"])
    seen["rows"] += len(rows)
    return seen


def test_t111_c5_every_line_is_that_of_the_panel_of_its_order_and_of_its_material_over_many_plans(c):
    seen = Counter()
    for seed in range(40):
        in_use(seed)
        seen += held_against_its_pages(c, period(seed))
    assert min(seen[k] for k in ("to check", "excluded", "taken off", "not known", "gap")) >= 5, seen


def test_t111_r050_the_shares_add_up_to_the_need_to_the_last_decimal_and_no_delivery_gives_more_than_it_has(c):
    seen = Counter()
    for seed in range(60):
        batch, _ = in_use(seed)
        lines = Lines(Source(batch, 12), Ask())
        given: dict[int, Decimal] = defaultdict(Decimal)
        found = list(lines.all())
        dated = set(Order.objects.filter(batch=batch).exclude(start=None).values_list("n", flat=True))
        needs = Need.objects.filter(batch=batch, order_n__in=dated)
        left_out = Material.objects.filter(batch=batch, excluded=True).values("n")
        assert len(found) == lines.count == needs.exclude(material_n__in=left_out).count()
        for x in found:
            of = x["line"]
            if x["unknown"]:
                assert REQUIREMENTS.columns[9].of(x) is UNKNOWN
                continue
            assert of.from_stock + of.from_overdue + of.from_dated + of.uncovered == of.qty
            late = sum((q for q, r in x["takes"] if r.overdue), Decimal(0))
            assert (late, sum((q for q, _ in x["takes"]), Decimal(0))) == (
                of.from_overdue,
                of.from_overdue + of.from_dated,
            )
            for q, r in x["takes"]:
                given[r.n] += q
                seen["late" if r.overdue else "dated"] += 1
                seen["two of one"] += len(x["takes"]) > 1
        for r in Receipt.objects.filter(batch=batch, n__in=given):
            assert r.counted and given[r.n] <= r.qty and given[r.n] + r.left == r.qty
    assert min(seen.values()) >= 10 and len(seen) == 3, seen


# ------------------------------------------------------------------ small ones, line by line


def small():
    return use(
        [
            order("MO/10", day(20), line(40, "WIRE", row=70), line(3, "BOLT", "PC", row=71), product="[A] One"),
            order("MO/9", day(9, 2, 2027), line(5, "WIRE", row=60), line(2, "NOWHERE", row=61), product="[B] Two"),
            order("MO/1", None, line(1, "WIRE", row=80)),
        ],
        [stock(12, code="WIRE"), stock(9, code="BOLT", uom="PC")],
        [receipt(8, NOV, "WIRE", ref="IN/7"), receipt(15, day(5, 1, 2027), "WIRE", ref="IN/8")],
        references=[Reference("A", "SEC-A", "TX"), Reference("B", "SEC-B", "TX")],
    )


def test_t111_r050_the_example_one_row_and_its_deliveries_by_name(c):
    """Needs 40: stock 12, late 8, dated 15, uncovered 5."""
    small()
    first, *_ = rows_of(said := get(c, AT, months=6))
    assert [first[k] for k in ("ref", "ref_", "code", "qty", *FIGURES)] == ["MO/10", 70, "WIRE", 40, 12, 8, 15, 5]
    assert first["gap"] == 28  # on the day of the Start only the stock is there
    assert first["deliveries"] == "PO-01: 8, PO-01: 15" and first["state"] == "Uncovered Shortage"
    detail = first["_"]["detail"]
    assert [(x["from"], x["qty"]) for x in detail] == [("stock", 12), ("late", 8), ("dated", 15), ("nothing", 5)]
    lots = {x.ref: x for x in Receipt.objects.filter(batch=Site.objects.get().active)}
    for x, ref in ((detail[1], "IN/7"), (detail[2], "IN/8")):  # C4: each names its transfer and its row
        assert (x["transfer"], x["row"], x["po"], x["supplier"]) == (ref, lots[ref].n, "PO-01", "Test Vendor")
        assert x["due"] == lots[ref].scheduled.isoformat()
    assert detail[1]["usable"] is None and detail[2]["usable"] == lots["IN/8"].usable.isoformat()
    assert said["long"]["said"] == "1 order without a Start is not here: nobody knows when it needs its materials."
    data, sources, notes = file(c, {"months": 6})
    assert [(x["Order"], x["Source Row"], x["Transfer"], x["Quantity"], x["Late or Dated"]) for x in sources] == [
        ("MO/10", 70, "IN/7", 8, "Late, no date"), ("MO/10", 70, "IN/8", 15, "Dated"),
    ]  # fmt: skip
    assert [x["Usable From"] and str(x["Usable From"])[:10] for x in sources] == ["unknown", detail[2]["usable"]]
    assert len(data) == 4 and notes["Not here"] == said["long"]["said"] and notes["Adding up"] == UNITS
    assert notes["Figures"] == SAME.format(f"“{REQUIREMENTS.page}”") and notes["One row"] == f"{REQUIREMENTS.one}."


def test_t111_a_material_that_has_to_be_checked_has_no_quantities_and_the_words_why(c):
    small()
    (x,) = [x for x in every(c, months=6) if x["code"] == "NOWHERE"]
    assert x["qty"] == 2 and [x[k] for k in (*FIGURES, "gap")] == [None] * 5
    assert (x["state"], x["state_"]) == ("Data Issue", WHY["no_stock"]) and x["_"]["detail"] == []
    data, _, _ = file(c, {"months": 6})
    (x,) = [x for x in data if x["Material"] == "NOWHERE"]
    assert (x["From stock"], x["Uncovered"], x["Gap at Start"], x["Why"]) == (
        "unknown",
        "unknown",
        "unknown",
        WHY["no_stock"],
    )


def test_t111_a_line_that_cannot_be_read_is_a_line_all_the_same(c):
    b = use(
        [order("MO/1", day(20), line(4, "WIRE", row=70), line(None, "WIRE", row=71), line(2, "BOLT", "", row=72)),
         order("MO/2", None, line(None, "WIRE", row=73))],
        [stock(12, code="WIRE")],
    )  # fmt: skip
    assert Finding.objects.filter(batch=b, kind__in=("no_quantity", "no_unit")).count() == 3
    rows = every(c, months=6)
    assert [(x["ref_"], x["code"], x["qty"], x["stock"], x.get("state_")) for x in rows] == [
        (70, "WIRE", 4, None if rows[0]["stock"] is None else 4, rows[0].get("state_")),
        (71, "WIRE", None, None, "It lacks its quantity"),
        (72, "BOLT", None, None, "It lacks its unit"),
    ]
    assert {x["state"] for x in rows[1:]} == {"Data Issue"}
    assert [x["ref_"] for x in every(c, months=6, q="lacks bolt")] == [72]
    assert [x["ref_"] for x in every(c, months=6, sort="-code")] == [70, 71, 72]
    assert get(c, "reports", months=6)["reports"][2]["rows"] == 3
    assert [x["Needs"] for x in file(c, {"months": 6})[0]] == [4, "unknown", "unknown"]


def test_t111_r042_no_line_of_an_excluded_material_is_there_and_every_other_one_stays(c):
    publish(c, bolts())
    before = [x["_"] for x in every(c, months=6) if x["code"] != BOLT[0]]
    exclude(c, BOLT)
    assert before and [x["_"] for x in every(c, months=6)] == before


def test_t111_a_late_delivery_is_said_in_the_words_of_c24(c):
    use([order("MO/1", day(20), line(5, "WIRE"))], [stock(0, code="WIRE")], [receipt(9, NOV, "WIRE")])
    (x,) = every(c, months=6)
    assert (x["state"], x["state_"], x["late"], x["gap"]) == ("Data Issue", UNCONFIRMED, 5, 5)


# ------------------------------------------------------------------ what the page does itself with every other report


def as_a_page(rows, columns, q="", sort="", by="", **chosen):
    """`rowsOf` of ReportsView.tsx and `shown` of table.ts, slowly and simply."""
    kinds = {x["id"]: x["kind"] for x in columns}
    fits = wanted(q)
    texts = [k for k, kind in kinds.items() if kind == "text"]
    left = [x for x in rows if all(x[k] in v.split(BETWEEN) for k, v in chosen.items())]
    left = [x for x in left if fits(*(str(x[k]) for k in texts), x.get("state_", ""))]
    for key in reversed([k for k in sort.split(",") if k]):
        name, desc = key.removeprefix("-"), key.startswith("-")
        said = [x for x in left if x[name] not in (None, "")]
        said.sort(key=(lambda x, k=name: _signs(x[k]) if kinds[k] == "text" else x[k]), reverse=desc)
        if desc:  # those that are the same keep the turn they had
            same = defaultdict(list)
            for x in left:
                same[str(x[name]).casefold()].append(x)
            said = [y for key in dict.fromkeys(str(x[name]).casefold() for x in said) for y in same[key]]
        left = said + [x for x in left if x[name] in (None, "")]
    if by:
        turn = list(STATE.values()).index if by == "state" else _signs
        left.sort(key=lambda x: turn(x[by]))
    return left


def test_t111_the_server_searches_filters_sorts_and_counts_as_a_page_does(c):
    seen = Counter()
    for seed in range(30):
        batch, _ = in_use(seed)
        for i, o in enumerate(Order.objects.filter(batch=batch)):  # so that there is something to choose
            Order.objects.filter(pk=o.pk).update(sec=["", "2A", "10a", "2a"][i % 4], group=["", "TX", "Dry"][i % 3])
        r, asked = random.Random(f"T111 {seed}"), period(seed)
        columns, all_ = get(c, AT, **asked)["columns"], every(c, **asked)
        choices = get(c, AT, **asked)["long"]["choices"]
        for name in ("state", "category", "group", "sec"):
            assert set(choices[name]) == {x[name] for x in all_}, name
        sorts = [x["id"] for x in columns if x["sorts"]]
        assert set(sorts) == {x["id"] for x in columns} - {"deliveries"}
        for _ in range(12):
            keys = [r.choice(["", "-"]) + k for k in r.sample(sorts, r.randint(0, 3))]
            ask = {"sort": ",".join(keys), "by": r.choice(["", "", "state", "code", "category"])}
            ask["q"] = r.choice(
                ["", "", "rm-01", "RM kg", "po-01", "uncovered", "mo/2", "2a", "wire data", "not stock file", "xx"]
            )
            for name in ("state", "category", "group", "sec"):
                if choices[name] and r.random() < 0.2:
                    some = r.sample(choices[name], min(r.choice([1, 1, 2, 3]), len(choices[name])))
                    ask[name] = BETWEEN.join(some)
                    seen["several"] += len(some) > 1
            got = every(c, **asked, **ask)
            assert [x["_"]["key"] for x in got] == [x["_"]["key"] for x in as_a_page(all_, columns, **ask)], (seed, ask)
            seen["some"] += 0 < len(got) < len(all_)
            seen["none"] += not got
            heads = get(c, AT, **asked, **ask)["long"]["groups"]
            assert heads == (dict(Counter(x[ask["by"]] for x in got)) if ask["by"] else {})
            assert list(heads) == list(dict.fromkeys(x[ask["by"]] for x in got if ask["by"]))
            if seen["files"] < 25:  # what Excel gets is what the page shows
                data, sources, notes = file(c, asked, **ask)
                assert [x["Source Row"] for x in data] == [x["ref_"] for x in got] and notes["Rows"] == str(len(got))
                assert len(sources) == sum(x["from"] in ("late", "dated") for y in got for x in y["_"]["detail"])
                seen["files"] += 1
    assert min(seen.values()) >= 20, seen


def test_t111_the_sec_items_are_those_of_the_product_group_that_is_chosen(c):
    small()
    Order.objects.filter(ref="MO/9").update(group="DRY")
    choices = get(c, AT, months=6, group="DRY")["long"]["choices"]
    assert choices["sec"] == ["SEC-B"] and set(choices["group"]) == {"DRY", "TX"}
    both = get(c, AT, months=6, group=BETWEEN.join(["DRY", "TX"]))["long"]["choices"]
    assert both == get(c, AT, months=6)["long"]["choices"] and len(both["sec"]) == 2


def test_t111_what_cannot_be_asked_is_refused_and_an_older_plan_is_told_to_read_again(c):
    small()
    now = get(c, "revision")["revision"]
    for bad in ({"sort": "nothing"}, {"sort": "qty,-qty"}, {"sort": "deliveries"}, {"by": "ref"}, {"page": 0},
                {"page": "x"}, {"q": "x" * 201}, {"group": "x" * 4001}):  # fmt: skip
        assert c.get(f"/api/{AT}", {"months": 6} | bad).status_code == 400, bad
        if "page" not in bad:
            asked = {"revision": now, "months": 6, "columns": ["ref"], "ask": bad}
            assert post(c, f"/api/{AT}.xlsx", **asked).status_code == 400, bad
    for ask in (None, [], {"q": 5}, {"state": ["x"]}):
        assert post(c, f"/api/{AT}.xlsx", revision=now, months=6, columns=["ref"], ask=ask).status_code == 400
    assert rows_of(get(c, AT, months=6, page=9)) == []  # behind the last one there is nothing
    assert every(c, months=6, state="No such state") == [] and every(c, months=6, category="'; --") == []
    assert c.get(f"/api/{AT}", {"revision": now - 1}).status_code == 409


# ------------------------------------------------------------------ the file


def test_t111_a_second_large_file_is_asked_to_wait(c):
    small()
    now = get(c, "revision")["revision"]
    asked = {"revision": now, "months": 6, "columns": ["ref"], "ask": {}}
    s = connection.settings_dict
    with psycopg.connect(
        host=s["HOST"], port=s["PORT"], dbname=s["NAME"], user=s["USER"], password=s["PASSWORD"]
    ) as other:
        other.execute("SELECT pg_advisory_xact_lock(%s)", [LONG_FILE])
        answer = post(c, f"/api/{AT}.xlsx", **asked)
        assert (answer.status_code, answer.json()["code"]) == (429, "wait")
        assert get(c, AT, months=6)["long"]["total"] == 4  # the page goes on
    assert post(c, f"/api/{AT}.xlsx", **asked).status_code == 200
    e = Event.objects.latest("pk")
    assert (e.what, e.target, e.detail["rows"], e.detail["shown"]) == ("exported", "report-requirements", 4, "All rows")


def test_t111_a_file_written_row_by_row_is_the_one_the_library_writes():
    """Every kind of cell, and texts that XML has another meaning for."""
    r = random.Random(111)
    odd = [
        '<a> & "b"',
        " before and after ",
        "two\nlines",
        "\x07bell",
        "_x0041_",
        "العربية",
        "=1+1",
        "0012",
        "\r",
        "x" * 300,
    ]
    values = [None, "", UNKNOWN, Decimal("12"), Decimal("-3.250"), Decimal("0.1234567890123456789"), 0, 7.5,
              Decimal("123456789.01"), date(2026, 12, 25), date(1999, 2, 28), *odd]  # fmt: skip
    columns = [Column(f"Head {i}", 10 + i, month=i % 5 == 0) for i in range(29)]
    rows = [[r.choice(values) for _ in columns] for _ in range(1200)]
    site = Site(revision=3)
    notes = [("One", "note")]
    theirs = openpyxl.load_workbook(io.BytesIO(workbook("Test", site, columns, rows, notes)))
    sheets = [Sheet("Data", columns, iter(rows), len(rows)), Sheet("Beside", columns[:2], [], 0)]
    ours = openpyxl.load_workbook(io.BytesIO(long_workbook("Test", site, sheets, notes)))
    assert ours.sheetnames == ["Data", "Beside", "Report Notes"]
    a, b = theirs["Data"], ours["Data"]
    assert (a.dimensions, a.freeze_panes, a.auto_filter.ref) == (b.dimensions, b.freeze_panes, b.auto_filter.ref)
    # openpyxl reads `_x0041_` back in the one way of writing a text and not in the other. Excel does in both.

    def looks(x):
        return (
            str(x.value).replace("_x005F_", "_"),
            x.data_type,
            x.number_format,
            x.font.color and x.font.color.rgb,
            x.alignment.horizontal,
        )

    differ = [
        (looks(x), looks(y))
        for p, q in zip(a.rows, b.rows, strict=True)
        for x, y in zip(p, q, strict=True)
        if looks(x) != looks(y)
    ]
    assert not differ, set(map(str, differ))
    assert {k: v.width for k, v in a.column_dimensions.items()} == {k: v.width for k, v in b.column_dimensions.items()}
    assert len(list(ours["Beside"].rows)) == 1 and ours["Report Notes"]["B1"].value == "note"
    assert ours["Beside"].dimensions == "A1:B1"


def test_t111_no_row_is_held_while_the_file_is_written():
    """The rows are asked for as they are written: never more of them at once than are compressed together."""
    alive = highest = 0

    class Cell(str):
        def __new__(cls, text):
            nonlocal alive, highest
            alive += 1
            highest = max(highest, alive)
            return super().__new__(cls, text)

        def __del__(self):
            nonlocal alive
            alive -= 1

    rows = ([Cell(f"row {i}")] for i in range(5000))
    long_workbook("Test", Site(revision=1), [Sheet("Data", [Column("One")], rows, 5000)], [])
    assert highest <= 3 and alive <= 1


def test_t111_at_the_size_of_the_plant_a_page_within_2_seconds_and_the_file_within_30(c, of_the_plant):  # noqa: F811
    batch = plant_in_use(of_the_plant)
    needs = Need.objects.filter(batch=batch).count()
    assert needs > 100_000
    for ask in ({}, {"page": 300}, {"sort": "-qty,code"}, {"by": "code"}, {"q": "copper po"}):
        said = in_time(lambda ask=ask: get(c, AT, months=12, **ask), 2)
        assert len(said["rows"]) in (PART, said["long"]["total"])
    everything = in_time(lambda: get(c, AT, months=12), 2)
    asked = {"revision": said["revision"], "months": 12, "columns": [x["id"] for x in said["columns"]], "ask": {}}
    answer = in_time(lambda: post(c, f"/api/{AT}.xlsx", **asked), 30)
    assert answer.status_code == 200
    data = openpyxl.load_workbook(io.BytesIO(answer.content), read_only=True)["Data"]
    rows = list(data.iter_rows(min_row=2, max_col=2, values_only=True))
    assert len(set(rows)) == len(rows) == everything["long"]["total"] > 100_000
    assert rows[:PART] == [(x["ref"], x["ref_"]) for x in rows_of(everything)]
