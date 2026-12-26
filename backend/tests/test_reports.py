"""The reports (T089, R048): each figure is held against the answer of its page, over made-up plans and over the
plant-sized sample; one test for each line of “Done when”, and C5, C32, C42, C46, A9, A40, I05, p19, p20 on them."""

import io
import random
import time
from collections import Counter
from datetime import date, datetime

import openpyxl
import pytest

from engine.model import Reference
from engine.workbooks import Upload, read_batch
from planning import bulk
from planning.lists_excel import NO_GROUP, NO_SEC, ORIGIN, STATE, UNITS, WHY
from planning.models import BATCH_TABLES, Event, Receipt, Site
from planning.reports import REPORTS, SAME
from planning.store import lines
from tests.make import CUTOFF, WIRE, day, line, order, receipt, stock
from tests.test_buying import NOV, clock, keep, use  # noqa: F401
from tests.test_left_out import BOLT, bolts, exclude
from tests.test_pairs import approve, two
from tests.test_server import person, post, publish
from tests.test_steps import by, made_up
from tools.sample import plant, write

pytestmark = pytest.mark.django_db
SOON = "as soon as possible"


@pytest.fixture
def c():
    return person()


def get(c, path, **asked):
    r = c.get(f"/api/{path}", asked)
    assert r.status_code == 200, r.json()
    return unpacked(r.json())


def unpacked(said):
    """The rows of a report with their texts in them, as the page reads them (`report` in frontend/src/api/reports.ts)."""
    if "texts" in said:
        texts = said.pop("texts")
        assert len(set(texts)) == len(texts)
        kinds = [x["kind"] for x in said["columns"]]
        for x in said["rows"]:
            x["opens"], x["asks"] = texts[x["opens"]], x.get("asks", [])
            x["cells"] = [
                v if k == "number" or v in ("", None) else texts[v] for k, v in zip(kinds, x["cells"], strict=True)
            ]
    return said


def rows_of(c, name, months=6):
    """The rows of a report by the names of its columns, each with its key."""
    r = get(c, f"reports/{name}", months=months)
    ids = [x["id"] for x in r["columns"]]
    return [dict(zip(ids, x["cells"], strict=True)) | {"_": x} for x in r["rows"]]


def file(c, name, months=6, **asked):
    """The file as Excel opens it: its heads, its rows and its notes."""
    r = get(c, f"reports/{name}", months=months)
    asked = {
        "revision": get(c, "revision")["revision"], "months": months, "rows": [x["key"] for x in r["rows"]],
        "columns": [x["id"] for x in r["columns"]], "shown": "All",
    } | asked  # fmt: skip
    answer = post(c, f"/api/reports/{name}.xlsx", **asked)
    assert answer.status_code == 200, answer.content[:300]
    book = openpyxl.load_workbook(io.BytesIO(answer.content))
    assert book.sheetnames == ["Data", "Report Notes"]  # p20
    heads, *rows = book["Data"].values
    notes = [(k, v) for k, v in book["Report Notes"].values if k]
    return heads, rows, notes


