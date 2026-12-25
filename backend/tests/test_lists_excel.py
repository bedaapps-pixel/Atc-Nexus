"""The Excel files of MO Readiness, the readiness chart, Procurement and Material Plan (T058), read back as Excel would:
one test for each line of “Done when”, and the scenarios of the book on these files: C5, C15, C46, A9, A22, A40, A53,
I02, I05, p18, p20, p41."""

import io
import random
import re
from collections import Counter
from datetime import date, datetime
from pathlib import Path

import openpyxl
import pytest

from planning import lists_excel
from planning.excel import EXCEPTIONS
from planning.models import Event, Receipt
from planning.notes import CHOICES
from tests.make import CUTOFF, day, fixture, line, order, order_row, receipt, receipt_row, ref, stock, stock_row
from tests.test_answers import a_bit_of_everything
from tests.test_buying import NOV, clock, keep, use  # noqa: F401
from tests.test_orders import publish_before, stocks
from tests.test_server import fresh, person, post, publish  # noqa: F401
from tests.test_steps import by, made_up

pytestmark = pytest.mark.django_db
WORDS = Path(__file__).parents[2] / "frontend/src/words"
C24 = "Overdue Incoming — Delivery Date Unconfirmed"


@pytest.fixture
def c():
    return person()


def get(c, path, **asked):
    r = c.get(f"/api/{path}", asked)
    assert r.status_code == 200, r.json()
    return r.json()


def refused(c, path, status=400, **asked):
    r = post(c, f"/api/{path}.xlsx", **{"revision": get(c, "revision")["revision"], "months": 6, "rows": []} | asked)
    assert r.status_code == status, r.content[:200]
    return r.json()["code"]


class File:
    def __init__(self, c, path, **asked):
        r = post(c, f"/api/{path}.xlsx", **{"revision": get(c, "revision")["revision"], "months": 6} | asked)
        assert r.status_code == 200, r.content[:300]
        book = openpyxl.load_workbook(io.BytesIO(r.content))
        assert book.sheetnames == ["Data", "Report Notes"]  # p20
        self.name = r["Content-Disposition"]
        self.sheet = book["Data"]
        self.heads, *rows = self.sheet.values
        assert len(set(self.heads)) == len(self.heads)
        self.rows = [dict(zip(self.heads, x, strict=True)) for x in rows]
        self.notes = {k: v for k, v in book["Report Notes"].values if k}
        assert self.notes["Rows"] == str(len(rows))

    def column(self, head):
        return [x[head] for x in self.rows]


def orders_file(c, rows=None, months=6, **asked):
    rows = get(c, "orders", months=months)["rows"] if rows is None else rows
    return File(c, "orders", months=months, **{"view": "all", "rows": [x["n"] for x in rows], "shown": "All"} | asked)


def buying_file(c, rows=None, months=6, **asked):
    rows = get(c, "buying", months=months)["actions"] if rows is None else rows
    asked = {"view": "supplier", "rows": [x["key"] for x in rows], "shown": "By Supplier"} | asked
    return File(c, "buying", months=months, **asked)


def as_day(iso):
    return iso and datetime.fromisoformat(iso[:10])


def known(value):
    return "unknown" if value is None else value


# ------------------------------------------------------------ the words


def test_t058_the_files_and_the_pages_use_the_same_words():
    shared = (WORDS.parent / "words.ts").read_text("utf-8") + (WORDS / "actions.ts").read_text("utf-8")
    orders, buying, shortages = (
        shared + (WORDS / f"{f}.ts").read_text("utf-8") for f in ("orders", "buying", "shortages")
    )
    assert list(lists_excel.NOT_STARTED) == [x for x in CHOICES if x != "back"]
    for said in (
        *lists_excel.STATE.values(), *lists_excel.WHY.values(), *lists_excel.NOT_STARTED.values(),
        lists_excel.NOT_ORDERED, lists_excel.NOT_NAMED, lists_excel.NO_SEC, lists_excel.NO_GROUP, C24,
    ):  # fmt: skip
        assert f'"{said}"' in orders, said
    for said in (
        *lists_excel.ACTIONS.values(), *lists_excel.ORIGIN.values(), lists_excel.NO_SUPPLIER, lists_excel.SOON,
        lists_excel.COME,
    ):  # fmt: skip
        assert f'"{said}"' in buying, said
    assert lists_excel.STILL.split("?")[0] + "?" in buying and lists_excel.NO_GROUP in shortages
    assert f'"{lists_excel.ALL_GROUPS}"' in shared


