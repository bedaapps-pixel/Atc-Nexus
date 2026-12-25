"""Buying, from the server (T055): one test for each line of its “Done when”, and each scenario of the book on these
answers. R012, R013, R019, R023, R024, R027, R029, R030, R031, R033."""

import random
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.db import connection
from django.db.models import F
from django.test import Client
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from engine.allocate import plan
from engine.model import Inputs
from engine.steps import is_late
from planning import once, steps, store
from planning.buying import DIFFERS, origin, quantity
from planning.models import Batch, Need, Note, Order, Receipt, Site, User, Wait
from tests.make import CUTOFF, day, fixture, line, order, order_row, receipt, ref, stock
from tests.test_server import fresh, person, publish  # noqa: F401
from tests.test_steps import by, family, made_up

pytestmark = pytest.mark.django_db
VENDOR = "supplier:Test Vendor"
NOV = date(2026, 11, 20)


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    """The day somebody reads it: that of the files, unless a test says another."""

    def set_to(d):
        monkeypatch.setattr("django.utils.timezone.localdate", lambda: d)

    set_to(CUTOFF)
    return set_to


@pytest.fixture
def c():
    return person()


def use(orders, stocks, receipts=(), cutoff=CUTOFF, references=()):
    """A plan from rows and not from files, in use: the same calculation, and kept by the same function."""
    return keep(Inputs(cutoff, list(orders), list(stocks), list(receipts), list(references)))


def keep(inputs):
    batch = Batch.objects.create(
        cutoff=inputs.cutoff,
        uploaded_by=User.objects.first(),
        state="published",
        published_at=timezone.now(),
        rules=steps.RULES,
    )
    store.save(batch, plan(inputs), inputs.stock)
    Site.objects.update(active=batch, revision=F("revision") + 1)
    return batch


def get(c, path="", **asked):
    r = c.get(f"/api/buying{path}", asked)
    assert r.status_code == 200, r.json()
    return r.json()


def calls(c, **asked):
    return {x["key"]: x for x in get(c, **asked)["calls"]}


def panel(c, key=VENDOR, **asked):
    return get(c, "/supplier", key=key, **asked)


def deliveries(c, key=VENDOR, **asked):
    return panel(c, key, **asked)["deliveries"]


def advised(c, months=6):
    """What Materials says, by material: the quantity of each action."""
    return {
        (x["code"], x["uom"]): {a["kind"]: a["qty"] for a in x["actions"]}
        for x in c.get("/api/materials", {"months": months}).json()["rows"]
    }


def rows_of(c, action=None, **asked):
    """The rows of Procurement, of one action or of all."""
    return [x for x in get(c, **asked)["actions"] if action in (None, x["action"])]


def counted(c, **asked):
    """By action: how many rows and how many pairs of material and unit, without those that have none."""
    return {k: (v["rows"], v["pairs"]) for k, v in get(c, **asked)["counts"].items() if v["rows"]}


def forward(rows):
    return sum(x["needed"] for x in rows if x["kind"] == "earlier")


def unsure(rows):
    return sum(x["needed"] for x in rows if x["kind"] in ("still", "date"))


# ------------------------------------------------------------ the worked examples of the book


def test_t055_page_41_bring_forward_5_kg_to_4_december(c):
    """From the files. Two lines of one purchase order, one order waits, nothing to buy."""
    publish(c)
    (row,) = get(c)["calls"]
    assert (row["key"], row["supplier"], row["country"], row["origin"]) == (
        VENDOR, "Test Vendor", "Saudi Arabia", "local",
    )  # fmt: skip
    assert (row["dates"], row["still"], row["earlier"], row["others"], row["oldest"]) == (0, 0, 2, 0, None)
    assert (row["orders"], row["throughParts"], row["frees"], row["first"]) == (1, 0, 1, "2026-12-05")
    assert row["pos"] == ["PO-01"] and row["copied"] is None
    assert row["materials"] == [{"code": "RM-01", "uom": "KG", "name": "Test wire"}]
    said = panel(c)
    assert forward(said["deliveries"]) == 5 == advised(c)["RM-01", "KG"]["advance"]
    one, two = said["deliveries"]
    assert one == {
        "transfer": "TEST/IN/01",
        "po": "PO-01",
        "row": 2,
        "material": "RM-01",
        "name": "Test wire",
        "uom": "KG",
        "open": 4,
        "needed": 4,
        "due": "2026-12-06",
        "days": None,
        "usable": "2026-12-07",
        "target": "2026-12-04",
        "daysEarlier": 2,
        "kind": "earlier",
        "passed": False,
        "check": None,
        "serves": [{"ref": "P/MO/00002", "sec": "TEST-01", "qty": 4, "waits": True}],
    }
    assert (two["row"], two["open"], two["needed"]) == (3, 2, 1)
    (waits,) = said["orders"]
    assert (waits["ref"], waits["start"], waits["also"], waits["through"]) == ("P/MO/00002", "2026-12-05", [], False)
    assert said["message"] == (
        "Dear Test Vendor,\n\nPlease deliver earlier than planned:\n"
        "- PO-01: RM-01, Test wire, 4 KG, due 6 Dec 2026, to deliver by 4 Dec 2026\n"
        "- PO-01: RM-01, Test wire, 2 KG, due 6 Dec 2026, 1 KG of it to deliver by 4 Dec 2026\n\nThank you."
    )


def test_p41_p19_two_action_lines_of_one_purchase_order_with_all_they_say(c):
    publish(c)
    one, two, hold = rows_of(c)
    assert one == {
        "key": "expedite:2",
        "action": "expedite",
        "n": 1,
        "code": "RM-01",
        "uom": "KG",
        "name": "Test wire",
        "supplier": "Test Vendor",
        "supplierKey": VENDOR,
        "country": "Saudi Arabia",
        "origin": "local",
        "po": "PO-01",
        "transfer": "TEST/IN/01",
        "row": 2,
        "open": 4,
        "qty": 4,
        "orders": 1,
        "first": "2026-12-05",
        "due": "2026-12-06",
        "usable": "2026-12-07",
        "target": "2026-12-04",
        "daysEarlier": 2,
        "days": None,
        "still": False,
        "passed": False,
        "request": None,
        "hold": None,
        "check": None,
    }
    assert (two["row"], two["po"], two["open"], two["qty"], two["target"]) == (3, "PO-01", 2, 1, "2026-12-04")
    # 2 KG are held while a delivery is to come earlier, so they are worth a look (p14). It ends with 1 left.
    assert hold["key"] == "hold:RM-01|KG" and (hold["qty"], hold["orders"], hold["supplier"]) == (0, 1, None)
    assert hold["hold"] == {"held": 2, "adds": 2, "month": None, "short": 0, "relief": 0, "rest": 0}
    assert counted(c) == {"expedite": (2, 1), "hold": (1, 1), "all": (3, 1)}  # and nothing to purchase


def bushing():
    asks = ((1, 8, 40), (2, 10, 20), (3, 10, 32), (4, 30, 8))
    return use([order(f"MO/{i}", day(d), q) for i, d, q in asks], [stock(56)], [receipt(40, day(15))], cutoff=day(8))


def test_t055_page_16_the_bushing_36_to_bring_forward_and_4_to_buy(c, clock):
    clock(day(8))
    bushing()
    (x,) = deliveries(c)
    assert (x["open"], x["needed"], x["due"], x["usable"], x["target"], x["daysEarlier"]) == (
        40, 36, "2026-12-15", "2026-12-16", "2026-12-09", 6,
    )  # fmt: skip
    assert x["serves"] == [
        {"ref": "MO/2", "sec": "", "qty": 4, "waits": True},
        {"ref": "MO/3", "sec": "", "qty": 32, "waits": True},
        {"ref": "MO/4", "sec": "", "qty": 4, "waits": False},  # in time for this one
    ]
    assert "40 KG, due 15 Dec 2026, 36 KG of it to deliver by 9 Dec 2026" in panel(c)["message"]
    one, buy = rows_of(c)
    said = ("action", "open", "qty", "orders", "first", "due", "usable", "target", "daysEarlier")
    assert [one[k] for k in said] == [
        "expedite", 40, 36, 2, "2026-12-10", "2026-12-15", "2026-12-16", "2026-12-09", 6,
    ]  # fmt: skip
    assert (buy["key"], buy["supplier"], buy["supplierKey"], buy["origin"], buy["open"]) == (
        "purchase:RM-01|KG", "Unassigned", None, None, None,
    )  # fmt: skip
    assert (buy["qty"], buy["orders"], buy["first"], buy["target"]) == (4, 1, "2026-12-30", "2026-12-24")
    assert counted(c) == {"expedite": (1, 1), "purchase": (1, 1), "all": (2, 1)}


