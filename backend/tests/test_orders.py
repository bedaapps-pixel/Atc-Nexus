"""The list of orders (T053), one test for each line of its “Done when”, and the scenarios of the specification on this
answer: C2, C5, C10, C11, C30, C39, A9, A17, A18, A39, A40, p12, p13, p18."""

import random
from collections import Counter
from datetime import timedelta
from unittest.mock import patch

import pytest
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from engine.allocate import plan
from engine.model import Status
from engine.steps import alone, waits
from planning import steps, store
from planning.models import Batch, Note, Order, Site, User
from tests.make import CUTOFF, day, fixture, order_row, receipt_row, stock_row
from tests.test_notes import give, said
from tests.test_server import DAY, fresh, more, person, post, publish  # noqa: F401
from tests.test_steps import made_up

pytestmark = pytest.mark.django_db
VENDOR = "supplier:Test Vendor"
PART = dict(kind="Semi-FG / Frame", product="[FR-1] Frame")
ASKS_FOR_PART = dict(code="FR-1", uom="PC", category="Semi-FG / Frame")


def ask(c, more="", status=200):
    r = c.get(f"/api/orders?{more}")
    assert r.status_code == status, r.content[:300]
    return r.json()


def listed(c, more=""):
    """By the number of the order."""
    rows = ask(c, more)["rows"]
    assert len({r["ref"] for r in rows}) == len(rows)
    return {r["ref"]: r for r in rows}


def show(files, more=""):
    c = person()
    publish(c, fixture(**files))
    return listed(c, more)


def publish_before(c, files):
    """A plan published before T100: a missing quantity or unit was marked then, and did not stop the files. Such plans
    are still there, and an old one can be used again."""
    with patch("engine.workbooks._given"):
        return publish(c, files)


def stocks(**has):
    """What is on hand by code; `RM_01=(on hand, incoming)`. The code of the hold file has to be among them."""
    rows = [stock_row(k.replace("_", "-"), *(v if isinstance(v, tuple) else (v,))) for k, v in has.items()]
    return {"stock": [*rows, stock_row("HELD", 1), stock_row("ELSE", 1)], "hold": [stock_row("HELD", 0)]}


def of(row, *names):
    return tuple(row[n] for n in names)


# ------------------------------------------------------------ the answer as a whole


def test_t053_page_41_a_row_says_everything():
    c = person()
    batch = publish(c)
    d = ask(c, "revision=1&months=6")
    assert (d["revision"], d["months"][0], len(d["months"])) == (1, DAY, 6)
    assert set(d) == {"revision", "months", "states", "unconfirmed", "notSearched", "rows"}
    # In the order of the book (p12).
    assert list(d["states"].items()) == [
        ("data", 0), ("short", 0), ("late", 1), ("covered", 0), ("ready", 1), ("none", 0),
    ]  # fmt: skip
    assert (d["unconfirmed"], d["notSearched"]) == (0, 0)
    first, second = d["rows"]
    n = dict(Order.objects.filter(batch=batch).values_list("ref", "n"))
    assert second == {
        "n": n["P/MO/00002"],
        "ref": "P/MO/00002",
        "start": "2026-12-05",
        "passed": None,
        "old": False,
        "product": "[FG-X] Test assembly",
        "sec": "TEST-01",
        "secFrom": "direct",
        "group": "TX",
        "qty": 1,
        "uom": "PC",
        "state": "Confirmed",
        "soLine": "S-B",
        "status": "late",
        "unconfirmed": False,
        "why": "",
        "leftOut": 0,
        "ready": "2026-12-07",
        "lateDays": 2,
        "alone": VENDOR,
        "parentN": None,
        "held": [
            {
                "key": VENDOR,
                "kind": "advance",
                "cause": "",
                "row": n["P/MO/00002"],
                "material": "RM-01",
                "name": "Test wire",
                "supplier": "Test Vendor",
                "qty": qty,
                "uom": "KG",
                "due": "2026-12-06",
                "days": None,
            }
            for qty in (4, 1)
        ],
        "note": None,
    }
    assert of(first, "ref", "status", "ready", "lateDays", "held", "alone") == (
        "P/PCON/00001", "ready", DAY, 0, [], "",
    )  # fmt: skip


