"""What Ctrl and K finds on the server (T066): p17 and p18, and that a text is compared in one way everywhere."""

import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest
from django.test import Client
from django.utils.http import urlencode

from planning.models import Batch
from planning.search import fold, typed, wanted
from tests.make import day, fixture, order_row, receipt_row, stock_row
from tests.test_answers import written
from tests.test_server import fresh, person, publish  # noqa: F401

FRONT = Path(__file__).parents[2] / "frontend"


def find(c, q, status=200, revision=1):
    r = c.get(f"/api/find?{urlencode({'q': q, 'revision': revision})}")
    assert r.status_code == status, r.content[:300]
    return r.json()


def names(found, name="ref"):
    return [r[name] for r in found["rows"]]


def lot(ref, when, code, who, po, qty=1, uom="KG"):
    return receipt_row(ref, when, qty, code=code, uom=uom) | {"Contact": who, "Source Document": po}


def open_plan(**files):
    c = person()
    stock = [stock_row(code, 0) for code in ("RM-01", "WIRE", "ELSE")]
    publish(
        c,
        fixture(
            **{
                "stock": stock,
                "hold": [stock_row("RM-01", 0)],
                "receipts": [lot("IN/9", day(4), "ELSE", "Somebody", "PO-9")],
            }
            | files
        ),
    )
    return c


# ------------------------------------------------------------ what is found


@pytest.mark.django_db
def test_t066_part_of_a_number_is_enough_and_the_exact_one_stands_first():
    c = open_plan(orders=[order_row(f"P/MO/{n}", day(20), 1, so=f"S-{n}") for n in ("0112", "0012", "0120", "77")])
    d = find(c, "12")
    assert names(d["orders"]) == ["P/MO/0012", "P/MO/0112", "P/MO/0120"]
    assert d["orders"]["total"] == 3
    assert d["orders"]["rows"][0] == {"ref": "P/MO/0012", "sec": "TEST-01", "status": "short"}
    assert names(find(c, " s-012 ")["salesLines"], "name") == ["S-0120"]
    # Every word, in any order and any letters.
    assert names(find(c, "0112 mo")["orders"]) == ["P/MO/0112"] and names(find(c, "77 88")["orders"]) == []


@pytest.mark.django_db
def test_t066_what_was_typed_whole_stands_first_then_what_begins_with_it():
    c = open_plan(orders=[order_row(x, day(20), 1, so=x[-3:]) for x in ("1/12-7", "12-7/B", "12-7")])
    assert names(find(c, "12-7")["orders"]) == ["12-7", "12-7/B", "1/12-7"]


@pytest.mark.django_db
def test_t066_of_each_kind_there_are_eight_and_how_many_it_would_be():
    c = open_plan(
        orders=[order_row(f"P/MO/{n:03}", day(20), 1, so=f"S-{n:03}") for n in range(30)],
        stock=[stock_row("RM-01", 0), *(stock_row(f"MO-{n:03}", 1) for n in range(9))],
        receipts=[lot(f"IN/{n}", day(18), "RM-01", f"Mo {n:02}", f"MO-{n:02}") for n in range(12)],
    )
    d = find(c, "mo")
    assert names(d["orders"]) == [f"P/MO/{n:03}" for n in range(8)] and d["orders"]["total"] == 30
    totals = [(d[k]["total"], len(d[k]["rows"])) for k in ("idle", "suppliers", "purchaseOrders", "salesLines")]
    assert totals == [(9, 8), (12, 8), (12, 8), (0, 0)]


@pytest.mark.django_db
def test_t066_a_sales_line_and_a_sec_item_say_how_many_orders_and_which_period_shows_them():
    c = open_plan(
        orders=[
            order_row("P/MO/1", day(20), 1, so="S-1"),
            order_row("P/MO/2", day(10, 2, 2027), 1, so="S-1"),
            order_row("P/MO/3", day(10, 6, 2028), 1, so="S-1"),
            order_row("P/MO/4", day(10, 6, 2028), 1, so="S-2"),
            order_row("P/MO/5", None, 1, so="S-3"),
        ]
    )
    rows = find(c, "s-")["salesLines"]["rows"]
    assert rows == [
        {"name": "S-1", "orders": 2, "later": 1, "months": 3},
        {"name": "S-2", "orders": 0, "later": 1, "months": None},
        {"name": "S-3", "orders": 1, "later": 0, "months": 1},
    ]
    assert find(c, "test-01")["secs"]["rows"] == [{"name": "TEST-01", "orders": 3, "later": 2, "months": 3}]
    # The list of that period does hold them, and the one before it does not.
    held = [len(c.get(f"/api/orders?revision=1&months={m}").json()["rows"]) for m in (2, 3)]
    assert held == [2, 3]