def test_t055_page_15_the_cable_a28_a54(c, clock):
    """19,854.94 to bring forward, 71,000 to confirm, nothing to buy. What comes on the 30th is usable on the first."""
    clock(day(16))
    asks = [(day(20), "100497.25"), (day(9, 1, 2027), "15135"), (day(9, 2, 2027), "7995.40"),
            (day(9, 3, 2027), "6269.20"), (day(9, 4, 2027), "2944.50"), (day(9, 5, 2027), "3073.90")]  # fmt: skip
    lots = [receipt(71000, date(2026, 11, 26)), receipt("7040.88", day(30)), receipt(50727, day(30, 1, 2027))]
    use([order(f"MO/{i}", s, q) for i, (s, q) in enumerate(asks)], [stock("23616.84")], lots, cutoff=day(16))
    rows = deliveries(c)
    assert (round(forward(rows), 2), unsure(rows)) == (19854.94, 71000)
    assert advised(c)["RM-01", "KG"]["advance"] == 19854.94
    assert [(x["kind"], x["days"], x["usable"]) for x in rows] == [
        ("date", 20, None), ("earlier", None, "2027-01-01"), ("earlier", None, "2027-02-01"),
    ]  # fmt: skip
    said = panel(c)["message"]
    assert "71,000 KG, was due 26 Nov 2026" in said
    assert "7,040.88 KG, due 30 Dec 2026, 5,880.41 KG of it to deliver by 19 Dec 2026" in said
    late, *earlier = rows_of(c)
    assert (late["action"], late["open"], late["qty"], late["days"], late["usable"], late["target"]) == (
        "late", 71000, 71000, 20, None, None,
    )  # fmt: skip
    # What January takes of the first, 1,160.47, is in time for it.
    assert [(x["action"], x["open"], x["qty"], x["orders"], x["target"]) for x in earlier] == [
        ("expedite", 7040.88, 5880.41, 1, "2026-12-19"), ("expedite", 50727, 13974.53, 1, "2027-01-08"),
    ]  # fmt: skip
    assert counted(c) == {"late": (1, 1), "expedite": (2, 1), "all": (3, 1)}


# ------------------------------------------------------------ whom to call


def late_ones(c):
    """North: two that an order waits for. South: one an order waits for and one it does not. West: only one that no
    open order asks for. East: in time."""
    lots = [
        by(receipt(5, NOV, ref="IN/1"), "North"),
        by(receipt(5, NOV, ref="IN/2"), "North"),
        by(receipt(5, day(1, 9), "RM-02", ref="IN/3"), "South"),
        by(receipt(50, day(2, 9), "RM-02", ref="IN/4"), "South"),
        by(receipt(9, day(1, 8), "ELSE", ref="IN/5"), "West"),
        by(receipt(5, day(2), "RM-03", ref="IN/6"), "East"),
    ]
    use(
        [order("MO/1", day(5), 10), order("MO/2", day(20), line(5, "RM-02")), order("MO/3", day(9), line(5, "RM-03"))],
        [stock(0), stock(0, code="RM-02"), stock(0, code="RM-03")],
        lots,
    )


def test_t055_every_late_delivery_is_asked_about_p14_p18(c):
    """R027. Also one that no order waits for, and one whose material nobody asks for."""
    late_ones(c)
    rows = get(c)["calls"]
    told = [(x["key"], x["dates"], x["still"], x["orders"], x["oldest"]) for x in rows]
    assert told == [
        ("supplier:South", 2, 2, 1, 91),  # two like North, and older ones (p17)
        ("supplier:North", 2, 0, 1, 11),
        ("supplier:West", 1, 1, 0, 122),  # the oldest, but only one
    ]
    # Each is a row, in the same order; those that nobody needs with a quantity of 0 (p18).
    said = ("action", "supplier", "transfer", "qty", "orders", "first", "days", "still", "n")
    assert [tuple(x[k] for k in said) for x in rows_of(c)] == [
        ("late", "South", "IN/3", 5, 1, "2026-12-20", 91, True, 2),
        ("late", "South", "IN/4", 0, 0, None, 90, True, 2),
        ("late", "North", "IN/1", 5, 1, "2026-12-05", 11, False, 1),
        ("late", "North", "IN/2", 5, 1, "2026-12-05", 11, False, 1),
        ("late", "West", "IN/5", 0, 0, None, 122, True, None),  # no open order asks for this material
    ]
    assert counted(c) == {"late": (5, 3), "all": (5, 3)}
    assert sum(x["dates"] for x in rows) == Receipt.objects.filter(overdue=True, counted=True).count() == 5
    south = deliveries(c, "supplier:South")
    # The older one goes first (R004), so the order waits for it. The other is asked about all the same.
    assert [(x["transfer"], x["needed"], len(x["serves"])) for x in south] == [("IN/3", 5, 1), ("IN/4", 0, 0)]
    assert deliveries(c, "supplier:West")[0]["needed"] == 0
    west = panel(c, "supplier:West")
    assert west["orders"] == [] and "- IN/5: ELSE, Name of ELSE, 9 KG, was due 1 Aug 2026" in west["message"]


def test_t055_what_is_in_time_is_shown_and_not_asked_about(c):
    lots = [receipt(5, NOV, ref="IN/1"), receipt(3, day(2), ref="IN/2"), receipt(9, day(9), ref="IN/3")]
    use([order("MO/1", day(5), 8)], [stock(0)], lots)
    row = calls(c)[VENDOR]
    assert (row["dates"], row["earlier"], row["others"], row["pos"]) == (1, 0, 2, ["PO-01"])
    said = panel(c)
    assert said["deliveries"][0]["daysEarlier"] is None  # it has no day that could be earlier
    assert [(x["transfer"], x["kind"], x["needed"], x["target"]) for x in said["deliveries"]] == [
        ("IN/1", "date", 5, "2026-12-04"), ("IN/2", "other", 0, None), ("IN/3", "other", 0, None),
    ]  # fmt: skip
    assert said["deliveries"][1]["serves"] == [{"ref": "MO/1", "sec": "", "qty": 3, "waits": False}]
    assert said["message"].count("\n- ") == 1 and "5 KG, was due 20 Nov 2026" in said["message"]
    # A supplier that only has some in time is not called.
    use([order("MO/1", day(5), 8)], [stock(0)], [receipt(8, day(2))])
    assert get(c)["calls"] == [] and c.get("/api/buying/supplier", {"key": VENDOR}).status_code == 404


def test_t055_the_message_first_what_may_not_come_then_new_dates_then_earlier_days(c):
    """R029 at its edge. In each part first what orders wait for, then the longest late."""
    lots = [
        receipt(1, day(20), ref="IN/1"),
        receipt(7, CUTOFF - timedelta(days=60), "RM-02", ref="IN/2"),  # nobody waits for it
        receipt(1, CUTOFF - timedelta(days=61), ref="IN/3"),
        receipt(1, CUTOFF - timedelta(days=1), ref="IN/4"),
    ]
    use([order("MO/1", day(5), 3)], [stock(0)], lots)
    rows = deliveries(c)
    assert [(x["transfer"], x["kind"], x["days"]) for x in rows] == [
        ("IN/3", "still", 61), ("IN/4", "date", 1), ("IN/2", "date", 60), ("IN/1", "earlier", None),
    ]  # fmt: skip
    said = panel(c)["message"]
    parts = said.split("\n\n")
    assert [p.split("\n")[0] for p in parts] == [
        "Dear Test Vendor,",
        "These are more than 60 days late. Are they still coming, and when?",
        "Please give us a new delivery date for:",
        "Please deliver earlier than planned:",
        "Thank you.",
    ]
    assert parts[2].split("\n")[1:] == [
        "- PO-01: RM-01, Name of RM-01, 1 KG, was due 30 Nov 2026",
        "- PO-01: RM-02, Name of RM-02, 7 KG, was due 2 Oct 2026",
    ]


def test_t055_nobody_is_asked_to_bring_forward_what_was_due_since_the_files_were_made(c, clock):
    """Read on the 9th: what was due on the 8th and the 9th has left or has not, and no earlier day can be asked for.
    It is still one to bring forward by the day of the files, here and in every count."""
    lots = [receipt(2, day(d), ref=f"IN/{d}") for d in (8, 9, 10)]
    use([order("MO/1", day(5), 6)], [stock(0)], lots)

    def heads():
        return [p.split("\n")[0] for p in panel(c)["message"].split("\n\n")[1:-1]]

    assert heads() == ["Please deliver earlier than planned:"]
    before = calls(c)
    clock(day(9))
    assert [(x["kind"], x["passed"], x["target"]) for x in deliveries(c)] == [
        ("earlier", True, None), ("earlier", True, None), ("earlier", False, None),
    ]  # fmt: skip
    assert panel(c)["message"] == (
        "Dear Test Vendor,\n\nThese were due by today. Have they left, and when do they arrive?\n"
        "- PO-01: RM-01, Name of RM-01, 2 KG, was due 8 Dec 2026\n"
        "- PO-01: RM-01, Name of RM-01, 2 KG, was due 9 Dec 2026\n\n"
        "Please deliver earlier than planned:\n"
        "- PO-01: RM-01, Name of RM-01, 2 KG, due 10 Dec 2026, to deliver as soon as possible\n\nThank you."
    )
    assert calls(c) == before and counted(c) == {"expedite": (3, 1), "all": (3, 1)}
    said = ("passed", "target", "daysEarlier", "days")
    assert [tuple(x[k] for k in said) for x in rows_of(c)] == [
        (True, None, None, None), (True, None, None, None), (False, None, None, None),
    ]  # fmt: skip


