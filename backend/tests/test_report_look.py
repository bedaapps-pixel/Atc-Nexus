"""How a report looks to one person (T152): every figure, chart, colour and bar held against the rows counted another
way, on the page and in its Excel file; and the way back, which leaves nothing behind."""

import io
import random
from collections import Counter, defaultdict
from datetime import date, timedelta

import openpyxl
import pytest

from planning.models import User
from planning.reports import REPORTS
from team import my_reports
from team.models import MyReports
from tests.make import CUTOFF, day, line, order, receipt, stock
from tests.test_buying import NOV, clock, use  # noqa: F401
from tests.test_reports import get
from tests.test_reports_all import in_use, period
from tests.test_rights import signed_in
from tests.test_server import person, post

pytestmark = pytest.mark.django_db
SHORT = [r for r in REPORTS if not r.long]


@pytest.fixture
def c():
    return person()


def many_late(seed: int) -> None:
    """A plan whose deliveries are nearly all late: of several suppliers, countries and units, over some months."""
    r = random.Random(f"T152 {seed}")
    codes = [("A", "KG"), ("B", "M"), ("C", "PC"), ("D", "KG"), ("E", "L")]
    late = []
    for i in range(r.randint(0, 45)):
        code, uom = r.choice(codes)
        x = receipt(r.randint(1, 400) / 4, CUTOFF - timedelta(days=r.randint(1, 160)), code, uom, ref=f"IN/{i}")
        x.supplier = r.choice(["Copper House", "Wire Works", "Kabel GmbH", "Paint and Co", "Nut and Bolt"])
        x.country = r.choice(["Egypt", "Germany", "China", ""])
        x.po = f"PO-{i % 7}"
        late.append(x)
    needs = [line(r.randint(1, 60), code, uom) for code, uom in codes]
    use([order("MO/1", day(20), *needs)], [stock(0, code=code, uom=uom) for code, uom in codes], late)


def looks(report: str, step: str = "one", **look) -> None:
    my_reports.change(User.objects.get(username="planner"), report, lambda _: look, step, "Set it up")


def item(id: str, title: str, how: str = "count", column: str = "", where=(), **more) -> dict:
    return {"id": id, "title": title, "how": how, "column": column, "where": [*where]} | more


def chart(id: str, by: str, how: str = "count", column: str = "", where=(), **more) -> dict:
    return item(id, f"By {by}", how, column, where, **{"kind": "bars", "split": "", "most": 0, "by": by} | more)


def page(c, report: str, **asked):
    """The page, and its rows by the names of the columns; what stands over some of them comes by an address of its own."""
    r = get(c, f"reports/{report}", **asked)
    ids = [x["id"] for x in r["columns"]]
    rows = [dict(zip(ids, x["cells"], strict=True)) | {"_": x} for x in r["rows"]]
    return r, rows


def over(c, report: str, r, rows=None, status=200, **asked):
    if rows is None:
        return r["look"]["over"]
    keys = [x["_"]["key"] for x in rows]
    got = post(c, f"/api/reports/{report}/over", revision=r["revision"], rows=keys, **asked)
    assert got.status_code == status, got.content[:300]
    if len(rows) == len(r["rows"]):
        assert got.json() == r["look"]["over"]
    return got.json()


def summed(rows, column: str) -> dict[str, float]:
    out: dict[str, float] = defaultdict(float)
    for x in rows:
        if isinstance(x[column], (int, float)):
            out[x.get("uom", "")] += x[column]
        else:
            out[x.get("uom", "")] += 0
    return out


# ------------------------------------------------------------ every figure over many made-up plans