def every_state():
    """One order for each thing to wait for but “ready” and “to buy”, which have two: the later one is outside the
    three months, or the six."""
    lines = [
        order_row("P/MO/00001", day(3), 5),  # ready
        order_row("P/MO/00002", day(20), 5, code="BUY"),
        order_row("P/MO/00003", day(20), 5, code="OVER"),
        order_row("P/MO/00004", day(8), 5, code="LATE"),
        order_row("P/MO/00005", day(20), 5, code="WAY"),
        order_row("P/MO/00006", day(20), None, code=None),  # no components
        order_row("P/MO/00007", day(20), 1, **ASKS_FOR_PART),  # asks for no material
        order_row("P/MO/00008", None, 5),  # no start
        order_row("P/MO/00009", day(1, 10, 2027), 5),  # ready, in ten months
        order_row("P/MO/00010", day(2, 3, 2027), 5, code="BUY"),
    ]
    lots = [
        receipt_row("IN/1", day(6, 11), 5, code="OVER"),
        receipt_row("IN/2", day(9), 5, code="LATE"),
        receipt_row("IN/3", day(9), 5, code="WAY"),
    ]
    has = stocks(RM_01=99, BUY=0, OVER=(0, 5), LATE=(0, 5), WAY=(0, 5))
    return {"orders": lines, "receipts": lots, **has}


def test_t053_p12_the_counts_are_the_rows_of_each_state_in_the_same_period():
    c = person()
    publish(c, fixture(**every_state()))
    for months in (3, 6, 12):
        d = ask(c, f"months={months}")
        assert d["states"] == {s.value: sum(r["status"] == s for r in d["rows"]) for s in Status}
        assert d["unconfirmed"] == sum(r["unconfirmed"] for r in d["rows"]) == 1
    # No components, no start and a late delivery are the three data issues; together all orders of the period.
    assert list(d["states"].values()) == [3, 2, 1, 1, 2, 1] and len(d["rows"]) == 10


def test_t053_a_longer_period_changes_no_order_that_was_in_it_and_no_start_is_in_every_one():
    c = person()
    publish(c, fixture(**every_state()))
    three, six, twelve = (listed(c, f"months={m}") for m in (3, 6, 12))
    assert set(three) < set(six) < set(twelve)
    assert set(six) - set(three) == {"P/MO/00010"} and set(twelve) - set(six) == {"P/MO/00009"}
    for shorter, longer in ((three, six), (six, twelve)):
        assert all(longer[ref] == row for ref, row in shorter.items())
    for months in (1, 3, 6, 12):
        assert of(listed(c, f"months={months}")["P/MO/00008"], "start", "status", "why") == (None, "data", "no_start")
    # Up to the end of the last month: 28 February is in three months, 1 March is not.
    ends = [order_row("P/MO/1", day(28, 2, 2027), 1), order_row("P/MO/2", day(1, 3, 2027), 1)]
    publish(c, fixture(orders=ends))
    assert set(listed(c, "months=3")) == {"P/MO/1"} and set(listed(c, "months=4")) == {"P/MO/1", "P/MO/2"}


def test_t053_the_earliest_start_comes_first_then_the_number_and_no_start_last():
    starts = {"P/MO/10": day(5), "P/PCON/9": day(5), "P/MO/3": None, "P/MO/4": day(6), "P/MO/5": day(2, 11)}
    lines = [order_row(ref, start, 1) for ref, start in starts.items()]
    for rows in (lines, lines[::-1]):  # I01
        c = person(f"p{len(User.objects.all())}")
        publish(c, fixture(orders=rows))
        assert list(listed(c)) == ["P/MO/5", "P/PCON/9", "P/MO/10", "P/MO/4", "P/MO/3"]


# ------------------------------------------------------------ states


def test_p12_no_material_has_its_reason_stands_under_all_and_is_never_ready():
    rows = show(
        dict(
            orders=[
                order_row("P/MO/1", day(5), 1, **ASKS_FOR_PART),
                order_row("P/MO/2", day(5), 0),
                order_row("P/MO/3", day(5), 0),
                order_row(None, None, 5, code="RM-02"),
            ]
        )
    )
    assert of(rows["P/MO/1"], "status", "why", "ready", "held") == ("none", "no_material", None, [])
    assert of(rows["P/MO/2"], "status", "why", "ready", "held") == ("none", "zero", None, [])
    assert rows["P/MO/3"]["status"] == "short"  # one of its two asks for something