# ------------------------------------------------------------ MO Readiness


def test_t058_every_order_stands_there_as_on_the_page_whatever_holds_it(c, clock):  # noqa: F811
    """Every state, kind and cause that the server knows, each cell against the answer of the page."""
    clock(day(3))
    publish_before(c, a_bit_of_everything())
    one, two = "P/MO/00001", "P/MO/00002"
    post(c, "/api/notes/reasons", orders=[{"ref": one, "version": 0}], choice="other", words="=Paint")
    post(c, "/api/notes/reasons", orders=[{"ref": two, "version": 0}], choice="waits")
    post(c, "/api/notes/reasons", orders=[{"ref": two, "version": 1}], choice="back")
    listed = get(c, "orders", months=6)
    rows = listed["rows"][::-1]  # as somebody sorted them
    f = orders_file(c, rows)
    assert not any(re.search(r"step|free to use", h, re.IGNORECASE) for h in f.heads)  # the spec, and A22
    refs = {x["n"]: x["ref"] for x in rows}
    seen = Counter()
    for of, x in zip(f.rows, rows, strict=True):
        assert (of["Order"], of["Product"], of["UoM"], of["State in Odoo"]) == (
            x["ref"], x["product"] or None, x["uom"] or None, x["state"],
        )  # fmt: skip
        assert of["State"] == lists_excel.STATE[x["status"]]
        assert of["Waits for a Date"] == (C24 if x["unconfirmed"] else None)
        assert (of["SEC Item"], of["Product Group"]) == (x["sec"] or "No SEC item", x["group"] or "No product group")
        assert (of["Source Row"], of["Row of What Holds It"]) == (x["n"], x["held"][0]["row"] if x["held"] else None)
        assert (of["Quantity"], of["Start"]) == (known(x["qty"]), known(as_day(x["start"])))
        none = x["status"] == "none"
        assert of["Can Start"] == (None if none else known(as_day(x["ready"])))
        assert of["Days Late"] == (None if none else known(x["lateDays"]))
        assert (of["Why No Day"] is None) == (not x["why"]) and (x["ready"] is None) == bool(x["why"])
        assert of["Part of Order"] == refs.get(x["parentN"])
        first = x["held"][0] if x["held"] else None
        names = ("What Holds It", "Why It Holds", "Supplier", "Quantity Waited For", "Delivery Was or Is Due", "Days Overdue")  # fmt: skip
        assert of["Other Things That Hold It"] == max(0, len(x["held"]) - 1)
        if first is None:
            assert {of[k] for k in names} == {None}
            continue
        assert of["What Holds It"] == (first["material"] or lists_excel.WHY[first["cause"]])
        assert (of["Quantity Waited For"], of["Days Overdue"]) == (first["qty"], first["days"])
        assert of["Delivery Was or Is Due"] == as_day(first["due"])
        assert of["Supplier"] == ((first["supplier"] or "Supplier not named") if first["due"] else None)
        seen[first["kind"], of["Why It Holds"]] += 1
    assert seen.keys() >= {("buy", "Not ordered"), ("confirm", C24), ("advance", "Delivery after the Start")}
    assert {of for kind, of in seen if kind == "check"} >= {"Not in the stock file", "No start date"}
    assert set(f.column("State")) == set(lists_excel.STATE.values())
    by_ref = {x["Order"]: x for x in f.rows}
    reason = [by_ref[one][k] for k in ("Why It Did Not Start", "In Their Words", "Reason By", "Reason Of")]
    assert reason[:3] == ["Another reason", "=Paint", "Pat"] and isinstance(reason[3], datetime)
    assert by_ref[two]["Why It Did Not Start"] is None  # taken back
    assert f.notes["Report"] == "MO Readiness" and "Nexus MO Readiness 2026-12-01.xlsx" in f.name
    assert f.sheet.freeze_panes == "C2" and f.sheet.auto_filter.ref.endswith(str(len(rows) + 1))