def test_t055_the_message_holds_no_order_no_stock_and_no_other_supplier(c):
    lots = [by(receipt(5, NOV, ref="IN/1"), "North", "PO-1"), by(receipt(9, day(9), ref="IN/2"), "South", "PO-2")]
    use([order("P/MO/00077", day(5), 13)], [stock(1234, held=1230)], lots)
    said = panel(c, "supplier:North")["message"]
    assert not any(x in said for x in ("MO", "77", "123", "South", "PO-2", "IN/1")) and "North" in said


def test_t055_each_delivery_names_its_transfer_its_row_and_its_orders_p17_p18(c):
    lots = [receipt(12, NOV, ref="IN/7"), receipt(30, day(20), ref="IN/8")]
    use([order(f"MO/{i}", day(i), 5) for i in (3, 4, 5, 6)], [stock(0)], lots)
    rows = deliveries(c)
    assert [(x["transfer"], x["row"]) for x in rows] == [("IN/7", lots[0].row), ("IN/8", lots[1].row)]
    assert [[(s["ref"], s["qty"]) for s in x["serves"]] for x in rows] == [
        [("MO/3", 5), ("MO/4", 5), ("MO/5", 2)], [("MO/5", 3), ("MO/6", 5)],
    ]  # fmt: skip
    # What orders do not take of a delivery is no part of what is needed.
    assert [(x["open"], x["needed"]) for x in rows] == [(12, 12), (30, 8)]


def test_t055_two_lines_of_one_order_are_one_order_with_both(c):
    use([order("MO/1", day(5), 4, 3)], [stock(0)], [receipt(9, NOV)])
    assert deliveries(c)[0]["serves"] == [{"ref": "MO/1", "sec": "", "qty": 7, "waits": True}]


def test_t055_the_day_to_ask_for_r012(c, clock):
    def asked():
        use([order("MO/1", day(5), 5)], [stock(0)], [receipt(5, day(8))])
        (x,) = deliveries(c)
        return x["target"], x["daysEarlier"], panel(c)["message"].split("to deliver ")[1].split("\n")[0]

    assert asked() == ("2026-12-04", 4, "by 4 Dec 2026")
    clock(day(4))
    assert asked() == ("2026-12-04", 4, "by 4 Dec 2026")
    clock(day(5))  # never a day that has passed
    assert asked() == (None, None, "as soon as possible")


def test_t055_an_order_that_waits_for_its_part_counts_under_that_supplier_and_once(c):
    """R023, p13, A010. The quantity is counted once, both orders are, and one of them waits through a part."""
    use(family(day(9), day(2), 5), [stock(0)], [receipt(5, NOV)])
    row = calls(c)[VENDOR]
    assert (row["orders"], row["throughParts"], row["frees"], row["first"]) == (2, 1, 2, "2026-12-02")
    said = panel(c)
    assert unsure(said["deliveries"]) == 5 == advised(c)["RM-01", "KG"]["confirm"]
    assert said["deliveries"][0]["serves"] == [{"ref": "MO/2", "sec": "", "qty": 5, "waits": True}]
    assert [(x["ref"], x["through"]) for x in said["orders"]] == [("MO/2", False), ("MO/1", True)]
    # With a component of its own from him it waits itself, and still once.
    lots = [receipt(5, NOV), receipt(5, NOV, "RM-02")]
    use(family(day(9), day(2), 5, own=[line(5, "RM-02")]), [stock(0), stock(0, code="RM-02")], lots)
    row = calls(c)[VENDOR]
    assert (row["orders"], row["throughParts"]) == (2, 0)


def test_t055_a_quantity_to_buy_for_a_part_is_counted_once(c):
    use(family(day(9), day(2), 5), [stock(0)])
    (b,) = rows_of(c)
    assert (b["qty"], b["orders"], b["target"]) == (5, 1, "2026-12-01")  # the part; its order waits through it
    said = get(c, f"/material/{b['n']}")
    assert (said["qty"], [(x["ref"], x["qty"], x["through"]) for x in said["orders"]]) == (
        5, [("MO/2", 5, False), ("MO/1", 5, True)],
    )  # fmt: skip


def test_r036_suppliers_by_their_late_lines_then_the_oldest_then_the_name(c):
    """Those without a late one come after them, the first need first. What an answer would free is a figure in the row and orders nothing (R024)."""

    def of(name, *days_late, starts=()):
        nonlocal n
        lots.extend(by(receipt(1, CUTOFF - timedelta(days=x), name), name) for x in days_late)
        lots.extend(by(receipt(1, s, name), name) for s in starts)  # each comes a day too late
        for s in starts:
            n += 1
            orders.append(order(f"MO/{n}", s, line(1 + len(days_late), name)))

    n, lots, orders = 0, [], []
    of("Two late", 1, 2)
    of("One old", 70)
    of("one late B", 5, starts=[day(5), day(6), day(7)])
    of("One late A", 5)
    of("None late", starts=[day(9)])
    of("A none late", starts=[day(10)])
    use(orders, [stock(0, code=x) for x in dict.fromkeys(x.code for x in lots)], lots)
    rows = get(c)["calls"]
    assert [(x["supplier"], x["dates"], x["oldest"]) for x in rows] == [
        ("Two late", 2, 2), ("One old", 1, 70), ("One late A", 1, 5), ("one late B", 1, 5),
        ("None late", 0, None), ("A none late", 0, None),
    ]  # fmt: skip
    assert list(dict.fromkeys(x["supplierKey"] for x in rows_of(c) if x["supplierKey"])) == [x["key"] for x in rows]


def test_r024_what_an_answer_frees_is_what_nothing_else_holds(c):
    starts = [day(5), day(2, 1, 2027)]
    both = order("MO/9", day(9), line(1), line(1, "RM-02"))
    use([*(order(f"MO/{i}", s, 1) for i, s in enumerate(starts)), both], [stock(0), stock(0, code="RM-02")],
        [receipt(9, NOV)])  # fmt: skip
    row = calls(c)[VENDOR]
    assert (row["orders"], row["frees"]) == (3, 2)


def test_t055_what_else_holds_an_order_is_named(c):
    lots = [by(receipt(5, NOV), "North"), by(receipt(5, NOV, "RM-02"), "South"), by(receipt(5, NOV, "RM-05"), "")]
    lines = [line(5), line(5, "RM-02"), line(5, "RM-03"), line(5, "RM-04"), line(5, "RM-05")]
    stocks = [stock(0, code=f"RM-0{i}") for i in (1, 2, 3, 5)]
    use(family(day(9), None, own=lines), stocks, lots)
    (x,) = panel(c, "supplier:North")["orders"]
    assert {a["key"]: a["name"] for a in x["also"]} == {
        "supplier:South": "South",
        "buy:RM-03|KG": "RM-03",
        "data:no_stock:RM-04|KG": "RM-04",
        "transfer:IN/1": "Supplier not named",
        "data:no_components:MO/2": "MO/2",
    }


# ------------------------------------------------------------ who the supplier is


@pytest.mark.parametrize(
    ("country", "is_"),
    [
        (" saudi arabia ", "local"), ("Saudi Arabia", "local"), ("SAUDI  ARABIA", "local"),
        ("Germany", "import"), ("Oman", "import"),
        ("", "unknown"), (" ", "unknown"), ("-", "unknown"), ("N/A", "unknown"), ("n/a ", "unknown"),
        ("Unknown", "unknown"), ("UNKNOWN", "unknown"), ("—", "unknown"),
    ],
)  # fmt: skip
def test_t055_p14_local_import_or_not_known(c, country, is_):
    lot = receipt(5, NOV)
    lot.country = country
    use([order("MO/1", day(5), 5)], [stock(0)], [lot])
    row = calls(c)[VENDOR]
    assert (origin(country), row["origin"]) == (is_, is_)
    assert row["country"] == ("" if is_ == "unknown" else " ".join(country.split()))