def test_a18_c11_an_order_without_components_is_a_data_issue_once_and_a_draft_is_not_there():
    rows = show(
        dict(orders=[order_row("P/MO/1", day(5), code=None), order_row("P/MO/2", day(5), code=None, state="Draft")])
    )
    assert set(rows) == {"P/MO/1"}
    row = rows["P/MO/1"]
    assert of(row, "status", "unconfirmed", "why", "ready", "lateDays", "alone") == (
        "data", False, "no_components", None, None, "",
    )  # fmt: skip
    [held] = row["held"]
    # Nothing is made up: no material, no quantity and no day, and not 0.
    assert held == {
        "key": "data:no_components:P/MO/1", "kind": "check", "cause": "no_components", "row": None,
        "material": "", "name": "", "supplier": "", "qty": None, "uom": "", "due": None, "days": None,
    }  # fmt: skip


def test_a17_c10_only_the_three_open_states_are_in_the_list():
    states = ["Confirmed", "In Progress", "To Close", "Draft", "Done", "Cancelled"]
    lines = [order_row(f"P/MO/{i}", day(5), 5, state=s) for i, s in enumerate(states)]
    c = person()
    publish(c, fixture(orders=lines, **stocks(RM_01=(15, 6))))
    rows = listed(c)
    assert [r["state"] for r in rows.values()] == states[:3]
    # 15 are asked for, 5 by each: stock of 15 makes all three ready, and Materials says the same (C5).
    assert {r["status"] for r in rows.values()} == {"ready"}
    material = c.get("/api/materials?months=1").json()["rows"][0]
    assert c.get(f"/api/materials/{material['n']}?months=1").json()["months"][0]["demand"] == 15


def test_c2_a_reservation_is_an_order_like_any_other():
    """A11: 10 for 8 and then 7, whichever of the two is the PCON."""
    for first, second in (("P/PCON/1", "P/MO/2"), ("P/MO/1", "P/PCON/2")):
        c = person(f"p{len(User.objects.all())}")
        files = dict(
            orders=[order_row(first, day(2), 8), order_row(second, day(3), 7)], receipts=[], **stocks(RM_01=10)
        )
        files["receipts"] = [receipt_row("IN/1", day(9), 1, code="ELSE")]
        publish(c, fixture(**files))
        rows = listed(c)
        assert (rows[first]["status"], rows[second]["status"]) == ("ready", "short")
        assert rows[second]["held"][0]["qty"] == 5


def test_c39_c45_a46_an_order_that_hangs_on_a_late_delivery_is_a_data_issue_and_its_shortage_stays_in_sight():
    """One material not covered and one wholly on a late delivery: the more severe line stands first (p12)."""
    rows = show(
        dict(
            orders=[
                order_row("P/MO/1", day(5), 5, code="A"),
                order_row(None, None, 5, code="B"),
                order_row("P/MO/2", day(6), 5, code="B"),
                order_row("P/MO/3", day(7), 5, code="C"),
            ],
            receipts=[receipt_row("IN/1", day(6, 11), 10, code="B"), receipt_row("IN/2", day(9), 1, code="C")],
            **stocks(A=0, B=(0, 10), C=(0, 1)),
        )
    )
    both, date_, short = rows.values()
    assert of(both, "status", "unconfirmed", "why", "ready") == ("data", True, "date_unconfirmed", None)
    assert [of(w, "kind", "material", "qty") for w in both["held"]] == [("confirm", "B", 5), ("buy", "A", 5)]
    assert of(date_, "status", "unconfirmed", "why", "ready") == ("data", True, "date_unconfirmed", None)
    assert of(short, "status", "unconfirmed", "why") == ("short", False, "uncovered")