def test_t058_one_view_holds_only_its_state_and_only_rows_of_the_period(c):
    use(
        [order("MO/1", day(3), 4), order("MO/2", day(4), 9), order("MO/3", day(4, 4, 2027), 1)],
        [stock(5)],
    )
    rows = {x["ref"]: x for x in get(c, "orders", months=12)["rows"]}
    assert orders_file(c, [rows["MO/2"]], view="short", shown="Uncovered Shortage").column("Order") == ["MO/2"]
    assert refused(c, "orders", view="ready", rows=[rows["MO/2"]["n"]]) == "bad_request"
    assert refused(c, "orders", view="all", rows=[rows["MO/3"]["n"]], months=3) == "bad_request"
    for rows_ in (None, 7, ["1"], [[1]], [{}], [1.0], [rows["MO/1"]["n"]] * 2):
        assert refused(c, "orders", view="all", rows=rows_) == "bad_request", rows_
    for asked in ({"view": "step"}, {"view": 7}, {"months": 0}, {"months": 13}, {"view": "readiness", "group": 7},
                  {"view": "readiness", "group": []}, {"view": "readiness", "group": ["TX", 7]}):  # fmt: skip
        assert refused(c, "orders", **asked) == "bad_request", asked
    assert orders_file(c, []).rows == []


# ------------------------------------------------------------ the chart of Overview


def test_t058_the_chart_for_all_groups_for_one_and_for_those_without_a_group(c):
    use(
        [
            order("MO/1", day(3), 4, product="[A] It"),
            order("MO/2", day(4), 9, product="[A] It"),
            order("MO/3", day(5), 1, product="[B] It"),
            order("MO/4", day(6), 1, product="[C] It"),
            order("MO/5", day(6, 2, 2027), 1, product="[C] It"),
        ],
        [stock(5)],
        references=[ref("A", "S-1", "TX"), ref("B", "S-2", "SUB")],
    )
    for months in (1, 6):
        bars = get(c, "overview", months=months)["readiness"]
        for group, shown in (
            (None, "All product groups"),
            ("TX", "Product group TX"),
            ("", "No product group"),
            (["SUB"], "Product group SUB"),
            (["TX", ""], "Product group TX, No product group"),
        ):
            asked = {} if group is None else {"group": group}
            f = File(c, "orders", months=months, view="readiness", **asked)
            want = Counter()
            for x in bars:
                if group is None or x["group"] in (group if isinstance(group, list) else [group]):
                    want[lists_excel.STATE[x["state"]]] += x["orders"]
            assert Counter(f.column("State")) == want and want, (months, group)
            assert f.notes["Shown"] == shown and f.notes["Report"] == "Readiness Chart"
    assert Event.objects.last().target == "readiness"
    for group in (["TX"] * (lists_excel.CHOSEN_MOST + 1), [1], 1):
        asked = {"revision": get(c, "revision")["revision"], "months": 6, "view": "readiness", "group": group}
        assert post(c, "/api/orders.xlsx", **asked).status_code == 400


def test_c4_the_file_leads_back_to_the_row_of_the_order_and_of_what_holds_it(c, clock):  # noqa: F811
    clock(day(3))
    lines = [order_row("P/MO/1", day(5), 1), order_row(None, None, 9, code="ST"), order_row("P/MO/2", None, 1)]
    publish(c, fixture(orders=lines, receipts=[receipt_row("IN/9", day(4), 1, code="ELSE")], **stocks(RM_01=9, ST=0)))
    rows = {x["Order"]: (x["Source Row"], x["What Holds It"], x["Row of What Holds It"]) for x in orders_file(c).rows}
    # The first row of the file holds its heads. The second order has no start, which is said of no component.
    assert rows == {"P/MO/1": (2, "ST", 3), "P/MO/2": (4, "No start date", None)}


# ------------------------------------------------------------ Procurement