def test_t055_the_country_of_a_supplier_over_all_its_rows(c):
    """One row names it and another does not: it is known. Two that do not agree: it is not guessed."""

    def said(*countries):
        lots = [receipt(5, NOV) for _ in countries]
        for lot, x in zip(lots, countries, strict=True):
            lot.country = x
        use([order("MO/1", day(5), 5)], [stock(0)], lots)
        row = calls(c)[VENDOR]
        return row["country"], row["origin"]

    assert said("", "Saudi Arabia", " saudi arabia") == ("Saudi Arabia", "local")
    assert said("", "Oman") == ("Oman", "import")
    assert said("Oman", "Italy") == ("Italy, Oman", "import")
    assert said("Oman", "Saudi Arabia") == ("Oman, Saudi Arabia", "unknown")


def test_t055_two_spellings_are_two_suppliers(c):
    lots = [by(receipt(5, NOV), "Test Vendor"), by(receipt(5, NOV), "TEST VENDOR"), by(receipt(5, NOV), "Test Vendor.")]
    use([order("MO/1", day(5), 15)], [stock(0)], lots)
    assert {k: x["frees"] for k, x in calls(c).items()} == {
        "supplier:Test Vendor": 0, "supplier:TEST VENDOR": 0, "supplier:Test Vendor.": 0,
    }  # fmt: skip


def test_t055_without_a_supplier_one_row_for_each_purchase_order(c):
    lots = [
        by(receipt(5, NOV, ref="IN/1"), po="PO-7"),
        by(receipt(5, NOV, ref="IN/2"), po="PO-7"),
        by(receipt(5, NOV, ref="IN/3"), po="PO-8"),
        by(receipt(5, NOV, ref="IN/4")),
        by(receipt(5, NOV, ref="IN/4")),
        by(receipt(5, NOV, ref="IN/5"), "PO-7", po="PO-7"),  # a supplier of that name is another one
    ]
    use([order("MO/1", day(5), 30)], [stock(0)], lots)
    rows = calls(c)
    assert {k: (x["supplier"], x["dates"], x["pos"]) for k, x in rows.items()} == {
        "po:PO-7": ("Supplier not named", 2, ["PO-7"]),
        "po:PO-8": ("Supplier not named", 1, ["PO-8"]),
        "transfer:IN/4": ("Supplier not named", 2, []),
        "supplier:PO-7": ("PO-7", 1, ["PO-7"]),
    }
    assert [x["transfer"] for x in deliveries(c, "po:PO-7")] == ["IN/1", "IN/2"]
    said = panel(c, "transfer:IN/4")["message"]
    assert said.startswith("Dear supplier,") and said.count("- IN/4: RM-01") == 2


def test_t055_the_mark_of_a_copied_message_stands_at_its_key_alone(c):
    lots = [by(receipt(5, NOV), "North"), by(receipt(5, NOV), "South"), by(receipt(5, NOV), po="PO-7")]
    use([order("MO/1", day(5), 15)], [stock(0)], lots)
    me, at = User.objects.get(), timezone.now()
    Note.objects.create(kind="message", about="supplier:North", by=me, at=at, version=3)
    Note.objects.create(kind="reason", about="supplier:South", by=me)  # a reason is no mark
    Note.objects.create(kind="message", about="po:PO-7", by=me, at=at)
    marks = {k: x["copied"] for k, x in calls(c).items()}
    assert marks["supplier:South"] is None and marks["po:PO-7"]["version"] == 1
    assert marks["supplier:North"] == {"at": f"{at:%Y-%m-%dT%H:%M:%S}.{at.microsecond // 1000:03}Z", "by": "Pat", "version": 3}  # fmt: skip


# ------------------------------------------------------------ what to buy


def test_t055_to_buy_is_the_quantity_of_materials_for_3_6_and_12_months(c):
    orders = [
        order(f"MO/{i}", day(3, m, y), 10.5) for i, (m, y) in enumerate([(12, 2026), (2, 2027), (4, 2027), (9, 2027)])
    ]
    use(orders, [stock(4)])
    seen = []
    for months in (3, 6, 12):
        (b,) = rows_of(c, months=months)
        assert b["qty"] == advised(c, months)["RM-01", "KG"]["buy"]
        said = get(c, f"/material/{b['n']}", months=months)
        assert said["qty"] == b["qty"] and len(said["orders"]) == b["orders"]
        seen.append((b["qty"], b["orders"]))
    assert seen == [(17, 2), (27.5, 3), (38, 4)]


@pytest.mark.parametrize(
    ("start", "by_"),
    [(day(5, 1, 2027), "2027-01-04"), (day(1, 1, 2027), "2026-12-31"), (day(28), "2026-12-24"), (day(1), None)],
)
def test_t055_the_day_what_is_to_be_bought_has_to_arrive_r030_c19_c21(c, start, by_):
    use([order("MO/1", start, 5)], [stock(0)])
    (b,) = rows_of(c)
    said = get(c, f"/material/{b['n']}")
    assert b["target"] == said["by"] == by_
    words = {
        None: "as soon as possible", "2027-01-04": "by 4 Jan 2027", "2026-12-31": "by 31 Dec 2026",
        "2026-12-24": "by 24 Dec 2026",
    }  # fmt: skip
    assert said["request"] == f"RM-01  Name of RM-01\nQuantity: 5 KG\nDeliver {words[by_]}"


def test_t055_the_first_who_asks_may_be_covered_and_the_day_is_of_who_is_not(c):
    use([order("MO/1", day(3), 5), order("MO/2", day(20), 5)], [stock(5)])
    (b,) = rows_of(c)
    assert (b["qty"], b["orders"], b["first"], b["target"]) == (5, 1, "2026-12-20", "2026-12-19")


def test_t055_the_day_is_of_the_order_whose_component_it_is(c):
    """The frame starts on the 10th, its panel already on the 5th: the steel is wanted for the frame."""
    use(family(day(5), day(10), 5), [stock(0)])
    (b,) = rows_of(c)
    assert (b["orders"], b["first"], b["target"]) == (1, "2026-12-10", "2026-12-09")  # the starts do not fit


def test_t055_an_order_without_a_start_waits_in_every_period(c):
    """For what its part misses: it is not known when, so it is not left out."""
    use(family(None, day(9), 5), [stock(0)], [receipt(3, NOV)])
    for months in (1, 12):
        said = get(c, months=months)
        assert [x["orders"] for x in (*said["calls"], *said["actions"])] == [2, 1, 1]
        assert len(get(c, "/material/1", months=months)["orders"]) == 2
    assert [x["start"] for x in panel(c)["orders"]] == ["2026-12-09", None]


def test_t055_what_has_to_arrive_first_stands_first(c):
    orders = [
        order(f"MO/{i}", day(d), line(q, code))
        for i, (d, q, code) in enumerate([(9, 1, "B"), (3, 2, "Z"), (9, 5, "A")])
    ]
    use(orders, [stock(0, code=x) for x in "ABZ"])
    assert [x["code"] for x in rows_of(c)] == ["Z", "A", "B"]


def test_t055_one_code_in_two_units_is_two_materials(c):
    """The stock counts KG. What is asked for in M cannot be judged, and is not added to the other."""
    use([order("MO/1", day(5), line(5), line(7, uom="M"))], [stock(0)], [receipt(3, NOV, uom="KG")])
    assert [(b["code"], b["uom"], b["qty"]) for b in rows_of(c, "purchase")] == [("RM-01", "KG", 2)]
    assert calls(c)[VENDOR]["materials"] == [{"code": "RM-01", "uom": "KG", "name": "Name of RM-01"}]


def test_one_name_alone_has_the_line_of_its_list(c):
    """The card over a name asks for one supplier or one material, and gets the very line of the list."""
    lots = [by(receipt(3, NOV, f"A{i}"), f"S{i % 3}") for i in range(6)]
    use(
        [order(f"MO/{i}", day(5), line(5, f"A{i}")) for i in range(6)]
        + [order("MO/9", day(6), line(2, "A1", uom="M"))],
        [stock(i, code=f"A{i}", held=0) for i in range(6)],
        lots,
    )
    for months in (1, 6):
        suppliers = get(c, months=months)["calls"]
        assert {x["key"] for x in suppliers} == {"supplier:S0", "supplier:S1", "supplier:S2"}
        for row in suppliers:
            assert get(c, "/call", key=row["key"], months=months) == {"calls": [row]}
        rows = c.get("/api/materials", {"months": months}).json()
        assert len(rows["rows"]) == 7  # A1 in KG and in M are two
        for row in rows["rows"]:
            one = c.get("/api/materials", {"months": months, "key": f"{row['code']}|{row['uom']}"}).json()
            assert one == rows | {"rows": [row]}
    for key in ("", "supplier:Nobody", "buy:A1|KG", "x" * 5000):
        assert get(c, "/call", key=key) == {"calls": []}
    for key in ("", "A1", "a1|KG", "A1|KG|"):
        assert c.get("/api/materials", {"key": key}).json()["rows"] == []
    assert c.get("/api/buying/call?key=%00").status_code == 400