def test_p12_the_most_severe_line_holds_an_order_first_then_the_rest():
    """Fault, late delivery alone, uncovered, late: whatever their rows in the file. A line that is uncovered and has a
    late delivery too is a shortage (p12, “partial overdue credit”), so both of its things stand after line B."""
    codes = ("LATE", "BOTH", "OVER", "GONE")
    lines = [order_row("P/MO/1" if not i else None, None if i else day(5), 5, code=x) for i, x in enumerate(codes)]
    lots = [
        receipt_row("IN/1", day(9), 5, code="LATE"),
        receipt_row("IN/2", day(6, 11), 2, code="BOTH"),
        receipt_row("IN/3", day(6, 11), 5, code="OVER"),
    ]
    [row] = show(dict(orders=lines, receipts=lots, **stocks(LATE=(0, 5), BOTH=(0, 2), OVER=(0, 5)))).values()
    assert [of(w, "kind", "cause", "material") for w in row["held"]] == [
        ("check", "no_stock", "GONE"),
        ("confirm", "", "OVER"),
        ("buy", "", "BOTH"),
        ("confirm", "", "BOTH"),
        ("advance", "", "LATE"),
    ]
    # A Data Issue for its fault, and among those that wait for a confirmed date all the same (p17).
    assert of(row, "status", "unconfirmed", "why") == ("data", True, "no_stock")


def test_a40_what_is_not_known_is_empty_and_not_zero():
    """Three codes in one order: 0 asked for, 0 and 5, and one without its quantity."""
    lines = [
        order_row("P/MO/1", day(5), 0, code="Z") | {"Quantity To Produce": None, "Product Unit of Measure": None},
        order_row(None, None, 0, code="Z"),
        order_row(None, None, 0, code="F"),
        order_row(None, None, 5, code="F"),
        order_row(None, None, None, code="U"),
        order_row(None, None, 1, code="U"),
        order_row("P/MO/2", day(5), 0, code="Z"),
    ]
    c = person()
    publish_before(c, fixture(orders=lines, **stocks(Z=9, F=9, U=9)))
    rows = listed(c)
    row = rows["P/MO/1"]
    assert of(row, "qty", "uom", "ready", "lateDays", "note", "parentN", "passed") == (None, "", *[None] * 5)
    assert of(row, "status", "why", "alone") == ("data", "line_unread", "")
    assert [of(w, "qty", "due", "days") for w in row["held"]] == [(None, None, None)]
    assert rows["P/MO/2"]["why"] == "zero"  # that is known: it asks for 0


def test_t053_the_days_of_a_start_and_the_question_after_thirty_of_them_r028():
    starts = {"30": day(1, 11), "31": day(31, 10), "0": CUTOFF, "1": day(30, 11), "-1": day(2)}
    rows = show(dict(orders=[order_row(f"P/MO/{100 + i}", s, 1) for i, s in enumerate(starts.values())]))
    by_start = {r["start"]: r for r in rows.values()}
    got = {k: of(by_start[s.isoformat()], "passed", "old") for k, s in starts.items()}
    assert got == {"30": (30, False), "31": (31, True), "0": (0, False), "1": (1, False), "-1": (None, False)}
    # A Start that has passed and stock that covers today: ready, and how late it was is not known.
    assert of(by_start["2026-10-31"], "status", "ready", "lateDays") == ("ready", DAY, None)


# ------------------------------------------------------------ what it is part of, and the SEC item


def panel():
    """A panel, its frame and a part of that frame; the steel of the last one is late. Another order beside them."""
    frame = order_row("P/MO/2", day(8), 1, code="FR-2", uom="PC", category="Semi-FG / Frame", source="P/MO/1", **PART)
    return dict(
        orders=[
            order_row("P/MO/1", day(12), 1, **ASKS_FOR_PART),
            frame,
            order_row("P/MO/3", day(5), 5, code="STEEL", source="P/MO/2", kind="Semi-FG / Frame", product="[FR-2] Leg"),
            order_row("P/MO/4", day(5), 2),
        ],
        receipts=[receipt_row("IN/1", day(6, 11), 5, code="STEEL")],
        **stocks(RM_01=9, STEEL=(0, 5)),
    )