def held_against_its_page(c, months):
    """Every figure of the three reports beside the one of its page. Gives how often each thing was seen."""
    seen = Counter()
    listed = {x["code"] + "|" + x["uom"]: x for x in get(c, "materials", months=months)["rows"]}
    bought = get(c, "buying", months=months)
    orders = get(c, "orders", months=months)["rows"]
    asks = get(c, "shortages", months=months)
    who = {x["n"]: x["asks"] for x in asks["rows"]}

    page = [x for x in bought["actions"] if x["action"] == "purchase"]
    report = rows_of(c, "buy", months)
    assert [x["_"]["key"] for x in report] == [x["key"] for x in page]
    for x, p in zip(report, page, strict=True):
        m = listed[f"{p['code']}|{p['uom']}"]
        assert x == {
            "category": m["category"], "code": p["code"], "name": p["name"], "qty": p["qty"],
            "uom": p["uom"], "target": p["target"] or SOON, "first": p["first"], "orders": p["orders"],
            "held": m["held"], "supplier": "Unassigned", "_": x["_"],
        }  # fmt: skip
        assert x["_"]["asks"] == who.get(p["n"], []) and x["_"]["opens"] == f"{p['code']}|{p['uom']}"
        assert x["_"].get("under") == ({"qty": p["off"]} if "off" in p else None)
        seen["buy"] += 1
        seen["soon"] += x["target"] == SOON
        seen["held not known"] += x["held"] is None

    in_file = dict(Receipt.objects.filter(batch=Site.objects.get().active).values_list("n", "category"))
    page = [x for x in bought["actions"] if x["action"] == "late"]
    report = rows_of(c, "late", months)
    assert [x["_"]["key"] for x in report] == [x["key"] for x in page]
    for x, p in zip(report, page, strict=True):
        m = listed.get(f"{p['code']}|{p['uom']}")
        assert x == {
            "supplier": p["supplier"], "origin": ORIGIN[p["origin"]], "country": p["country"] or "Country not named",
            "po": p["po"] or None, "transfer": p["transfer"] or None, "row": p["row"], "code": p["code"],
            "name": p["name"], "open": p["open"], "qty": p["qty"], "uom": p["uom"], "due": p["due"], "days": p["days"],
            "category": m["category"] if m else in_file[p["row"]] or "Not known", "_": x["_"],
        }  # fmt: skip
        assert x["_"]["opens"] == p["supplierKey"] and x["_"]["asks"] == who.get(p["n"], [])
        seen["late"] += 1
        seen["late, no order asks"] += m is None or p["qty"] == 0
        seen["share not known"] += p["qty"] is None

    report = rows_of(c, "readiness", months)
    assert [x["_"]["key"] for x in report] == [x["n"] for x in orders]
    for x, o in zip(report, orders, strict=True):
        none, first = o["status"] == "none", o["held"][0] if o["held"] else None
        assert x == {
            "state": STATE[o["status"]], "ref": o["ref"], "product": o["product"], "soLine": o["soLine"],
            "sec": o["sec"] or NO_SEC, "group": o["group"] or NO_GROUP, "start": o["start"],
            "ready": "" if none else o["ready"], "late": "" if none else o["lateDays"], "held": len(o["held"]),
            "first": (first["material"] or WHY.get(first["cause"]) or "") if first else "",
            "leftOut": o["leftOut"], "row": o["n"], "_": x["_"],
        }  # fmt: skip
        assert x["_"]["opens"] == o["ref"]
        said = "Written twice with " + ", ".join(o["twiceWith"]) if o["why"] == "written_twice" else WHY.get(o["why"])
        assert x["_"].get("under") == ({"state": said} if none else None) and (said or not none)
        seen[o["status"]] += 1
    counts = {x["id"]: x["rows"] for x in get(c, "reports", months=months)["reports"]}
    assert counts["buy"] == bought["counts"]["purchase"]["rows"] and counts["late"] == bought["counts"]["late"]["rows"]
    assert counts["readiness"] == len(orders)
    return seen


def test_t089_c5_every_figure_is_that_of_its_page_over_many_made_up_plans(c):
    seen = Counter()
    for seed in range(80):
        keep(made_up(random.Random(seed)))
        for months in (3, 12) if seed % 4 == 0 else (6,):
            seen += held_against_its_page(c, months)
    assert min(seen[k] for k in ("buy", "soon", "late", "late, no order asks", "short", "ready")) >= 20, seen


def in_time(what, most=5):
    began = time.perf_counter()
    out = what()
    assert time.perf_counter() - began < most
    return out


def test_t089_c5_every_figure_is_that_of_its_page_on_the_plant_sized_sample_and_in_time(c, tmp_path):
    """A plan of the plant's size: rows and file each in under 5 seconds, also when nobody asked before. The file of a
    long one in under 30 (T111)."""
    when = date(2030, 1, 15)
    write(tmp_path, when, plant())
    inputs = read_batch([Upload(f.name, f.read_bytes()) for f in sorted(tmp_path.iterdir())], when).inputs
    keep(inputs)
    bulk.count(BATCH_TABLES)  # as the worker does after every upload (jobs.py)
    for r in REPORTS:
        lines.cache_clear()
        said = in_time(lambda r=r: get(c, f"reports/{r.id}", months=12))
        lines.cache_clear()
        asked = {"months": 12, "rows": [x["key"] for x in said["rows"]], "columns": [x["id"] for x in said["columns"]]}
        asked |= {"revision": said["revision"], "group": r.groups[0].id, "ask": {}, "shown": "All"}
        write_it = lambda r=r, asked=asked: post(c, f"/api/reports/{r.id}.xlsx", **asked)  # noqa: E731
        answer = in_time(write_it, 30 if r.long else 5)
        assert answer.status_code == 200, answer.content[:200]
    seen = held_against_its_page(c, 12)
    assert seen["buy"] > 50 and seen["late"] > 50 and seen["ready"] > 500, seen


