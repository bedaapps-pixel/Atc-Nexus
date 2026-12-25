"""Procurement meeting, Expedite delivery, QC hold impact and Verify supply (T113; R033, R048, R052): every row and
quantity is one of Procurement, and none is missing."""

import copy
from collections import Counter

import pytest

from planning.lists_excel import ACTIONS, NO_SUPPLIER, ORIGIN, SOON
from tests.make import CUTOFF, day, order, receipt, stock
from tests.test_buying import NOV, bushing, c, clock, use  # noqa: F401
from tests.test_left_out import exclude
from tests.test_reports import get
from tests.test_reports_all import in_use, of_the_plant, period, plant_in_use, table, workbook  # noqa: F401
from tests.test_server import post, publish
from tests.test_steps import by

# ruff: noqa: F811 (`c` and `clock` are fixtures of test_buying)

pytestmark = pytest.mark.django_db


def of_delivery(p):
    """What the columns say that every row of a delivery has."""
    return {
        "supplier": p["supplier"], "origin": ORIGIN[p["origin"]], "country": p["country"] or "Country not named",
        "po": p["po"] or None, "transfer": p["transfer"] or None, "row": p["row"], "open": p["open"],
        "due": p["due"],
    }  # fmt: skip


def held_against_procurement(c, asked) -> Counter:
    """The four of them beside the page. Gives how often each thing was seen."""
    seen = Counter()
    page = get(c, "buying", **asked)
    balances = {(x["code"], x["uom"]): x for x in get(c, "materials", **asked)["rows"]}
    of = {a: [x for x in page["actions"] if x["action"] == a] for a in ACTIONS}

    rows = table(c, "meeting", **asked)
    assert [x["_"]["key"] for x in rows] == [p["key"] for p in page["actions"]]  # each, once, in the same order
    for x, p in zip(rows, page["actions"], strict=True):
        assert (x["code"], x["name"], x["uom"], x["action"]) == (p["code"], p["name"], p["uom"], ACTIONS[p["action"]])
        verify = p["action"] == "verify"
        assert x["qty"] == ("" if verify else p["qty"]) and x["orders"] == p["orders"]
        # A quantity that a fault hides takes the day with it: neither is known.
        assert x["first"] == (None if p["qty"] is None and not verify else p["first"] or "")
        usual = {"supplier": p["supplier"] or NO_SUPPLIER, "origin": NO_SUPPLIER,
                 **dict.fromkeys(("country", "po", "transfer", "row", "open", "due"), "")}  # fmt: skip
        assert {k: x[k] for k in usual} == (of_delivery(p) if p["row"] else usual)
        assert x["usable"] == (None if p["action"] == "late" else p["usable"] or "")
        ask = p["action"] in ("purchase", "expedite")
        assert x["target"] == ("Ask when it arrives" if p["passed"] else p["target"] or (SOON if ask else ""))
        under = {"due": p["days"], "target": None if p["passed"] else p["daysEarlier"]}
        assert x["_"].get("under", {}) == {k: v for k, v in under.items() if v is not None}
        assert x["_"]["opens"] == f"{p['code']}|{p['uom']}"
        seen[p["action"]] += 1
        seen["not known"] += x["qty"] is None

    rows = table(c, "expedite", **asked)
    assert [x["_"]["key"] for x in rows] == [p["key"] for p in of["expedite"]]
    for x, p in zip(rows, of["expedite"], strict=True):
        assert {k: x[k] for k in of_delivery(p)} == of_delivery(p)
        assert (x["qty"], x["first"], x["usable"], x["orders"]) == (p["qty"], p["first"], p["usable"], p["orders"])
        assert 0 < x["qty"] <= x["open"] and x["usable"] > x["first"] and x["_"]["opens"] == p["supplierKey"]

    rows = table(c, "hold", **asked)
    assert [x["_"]["key"] for x in rows] == [p["key"] for p in of["hold"]]
    for x, p in zip(rows, of["hold"], strict=True):
        h = p["hold"]
        assert (x["held"], x["month"], x["short"], x["qty"], x["rest"]) == (
            h["held"], h["month"] or "", h["short"], p["qty"], h["rest"],
        )  # fmt: skip
        assert (x["first"], x["orders"]) == (p["first"], p["orders"]) and x["short"] == pytest.approx(
            max(0, *(-b for b in balances[p["code"], p["uom"]]["balances"]))
        )
    for i, month in enumerate(get(c, "reports", **asked)["months"]):  # any other month end (R052)
        chosen = table(c, "hold", **asked, end=month[:7])
        assert [x["_"]["key"] for x in chosen] == [x["_"]["key"] for x in rows]
        for x, p in zip(chosen, of["hold"], strict=True):
            short = max(0, -balances[p["code"], p["uom"]]["balances"][i])
            assert (x["month"], x["short"]) == (month, pytest.approx(short))
            assert x["qty"] == pytest.approx(min(short, p["hold"]["adds"]))
            assert x["rest"] == pytest.approx(short - x["qty"]) and x["held"] == p["hold"]["held"]
            seen["another month end"] += short not in (0, p["hold"]["short"])

    rows = table(c, "verify", **asked)
    assert [x["_"]["key"] for x in rows] == [p["key"] for p in of["verify"]]
    for x, p in zip(rows, of["verify"], strict=True):
        said = p["check"]
        assert (x["report"], x["deliveries"], x["difference"]) == (
            said["stockReport"], said["deliveries"], said["difference"],
        )  # fmt: skip
        assert (x["first"], x["orders"]) == (p["first"], p["orders"])
        parts = [", ".join(filter(None, (r["po"], r["transfer"], f"row {r['row']}: "))) for r in said["receipts"]]
        assert all(part in x["lines"] for part in parts) and x["lines"].count("row ") == len(parts)
        assert parts or x["lines"] == "No open delivery"
        assert sum(r["open"] for r in said["receipts"]) == pytest.approx(x["deliveries"])

    # Where the two totals differ, no report says buy or bring forward (C43, R033).
    differ = {(x["code"], x["uom"]) for x in rows}
    advised = [(x["code"], x["uom"]) for name in ("buy", "expedite") for x in table(c, name, **asked)]
    advised += [(x["code"], x["uom"]) for x in table(c, "meeting", **asked) if x["action"] in (
        "Purchase required", "Expedite delivery")]  # fmt: skip
    assert not differ & set(advised)
    for x in table(c, "shortages", **asked):
        if (x["code"], x["uom"]) in differ:
            assert x["purchase"] is None and x["expedite"] is None
            seen["withheld"] += 1
    seen["later"] += "from" in asked and bool(page["actions"])
    return seen