def test_t152_c1_figures_and_charts_are_those_of_the_rows_counted_another_way(c):
    seen = Counter()
    late = [["days", "above", ["30"]]]
    looks(
        "late",
        figures=[item("f1", "Lines"), item("f2", "Open", "sum", "open"), item("f3", "Suppliers", "different", "supplier"),
                 item("f4", "Very late", where=late)],
        charts=[chart("c1", "supplier", kind="lying"), chart("c2", "due"), chart("c3", "supplier", split="origin"),
                chart("c4", "supplier", "max", "days")],
    )  # fmt: skip
    for seed in range(40):
        many_late(seed)
        asked = period(seed)
        r, every = page(c, "late", **asked)
        assert [x["title"] for x in r["look"]["over"]["figures"]] == ["Lines", "Open", "Suppliers", "Very late"]
        for rows in (every, every[::2]):  # all of them, and what a filter leaves
            got = over(c, "late", r, rows, **asked)
            f1, f2, f3, f4 = got["figures"]
            assert f1["values"] == [{"value": len(rows), "unit": ""}]
            if rows:
                assert {x["unit"]: x["value"] for x in f2["values"]} == pytest.approx(
                    dict(sorted(summed(rows, "open").items(), key=lambda x: -x[1])[:3])
                )
            nameless = {"Supplier not named", "No supplier"}
            assert f3["values"][0]["value"] == len({x["supplier"] for x in rows} - nameless - {""})
            assert f4["values"][0]["value"] == sum(isinstance(x["days"], (int, float)) and x["days"] > 30 for x in rows)
            assert f4["about"] == "Days late above 30"
            c1, c2, c3, c4 = got["charts"]
            if not rows:
                assert all(
                    x == {"id": x["id"], "title": x["title"], "about": "", "kind": x["kind"], "empty": True}
                    for x in got["charts"]
                )
                continue
            by = Counter(x["supplier"] for x in rows)
            drawn = c1["chart"]
            assert dict(zip(drawn["labels"], drawn["series"][0]["values"], strict=True)) == by
            assert drawn["series"][0]["values"] == sorted(by.values(), reverse=True) and drawn["whole"]
            months = Counter(x["due"][:7] for x in rows)
            said = zip(c2["chart"]["labels"], c2["chart"]["series"][0]["values"], strict=True)
            assert {k[:7]: v for k, v in said if v} == months
            assert c2["chart"]["labels"] == sorted(c2["chart"]["labels"])
            both = Counter((x["supplier"], x["origin"]) for x in rows)
            split = c3["chart"]
            assert {(label, s["name"]): v for s in split["series"]
                    for label, v in zip(split["labels"], s["values"], strict=True) if v} == both  # fmt: skip
            most = {k: max(x["days"] for x in rows if x["supplier"] == k) for k in by}
            assert dict(zip(c4["chart"]["labels"], c4["chart"]["series"][0]["values"], strict=True)) == most
            seen["rows"] += len(rows)
            seen["units"] += len(f2["values"]) > 1
            seen["split"] += len(split["series"]) > 1
    assert min(seen.values()) >= 5, seen


def test_t152_c1_colours_bars_and_which_rows_are_those_of_the_cells_and_the_same_in_excel(c):
    seen, other = Counter(), signed_in("someone")
    looks(
        "late",
        name="Who is late", line="What to ask for first", heads={"days": "Late by"},
        order=["supplier", "days", "open", "due"], hidden={"origin": True, "country": False},
        only=[["days", "above", ["5"]]], sort=[{"id": "days", "desc": True}], group="-",
        rules=[{"id": "r1", "tone": "red", "cells": [], "where": [["days", "above", ["30"]]]},
               {"id": "r2", "tone": "amber", "cells": ["open"], "where": [["open", "at_least", ["10"]]]}],
        bars=["days", "open"], figures=[item("f1", "Lines")], charts=[chart("c1", "supplier")],
    )  # fmt: skip
    for seed in range(24):
        many_late(seed)
        r, rows = page(c, "late")
        whole = get(other, "reports/late")  # nobody else sees any of it
        ids = [x["id"] for x in whole["columns"]]
        days = ids.index("days")
        assert "look" not in whole and whole["name"] == "Overdue incoming"
        left = {x["key"] for x in whole["rows"] if isinstance(x["cells"][days], (int, float)) and x["cells"][days] > 5}
        assert {x["_"]["key"] for x in rows} == left
        assert [x["days"] for x in rows] == sorted((x["days"] for x in rows), reverse=True)
        assert (r["name"], r["one"]) == ("Who is late", "What to ask for first")
        heads = {x["id"]: x for x in r["columns"]}
        assert next(iter(heads)) == ids[0]
        assert [x for x in heads if x in ("days", "open", "due")] == ["days", "open", "due"]
        assert heads["days"]["head"] == "Late by" and "Days late" in heads["days"]["means"]
        assert heads["origin"]["hidden"] and not heads["country"].get("hidden") and r["look"]["group"] == "-"
        assert r["look"]["only"] == "Late by above 5"
        for x in rows:
            tones = x["_"].get("tones", {})
            assert tones == ({"": "red"} if x["days"] > 30 else {}) | (
                {"open": "amber"} if isinstance(x["open"], (int, float)) and x["open"] >= 10 else {}
            )
            seen["red"] += "" in tones
            seen["amber"] += "open" in tones
        full = {"days": defaultdict(float), "open": defaultdict(float)}
        for x in rows:
            full["days"][""] = max(full["days"][""], x["days"])
            full["open"][x["uom"]] = max(full["open"][x["uom"]], x["open"])
        assert r["look"]["bars"] == {k: {u: v for u, v in x.items() if v} for k, x in full.items()}
        if rows:
            seen["files"] += _in_excel(c, r, rows)
    assert min(seen.values()) >= 5, seen


