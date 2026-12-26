"""Projection (T112, R051): one row for a material, a unit and a month, with the figures of Material Explorer; on the
examples of pages 15, 16 and 41, over made-up plans, and once at the size of the plant."""

from collections import Counter, defaultdict
from datetime import date

import pytest

from tests.make import day, order, receipt, stock
from tests.test_buying import bushing, c, clock, use  # noqa: F401
from tests.test_reports import get
from tests.test_reports_all import in_use, of_the_plant, period, plant_in_use, table, workbook  # noqa: F401
from tests.test_server import publish

# ruff: noqa: F811 (`c` and `clock` are fixtures of test_buying)

pytestmark = pytest.mark.django_db
OF = {"demand": "demand", "gap": "gap", "closing": "closing", "stock": "fromStock", "dated": "dated", "late": "credit",
      "opening": "opening", "before": "backlog"}  # fmt: skip


def by_material(rows):
    out = defaultdict(list)
    for x in rows:
        out[x["_"]["opens"]].append(x)
    return out


def held_against_material_explorer(c, asked, *, every=True) -> Counter:
    """Each row beside the month of its material: in the panel, or in the list alone when not `every`."""
    seen = Counter()
    listed = get(c, "materials", **asked)
    rows = table(c, "projection", **asked)
    assert [k for k in by_material(rows)] == [f"{m['code']}|{m['uom']}" for m in listed["rows"]]
    of = by_material(rows)
    for m in listed["rows"]:
        mine = of[f"{m['code']}|{m['uom']}"]
        assert [x["month"] for x in mine] == listed["months"]  # one row for each month, and none twice
        assert {(x["onHand"], x["held"], x["name"], x["category"]) for x in mine} == {
            (m["onHand"], m["held"], m["name"], m["category"])
        }
        assert [x["demand"] for x in mine] == m["demand"] and [x["closing"] for x in mine] == m["balances"]
        if every:
            panel = get(c, f"materials/{m['n']}", **asked)["months"]
            for x, p in zip(mine, panel, strict=True):
                assert {k: x[k] for k in OF} == {k: p[name] for k, name in OF.items()}, (m["code"], x["month"])
        for i, x in enumerate(mine):
            flows = [x[k] for k in ("opening", "demand", "dated", "late", "closing")]
            if None in flows[1:]:
                # Unknown stays unknown in every month of that material, and is no 0.
                assert {y["closing"] for y in mine} == {None} and x["opening"] is None and x["ends"] == "Not known"
                seen["not known"] += 1
                continue
            opening, demand, dated, late, closing = flows
            assert closing == pytest.approx(opening + dated + late - demand, abs=1e-6)
            if i:
                assert opening == mine[i - 1]["closing"] and late == 0  # what is late is added once (R051)
            assert (x["ends"] == "Below zero") == (closing < 0)
            assert (x["ends"] == "Waits for a delivery") == m["hangs"][i]
            seen[x["ends"]] += 1
            seen["late"] += late > 0
        seen["later"] += "from" in asked
    return seen


def test_t112_c5_every_figure_is_that_of_material_explorer_over_many_made_up_plans(c):
    seen = Counter()
    for seed in range(60):
        in_use(seed)
        for asked in (period(seed), period(seed + 1)):
            seen += held_against_material_explorer(c, asked)
    assert min(seen[k] for k in ("not known", "Below zero", "Enough", "Waits for a delivery", "late", "later")) >= 5, (
        seen
    )


def test_t112_c5_every_figure_is_that_of_material_explorer_at_the_size_of_the_plant(c, of_the_plant):
    plant_in_use(of_the_plant)
    seen = held_against_material_explorer(c, {"months": 12}, every=False)
    seen += held_against_material_explorer(c, {"months": 4, "from": "2030-05"}, every=False)
    assert seen["Below zero"] > 500 and seen["Enough"] > 500, seen