@pytest.mark.django_db
def test_t066_a_delivery_leads_to_who_is_asked_for_something_or_to_its_material():
    c = open_plan(
        orders=[order_row("P/MO/1", day(20), 5), order_row("P/MO/2", day(20, 3, 2027), 5, code="WIRE")],
        stock=[stock_row("RM-01", 0, 5), stock_row("WIRE", 0, 5), stock_row("IDLE", 3, 2), stock_row("ELSE", 0, 1)],
        receipts=[
            lot("IN/1", day(28), "RM-01", "Dune Wire", "PO-01", 5),
            lot("IN/2", day(28, 3, 2027), "WIRE", "Dune Rope", "PO-02", 5),
            lot("IN/3", day(18), "IDLE", "Dune Idle", "PO-03", 2),
            lot("IN/4", day(18), "ELSE", "Dune Else", "PO-04", 1),
        ],
    )
    rows = {r["supplier"]: r for r in find(c, "dune")["suppliers"]["rows"]}
    assert list(rows) == ["Dune Else", "Dune Idle", "Dune Rope", "Dune Wire"]
    wire = {"code": "RM-01", "uom": "KG", "asked": True}
    assert rows["Dune Wire"] == {
        "key": "supplier:Dune Wire", "supplier": "Dune Wire", "months": 1, "material": wire, "materials": 1,
    }  # fmt: skip
    assert (rows["Dune Rope"]["months"], rows["Dune Rope"]["material"]["code"]) == (4, "WIRE")
    assert rows["Dune Idle"]["months"] is None
    assert rows["Dune Idle"]["material"] == {"code": "IDLE", "uom": "KG", "asked": False}
    (po,) = find(c, "po-01")["purchaseOrders"]["rows"]
    assert po == {"po": "PO-01"} | rows["Dune Wire"]
    # Procurement has a panel for exactly those who have a period, and in exactly that period.
    for r in rows.values():
        for months in (3, 4):
            asked = c.get("/api/buying/supplier", {"key": r["key"], "revision": 1, "months": months})
            calls = c.get("/api/buying", {"revision": 1, "months": months}).json()["calls"]
            there = bool(r["months"] and r["months"] <= months)
            assert (r["key"] in {x["key"] for x in calls}) == (asked.status_code == 200) == there, r


@pytest.mark.django_db
def test_t066_a_purchase_order_that_does_not_count_leads_to_its_material_and_not_to_a_panel_without_it():
    """Its supplier is asked for something else, and the panel of Procurement does not name it."""
    draft = lot("IN/2", day(18), "RM-01", "Dune", "PO-02", 5) | {"Status": "Draft"}
    c = open_plan(
        orders=[order_row("P/MO/1", day(20), 5)],
        receipts=[lot("IN/1", day(20, 11), "RM-01", "Dune", "PO-01", 5), draft],
        stock=[stock_row("RM-01", 0, 5), stock_row("ELSE", 0)],
    )
    po = {r["po"]: r for r in find(c, "po-0")["purchaseOrders"]["rows"]}
    assert (po["PO-01"]["months"], po["PO-02"]["months"]) == (1, None)
    assert po["PO-02"]["material"]["code"] == "RM-01"
    panel = c.get("/api/buying/supplier", {"key": "supplier:Dune", "revision": 1, "months": 1}).json()
    assert [d["po"] for d in panel["deliveries"]] == ["PO-01"]


@pytest.mark.django_db
def test_p17_t066_a_material_nobody_asks_for_is_found_with_its_stock_and_its_hold():
    c = open_plan(
        stock=[stock_row("RM-01", 0), stock_row("OLD-1", 12, free=1), stock_row("OLD-10", 3), stock_row("ELSE", 0)],
        hold=[stock_row("OLD-1", 4)],
        orders=[order_row("P/MO/1", day(20), 1)],
    )
    d = find(c, "old-1")
    assert d["idle"]["total"] == 2
    assert d["idle"]["rows"][0] == {
        "code": "OLD-1",
        "uom": "KG",
        "name": "Test wire",
        "onHand": 12,
        "held": 4,
        "excluded": False,
    }
    # By its name too, and what is asked for is not among them: the page has that itself.
    assert names(find(c, "wire")["idle"], "code") == ["ELSE", "OLD-1", "OLD-10"]
    # The list of Material Explorer finds the same.
    assert c.get("/api/materials/idle?revision=1&q=old-1").json()["rows"] == d["idle"]["rows"]


@pytest.mark.django_db
def test_t066_another_plan_a_letter_alone_and_nobody_signed_in():
    c = open_plan(orders=[order_row("P/MO/1", day(20), 1)])
    assert find(c, "mo", status=409, revision=0)["code"] == "stale"
    for q in ("", " ", "m", " m "):
        assert find(c, q, status=400)["code"] == "bad_request"
    empty = find(c, "nothing at all")
    kinds = ("orders", "salesLines", "secs", "purchaseOrders", "suppliers", "idle")
    assert [empty[k] for k in kinds] == [{"total": 0, "rows": []}] * 6
    assert Client(headers={"host": "localhost"}).get("/api/find?q=mo&revision=1").status_code == 401
    assert c.post("/api/find?q=mo&revision=1").status_code == 405
    Batch.objects.update(rules=0)
    assert find(c, "mo", status=409)["code"] == "steps_pending"