def test_t058_every_action_stands_in_a_row_with_every_column_of_the_page(c, clock):  # noqa: F811
    clock(day(3))
    publish_before(c, a_bit_of_everything())
    listed = get(c, "buying", months=6)["actions"]
    plain = {"supplier": "Supplier", "code": "Material Code", "name": "Material Description", "uom": "UoM",
             "row": "Source Row", "open": "Open Quantity", "days": "Days Overdue"}  # fmt: skip
    seen = Counter()
    for view, first in ("supplier", "Supplier"), ("material", "Material Code"):
        rows = listed if view == "supplier" else listed[::-1]
        f = buying_file(c, rows, view=view)
        assert f.heads[0] == first and len(f.rows) == len(listed)
        for of, x in zip(f.rows, rows, strict=True):
            do = x["action"]
            seen[do] += 1
            assert of["Action"] == lists_excel.ACTIONS[do]
            for k, head in plain.items():
                assert of[head] == (x[k] if x[k] is not None or k != "supplier" else "No supplier"), (do, k)
            hidden = x["qty"] is None and do != "verify"
            assert of["Action Quantity"] == ("unknown" if hidden else x["qty"])
            assert of["Orders Affected"] == known(x["orders"])
            assert of["Needed By"] == ("unknown" if hidden else as_day(x["first"]))
            assert of["Scheduled"] == as_day(x["due"])
            assert of["Usable From"] == ("unknown" if do == "late" else as_day(x["usable"]))
            for k, head in (("po", "PO"), ("transfer", "Transfer"), ("country", "Country")):
                assert of[head] == ((x[k] or "unknown") if x["row"] else None), (do, k)
            assert of["Purchase Type"] == (x["origin"] and x["origin"].title())
            if x["passed"]:
                assert (of["Target Day"], of["Days Earlier"]) == ("Ask when it arrives", None)
            else:
                soon = "as soon as possible" if do in ("purchase", "expedite") else None
                assert of["Target Day"] == (as_day(x["target"]) or soon)
                assert of["Days Earlier"] == x["daysEarlier"]
            assert (of["Remark"] or "").startswith(C24) == (do == "late")
            assert ("Still coming?" in (of["Remark"] or "")) == x["still"]
            hold, check = x["hold"] or {}, x["check"] or {}
            assert [of[h] for h in ("QC Hold Qty", "Month-End Deficit", "Deficit After a Release")] == [
                hold.get(k) for k in ("held", "short", "rest")
            ]
            assert of["Month of the Deficit"] == as_day(hold.get("month"))
            assert [of[h] for h in ("Total of the Deliveries", "Total of the Stock Report", "Difference")] == [
                check.get(k) for k in ("deliveries", "stockReport", "difference")
            ]
            seen["passed"] += x["passed"]
            seen["still"] += x["still"]
            seen["unknown"] += hidden
    assert all(seen[k] for k in (*lists_excel.ACTIONS, "passed", "still", "unknown")), seen
    assert "Nexus Procurement 2026-12-01.xlsx" in f.name


def test_p41_the_example_of_the_book_is_two_rows_of_one_purchase_order(c, clock):  # noqa: F811
    """Expedite 5 KG by asking for 4 December: one PO, two action lines, one order; nothing to buy."""
    clock(CUTOFF)
    publish(c, fixture())
    actions = get(c, "buying")["actions"]
    f = buying_file(c, [x for x in actions if x["action"] == "expedite"])
    assert Counter(x["action"] for x in actions) == {"expedite": 2, "hold": 1}
    assert f.column("Action") == ["Expedite delivery"] * 2 and set(f.column("PO")) == {"PO-01"}
    assert f.column("Open Quantity") == [4, 2] and f.column("Action Quantity") == [4, 1]
    assert set(f.column("Target Day")) == {datetime(2026, 12, 4)} and set(f.column("Days Earlier")) == {2}
    assert set(f.column("Transfer")) == {"TEST/IN/01"} and len(set(f.column("Source Row"))) == 2
    (first, second) = orders_file(c).rows
    assert (first["Order"], first["State"], first["Can Start"]) == ("P/PCON/00001", "Ready Now", datetime(2026, 12, 1))
    assert (second["State"], second["Can Start"], second["Days Late"]) == ("Late Material", datetime(2026, 12, 7), 2)
    assert (second["What Holds It"], second["Quantity Waited For"], second["Other Things That Hold It"]) == (
        "RM-01", 4, 1,
    )  # fmt: skip


# ------------------------------------------------------------ Material Plan