def test_c30_a39_the_material_of_a_part_holds_the_order_above_it_and_the_part_itself_does_not():
    c = person()
    publish(c, fixture(**panel()))
    rows = listed(c)
    top, frame, leg, other = (rows[f"P/MO/{i}"] for i in (1, 2, 3, 4))
    assert (top["parentN"], frame["parentN"], leg["parentN"], other["parentN"]) == (None, top["n"], frame["n"], None)
    for row in (top, frame, leg):
        assert of(row, "status", "unconfirmed", "alone") == ("data", True, VENDOR) and len(row["held"]) == 1
        assert of(row["held"][0], "material", "supplier", "qty", "due", "days") == (
            "STEEL", "Test Vendor", 5, "2026-11-06", 25,
        )  # fmt: skip
    # The copper of A38 is there once: neither the frame nor the leg is a material.
    assert {m["code"] for m in c.get("/api/materials").json()["rows"]} == {"RM-01", "STEEL"}


def whole(said):
    """What the page makes of the short list: `wholeOrders` in frontend/src/api/orders.ts."""
    things = said["things"]
    held = lambda of: [things[at] | {"qty": qty} for at, qty in zip(of[::2], of[1::2], strict=True)]  # noqa: E731
    return [r | {"held": held(r["held"])} for r in said["rows"]]


@pytest.mark.parametrize("files", [panel, every_state])
def test_the_short_list_says_the_same_and_each_thing_once(files):
    c = person()
    publish(c, fixture(**files()))
    for asked in ("months=6", "months=6&material=RM"):
        full, short = ask(c, asked), ask(c, f"{asked}&packed=1")
        # Only the row in the file is left out, which no list shows.
        rows = [r | {"held": [{k: v for k, v in h.items() if k != "row"} for h in r["held"]]} for r in full.pop("rows")]
        assert whole(short) == rows and ("material" in asked or any(r["held"] for r in rows))
        things = short.pop("things")
        assert len({tuple(t.values()) for t in things}) == len(things)
        short.pop("rows")
        assert short == full


def test_p18_the_search_by_component_finds_the_orders_that_ask_for_it_also_through_a_part():
    c = person()
    publish(c, fixture(**panel()))
    everything = listed(c)
    found = ask(c, "material=STEEL")
    assert [r["ref"] for r in found["rows"]] == ["P/MO/3", "P/MO/2", "P/MO/1"]
    assert (found["states"]["data"], found["unconfirmed"], sum(found["states"].values())) == (3, 3, 3)
    assert set(listed(c, "material=RM-01")) == {"P/MO/4"}
    assert set(listed(c, "material=%20steel%20")) == {"P/MO/1", "P/MO/2", "P/MO/3"}
    # A part of the code is enough, in any letters; one letter alone is a whole code, and here nobody's.
    assert ask(c, "material=tee")["rows"] == found["rows"]
    assert ask(c, "material=S")["rows"] == ask(c, "material=%3Cb%3E")["rows"] == []
    # A9, A39: looking at a part of the list gives nothing out again.
    assert all(everything[r["ref"]] == r for r in found["rows"])
    assert ask(c, "material=")["rows"] == list(everything.values())


def test_t117_one_order_alone_says_what_it_says_in_the_list():
    c = person()
    publish(c, fixture(**panel()))
    everything = listed(c)
    assert everything
    for ref, row in everything.items():
        assert ask(c, "ref=" + ref.replace("/", "%2F"))["rows"] == [row]
    assert ask(c, "ref=P%2FMO")["rows"] == []  # the whole number, not a part of it
    assert ask(c, "ref=")["rows"] == list(everything.values())


def test_p18_a_component_without_a_category_is_found_too_and_one_that_asks_for_zero_is_not():
    lines = [
        order_row("P/MO/1", day(5), 3, code="U", category=None),
        order_row("P/MO/2", day(5), 0, code="U"),
        order_row("P/MO/3", day(5), 3, code="U", uom="M"),  # another unit is the same code
        order_row("P/MO/4", day(1, 6, 2027), 3, code="U"),
    ]
    c = person()
    publish(c, fixture(orders=lines, **stocks(U=9)))
    assert set(listed(c, "material=U")) == {"P/MO/1", "P/MO/3"}
    assert set(listed(c, "material=U&months=12")) == {"P/MO/1", "P/MO/3", "P/MO/4"}