# ------------------------------------------------------------ what each line of “Done when” says


def a_plan():
    """One to buy in two units, two late lines (one that no order asks for), three states and two SEC items."""
    return use(
        [
            order("MO/1", day(20), line(5, "BUY"), line(4, "SEAL", "PC"), product="[P-1] Panel"),
            order("MO/2", day(9), line(6, "LATE"), product="[P-2] Tank"),
            order("MO/3", day(12), line(1, "THERE"), product="[P-1] Panel"),
        ],
        [
            stock(4, held=3, code="BUY"), stock(0, code="SEAL", uom="PC"), stock(0, code="LATE", incoming=9),
            stock(5, code="THERE"),
        ],
        [by(receipt(9, NOV, "LATE"), "Hexley", po="PO-1", ref="IN/1"), by(receipt(2, day(1, 11), "NOBODY"), "Aldway")],
    )  # fmt: skip


def test_t089_p19_to_buy_what_it_says_and_that_nobody_has_it_yet(c):
    a_plan()
    kg, pc = sorted(rows_of(c, "buy"), key=lambda x: x["uom"])
    assert (kg["qty"], kg["uom"], pc["qty"], pc["uom"]) == (4, "KG", 4, "PC")  # C46: never one figure
    assert (kg["supplier"], kg["held"], pc["held"]) == ("Unassigned", 3, 0)  # A19: what is on hold did not count
    assert CUTOFF < date.fromisoformat(kg["target"]) < day(20) and kg["first"] == day(20).isoformat()


def test_t089_p18_every_late_delivery_is_there_also_one_that_no_order_asks_for(c):
    a_plan()
    late = {x["code"]: x for x in rows_of(c, "late")}
    assert set(late) == {"LATE", "NOBODY"}
    assert (late["LATE"]["open"], late["LATE"]["qty"], late["NOBODY"]["qty"]) == (9, 6, 0)
    assert late["NOBODY"]["category"] == WIRE and late["NOBODY"]["_"]["asks"] == []  # as its own file has it
    assert (late["LATE"]["po"], late["LATE"]["transfer"], late["NOBODY"]["po"]) == ("PO-1", "IN/1", None)


def test_t089_c42_those_of_an_excluded_material_are_not_there_and_the_notes_say_how_many(c):
    publish(c, bolts())
    assert [x["code"] for x in rows_of(c, "late")] == ["FB-1700"] and "FB-1700" in {
        x["code"] for x in rows_of(c, "buy")
    }
    exclude(c, BOLT)
    assert rows_of(c, "late") == [] and "FB-1700" not in {x["code"] for x in rows_of(c, "buy")}
    assert rows_of(c, "readiness")[0]["leftOut"] == 1
    said = dict(file(c, "late")[2])
    assert said["Excluded materials"].startswith("1. ") and "excluded material are not here" in said["Scope"]