def test_p15_the_material_plan_is_a_row_for_each_month_with_the_figures_of_the_cable(c):
    asks = [(day(20), "100497.25"), (day(9, 1, 2027), "15135"), (day(9, 2, 2027), "7995.40"),
            (day(9, 3, 2027), "6269.20"), (day(9, 4, 2027), "2944.50"), (day(9, 5, 2027), "3073.90")]  # fmt: skip
    lots = [receipt(71000, date(2026, 11, 26)), receipt("7040.88", day(30)), receipt(50727, day(30, 1, 2027))]
    use([order(f"MO/{i}", s, q) for i, (s, q) in enumerate(asks)], [stock("23616.84")], lots, cutoff=day(16))
    (x,) = get(c, "materials")["rows"]
    f = File(c, "plan", rows=[[x["n"], i] for i in range(6)])
    assert f.column("Month") == [datetime(2026, 12, 1), *(datetime(2027, m, 1) for m in range(1, 6))]
    assert f.column("Demand") == [100497.25, 15135, 7995.4, 6269.2, 2944.5, 3073.9]
    assert f.column(C24) == [71000, 0, 0, 0, 0, 0] and f.column("Incoming, Dated") == [0, 7040.88, 50727, 0, 0, 0]
    assert f.column("Monthly Gap") == [5880.41, 13974.53, 0, 0, 0, 0]
    assert f.column("Closing Balance") == [-5880.41, -13974.53, 28757.07, 22487.87, 19543.37, 16469.47]
    assert f.column("Allocated Stock") == [23616.84, 0, 0, 0, 0, 0] and set(f.column("Overdue Demand")) == {0}
    assert f.notes["Snapshot date"] == "16 Dec 2026" and "Nexus Material Plan 2026-12-16.xlsx" in f.name
    # As somebody sorted them; and nothing that is not there.
    assert File(c, "plan", rows=[[x["n"], 4], [x["n"], 1]]).column("Demand") == [2944.5, 15135]
    for rows in ([[x["n"], 6]], [[x["n"]]], [x["n"]], [[x["n"], 1, 1]], [[x["n"], [1]]], [[x["n"], 1.0]]):
        assert refused(c, "plan", rows=rows) == "bad_request", rows


def test_p18_the_material_plan_says_unknown_and_keeps_a_late_delivery_in_sight(c):
    use(
        [order("MO/1", day(3), line(5, "GONE"), line(4, "LATE"))],
        [stock(None, code="GONE"), stock(1, code="LATE")],
        [receipt(9, NOV, "LATE")],
    )
    rows = {x["code"]: x["n"] for x in get(c, "materials")["rows"]}
    (gone, late) = File(c, "plan", rows=[[rows["GONE"], 0], [rows["LATE"], 0]]).rows
    assert [gone[h] for h in ("Demand", "Allocated Stock", "Closing Balance")] == [5, "unknown", "unknown"]
    assert (late["Incoming, Dated"], late[C24], late["Closing Balance"], late["Allocated Stock"]) == (0, 9, 6, 1)
    assert (gone["Exceptions"], late["Exceptions"]) == ("Data Issue", None)


def test_p14_the_material_plan_says_beside_every_month_what_is_not_certain(c):
    """As the list on the page, which says “Not certain”: C43 stops what is advised, not the figures."""
    lots = [receipt(9, day(9), "DIFFER"), receipt(9, day(9), "AGREE")]
    asks = [order("MO/1", day(5), line(4, "DIFFER"), line(4, "AGREE")), order("MO/2", None, line(4, "UNREAD"))]
    asks.append(order("MO/3", day(5), line(4, "UNREAD")))
    use(asks, [stock(1, code="DIFFER", incoming=5), stock(1, code="AGREE", incoming=9), stock(1, code="UNREAD")], lots)
    listed = {x["code"]: x for x in get(c, "materials")["rows"]}
    f = File(c, "plan", rows=[[x["n"], i] for x in listed.values() for i in range(6)])
    said = {of["Material Code"]: of["Exceptions"] for of in f.rows}
    assert said == {"DIFFER": "Verify Supply", "AGREE": None, "UNREAD": "Data Issue"}
    assert {k for k, x in listed.items() if any(a["kind"] == "check" for a in x["actions"])} == {"DIFFER", "UNREAD"}
    assert {"Verify Supply", "Data Issue"} <= set(f.notes)


def test_what_is_not_certain_stands_in_the_order_of_the_pages():
    """Data Issue first, as `FIRST` in words/actions.ts has it."""
    pages = (WORDS / "actions.ts").read_text("utf-8")
    first = re.findall(r'"(\w+)"', re.search(r"FIRST[^=]*= \[(.*?)\]", pages, re.DOTALL)[1])
    assert [x for x in first if x in EXCEPTIONS] == list(EXCEPTIONS) == ["data", "verify"]