# ------------------------------------------------------------ how a text is compared


def test_t066_every_word_is_wanted_in_any_order_and_any_letters():
    assert wanted("wire CU")("CU-01", "Copper wire") and not wanted("wire al")("CU-01", "Copper wire")
    assert wanted("")("anything") and wanted("creme")("Crème") and wanted("شركه")("شَرِكة")


TATWEEL = "\u0640"


def test_the_lengthening_mark_of_arabic_hinders_no_search():
    for text in ("محـــول", f"محول {TATWEEL}{TATWEEL} نحاس", f"{TATWEEL}محول", f"نحاس {TATWEEL} محول"):
        assert wanted(text)("محول نحاس") and wanted("محول")(text), text
    assert typed(f" محـــول {TATWEEL}{TATWEEL}  نحاس{TATWEEL}") == typed("محول نحاس")
    assert typed(TATWEEL * 2) == ""


@pytest.mark.django_db
def test_the_lengthening_mark_is_no_letter_and_changes_no_order():
    names = ("نحاس محول", f"محول {TATWEEL} نحاس", "محول")
    c = open_plan(orders=[order_row(f"P/MO/{n}", day(20), 1, so=name) for n, name in enumerate(names)])
    for q in (TATWEEL * 2, f"م{TATWEEL}", f"{TATWEEL} م"):  # as a letter alone, and not as everything
        assert find(c, q, status=400)["code"] == "bad_request"
    for q in ("محول نحاس", f"محـــول {TATWEEL}{TATWEEL} نحاس"):
        assert [r["name"] for r in find(c, q)["salesLines"]["rows"]] == [names[1], names[0]]


@pytest.mark.skipif(not shutil.which("node"), reason="Needs node.")
def test_t066_the_server_compares_as_the_pages_do():
    """`fold` of hadi-ui, asked itself."""
    texts = ["CU-01 Crème", "ÅNGSTRÖM", "شَرِكة الأسلاك", "إلى آخـــرـه", "Straße", "ﬁlter", "Ⅳ", "İstanbul", "½ in"]
    asked = "import { fold } from 'hadi-ui'; console.log(JSON.stringify(JSON.parse(process.argv[1]).map(fold)))"
    done = subprocess.run(
        ["node", "--input-type=module", "-e", asked, json.dumps(texts)], cwd=FRONT, capture_output=True, text=True
    )
    if done.returncode and re.search("ERR_MODULE_NOT_FOUND|ERR_UNKNOWN_FILE_EXTENSION", done.stderr):
        pytest.skip("The packages of the pages are not here.")
    assert done.returncode == 0, done.stderr[-500:]
    assert json.loads(done.stdout) == [fold(t) for t in texts]


# ------------------------------------------------------------ what the page is built on

FILE = FRONT / "src/made/found.ts"
HEAD = """/**
 * What the server really finds, in one small made-up plan. Written by backend/tests/test_finder.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_finder.py -k built
 */
import type { Found } from "../api/find";

export const foundAnswers = """


@pytest.mark.django_db
def test_t066_the_answers_the_page_is_built_on_are_those_of_the_server():
    c = open_plan(
        orders=[
            order_row("P/MO/12", day(20), 5, so="S-12"),
            order_row("P/MO/112", day(20, 3, 2027), 5, code="WIRE-12", so="S-112"),
            order_row("P/MO/120", day(20, 3, 2028), 5, so="S-120", product="[NO-G] Without a group"),
        ],
        stock=[
            stock_row("RM-01", 0, 5),
            stock_row("WIRE-12", 0, 5),
            stock_row("IDLE-12", 3, 2),
            stock_row("ELSE-12", 0),
        ],
        hold=[stock_row("IDLE-12", 1)],
        receipts=[
            lot("IN/1", day(28), "RM-01", "Dune Wire 12", "PO-12", 5),
            lot("IN/2", day(18), "WIRE-12", "Dune Rope 12", "PO-121", 5),
            lot("IN/3", day(18), "IDLE-12", "Dune Idle 12", "PO-122", 2),
            lot("IN/4", day(18), "ABSENT", "Dune Else 12", "PO-123", 1),
            lot("IN/5", day(18), "ABSENT", None, "PO-124", 1),
        ],
    )
    said = {q: find(c, q) for q in ("12", "p/mo/12", "test-01", "nothing at all")}
    now = f"{HEAD}{written(said)} satisfies Record<string, Found>;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    kept = FILE.read_text(encoding="utf-8") if FILE.exists() else ""
    differ = [x for x in now.splitlines() if x not in set(kept.splitlines())]
    assert now == kept, f"The answers changed. Write {FILE.name} again (see its top). First: {differ[:3]}"