# ------------------------------------------------------------ what quality holds


def test_t055_c36_a_hold_and_what_it_would_cover_p14(c):
    """Short at the end of the worst month 30: the hold covers 7 of it, 23 stay short."""
    use(
        [order("MO/1", day(5), 20), order("MO/2", day(5, 1, 2027), 20)],
        [stock(17, held=7)],
        [receipt(5, day(28, 1, 2027))],
    )
    (b,) = rows_of(c, "purchase")
    assert (b["qty"], get(c, f"/material/{b['n']}")["held"], advised(c)["RM-01", "KG"]["hold"]) == (25, 7, 7)
    (x,) = rows_of(c, "hold")
    assert (x["qty"], x["orders"], x["first"]) == (7, 2, "2026-12-05")
    assert x["hold"] == {"held": 7, "adds": 7, "month": "2027-01-01", "short": 30, "relief": 7, "rest": 23}
    # One material under several actions is one pair (p14).
    assert counted(c) == {"purchase": (1, 1), "expedite": (1, 1), "hold": (1, 1), "all": (3, 1)}


def test_t055_more_on_hold_than_there_is_adds_only_what_there_is(c):
    """5 in stock, 7 of them held: a release adds 5, at the material to buy as at the order and on Materials."""
    use([order("MO/1", day(5), 20)], [stock(5, held=7)])
    (todo,) = c.get(f"/api/orders/{Order.objects.get().n}").json()["todo"]
    assert get(c, "/material/1")["held"] == todo["held"] == 5
    (x,) = rows_of(c, "hold")
    assert x["hold"] == {"held": 7, "adds": 5, "month": "2026-12-01", "short": 20, "relief": 5, "rest": 15}
    assert x["qty"] == advised(c)["RM-01", "KG"]["hold"] == 5


def test_t055_a19_all_of_it_held(c):
    use([order(f"MO/{i}", day(3), 1) for i in range(8)], [stock(200, held=200)])
    buy, hold = rows_of(c)
    said = hold["hold"]
    assert (said["held"], said["short"], said["relief"], said["rest"], hold["orders"]) == (200, 8, 8, 0, 8)
    assert (buy["action"], buy["qty"]) == ("purchase", 8)  # it is never counted by itself


def test_t055_a_hold_that_helps_nobody_is_not_there_and_one_that_an_order_waits_beside_is(c):
    use([order("MO/1", day(3), 5)], [stock(10, held=5)])
    assert rows_of(c) == []
    use([order("MO/1", day(3), 9)], [stock(8, held=3)], [receipt(9, NOV)])  # nothing is below zero at a month's end
    (h,) = rows_of(c, "hold")
    assert (h["hold"]["held"], h["hold"]["short"], h["qty"], h["orders"]) == (3, 0, 0, 1)
    assert advised(c)["RM-01", "KG"]["hold"] == 0


# ------------------------------------------------------------ figures that do not agree


def test_t055_c43_neither_buy_nor_an_earlier_day_and_both_figures(c):
    """R033: 10 on the way, too late for A; the stock report says 8. B misses 5."""
    use(
        [order("MO/1", day(5), 10), order("MO/2", day(6), 5)],
        [stock(0, incoming=8)],
        [receipt(10, day(8)), receipt(1, NOV, "X")],
    )
    said = get(c)
    assert said["counts"]["purchase"]["rows"] == 0 and calls(c)[VENDOR]["earlier"] == 0
    verify, late = rows_of(c, "verify"), rows_of(c, "late")
    assert [(x["code"], x["qty"], x["orders"], x["first"]) for x in verify] == [("RM-01", None, 2, "2026-12-05")]
    refs, lot = {o.ref: o.n for o in Order.objects.all()}, Receipt.objects.get(code="RM-01")
    assert verify[0]["check"] == {
        "deliveries": 10,
        "stockReport": 8,
        "difference": 2,
        "orders": [
            {"n": refs["MO/1"], "ref": "MO/1", "sec": "", "start": "2026-12-05"},
            {"n": refs["MO/2"], "ref": "MO/2", "sec": "", "start": "2026-12-06"},
        ],
        "receipts": [{"transfer": "IN/1", "po": "PO-01", "row": lot.n, "open": 10, "due": "2026-12-08"}],
    }
    assert [x["code"] for x in late] == ["X"] and counted(c) == {"late": (1, 1), "verify": (1, 1), "all": (2, 2)}
    x = next(x for x in deliveries(c) if x["material"] == "RM-01")
    # It stands under what is not asked about, and says why.
    assert (x["kind"], x["needed"], x["target"], x["check"]) == ("other", 0, None, {"deliveries": 10, "stockReport": 8})
    assert "RM-01" not in panel(c)["message"] and "buy" not in advised(c)["RM-01", "KG"]
    r = c.get("/api/buying/material/1")
    assert (r.status_code, r.json()["code"]) == (404, "gone")


def test_t055_c43_an_incoming_below_zero_and_no_delivery_is_to_check(c):
    """R033, p14. Every order of the material is to check, and nobody waits for a purchase: neither here nor on
    Materials."""
    use([order("MO/1", day(5), 7)], [stock(0, incoming=-2)])
    assert Order.objects.get().step == "check" and advised(c)["RM-01", "KG"] == {"check": None}
    assert c.get("/api/buying/material/1").status_code == 404
    (x,) = rows_of(c)
    assert (x["action"], x["qty"], x["orders"], x["target"]) == ("verify", None, 1, None)
    said = x["check"]
    assert (said["deliveries"], said["stockReport"], said["difference"], said["receipts"]) == (0, -2, 2, [])


def test_t055_c43_a_late_delivery_is_asked_about_all_the_same(c):
    use([order("MO/1", day(5), 10)], [stock(0, incoming=8)], [receipt(10, NOV)])
    row = calls(c)[VENDOR]
    assert (row["dates"], row["orders"], row["frees"]) == (1, 1, 0)
    (x,) = deliveries(c)
    assert (x["kind"], x["needed"], x["check"]) == ("date", 10, {"deliveries": 10, "stockReport": 8})
    assert "10 KG, was due 20 Nov 2026" in panel(c)["message"]
    assert [(x["action"], x["qty"]) for x in rows_of(c)] == [("late", 10), ("verify", None)]


@pytest.mark.parametrize(("incoming", "differs"), [(257.6, True), (267.4, False), (267.4005, False), (300, False)])
def test_t055_a50_the_control_column_is_only_a_check(c, incoming, differs):
    """The book's order waits for nothing but the check. A late delivery beside it brings the supplier into the list."""
    lots = [receipt(267.4, day(4)), receipt(1, NOV, "ELSE")]
    use([order("MO/1", day(20), 2405.1)], [stock(2140.4, incoming=incoming)], lots)
    assert [r["action"] for r in rows_of(c)] == ["late"] + ["verify"] * differs
    x = next(x for x in deliveries(c) if x["material"] == "RM-01")
    assert (x["kind"], x["check"] is not None) == ("other", differs)


def test_t055_a_delivery_of_a_material_with_a_fault_is_asked_about_and_its_shares_are_not_known(c):
    """R014, R027: a dash and not 0."""
    use([order("A/7", day(5), 5), order("B/7", day(5), 5)], [stock(0)], [receipt(9, NOV)])
    (x,) = deliveries(c)
    assert (x["kind"], x["open"], x["needed"], x["serves"]) == ("date", 9, None, [])
    assert "9 KG, was due 20 Nov 2026" in panel(c)["message"]
    assert calls(c)[VENDOR]["orders"] == 0
    assert [(x["action"], x["open"], x["qty"], x["orders"]) for x in rows_of(c)] == [("late", 9, None, None)]


# ------------------------------------------------------------ the other scenarios of the book


def test_a30_a31_c23_c24_c45_60_late_and_40_in_time(c):
    use([order("MO/1", day(5), 100)], [stock(0)], [receipt(60, NOV), receipt(40, day(4))])
    for months in (1, 6, 12):  # it has no day, and it is counted once however long the period is
        rows = deliveries(c, months=months)
        assert [(x["kind"], x["open"], x["needed"]) for x in rows] == [("date", 60, 60), ("other", 40, 0)]
        assert {r["action"] for r in rows_of(c, months=months)} == {"late"}
        assert calls(c, months=months)[VENDOR]["dates"] == 1


def test_a32_60_come_too_late_and_are_brought_forward(c):
    use([order("MO/1", day(5), 100)], [stock(0)], [receipt(60, day(10)), receipt(40, day(4))])
    rows = deliveries(c)
    assert [(x["kind"], x["needed"], x["usable"], x["target"], x["daysEarlier"]) for x in rows] == [
        ("earlier", 60, "2026-12-11", "2026-12-04", 6), ("other", 0, "2026-12-05", None, None),
    ]  # fmt: skip
    assert rows_of(c, "purchase") == [] and advised(c)["RM-01", "KG"]["advance"] == 60