def test_p18_the_search_by_component_says_how_many_orders_without_a_start_it_leaves_out():
    lines = [
        order_row("P/MO/1", day(5), 5),
        order_row("P/MO/2", None, 5),
        order_row("P/MO/3", None, 5, code="RM-01", category=None),  # this line is known, and it is not all of them
        order_row("P/MO/4", None, None, code=None),  # nothing in it, so nothing was left out
        order_row("P/MO/5", None, 1, **ASKS_FOR_PART),
        order_row("P/MO/6", day(5), 5, source="P/MO/5", **PART),
    ]
    c = person()
    publish(c, fixture(orders=lines, **stocks(RM_01=99)))
    for months in (1, 12):
        d = ask(c, f"material=RM-01&months={months}")
        # The fifth is there for its part, and is not counted twice.
        assert [r["ref"] for r in d["rows"]] == ["P/MO/1", "P/MO/6", "P/MO/5"] and d["notSearched"] == 2
    assert ask(c, "material=OTHER")["notSearched"] == 3
    assert ask(c)["notSearched"] == ask(c, "material=%20")["notSearched"] == 0  # without a search all are there


def test_p13_the_sec_item_is_direct_by_the_sales_line_ambiguous_or_missing():
    def ref(code, sec):
        return {"Odoo_Category": "Finished Good", "Code": code, "SEC item": sec, "Main Product": "TX"}

    core = dict(kind="Semi-FG / Core", product="[SF-1] Core")
    lines = [
        order_row("P/MO/1", day(3), 1, so="S-1"),
        order_row("P/MO/2", day(3), 1, so="S-1", **core),
        order_row("P/MO/3", day(3), 1, so=None, **core),
        order_row("P/MO/4", day(4), 1, so="S-2"),
        order_row("P/MO/5", day(4), 1, so="S-2", product="[FG-Y] B"),
        order_row("P/MO/6", day(4), 1, so="S-2", **core),
    ]
    rows = show(dict(orders=lines, reference=[ref("FG-X", "7019/7023"), ref("FG-Y", "TEST-02"), ref("SF-1", "-")]))
    assert [of(r, "sec", "secFrom") for r in rows.values()] == [
        ("7019/7023", "direct"),
        ("7019/7023", "sales_line"),
        ("", "unassigned"),
        ("7019/7023", "direct"),
        ("TEST-02", "direct"),
        ("", "ambiguous"),
    ]


# ------------------------------------------------------------ what holds it


def test_t053_one_supplier_with_two_things_to_do_is_two_entries_and_one_answer():
    lots = [receipt_row("IN/1", day(6, 11), 3), receipt_row("IN/2", day(9), 9)]
    [row] = show(dict(orders=[order_row("P/MO/1", day(5), 10)], receipts=lots, **stocks(RM_01=(0, 12)))).values()
    assert [of(w, "key", "kind", "qty", "due", "days") for w in row["held"]] == [
        (VENDOR, "confirm", 3, "2026-11-06", 25),
        (VENDOR, "advance", 7, "2026-12-09", None),
    ]
    assert row["alone"] == VENDOR and len({w["key"] for w in row["held"]}) == 1
    assert of(row, "status", "unconfirmed") == ("data", True)


def test_p12_a_shortage_that_counts_on_a_late_delivery_in_part_is_no_data_issue_and_names_the_delivery():
    lots = [receipt_row("IN/1", day(6, 11), 3)]
    [row] = show(dict(orders=[order_row("P/MO/1", day(5), 10)], receipts=lots, **stocks(RM_01=(0, 3)))).values()
    assert of(row, "status", "unconfirmed", "alone") == ("short", False, "")
    assert [w["kind"] for w in row["held"]] == ["buy", "confirm"]


def test_c43_figures_that_differ_say_so_and_the_first_cause_is_the_one_of_the_first_entry():
    lots = [receipt_row("IN/1", day(4), 10)]
    lines = [order_row("P/MO/1", day(6), 10), order_row("P/MO/2", day(7), 5)]
    a, b = show(dict(orders=lines, receipts=lots, **stocks(RM_01=(0, 8)))).values()
    for row, status in ((a, "data"), (b, "short")):
        assert of(row, "status", "why") == (status, "incoming_differs")
        assert of(row["held"][0], "kind", "material", "qty") == ("check", "RM-01", None)
    assert [w["kind"] for w in b["held"]] == ["check"]  # not “buy 5” (R033)