def test_t089_r043_r046_an_order_without_material_lines_says_why_and_what_was_taken_off_is_marked(c):
    """As MO Readiness and Procurement do, on the page and in the file, and only where there is something to say."""
    publish(c, two())
    heads = [*file(c, "readiness")[0], *file(c, "buy")[0]]
    assert "Why No Material Lines" not in heads and "Taken Off, Written Twice" not in heads
    approve(c, 6)
    assert [x["_"].get("under") for x in rows_of(c, "readiness") if x["state"] == "No material lines"] == [
        {"state": "Written twice with P/MO/00001"}
    ]
    heads, rows, notes = file(c, "readiness", columns=["ref", "state", "product"])
    assert heads == ("Order", "State", "Why No Material Lines", "Product")
    assert {x[0]: x[2] for x in rows} == {
        "P/MO/00001": None, "P/PCON/00002": "Written twice with P/MO/00001", "P/MO/00003": None
    }  # fmt: skip
    assert "Column “Why No Material Lines”" in dict(notes)
    # The order 3 still lacks 4 KG, and these are 6 less than the files say.
    (buy,) = [x for x in rows_of(c, "buy") if x["code"] == "RM-01"]
    assert (buy["qty"], buy["_"]["under"]) == (4, {"qty": 6})
    said = {x["id"]: x.get("under") for x in get(c, "reports/buy", months=6)["columns"]}
    assert said["qty"]["says"] == "{} taken off" and [k for k, v in said.items() if v] == ["qty"]
    heads, rows, notes = file(c, "buy", columns=["code", "qty", "uom"])
    assert heads == ("Material", "Buy", "Taken Off, Written Twice", "Unit") and ("RM-01", 4, 6, "KG") in rows
    assert "Column “Taken Off, Written Twice”" in dict(notes)
    exclude(c, ("RM-01", "KG"))
    under = {x["ref"]: x["_"].get("under") for x in rows_of(c, "readiness")}
    assert under["P/MO/00003"] == {"state": "All its materials are excluded"}


def test_t089_i05_a_filter_takes_rows_away_and_changes_no_figure(c):
    """The page filters rows that it has; the file has those that it is told, with the figures they had."""
    a_plan()
    whole, all_rows, _ = file(c, "late")
    keys = [x["_"]["key"] for x in rows_of(c, "late")]
    heads, one, notes = file(c, "late", rows=keys[1:], shown="Supplier: Aldway")
    assert heads == whole and one == all_rows[1:]
    assert dict(notes)["Shown"] == "Supplier: Aldway" and "whole plant" in dict(notes)["Quantities"]


def test_t089_p20_the_file_is_the_page_its_rows_its_columns_and_how_many_a_group_has(c):
    a_plan()
    keys = [x["_"]["key"] for x in rows_of(c, "readiness")]
    heads, rows, notes = file(
        c, "readiness", rows=[keys[2], keys[0], keys[1]], columns=["ref", "group", "state", "late"], group="state"
    )
    assert heads == ("Order", "Product group", "State", "Days late")
    refs = {x["_"]["key"]: x["ref"] for x in rows_of(c, "readiness")}
    states = [x[2] for x in rows]
    assert len(rows) == 3 and states == sorted(states, key=states.index)  # those of a group stand together
    assert rows[0][0] == refs[keys[2]]  # and otherwise as somebody sorted them
    said = dict(notes)
    assert said["Grouped by"].startswith("State.") and said["Adding up"] == UNITS
    for x in set(states):
        n = states.count(x)
        assert said[f"State: {x}"] == f"{n} {'order' if n == 1 else 'orders'}"
    assert said["Report"] == "MO readiness" and said["Snapshot date"] == f"{CUTOFF:%d %b %Y}"
    assert said["Figures"] == SAME.format("“MO Readiness”") and {"Period", "Plan revision", "Shown", "Rows"} <= set(
        said
    )
    e = Event.objects.latest("pk")
    assert (e.what, e.target, e.who, e.detail["rows"]) == ("exported", "report-readiness", "planner", 3)
    assert dict(file(c, "buy")[2])["Grouped by"] == "Nothing"


def test_t089_a9_a40_what_is_not_known_is_never_zero_in_the_file_and_days_are_days(c):
    a_plan()
    heads, rows, _ = file(c, "buy")
    first = dict(zip(heads, rows[0], strict=True))
    assert first["First start"] == datetime(2026, 12, 20) and isinstance(first["Buy"], int | float)
    use([order("MO/1", day(5), 5), order("MO/2", None, 5)], [stock(None)], [receipt(4, NOV)])
    assert (rows_of(c, "late")[0]["qty"], rows_of(c, "late")[0]["open"]) == (None, 4)
    heads, (late,), _ = file(c, "late")
    assert dict(zip(heads, late, strict=True))["Counted for orders"] == "unknown"
    heads, rows, _ = file(c, "readiness", columns=["ref", "start", "ready"])
    assert ("MO/2", "unknown", "unknown") in rows