def test_c47_a54_every_day_of_the_week_counts(c):
    """Thursday the 17th is usable on Friday the 18th. For a Sunday it may come on the Saturday."""
    use([order("MO/1", day(17), 5), order("MO/2", day(20), 5)], [stock(0)], [receipt(5, day(17)), receipt(5, day(21))])
    assert [(x["usable"], x["target"]) for x in deliveries(c)] == [
        ("2026-12-18", "2026-12-16"),
        ("2026-12-22", "2026-12-19"),
    ]


def test_c25_what_is_still_open_of_a_delivery_is_what_is_asked_about(c):
    """1,000 wanted, 400 in stock, 500 still open of the 600: 100 are to buy, and nothing is taken off again."""
    use([order("MO/1", day(20), 1000)], [stock(400)], [receipt(500, NOV)])
    assert (deliveries(c)[0]["open"], rows_of(c, "purchase")[0]["qty"]) == (500, 100)


def test_a34_a35_c26_c27_only_what_counts_is_asked_about(c):
    """10 Ready of four states; 20 without a code; one from inside the plant."""
    lots = [receipt(10, NOV, status=s, ref=s) for s in ("Ready", "Draft", "Done", "Cancelled")]
    lots += [receipt(20, NOV, code=""), receipt(30, NOV, source="RM01/Stock")]
    use([order("MO/1", day(5), 50)], [stock(0)], lots)
    row, (x,) = calls(c)[VENDOR], deliveries(c)
    assert (row["dates"], row["others"], x["transfer"], x["open"]) == (1, 0, "Ready", 10)
    assert rows_of(c, "purchase")[0]["qty"] == 40


def test_a52_a_late_delivery_is_a_question_and_no_purchase(c):
    use([order("MO/1", day(5), 12)], [stock(0)], [receipt(12, NOV)])
    said = get(c)
    assert [r["action"] for r in said["actions"]] == ["late"] and (
        said["calls"][0]["dates"],
        said["calls"][0]["frees"],
    ) == (1, 1)


def test_c21_c22_a28_what_comes_from_the_25th_on_is_usable_next_month(c):
    """Due on the 28th, wanted on the 30th: usable on 1 January, so it is asked for by the 24th."""
    use([order("MO/1", day(30), 5)], [stock(0)], [receipt(5, day(28))])
    (x,) = deliveries(c)
    assert (x["usable"], x["target"], x["daysEarlier"], x["kind"]) == ("2027-01-01", "2026-12-24", 4, "earlier")


# ------------------------------------------------------------ the period


def test_t055_an_order_of_a_later_month_waits_only_when_its_month_is_shown(c):
    use([order("MO/1", day(5, 4, 2027), 5)], [stock(0)], [receipt(3, NOV)])
    near, far = calls(c, months=3)[VENDOR], calls(c, months=6)[VENDOR]
    assert (near["dates"], near["orders"], far["dates"], far["orders"]) == (1, 0, 1, 1)
    assert deliveries(c, months=3)[0]["serves"] == [] and deliveries(c, months=6)[0]["needed"] == 3
    assert rows_of(c, "purchase", months=3) == [] and rows_of(c, "purchase", months=6)[0]["qty"] == 2


def test_t055_a_part_that_starts_after_the_period_of_its_order(c):
    """The order of December is held by a part of April, for six months and for three. In three months Materials says
    nothing to buy, so neither does Buying; the delivery is asked about, because Orders names it at the order."""
    use(
        family(day(5), day(9, 4, 2027), 5, line(5, "RM-02")),
        [stock(0), stock(0, code="RM-02")],
        [receipt(5, day(20, 4, 2027))],
    )
    assert [b["code"] for b in rows_of(c, "purchase", months=6)] == ["RM-02"]
    near = get(c, months=3)
    assert "buy" not in advised(c, 3)["RM-02", "KG"]
    assert (near["calls"][0]["earlier"], near["calls"][0]["orders"], near["calls"][0]["throughParts"]) == (1, 1, 1)
    assert deliveries(c, months=3)[0]["serves"] == [{"ref": "MO/2", "sec": "", "qty": 5, "waits": True}]
    # The rows are those of page 14: what the orders of these months take themselves, as on Materials.
    assert near["actions"] == [] and counted(c, months=6) == {"expedite": (1, 1), "purchase": (1, 1), "all": (2, 2)}


def test_p14_the_quantity_is_of_the_orders_of_these_months(c):
    """One delivery, too late for an order of December and one of April. In three months it is asked for the first."""
    starts = [day(5), day(5, 4, 2027)]
    use([order(f"MO/{i}", s, 5) for i, s in enumerate(starts)], [stock(0)], [receipt(12, day(9, 4, 2027))])
    said = [[(x["open"], x["qty"], x["orders"], x["first"]) for x in rows_of(c, months=m)] for m in (3, 6)]
    assert said == [[(12, 5, 1, "2026-12-05")], [(12, 10, 2, "2026-12-05")]]


# ------------------------------------------------------------ who asks, and for what


PATHS = (
    "/api/buying",
    "/api/buying/call?key=supplier:Test Vendor",
    "/api/buying/supplier?key=supplier:Test Vendor",
    "/api/buying/material/1",
)


def ready_plan():
    return use([order("MO/1", day(5), 15)], [stock(0)], [receipt(5, NOV)])


@pytest.mark.parametrize("path", PATHS)
def test_t055_who_may_ask_and_what_is_refused(c, path):
    to = path + ("&" if "?" in path else "?")

    def code(url, who=c):
        r = who.get(url)
        said = r.json()
        assert r.status_code == 200 or said["message"].endswith("."), said
        return r.status_code, said.get("code")

    assert code(path) == (404, "no_plan")
    batch = ready_plan()
    assert code(path) == code(to + "revision=1&months=12") == (200, None)
    assert code(path, person("reader", publish=False)) == (200, None)
    assert code(path, Client()) == (401, "sign_in")
    assert code(to + "revision=7") == (409, "stale") and code(to + "revision=x") == (400, "bad_request")
    for months in ("0", "13", "x", "", "1.5"):
        assert code(f"{to}months={months}") == (400, "bad_request")
    assert c.post(path).status_code == 405
    Order.objects.filter(batch=batch).update(step="")
    once.forget()  # the rows of a plan never change without another writing
    assert code(path) == (409, "steps_pending")
    Batch.objects.update(rules=steps.CANNOT)
    assert code(path) == (409, "steps_never")


def test_t055_what_is_not_in_the_plan_is_gone(c):
    ready_plan()
    for path in ("supplier", "supplier?key=", "supplier?key=supplier:Nobody", "supplier?key=buy:RM-01|KG",
                 "supplier?key=" + "x" * 5000, "material/2", "material/999999999999999999999"):  # fmt: skip
        r = c.get(f"/api/buying/{path}")
        assert (r.status_code, r.json()["code"]) == (404, "gone"), path
    assert c.get("/api/buying/supplier?key=%00").status_code == 400
    assert c.get("/api/buying/material/x").json()["code"] == "unknown"


def test_t055_with_nothing_to_do_every_list_is_empty(c):
    use([order("MO/1", day(5), 5)], [stock(5)])
    said = get(c)
    assert set(said.pop("counts")) == {"purchase", "expedite", "late", "hold", "verify", "all"} and counted(c) == {}
    assert said == {"actions": [], "materials": [], "calls": []}


def test_t055_a_name_with_signs_is_a_name_and_nothing_else(c):
    name = '<b>x</b> & "=1+1" ' + "long " * 60 + "ü ل"
    use([order("MO/1", day(5), 5)], [stock(0)], [by(receipt(5, NOV), name)])
    (row,) = get(c)["calls"]
    assert row["supplier"] == name and panel(c, row["key"])["message"].startswith(f"Dear {name},")


@pytest.mark.parametrize(
    ("q", "text"),
    [("5", "5"), ("71000", "71,000"), ("2.048", "2.05"), ("1.005", "1.01"), ("0.004", "< 0.01"), ("0.005", "0.01"),
     ("100", "100"), ("0.10", "0.1"), ("1234567.5", "1,234,567.5"), ("0", "0"), ("1E+3", "1,000")],
)  # fmt: skip
def test_t055_a_quantity_is_written_as_the_page_writes_it(q, text):
    assert quantity(Decimal(q)) == text


# ------------------------------------------------------------ many made-up plans