def test_p12_figures_that_differ_at_an_uncovered_line_stand_after_a_line_that_hangs_on_a_late_delivery():
    """RM-01: 10 on the way and 8 in the report, all for the first order. The second lacks 5 of it whichever is right."""
    lots = [receipt_row("IN/1", day(4), 10), receipt_row("IN/2", day(6, 11), 5, code="OVER")]
    lines = [order_row("P/MO/1", day(6), 10), order_row("P/MO/2", day(7), 5), order_row(None, None, 5, code="OVER")]
    row = show(dict(orders=lines, receipts=lots, **stocks(RM_01=(0, 8), OVER=(0, 5))))["P/MO/2"]
    assert of(row, "status", "why") == ("data", "date_unconfirmed")
    assert [of(w, "kind", "material") for w in row["held"]] == [("confirm", "OVER"), ("check", "RM-01")]


# ------------------------------------------------------------ against the calculation


def keep(p, stock):
    """A plan of the calculation, kept and in use."""
    by, _ = User.objects.get_or_create(username="keeper")
    batch = Batch.objects.create(cutoff=p.cutoff, uploaded_by=by, state="published", rules=steps.RULES)
    store.save(batch, p, stock)
    Site.objects.update_or_create(pk=1, defaults={"active": batch})
    return batch


def test_t053_c5_every_row_is_what_the_calculation_says_on_a_hundred_made_up_plans():
    c = person()
    seen, held_by = Counter(), Counter()
    for seed in range(100):
        inputs = made_up(random.Random(seed))
        p = plan(inputs)
        keep(p, inputs.stock)
        d = ask(c, "months=12")
        rows = {r["n"]: r for r in d["rows"]}
        assert set(rows) == {r.order.row for r in p.orders}
        held = waits(p)
        for r in p.orders:
            row, w = rows[r.order.row], held[r.order.row]
            assert of(row, "status", "lateDays", "alone") == (r.status, r.late_days, alone(w)), seed
            assert row["ready"] == (r.ready and r.ready.isoformat())
            # A day, or why there is none: never neither.
            assert bool(row["why"]) == (r.ready is None), (seed, row)
            assert Counter((x["kind"], x["key"], x["qty"], x["due"]) for x in row["held"]) == Counter(
                (x.kind, x.key, x.qty, x.receipt and x.receipt.scheduled.isoformat()) for x in w
            )
            # What gives the order its state stands first, and nothing holds one that is ready or covered in time.
            first = {"data": ("check", "confirm"), "short": ("check", "buy"), "late": ("advance", "start")}
            assert [x["kind"] in first[r.status] for x in row["held"][:1]] == [True] * (r.status in first), (seed, row)
            assert row["unconfirmed"] == (r.status == "data" and any(x.kind == "confirm" for x in w))
            seen[r.status] += 1
            held_by.update(x["kind"] for x in row["held"])
        assert d["states"] == {s: sum(r.status == s for r in p.orders) for s in Status}
        # The search finds who asks for it by the calculation, and every order above.
        asks = {n.order.ref for (code, _), x in p.pools.items() if code == "RM-01" for n in x.needs if n.qty > 0}
        found = {r["ref"] for r in ask(c, "months=12&material=RM-01")["rows"]}
        parents = {o.ref: o.source for o in inputs.orders}
        above = {a for ref in asks for a in chain(ref, parents, {r["ref"]: r["parentN"] for r in d["rows"]})}
        assert found == above, seed
    assert set(seen) == set(Status) and len(held_by) == 5, (seen, held_by)


def chain(ref, parents, linked):
    """The order and those it is a part of, by the files: what is made for whom, where the calculation ties them."""
    while ref:
        yield ref
        ref = parents[ref] if linked[ref] else None


def test_a9_c5_the_same_figures_on_orders_and_materials():
    """8 and 7 of 10: the later order keeps its 2 and misses 5, whatever is looked at."""
    c = person()
    publish(c)
    for more_ in ("", "months=1", "material=RM-01"):
        assert sum(w["qty"] for w in listed(c, more_)["P/MO/00002"]["held"]) == 5
    row = c.get("/api/materials?months=6").json()["rows"][0]
    assert row["actions"][0] == {"kind": "advance", "qty": 5}
    assert row["waiting"] == sum(any(w["material"] == "RM-01" for w in r["held"]) for r in listed(c).values())