def _in_excel(c, r, rows) -> int:
    ids = [x["id"] for x in r["columns"]]
    got = post(
        c, "/api/reports/late.xlsx", revision=r["revision"], months=6, rows=[x["_"]["key"] for x in rows], columns=ids
    )
    assert got.status_code == 200, got.content[:300]
    assert "Nexus Overdue incoming" in got["Content-Disposition"]  # an address and the activity know it by that
    book = openpyxl.load_workbook(io.BytesIO(got.content))
    assert book.sheetnames == ["Data", "Figures and Charts", "Report Notes"]
    data = book["Data"]
    heads = [x.value for x in data[1]]
    assert heads[ids.index("days")] == "Late by"
    at, of = heads.index("Late by") + 1, heads.index("Open") + 1
    for n, x in enumerate(rows, start=2):
        assert data.cell(n, at).value == x["days"]
        fills = [data.cell(n, i).fill.fgColor.rgb for i in (1, of)]
        tones = x["_"].get("tones", {})
        assert (fills[0] == "00000000") == ("" not in tones)
        assert (fills[1] != "00000000") == bool(tones)
        assert (fills[0] != fills[1]) == ("open" in tones)  # the colour of a cell stands over that of its row
    bars = [(str(k.sqref), rule.type) for k, some in data.conditional_formatting._cf_rules.items() for rule in some]
    assert bars and {kind for _, kind in bars} == {"dataBar"}
    beside = [[x for x in row if x is not None] for row in book["Figures and Charts"].values]
    assert ["Lines", len(rows)] in [x[:2] for x in beside]
    drawn = Counter(x["supplier"] for x in rows)
    assert {x[0]: x[1] for x in beside if x and x[0] in drawn} == drawn
    assert len(book["Figures and Charts"]._charts) == 1
    notes = [(k, v) for k, v in book["Report Notes"].values if k]
    assert ("Called", "Who is late") in notes and ("Shows only", "Late by above 5") in notes
    assert ("Colour", "Red row: Late by above 30") in notes and any(k.startswith("Bar in") for k, _ in notes)
    return 1


# ------------------------------------------------------------ the way back


def test_t152_c4_each_of_the_ten_changed_in_every_way_and_the_original_is_again_that_of_today(c):
    in_use(5)
    user = User.objects.get(username="planner")
    before = {r.id: get(c, f"reports/{r.id}") for r in REPORTS}
    assert len(before) == 10
    for r in REPORTS:
        columns, ids = r.columns, [x["id"] for x in before[r.id]["columns"]]
        number = next((x.id for x in columns if x.kind == "number" and x.id != "row"), "")
        more = {} if r.long else {
            "figures": [item("f1", "Rows")], "charts": [chart("c1", columns[0].id, most=5)], "bars": [number],
            "only": [[columns[0].id, "known", []]],
        }  # fmt: skip
        looks(
            r.id, name="Mine", line="As I read it", heads={columns[1].id: "Second"}, hidden={columns[2].id: True},
            order=[ids[i] for i in (0, 3, 1, 2, *range(4, len(ids)))], sort=[{"id": columns[1].id, "desc": True}], group="-",
            rules=[{"id": "r1", "tone": "green", "cells": [], "where": [[columns[0].id, "known", []]]}], **more,
        )  # fmt: skip
        now = get(c, f"reports/{r.id}")
        assert now["name"] == "Mine" and now != before[r.id]
        assert [x["id"] for x in now["columns"]][:3] == [columns[0].id, columns[3].id, columns[1].id]
        assert all(x["tones"] == {"": "green"} for x in now["rows"])
        version = my_reports.of(user)["version"]
        got = post(c, "/api/my-reports/original", report=r.id, version=version)
        assert got.status_code == 200 and r.id not in got.json()["changed"]
        assert get(c, f"reports/{r.id}") == before[r.id]  # cell for cell, and nothing besides
        assert got.json()["undo"][r.id] == "Original"
        back = post(c, "/api/my-reports/undo", report=r.id, version=version + 1).json()
        assert back["names"][r.id] == "Mine" and get(c, f"reports/{r.id}") == now