def test_t112_p15_the_cable_a_month_under_the_other(c):
    asks = [(day(20), "100497.25"), (day(9, 1, 2027), "15135"), (day(9, 2, 2027), "7995.40"),
            (day(9, 3, 2027), "6269.20"), (day(9, 4, 2027), "2944.50"), (day(9, 5, 2027), "3073.90")]  # fmt: skip
    lots = [receipt(71000, date(2026, 11, 26)), receipt("7040.88", day(30)), receipt(50727, day(30, 1, 2027))]
    use([order(f"MO/{i}", s, q) for i, (s, q) in enumerate(asks)], [stock("23616.84")], lots, cutoff=day(16))
    said = ("opening", "demand", "stock", "dated", "late", "gap", "closing")
    rows = table(c, "projection", months=6)
    assert [[x[k] for k in said] for x in rows] == [
        [23616.84, 100497.25, 23616.84, 0, 71000, 5880.41, -5880.41],
        [-5880.41, 15135, 0, 7040.88, 0, 13974.53, -13974.53],
        [-13974.53, 7995.4, 0, 50727, 0, 0, 28757.07],
        [28757.07, 6269.2, 0, 0, 0, 0, 22487.87],
        [22487.87, 2944.5, 0, 0, 0, 0, 19543.37],
        [19543.37, 3073.9, 0, 0, 0, 0, 16469.47],
    ]
    # What is late holds the balance until March: then more is there than the 71,000.
    assert {x["onHand"] for x in rows} == {23616.84}
    # From February on the first month opens with what January left, and nothing is late in it a second time.
    first, *_ = table(c, "projection", months=2, **{"from": "2027-02"})
    assert [first[k] for k in said] == [-13974.53, 7995.4, 0, 50727, 0, 0, 28757.07]


def test_t112_p16_p41_the_bushing_and_the_example_from_files(c, clock):
    publish(c)
    first, *_ = [x for x in table(c, "projection", months=6) if x["code"] == "RM-01"]
    assert [first[k] for k in ("onHand", "held", "opening", "demand", "stock", "dated", "gap", "closing")] == [
        12, 2, 10, 15, 10, 6, 0, 1,
    ]  # fmt: skip
    clock(day(8))
    bushing()
    (x,) = table(c, "projection", months=1)
    assert [x[k] for k in ("opening", "demand", "stock", "dated", "gap", "closing")] == [56, 100, 56, 40, 4, -4]


def test_t112_r051_the_stock_of_the_day_stands_in_every_row_and_the_file_says_never_to_add_it(c):
    use([order("MO/1", day(5, 10), 100), order("MO/2", day(5), 100)], [stock(900, 0, 0)])
    heads, rows, notes = workbook(c, "projection", {"months": 6})
    at = heads.index("On hand, day of the files")
    assert [x[at] for x in rows] == [900] * 6  # and not 5,400
    assert "never add it up" in notes["On hand, day of the files"] and "never added up" in notes["Closing"]
    months = [x[heads.index("Month")] for x in rows]
    assert [f"{x:%b %Y}" for x in months][:2] == ["Dec 2026", "Jan 2027"] and len(set(months)) == 6
    assert [x[heads.index("Demand from before")] for x in rows] == [100, 0, 0, 0, 0, 0]
    # Grouped or not, a row more than the months would be a total.
    for group in ("code", "category"):
        assert len(workbook(c, "projection", {"months": 6}, group=group)[1]) == 6


def test_t112_c4_what_is_not_known_is_said_in_every_month_and_is_no_0(c):
    use([order("MO/1", day(5), 5), order("MO/2", day(5), 2)], [stock(None)], [receipt(4, day(9))])
    rows = table(c, "projection", months=3)
    assert [(x["demand"], x["onHand"], x["opening"], x["stock"], x["gap"], x["closing"]) for x in rows] == [
        (7, None, None, None, None, None), (0, None, None, None, None, None), (0, None, None, None, None, None),
    ]  # fmt: skip
    heads, in_file, _ = workbook(c, "projection", {"months": 3})
    assert {x[heads.index("Closing")] for x in in_file} == {"unknown"}