# ------------------------------------------------------------ the scenarios of the book on these files


def test_a9_c5_the_later_order_keeps_what_it_has_when_it_stands_alone_in_the_file(c):
    """Opening 10; 8 on day 1, 7 on day 2, 5 more on day 3: the later order has 2, misses 5 and is late."""
    use([order("MO/1", day(4), 8), order("MO/2", day(5), 7)], [stock(10)], [receipt(5, day(5))])
    rows = get(c, "orders")["rows"]
    whole, alone = orders_file(c, rows), orders_file(c, rows[1:], shown="“MO/2”")
    assert alone.rows == whole.rows[1:] and alone.notes["Shown"] == "“MO/2”"
    (x,) = alone.rows
    assert (x["State"], x["Quantity Waited For"], x["Can Start"], x["Days Late"]) == (
        "Late Material", 5, datetime(2026, 12, 6), 1,
    )  # fmt: skip


def test_i05_filtered_by_group_country_and_supplier_each_row_keeps_its_figures(c):
    use(
        [
            order("MO/1", day(5), line(5, "LATE"), product="[A] It"),
            order("MO/2", day(6), line(2, "LATE"), line(2, "SLOW"), product="[B] It"),
            order("MO/3", day(7), line(2, "SLOW"), product="[B] It"),
        ],
        [stock(1, code="LATE"), stock(0, code="SLOW")],
        [by(receipt(6, NOV, "LATE"), "Abroad"), by(receipt(4, day(20), "SLOW"), "Here")],
        references=[ref("A", "S-1", "TX"), ref("B", "S-2", "SUB")],
    )
    Receipt.objects.filter(supplier="Abroad").update(country="Germany")
    orders, actions = get(c, "orders")["rows"], get(c, "buying")["actions"]
    whole = {x["Order"]: x for x in orders_file(c, orders).rows}
    for group in ("TX", "SUB"):
        f = orders_file(c, [x for x in orders if x["group"] == group], shown=group)
        assert f.rows and all(x == whole[x["Order"]] and x["Product Group"] == group for x in f.rows)
    whole = {x["Source Row"]: x for x in buying_file(c, actions).rows}
    assert len(whole) == 2
    for key, value in (("country", "Germany"), ("supplierKey", "supplier:Here")):
        f = buying_file(c, [x for x in actions if x[key] == value])
        assert len(f.rows) == 1 and f.rows[0] == whole[f.rows[0]["Source Row"]]


def test_c46_a53_a_quantity_is_not_rounded_and_a_text_stays_a_text(c):
    use(
        [order("=1+MO/1", day(3), line("1.024", "007"), so="@S"), order("MO/2", day(3), line("1.024", "007"))],
        [stock(0, code="007")],
        [by(receipt("0.333", NOV, "007"), "=HYPERLINK(1)")],
    )
    buying = {x["Action"]: x for x in buying_file(c).rows}
    assert buying["Purchase required"]["Action Quantity"] == 1.715 and buying["Late delivery"]["Open Quantity"] == 0.333
    f = buying_file(c)
    row = next(r for r in f.sheet.iter_rows(min_row=2) if r[f.heads.index("Action Quantity")].value == 1.715)
    assert row[f.heads.index("Action Quantity")].number_format == "#,##0.00;[Red]-#,##0.00"
    for g, head in ((f, "Supplier"), (f, "Material Code"), (orders_file(c), "Order")):
        cells = [r[g.heads.index(head)] for r in g.sheet.iter_rows(min_row=2)]
        assert {x.data_type for x in cells} == {"s"}, head
    assert f.column("Material Code") == ["007", "007"] and "=HYPERLINK(1)" in f.column("Supplier")
    assert "=1+MO/1" in orders_file(c, shown="=1+1").column("Order")