def test_t152_c4_one_request_is_one_undo_and_a_report_changed_since_stays(c):
    user = User.objects.get(username="planner")
    use([order("MO/1", day(20), line(5, "A"))], [stock(0, code="A")])
    name = lambda x, to, step: my_reports.change(user, x, lambda look: look | {"name": to}, step, step)  # noqa: E731
    name("buy", "First", "one")
    name("buy", "Second", "one")
    name("expedite", "Third", "one")
    name("expedite", "Fourth", "two")
    own = my_reports.own(user)
    assert own["undo"]["buy"] == "one" and own["undo"]["expedite"] == "two"
    version = own["version"]
    my_reports.undo(user, "buy", version)
    now = my_reports.of(user)
    assert "buy" not in now["looks"] and now["looks"]["expedite"]["name"] == "Fourth"
    my_reports.undo(user, "expedite", now["version"])
    assert my_reports.of(user)["looks"]["expedite"]["name"] == "Third"
    my_reports.undo(user, "expedite", my_reports.of(user)["version"])
    assert my_reports.of(user)["looks"] == {}
    got = post(c, "/api/my-reports/undo", report="expedite", version=my_reports.of(user)["version"])
    assert (got.status_code, got.json()["code"]) == (409, "nothing")


def test_t152_c4_two_windows_and_what_is_refused(c):
    use([order("MO/1", day(20), line(5, "A"))], [stock(0, code="A")])
    looks("buy", name="Mine")
    got = post(c, "/api/my-reports/undo", report="buy", version=0)
    assert (got.status_code, got.json()["code"]) == (409, "changed")
    assert got.json()["mine"]["names"] == {"buy": "Mine"}  # the page shows them as they are now
    for wrong in ({"report": "nothing", "version": 1}, {"version": 1}, {"report": "buy", "version": "x"}):
        assert post(c, "/api/my-reports/original", **wrong).status_code == 400
    assert get(c, "my-reports")["names"] == {"buy": "Mine"}
    other = signed_in("someone")
    assert get(other, "my-reports")["changed"] == [] and MyReports.objects.count() == 1


def test_t152_c5_taken_off_and_back_and_the_list_counts_only_the_rows_it_shows(c):
    user = User.objects.get(username="planner")
    use(
        [order("MO/1", day(20), line(5, "A"), line(3, "B")), order("MO/2", day(9), line(6, "LATE"))],
        [stock(0, code="A"), stock(1, code="B"), stock(0, code="LATE")],
        [receipt(9, NOV, "LATE")],
    )
    my_reports.remove(user, "buy", "one", "Take it off")
    own = get(c, "my-reports")
    assert own["removed"] == ["buy"] == own["gone"] and own["undo"]["buy"] == "Take it off"
    assert get(c, "reports/buy")["rows"]  # an address that was kept still opens it
    looks("buy", "two", only=[["code", "is", ["A"]]])
    own = get(c, "my-reports")
    assert own["rows"] == {"buy": 1} and own["gone"] == []
    got = post(c, "/api/my-reports/back", report="buy").json()
    assert got["removed"] == [] and got["changed"] == ["buy"]


# ------------------------------------------------------------ what a plan does not have any more


def test_t152_what_the_plan_in_use_does_not_have_is_passed_over_and_said(c):
    use([order("MO/1", day(20), line(5, "A"))], [stock(0, code="A")])
    looks(
        "shortages", hidden={"m2027-05": True, "gone": True}, order=["code", "gone", "uom", "name"], sort=[{"id": "gone", "desc": True}],
        only=[["gone", "known", []]], bars=["gone"], charts=[chart("c1", "gone")], figures=[item("f1", "Rows")],
        rules=[{"id": "r1", "tone": "red", "cells": ["gone"], "where": [["code", "known", []]]}],
    )  # fmt: skip
    r, rows = page(c, "shortages")
    assert rows and [x["id"] for x in r["columns"]][:3] == ["code", "uom", "category"]
    assert r["look"]["rules"] == [] and r["look"]["bars"] == {} and r["look"]["only"] == "" == r["look"]["sorted"]
    got = over(c, "shortages", r)
    assert "no column" in got["charts"][0]["refused"] and got["figures"][0]["values"][0]["value"] == len(rows)
    asked = {
        "months": 6,
        "revision": r["revision"],
        "rows": [x["_"]["key"] for x in rows],
        "columns": [x["id"] for x in r["columns"]],
    }
    got = post(c, "/api/reports/shortages.xlsx", **asked)
    assert got.status_code == 200, got.content


def test_t152_the_day_of_the_files_is_that_of_the_plan_in_use(c):
    looks("late", rules=[{"id": "r1", "tone": "red", "cells": [], "where": [["due", "below", ["files"]]]}])
    for cutoff in (CUTOFF, date(2027, 1, 15)):
        use([order("MO/1", day(20), line(5, "A"))], [stock(0, code="A")], [receipt(9, NOV, "A")], cutoff=cutoff)
        r, rows = page(c, "late")
        assert r["look"]["rules"][0]["says"] == "Red row: Was due below the day of the files"
        assert rows and all(x["_"]["tones"] == {"": "red"} for x in rows)