def test_t089_a_product_group_and_a_sec_item_of_who_asks_for_the_material(c):
    p1, p2 = "[P-1] Panel", "[P-2] Tank"
    use(
        [
            order("MO/1", day(5), line(5, "A"), product=p1),
            order("MO/2", day(5), line(5, "A"), line(1, "B"), product=p2),
        ],
        [stock(0, code="A"), stock(0, code="B")],
        references=[Reference("P-1", "SEC-1", "TX"), Reference("P-2", "SEC-2", "TANK")],
    )
    r = get(c, "reports/buy", months=6)
    shown = get(c, "shortages", months=6)
    assert r["asks"] == shown["asks"]
    pairs = {x["cells"][0]: {r["asks"][i]["sec"] for i in x["asks"]} for x in r["rows"]}
    assert pairs == {"A": {"SEC-1", "SEC-2"}, "B": {"SEC-2"}}


def test_t089_the_groups_follow_each_other_as_page_12_does_and_none_comes_last(c):
    a_plan()
    groups = {x["id"]: x["turn"] for x in get(c, "reports/readiness", months=6)["groups"]}
    words = list(STATE.values())
    assert groups["state"] == sorted(groups["state"], key=words.index) and len(groups["state"]) >= 2
    turn = {x["id"]: x["turn"] for x in get(c, "reports/late", months=6)["groups"]}
    assert turn["category"] == [WIRE]
    Receipt.objects.filter(code="NOBODY").update(category="")  # a file without it, or a plan of before
    turn = {x["id"]: x["turn"] for x in get(c, "reports/late", months=6)["groups"]}
    assert turn["category"] == [WIRE, "Not known"]
    assert turn["supplier"] == list(dict.fromkeys(x["supplier"] for x in rows_of(c, "late")))


def test_t089_what_is_refused(c):
    a_plan()
    site = get(c, "revision")["revision"]
    keys = [x["_"]["key"] for x in rows_of(c, "buy")]
    good = {"revision": site, "months": 6, "rows": keys, "columns": ["code"], "shown": ""}

    def refused(status, name="buy", **asked):
        r = post(c, f"/api/reports/{name}.xlsx", **(good | asked))
        assert r.status_code == status, r.content[:200]

    refused(200)
    refused(404, "none")
    refused(409, revision=site - 1)  # I02
    for bad in ([], None, "code", ["none"], ["code", "code"], [1]):
        refused(400, columns=bad)
    for bad in (["none"], [*keys, keys[0]], None):
        refused(400, rows=bad)
    for bad in ("supplier", "none", 5, ["category"]):
        refused(400, group=bad)
    for months in (0, 13):
        refused(400, months=months)
        assert c.get("/api/reports/buy", {"months": months}).status_code == 400
    assert c.get("/api/reports/none", {"months": 6}).status_code == 404
    assert c.get("/api/reports/buy", {"months": 6, "revision": site - 1}).status_code == 409
    nobody = c.__class__(headers={"host": "localhost"})
    assert [nobody.get(f"/api/{p}").status_code for p in ("reports", "reports/buy")] == [401, 401]


def test_t089_a_reader_may_have_them_too(c):
    a_plan()
    reader = person("reader", publish=False)
    assert rows_of(reader, "buy") == rows_of(c, "buy") and file(reader, "buy")[1]


def test_t089_every_report_is_declared_whole():
    for r in REPORTS:
        ids = [x.id for x in r.columns]
        assert len(set(ids)) == len(ids) and len({x.head for x in r.columns}) == len(ids)
        assert all(f.asks or f.id in ids for f in r.filters) and all(g.id in ids for g in r.groups) and r.groups
        assert len({f.id for f in r.filters}) == len(r.filters)
        assert {x.kind for x in r.columns if x.id in {g.id for g in r.groups}} == {"text"}


def test_t114_a_page_of_the_release_before_gets_the_texts_in_their_places(c):
    """Two versions answer side by side at a release, and a tab may stay open longer."""
    a_plan()
    for r in REPORTS:
        plain = c.get(f"/api/reports/{r.id}", {"months": 6}).json()
        packed = c.get(f"/api/reports/{r.id}", {"months": 6, "packed": 1}).json()
        assert "texts" not in plain and "texts" in packed, r.id
        assert all("asks" in x and isinstance(x["opens"], str) for x in plain["rows"]), r.id
        assert plain == unpacked(packed), r.id