def test_a40_zero_and_unknown_do_not_look_the_same(c):
    """Two lines of 0 ask for nothing; 5 is 5; and what is not in the stock file nobody knows."""
    use(
        [order("MO/1", day(3), line(0, "ZERO"), line(0, "ZERO")), order("MO/2", day(4), line(5, "GONE"))],
        [stock(0, code="ZERO"), stock(None, code="GONE")],
        [receipt(3, NOV, "GONE"), receipt(2, NOV, "ZERO")],
    )
    zero, gone = orders_file(c).rows
    assert (zero["State"], zero["Can Start"], zero["Why No Day"]) == ("No material lines", None, "Asks for 0 of its material")  # fmt: skip
    assert (gone["State"], gone["Can Start"], gone["Days Late"]) == ("Data Issue", "unknown", "unknown")
    late = {x["Material Code"]: x for x in buying_file(c).rows}
    assert [late["ZERO"][h] for h in ("Action Quantity", "Orders Affected", "Needed By")] == [0, 0, None]
    assert [late["GONE"][h] for h in ("Action Quantity", "Orders Affected", "Needed By")] == ["unknown"] * 3


def test_a22_c15_the_ignored_column_changes_no_file(c, clock):  # noqa: F811
    clock(CUTOFF)
    said = []
    for free in (0, 60, None):
        publish(c, fixture(stock=[stock_row("RM-01", 12, 6, free=free), stock_row("RM-02", 0, 0, free=free)]))
        n = {x["code"]: x["n"] for x in get(c, "materials")["rows"]}["RM-01"]
        files = orders_file(c), buying_file(c), File(c, "plan", rows=[[n, 0]])
        assert not any("free" in str(h).casefold() for f in files for h in f.heads)
        said.append([f.rows for f in files])
    assert said[0] == said[1] == said[2]


def test_i02_a_file_of_a_plan_that_is_not_in_use_any_more_is_refused_and_none_was_taken(c):
    use([order("MO/1", day(3), 5)], [stock(0)])
    old = get(c, "revision")["revision"]
    use([order("MO/1", day(3), 5)], [stock(0)])
    for path, asked in (("orders", {"view": "readiness"}), ("orders", {}), ("buying", {}), ("plan", {})):
        assert refused(c, path, 409, revision=old, **asked) == "stale"
        r = post(c, f"/api/{path}.xlsx", months=6, rows=[])
        assert (r.status_code, r.json()["code"]) == (400, "bad_request")
    assert not Event.objects.filter(what="exported", result="done").exists()
    assert refused(c, "buying", view="step") == "bad_request"
    assert refused(c, "buying", rows=["purchase:NONE|KG"]) == "bad_request"


def test_t058_who_took_which_file_stays_written_down_and_whoever_reads_may_take_one(c):
    use([order("MO/1", day(3), 5)], [stock(0)])
    reader = person("reader", publish=False)
    f = orders_file(reader, shown="x" * 1300)
    buying_file(reader)
    File(reader, "plan", rows=[])
    told = Event.objects.filter(what="exported").order_by("pk").values_list("who", "target", "detail")
    revision = get(c, "revision")["revision"]
    assert [(who, target, d["rows"], d["revision"]) for who, target, d in told] == [
        ("reader", "orders", 1, revision), ("reader", "procurement", 1, revision), ("reader", "plan", 0, revision),
    ]  # fmt: skip
    assert f.notes["Shown"] == "x" * 1199 + "…" and f.notes["Exported"].endswith(" by Pat")
    assert (f.notes["Snapshot date"], f.notes["Period"]) == ("01 Dec 2026", "Dec 2026 to May 2027")
    assert f.notes["Plan revision"] == str(revision) and f.notes["Calculation"].startswith("Version")


def test_c5_many_made_up_plans_no_row_is_missing_and_none_stops_the_file(c):
    seen = Counter()
    for seed in range(60):
        keep(made_up(random.Random(seed)))
        for months in (1, 6):
            orders, buying = get(c, "orders", months=months)["rows"], get(c, "buying", months=months)["actions"]
            f = orders_file(c, orders, months)
            assert f.column("Order") == [x["ref"] for x in orders], seed
            bars = get(c, "overview", months=months)["orders"]["all"]
            assert len(File(c, "orders", months=months, view="readiness").rows) == bars, seed
            g = buying_file(c, buying, months)
            for of, x in zip(g.rows, buying, strict=True):
                qty = x["qty"] if x["action"] == "verify" else known(x["qty"])
                assert (of["Material Code"], of["Source Row"], of["Action Quantity"], of["Orders Affected"]) == (
                    x["code"], x["row"], qty, known(x["orders"]),
                ), seed  # fmt: skip
            seen["orders"] += len(orders)
            seen["actions"] += len(buying)
    assert min(seen.values()) > 200, seen