def test_t063_the_materials_by_the_orders_they_affect_each_order_once_r035(c):
    """One order waits for two actions of A: it counts once. C is needed before B. D is late and nobody asks for it."""
    use(
        [
            order("MO/1", day(5), line(9, "A"), line(5, "C")),
            order("MO/2", day(6), line(5, "A")),
            order("MO/3", day(8), line(5, "B")),
        ],
        [stock(0, code=x) for x in "ABCD"],
        [receipt(3, NOV, "A"), receipt(4, day(9), "A"), receipt(2, NOV, "D")],
    )
    said = get(c)
    assert [(x["code"], x["orders"], x["first"]) for x in said["materials"]] == [
        ("A", 2, "2026-12-05"), ("C", 1, "2026-12-05"), ("B", 1, "2026-12-08"), ("D", 0, None),
    ]  # fmt: skip
    of_a = {x["action"]: x["orders"] for x in said["actions"] if x["code"] == "A"}
    assert set(of_a) == {"purchase", "expedite", "late"} and sum(of_a.values()) > 2
    assert said["materials"][3]["n"] is None and said["materials"][3]["name"]


def test_r035_a_material_has_one_number_of_affected_orders_on_every_page(c):
    """GONE has a fault, so each order that asks for it is to check. DIFFER: 10 on the way and 8 in the stock report; all
    three orders count on it in time or late, so all three are to check, and not only the one that misses some."""
    use(
        [
            order("MO/1", day(5), line(5, "GONE")),
            order("MO/2", day(9), line(4, "DIFFER"), line(1, "GONE")),
            order("MO/3", day(11), line(3, "DIFFER")),
            order("MO/4", day(12), line(6, "DIFFER")),
        ],
        [stock(None, code="GONE"), stock(0, code="DIFFER", incoming=8)],
        [receipt(3, NOV, "GONE"), receipt(10, day(6), "DIFFER")],
    )
    expected = {"GONE": (2, "2026-12-05"), "DIFFER": (3, "2026-12-09")}
    assert {x["code"]: (x["orders"], x["first"]) for x in get(c)["materials"]} == expected
    for page, rows, name in (
        ("overview", lambda a: a["critical"]["rows"], "orders"),
        ("shortages", lambda a: a["rows"], "waiting"),
        ("materials", lambda a: a["rows"], "waiting"),
    ):
        said = rows(c.get(f"/api/{page}").json())
        assert {x["code"]: (x[name], x["first"]) for x in said} == expected, page
    (verify,) = rows_of(c, "verify")
    assert len(verify["check"]["orders"]) == 3


def test_t055_who_waits_for_a_late_line_is_counted_apart_from_who_waits_for_an_earlier_day(c):
    """One supplier: two orders hang on the late line, one of them and a third on one that comes too late."""
    use(
        [
            order("MO/1", day(5), line(5, "LATE")),
            order("MO/2", day(6), line(1, "LATE"), line(2, "SLOW")),
            order("MO/3", day(7), line(2, "SLOW")),
        ],
        [stock(0, code="LATE"), stock(0, code="SLOW")],
        [receipt(6, NOV, "LATE"), receipt(4, day(20), "SLOW")],
    )
    (row,) = get(c)["calls"]
    assert (row["dates"], row["earlier"], row["orders"], row["ordersForLate"]) == (1, 1, 3, 2)
    (same,) = c.get("/api/overview").json()["suppliers"]["rows"]
    assert (same["lines"], same["ordersForLate"]) == (1, 2) and "orders" not in same


def test_t055_a_delivery_usable_on_the_start_itself_is_in_time_p14(c):
    """Due on the 6th, usable on the 7th: late for the order of the 5th, and in time for the one of the 7th."""
    use([order("MO/1", day(5), 3), order("MO/2", day(7), 4)], [stock(0)], [receipt(7, day(6))])
    (row,) = rows_of(c)
    assert (row["action"], row["open"], row["qty"], row["orders"], row["first"]) == ("expedite", 7, 3, 1, "2026-12-05")


def test_t062_the_request_stands_at_each_purchase_as_in_its_panel(c, clock):
    use([order("MO/1", day(5), 5)], [stock(0)])
    for today, by_ in ((CUTOFF, "by 4 Dec 2026"), (day(20), "as soon as possible")):
        clock(today)
        (row,) = rows_of(c)
        assert row["request"] == f"RM-01  Name of RM-01\nQuantity: 5 KG\nDeliver {by_}"
        assert row["request"] == get(c, f"/material/{row['n']}")["request"]


def the_rows_are_those_of_materials(said, says, waits, batch, months, inside):
    """p14, p19: each action the same quantities and the same pairs of material and unit as Materials."""
    rows = said["actions"]
    assert len({x["key"] for x in rows}) == len(rows)

    def sums(action):
        out = Counter()
        for x in rows:
            if x["action"] == action and x["n"] and x["qty"] is not None:
                out[x["code"], x["uom"]] += x["qty"]
        return dict(out)

    def those(kind):
        return {k: a[kind] or 0 for k, a in says.items() if kind in a}

    assert (sums("purchase"), sums("expedite"), sums("late"), sums("hold")) == (
        those("buy"), those("advance"), those("confirm"), those("hold"),
    )  # fmt: skip
    late = Receipt.objects.filter(batch=batch, overdue=True, counted=True)
    assert {x["row"] for x in rows if x["action"] == "late"} == set(late.values_list("n", flat=True))
    verify = {(x["code"], x["uom"]) for x in rows if x["action"] == "verify"}
    # R033: where the orders are to check, Materials says neither buy nor bring forward, and the other way round.
    disputed = {(x.code, x.uom) for x in store.lines(batch.pk, months) if x.advice.disputed}
    differ = {w.material_n for w in waits if w.key.startswith(DIFFERS) and w.order_n == w.via_n}
    assert verify == disputed == {(x["code"], x["uom"]) for x in rows if x["n"] in differ}
    assert not any({"buy", "advance"} & says[pair].keys() for pair in verify)
    needs = Need.objects.filter(batch=batch, order_n__in=inside)
    holds_back = {
        "purchase": lambda n: n.uncovered > 0,
        "hold": lambda n: n.uncovered > 0 or n.late > 0 or n.from_overdue > 0,
    }
    for x in rows:
        if holds := holds_back.get(x["action"]):
            own = {n.order_n for n in needs if n.material_n == x["n"] and holds(n)}
            assert (x["orders"], x["first"]) == (len(own), min(inside[n] for n in own).isoformat())
        if x["action"] in ("expedite", "late"):
            assert (x["qty"] or 0) <= x["open"] and (x["qty"] is None or bool(x["qty"]) == bool(x["orders"]))
            assert x["action"] == "late" or x["qty"] > 0
        assert x["target"] is None or CUTOFF.isoformat() <= x["target"] < x["first"]
    # By Material: the same materials, with who waits for each as on Materials.
    affects = {(x.code, x.uom): (x.waiting, x.first) for x in store.lines(batch.pk, months)}
    assert {(x["code"], x["uom"]) for x in said["materials"]} == {(x["code"], x["uom"]) for x in rows}
    for x in said["materials"]:
        if x["orders"]:
            assert (x["orders"], date.fromisoformat(x["first"])) == affects[x["code"], x["uom"]]
    for action, n in said["counts"].items():
        some = [x for x in rows if action in ("all", x["action"])]
        assert n == {"rows": len(some), "pairs": len({(x["code"], x["uom"]) for x in some})}


def test_t055_many_made_up_plans_agree_with_materials_and_orders(c):
    """The one rule in its one place: what is to be bought, brought forward, confirmed and looked at on hold is what
    Materials says, material by material; who waits is what is written at the orders."""
    seen = Counter()
    for seed in range(120):
        keep(made_up(random.Random(seed)))
        batch = Site.objects.get().active
        for months in (1, 3, 12) if seed % 4 == 0 else (12,):
            store.lines.cache_clear()
            says, said = advised(c, months), get(c, months=months)
            inside = dict(steps.in_period(batch, months).values_list("n", "start"))
            refs = dict(Order.objects.filter(batch=batch, n__in=inside).values_list("ref", "n"))
            waits = list(Wait.objects.filter(batch=batch, order_n__in=inside))
            the_rows_are_those_of_materials(said, says, waits, batch, months, inside)
            if b := next((x for x in said["actions"] if x["action"] == "purchase"), None):
                panel_ = get(c, f"/material/{b['n']}", months=months)
                wait = {w.order_n for w in waits if w.key == f"buy:{b['code']}|{b['uom']}"}
                assert (panel_["qty"], {x["n"] for x in panel_["orders"]}) == (b["qty"], wait), seed
                assert sum(not x["through"] for x in panel_["orders"]) == b["orders"], seed
            asked, forward_, unsure_ = 0, Counter(), Counter()
            for x in said["calls"]:
                rows = deliveries(c, x["key"], months=months)
                kinds = Counter(r["kind"] for r in rows)
                assert (x["dates"], x["still"], x["earlier"], x["others"]) == (
                    kinds["date"] + kinds["still"], kinds["still"], kinds["earlier"], kinds["other"],
                )  # fmt: skip
                assert x["orders"] == len({w.order_n for w in waits if w.key == x["key"]}), seed
                assert x["frees"] == Order.objects.filter(batch=batch, n__in=inside, alone=x["key"]).count(), seed
                asked += x["dates"]
                for r in rows:
                    if r["needed"] is None:
                        continue
                    assert r["needed"] == sum(s["qty"] for s in r["serves"] if s["waits"]) <= r["open"]
                    assert (r["needed"] > 0) or r["kind"] != "earlier", seed
                    # Materials counts only who asks in these months; a part of a later one is said beside it.
                    of_these = sum(s["qty"] for s in r["serves"] if s["waits"] and s["ref"] in refs)
                    seen["later part"] += of_these != r["needed"]
                    into = forward_ if r["kind"] == "earlier" else unsure_
                    into[r["material"], r["uom"]] += of_these
            assert asked == Receipt.objects.filter(batch=batch, overdue=True, counted=True).count(), seed
            for k, a in says.items():
                assert forward_[k] == a.get("advance", 0), (seed, k)
                if "check" not in a or "confirm" in a:
                    assert unsure_[k] == (a.get("confirm") or 0), (seed, k)
            seen.update(kind for a in says.values() for kind in a)
            seen["verify"] += said["counts"]["verify"]["pairs"]
    assert min(seen[k] for k in ("buy", "advance", "confirm", "hold", "verify")) >= 20, seen