def test_t113_c5_every_row_is_one_of_procurement_and_none_is_missing_over_many_made_up_plans(c):
    seen = Counter()
    for seed in range(70):
        in_use(seed)
        for asked in (period(seed), period(seed + 1)):
            seen += held_against_procurement(c, asked)
    named = (*ACTIONS, "not known", "another month end", "withheld", "later")
    assert min(seen[k] for k in named) >= 5, seen


def test_t113_c5_every_row_is_one_of_procurement_at_the_size_of_the_plant(c, of_the_plant):
    twisted = copy.deepcopy(of_the_plant)
    for x in twisted.stock[::9]:  # a stock report that says another total than the transfers
        x.incoming = (x.incoming or 0) + 7
    plant_in_use(twisted)
    seen = held_against_procurement(c, {"months": 12}) + held_against_procurement(c, {"months": 3, "from": "2030-03"})
    assert min(seen[k] for k in ("purchase", "expedite", "late", "hold", "verify")) >= 5, seen


# ------------------------------------------------------------ what each line of “Done when” says


def on_hold():
    """7 on hold. Short of 5 at the end of December, of 34 at the end of May, and in January there is enough."""
    return use(
        [order("MO/1", day(20), 9), order("MO/2", day(12, 5, 2027), 39)],
        [stock(11, held=7)],
        [receipt(10, day(4, 1, 2027))],
    )


def test_t113_r052_c36_a_release_covers_what_is_short_at_the_month_end_and_no_more(c):
    on_hold()
    of = lambda **asked: [  # noqa: E731
        [x[k] for k in ("held", "month", "short", "qty", "rest")] for x in table(c, "hold", months=6, **asked)
    ]
    assert of() == [[7, "2027-05-01", 34, 7, 27]]  # without a choice the month end that runs lowest
    assert of(end="2027-05") == [[7, "2027-05-01", 34, 7, 27]]
    assert of(end="2026-12") == [[7, "2026-12-01", 5, 5, 0]]
    assert of(end="2027-01") == [[7, "2027-01-01", 0, 0, 0]]
    for bad in ("2027-06", "2026-11", "May", "2027-05-01"):
        assert c.get("/api/reports/hold", {"months": 6, "end": bad}).status_code == 400, bad
    heads, (row,), notes = workbook(c, "hold", {"months": 6, "end": "2026-12"})
    assert notes["Month end"] == "Dec 2026, for every material." and row[heads.index("A release covers")] == 5
    assert "runs lowest" in workbook(c, "hold", {"months": 6})[2]["Month end"]