def test_t053_the_plans_that_are_kept_beside_it_say_nothing_in_this_one():
    c = person()
    one = publish(c, fixture(**panel()))
    looks = ("material=STEEL", "material=RM-01", "")
    before = [ask(c, look)["rows"] for look in looks]
    # The same numbers, and everything else about them is another thing.
    turned = panel() | stocks(RM_02=9, STEEL=(0, 5))
    top, *parts, other = turned["orders"]
    turned["orders"] = [
        order_row("P/MO/5", day(5), 1, code="AAA"),
        top,
        order_row(None, None, 5, code="RM-01", category=None),
        *parts,
        other,
    ]
    publish(c, fixture(**(turned | {"receipts": [receipt_row("IN/1", day(9), 5, code="STEEL")]})))
    assert ask(c)["rows"] != before[-1]
    post(c, f"/api/plans/{one.pk}/use", revision=2)
    assert [ask(c, look)["rows"] for look in looks] == before


# ------------------------------------------------------------ the reason (T057)


def test_t057_whoever_only_reads_sees_the_reason_also_after_the_next_upload():
    c, reader = person(), person("reader", publish=False)
    publish(c)
    give(c, "P/MO/00002", choice="other", words="<b>x</b> =1+1")
    for quantity in (9, 11):
        rows = listed(reader)
        note = rows["P/MO/00002"]["note"]
        assert of(note, "choice", "words", "by", "version") == ("other", "<b>x</b> =1+1", "Pat", 1) and note["at"]
        assert rows["P/PCON/00001"]["note"] is None
        publish(c, more(quantity))
    Note.objects.create(kind="message", about="P/PCON/00001", by=User.objects.first())
    assert listed(reader)["P/PCON/00001"]["note"] is None  # a mark is no reason


# ------------------------------------------------------------ what is refused


def test_t053_i02_a_page_of_another_plan_is_told_and_nobody_without_a_sign_in_sees_anything():
    c = person()
    assert said(c.get("/api/orders"))[:2] == (404, "no_plan")
    publish(c)
    publish(c, more(9))
    assert said(c.get("/api/orders?revision=1"))[:2] == (409, "stale")
    assert ask(c, "revision=2")["revision"] == 2
    assert said(Client(headers={"host": "localhost"}).get("/api/orders"))[:2] == (401, "sign_in")
    assert person("reader", publish=False).get("/api/orders?revision=2").status_code == 200
    assert post(c, "/api/orders").status_code == 405


@pytest.mark.parametrize("months", ["0", "13", "-1", "x", "", "1.5", "Infinity"])
def test_t053_months_outside_1_to_12_are_refused(months):
    c = person()
    publish(c)
    assert said(c.get(f"/api/orders?months={months}"))[:2] == (400, "bad_request")
    assert len(ask(c)["months"]) == 6 and len(ask(c, "months=12")["months"]) == 12


def test_t053_while_the_steps_are_worked_out_the_page_is_told():
    c = person()
    batch = publish(c)
    Batch.objects.filter(pk=batch.pk).update(rules=0)
    assert said(c.get("/api/orders?revision=1"))[:2] == (409, "steps_pending")
    assert said(c.get("/api/orders?revision=0"))[:2] == (409, "stale")
    Batch.objects.filter(pk=batch.pk).update(rules=steps.CANNOT)
    assert said(c.get("/api/orders?revision=1"))[:2] == (409, "steps_never")
    Batch.objects.filter(pk=batch.pk).update(rules=steps.RULES)
    assert len(ask(c)["rows"]) == 2


def test_t053_no_question_to_the_database_for_each_row(django_assert_num_queries):
    c = person()
    publish(c, fixture(**every_state()))
    with CaptureQueriesContext(connection) as few:
        ask(c)
    count = len(few)
    many = [order_row(f"P/MO/{i + 100:05}", CUTOFF + timedelta(days=i % 90), 1) for i in range(1, 300)]
    publish(c, fixture(orders=many + every_state()["orders"][5:7]))
    with django_assert_num_queries(count):
        assert len(ask(c)["rows"]) == 301