def test_t055_the_number_of_questions_to_the_database_does_not_grow(c):
    def asked(n):
        orders = [order(f"MO/{i}", day(5), line(5, f"A{i}"), line(5, f"B{i}")) for i in range(n)]
        lots = [by(receipt(3, d, f"A{i}"), f"S{i % 3}") for i in range(n) for d in (NOV, day(9))]
        use(orders, [stock(0, code=f"{x}{i}", held=0) for i in range(n) for x in "AB"], lots)
        counts = []
        buy = rows_of(c, "purchase")[0]["n"]
        for path in (
            "/api/buying",
            "/api/buying/call?key=supplier:S0",
            "/api/buying/supplier?key=supplier:S0",
            f"/api/buying/material/{buy}",
        ):
            store.lines.cache_clear()
            with CaptureQueriesContext(connection) as q:
                assert c.get(path).status_code == 200
            counts.append(len(q))
        return counts

    few, many = asked(3), asked(60)
    assert few == many and max(many) <= 25, (few, many)


def test_t055_shuffled_files_give_the_same_answer(c):
    rows = [order_row(f"P/MO/{n}", date(2026, 12, n), 7) for n in range(2, 9)]
    publish(c, fixture(orders=rows))
    one = get(c)
    publish(c, fixture(orders=rows[::-1]))
    assert get(c) == one


# ------------------------------------------------------------ a line of which nothing is open


def nothing_open():
    """RM-01 has a late line of 0 that is older than the one of 4; RM-02 and ELSE have a late line of 0 and no other;
    and one of 0 is not late yet."""
    zero = [
        by(receipt(0, date(2026, 8, 1), ref="IN/0"), "North"),
        by(receipt(0, NOV, "RM-02", ref="IN/2"), "Zero"),
        by(receipt(0, NOV, "ELSE", ref="IN/3"), "Zero"),
        by(receipt(0, day(9), "RM-02", ref="IN/4"), "Zero"),
    ]
    lots = [*zero, by(receipt(4, NOV, ref="IN/1"), "North"), by(receipt(9, day(4), "RM-02", ref="IN/5"), "Zero")]
    asks = [order("P/MO/1", day(5), 4), order("P/MO/2", day(3), line(9, "RM-02"))]
    return use(asks, [stock(0), stock(0, code="RM-02")], lots)


def test_p14_p18_c24_a_line_with_nothing_open_is_not_late_and_nobody_is_asked_about_it(c):
    """And everybody else is asked about as before (R027), in the order of R036: the oldest of North is 11 days late,
    and not the 122 of its line of 0."""
    batch = nothing_open()
    asked = [("late", "IN/1", 4, 11), ("expedite", "IN/5", 9, None)]
    assert [(x["action"], x["transfer"], x["qty"], x["days"]) for x in rows_of(c)] == asked
    assert counted(c) == {"late": (1, 1), "expedite": (1, 1), "all": (2, 2)}
    assert {k: (x["dates"], x["oldest"], x["others"]) for k, x in calls(c).items()} == {
        "supplier:North": (1, 11, 0),
        "supplier:Zero": (0, None, 1),  # what is due on the 9th
    }
    north = panel(c, "supplier:North")
    assert [x["transfer"] for x in north["deliveries"]] == ["IN/1"] and "IN/0" not in north["message"]
    assert " 0 KG" not in north["message"] + panel(c, "supplier:Zero")["message"]

    overview = c.get("/api/overview").json()
    assert (overview["pairs"]["late"], overview["needed"]) == (1, 1)
    assert [(x["supplier"], x["lines"], x["oldest"]) for x in overview["suppliers"]["rows"]] == [("North", 1, 11)]
    says = {x["code"]: [a["kind"] for a in x["actions"]] for x in overview["critical"]["rows"]}
    assert says == {"RM-01": ["late"], "RM-02": ["expedite"]}
    short = c.get("/api/shortages").json()
    assert {x["code"]: [a["kind"] for a in x["actions"]] for x in short["rows"]} == says
    assert short["lateUnasked"] == 0
    assert store.late_since(batch.pk) == {1: NOV}
    # Ctrl K leads to Procurement only where it asks something of the supplier: of Zero from the first month on.
    found = c.get("/api/find", {"q": "Zero"}).json()["suppliers"]["rows"]
    assert [(x["supplier"], x["months"]) for x in found] == [("Zero", 1)]
    reported = c.get("/api/reports/late").json()["rows"]
    assert len(reported) == 1


def test_p18_a_line_with_nothing_open_stays_in_sight_at_its_material(c):
    nothing_open()
    of = {x["ref"]: x for x in c.get("/api/materials/1").json()["receipts"]}
    assert (of["IN/0"]["qty"], of["IN/0"]["overdue"], of["IN/0"]["daysOverdue"], of["IN/0"]["counted"]) == (
        0, False, None, True,
    )  # fmt: skip
    assert (of["IN/0"]["scheduled"], of["IN/0"]["usable"]) == ("2026-08-01", None)
    assert (of["IN/1"]["overdue"], of["IN/1"]["daysOverdue"]) == (True, 11)


def test_p14_a_supplier_with_nothing_but_lines_of_0_is_not_called(c):
    use([order("P/MO/1", day(5), 4)], [stock(4)], [by(receipt(0, NOV), "Zero")])
    assert get(c)["calls"] == [] == rows_of(c)
    found = c.get("/api/find", {"q": "Zero"}).json()["suppliers"]["rows"]
    assert [(x["supplier"], x["months"]) for x in found] == [("Zero", None)]


def test_c4_a_quantity_that_nobody_knows_is_not_0(c):
    """The upload refuses such a line, and one that is kept all the same is asked about."""
    late, nothing, unknown = (receipt(q, NOV) for q in (4, 0, None))
    for r in (late, nothing, unknown):
        r.overdue = True
    assert [is_late(r) for r in (late, nothing, unknown)] == [True, False, True]
    batch = use([order("P/MO/1", day(5), 4)], [stock(4)], [receipt(4, NOV), receipt(0, NOV)])
    known = Receipt.objects.filter(batch=batch, qty=4)
    known.update(qty=None)
    assert Receipt.objects.filter(steps.LATE, batch=batch).count() == 1


# ------------------------------------------------------------ the order by its SEC item (p18)


def test_p18_every_order_that_waits_or_is_served_has_its_sec_item_beside_its_number(c):
    """In the panel of the supplier, of a material to buy and of totals to verify. One without a SEC item stays."""
    known, unknown = "[FG-X] Test assembly", "[FG-Z] Another one"
    use(
        [
            order("MO/1", day(9), 5, line(2, "BUY"), line(3, "TWO"), product=known),
            order("MO/2", day(10), 5, line(2, "BUY"), line(3, "TWO"), product=unknown, so="S-2"),
        ],
        [stock(0), stock(0, code="BUY"), stock(0, incoming=5, code="TWO")],
        [receipt(10, NOV), receipt(6, day(20), code="TWO", ref="IN/2")],
        references=[ref()],
    )
    both = [("MO/1", "TEST-01"), ("MO/2", "")]
    said = panel(c)
    assert [(o["ref"], o["sec"]) for o in said["orders"]] == both
    assert [(o["ref"], o["sec"]) for o in said["deliveries"][0]["serves"]] == both
    (buy,) = rows_of(c, "purchase")
    assert [(o["ref"], o["sec"]) for o in get(c, f"/material/{buy['n']}")["orders"]] == both
    (two,) = [x["check"] for x in rows_of(c, "verify")]
    assert [(o["ref"], o["sec"]) for o in two["orders"]] == both