def test_t113_c36_what_is_on_hold_is_counted_nowhere_as_supply(c):
    """The same plan with 7 less on hand and nothing on hold: every other report says the same figures."""
    figures = lambda: [  # noqa: E731
        [x[k] for k in ("opening", "stock", "dated", "late", "gap", "closing")] for x in table(c, "projection", months=6)
    ] + [[x["shortage"], x["closing"], x["purchase"], x["expedite"]] for x in table(c, "shortages", months=6)]  # fmt: skip
    on_hold()
    held, bought = figures(), [x["qty"] for x in table(c, "buy", months=6)]
    use([order("MO/1", day(20), 9), order("MO/2", day(12, 5, 2027), 39)], [stock(4)], [receipt(10, day(4, 1, 2027))])
    assert figures() == held and [x["qty"] for x in table(c, "buy", months=6)] == bought == [34]


def test_t113_p14_more_on_hold_than_there_is_adds_what_there_is(c):
    use([order("MO/1", day(20), 9)], [stock(3, held=7)])
    (x,) = table(c, "hold", months=6)
    assert (x["held"], x["short"], x["qty"], x["rest"], x["_"]["under"]) == (7, 9, 3, 6, {"held": 3})
    heads, (row,), notes = workbook(c, "hold", {"months": 6})
    assert row[heads.index("On quality hold") + 1] == 3 and "Column “A Release Would Add”" in notes


def test_t113_p14_p16_the_bushing_36_to_bring_forward_and_never_a_day_that_has_passed(c, clock):
    clock(day(8))
    bushing()
    said = ("open", "qty", "first", "due", "usable", "target", "orders")
    (x,) = table(c, "expedite", months=1)
    assert [x[k] for k in said] == [40, 36, "2026-12-10", "2026-12-15", "2026-12-16", "2026-12-09", 2]
    assert x["_"]["under"] == {"target": 6}
    clock(day(10))  # its target day is over
    (x,) = table(c, "expedite", months=1)
    assert x["target"] == SOON and "under" not in x["_"]
    clock(day(15))
    (x,) = table(c, "expedite", months=1)
    assert x["target"] == "Ask when it arrives"
    heads, (row,), _ = workbook(c, "expedite", {"months": 1})
    assert row[heads.index("Target day")] == "Ask when it arrives" and "Days Earlier" not in heads


def test_t113_p41_two_lines_of_one_order_are_two_rows(c, clock):
    clock(CUTOFF)
    publish(c)
    rows = table(c, "expedite", months=6)
    assert [(x["open"], x["qty"], x["target"], x["po"]) for x in rows] == [
        (4, 4, "2026-12-04", "PO-01"), (2, 1, "2026-12-04", "PO-01"),
    ]  # fmt: skip
    assert table(c, "buy", months=6) == []


def test_t113_c43_a50_totals_that_differ_are_named_with_their_lines_and_no_advice(c):
    use(
        [order("MO/1", day(20), 10), order("MO/2", day(22), 5)],
        [stock(0, incoming=8)],
        [by(receipt(6, day(24)), "Hexley", po="PO-1", ref="IN/1"), by(receipt(4, NOV), "Hexley", ref="IN/2")],
    )
    (x,) = table(c, "verify", months=6)
    assert (x["report"], x["deliveries"], x["difference"], x["orders"]) == (8, 10, 2, 2)
    late, early = x["lines"].split("; ")
    assert late.startswith("IN/2, row ") and late.endswith(": 4, 20 Nov 2026")  # it names no PO
    assert early.startswith("PO-1, IN/1, row ") and early.endswith(": 6, 24 Dec 2026")
    assert {x["action"] for x in table(c, "meeting", months=6)} == {"Late delivery", "Verify Supply"}
    assert table(c, "buy", months=6) == table(c, "expedite", months=6) == []
    assert "neither buy nor expedite" in workbook(c, "verify", {"months": 6})[2]["Advice"].lower()


def test_t113_r042_an_excluded_material_is_in_none_of_them(c):
    publish(c)
    assert table(c, "expedite", months=6)
    exclude(c, ("RM-01", "KG"))
    for name in ("meeting", "expedite", "hold", "verify"):
        assert table(c, name, months=6) == []
        assert workbook(c, name, {"months": 6})[2]["Excluded materials"].startswith("1. ")


def test_t113_a_chosen_month_end_is_kept_with_the_view_and_refused_elsewhere(c):
    on_hold()
    state = {"at": {"end": "2026-12", "months": "6"}, "heads": {},
             "table": {"sort": [], "order": [], "filters": {}, "hidden": {}, "widths": {}}}  # fmt: skip
    kept = {"name": "End of December", "version": 0, "state": state}
    assert post(c, "/api/views", page="report-hold", **kept).status_code == 200
    assert post(c, "/api/views", page="report-verify", **kept).status_code == 400
