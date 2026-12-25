"""Half months, weeks and a range that begins later (T080, T081; R040, R041; C5, C20, C24, C37, C46; A26, A27, A44; I05,
I09; p11, p17, p20). The ledger is held against a slow one that goes from day to day, and by month against the one of
the version before."""

import calendar
import random
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal

import openpyxl
import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from engine.advice import Action, Condition, advice_of, advise, freed
from engine.allocate import plan
from engine.model import ZERO, Fault, Inputs
from engine.months import Cut, Month, View, gap_at_month_end, ledger
from engine.readiness import differs
from engine.rules import By, days_of, month_of, months_from, next_month
from planning import periods, store
from planning.models import Batch, Material, Site
from tests.make import day, line, order, pool, receipt, run, stock
from tests.test_buying import NOV, keep, use
from tests.test_material_book import _a_plan, excel, get, panel, row
from tests.test_sample import read
from tests.test_server import fresh, person, post  # noqa: F401
from tests.test_steps import made_up
from tools.sample import MATERIALS, Size

JAN, MAR = date(2027, 1, 1), date(2027, 3, 1)


def cut(p, by="month", first=None, count=6, code="RM-01"):
    return ledger(pool(p, code), p.cutoff, count, first, By(by))


def closings(p, by="week", **more):
    return [m.closing for m in cut(p, by, **more)]


def months_end(series):
    """The last balance of each month."""
    return list({m.first.replace(day=1): m.closing for m in series}.values())


# ------------------------------------------------------------ the engine (T080)


def test_t080_weeks_and_half_months_are_fixed_in_every_month():
    def days(by, y, m):
        return [(a.day, b.day) for a, b in days_of(date(y, m, 1), by)]

    assert days(By.WEEK, 2027, 2) == [(1, 7), (8, 14), (15, 21), (22, 28)]
    assert days(By.WEEK, 2028, 2) == [(1, 7), (8, 14), (15, 21), (22, 29)]
    assert days(By.WEEK, 2026, 12) == [(1, 7), (8, 14), (15, 21), (22, 31)]
    assert days(By.HALF, 2027, 2) == [(1, 15), (16, 28)] and days(By.HALF, 2027, 4) == [(1, 15), (16, 30)]
    # Every day of a year is in one period, and in one only.
    for by in By:
        for month in months_from(date(2027, 5, 9), 12):
            inside = [a + timedelta(days=i) for a, b in days_of(month, by) for i in range((b - a).days + 1)]
            assert inside == [month + timedelta(days=i) for i in range((next_month(month) - month).days)]


def test_t080_r040_what_is_overdue_counts_once_and_in_no_week():
    """The example of R040: 51 usable, 51 needed in December, 18 late."""
    p = run([order("MO/1", day(3), 20), order("MO/2", day(30), 31)], [stock(51)], [receipt(18, NOV)])
    weeks = cut(p, "week", count=2)
    assert [(m.first.day, m.last and m.last.day) for m in weeks[:5]] == [(1, 7), (8, 14), (15, 21), (22, 31), (1, None)]
    assert [m.closing for m in weeks] == [31, 31, 31, 0, 18, 18, 18, 18, 18]
    assert [m.credit for m in weeks] == [0, 0, 0, 0, 18, 0, 0, 0, 0]
    assert [m.unconfirmed for m in weeks] == [0, 0, 0, 0, 18, 18, 18, 18, 18]
    halves = cut(p, "half", count=2)
    assert [m.closing for m in halves] == [31, 0, 18, 18, 18] and sum(m.credit for m in halves) == 18
    assert [m.closing for m in cut(p, count=2)] == [18, 18]


def test_t080_a26_a_week_that_ends_with_enough_still_says_what_was_missing_on_its_day():
    p = run([order("MO/1", MAR, 200)], [stock(0)], [receipt(300, date(2027, 3, 2))])
    week = cut(p, "week", first=MAR, count=1)[0]
    assert (week.first, week.last, week.closing) == (MAR, date(2027, 3, 7), 100)
    assert week.missed == (MAR, -200)
    assert p.orders[0].needs[0].late == 200


def test_t080_a27_a_delivery_stands_on_the_day_it_can_be_used():
    def weeks(due):
        p = run([order("MO/1", JAN, 1)], [stock(0)], [receipt(9, due)])
        return {(m.first, m.last.day): m.dated for m in cut(p, "week", count=2) if m.last and m.dated}

    assert weeks(day(21)) == {(day(22), 31): 9}
    assert weeks(day(20)) == {(day(15), 21): 9}
    assert weeks(day(28)) == {(JAN, 7): 9}
    late = run([order("MO/1", JAN, 1)], [stock(0)], [receipt(9, day(28))])
    assert [m.next_month for m in cut(late, "week", count=1)] == [0, 0, 0, 9, 0]


def test_t080_r041_a_range_from_january_carries_december_in_also_below_zero():
    p = run(
        [order("MO/0", NOV, 5), order("MO/1", day(9), 30), order("MO/2", date(2027, 1, 20), 10)],
        [stock(12)],
        [receipt(4, date(2027, 1, 5)), receipt(3, NOV)],
    )
    whole = cut(p)
    for by in By:
        later, all_of = cut(p, by, first=JAN, count=5), cut(p, by)
        assert later[0].before == whole[0].closing == -20
        assert later == [m for m in all_of if m.first >= JAN]
        assert sum(m.backlog for m in later) == 0
        assert months_end(later) == [m.closing for m in whole[1:]]
    # A range of the last month alone, and one that is the whole plan.
    assert cut(p, first=date(2027, 11, 1), count=1) == cut(p, count=12)[-1:]


def test_t080_c23_from_january_on_a_late_delivery_of_december_is_still_asked_about():
    p = run([order("MO/1", day(9), 30), order("MO/2", JAN, 5)], [stock(20)], [receipt(18, NOV)])
    x = pool(p)
    for first in (None, JAN):
        a = advise(ledger(x, p.cutoff, 3, first), fault="", unread=0, freed=freed(x.on_hand, x.opening), differ=False)
        assert a.conditions[0] is Condition.RISK and [k for k, _ in a.actions] == [Action.CONFIRM], first
        assert all(m.hangs for m in a.months)
    # January's own orders take 5 of the 18.
    assert a.actions == [(Action.CONFIRM, 5)]
    # Nothing hangs on it, and it is asked about all the same: every late delivery is (p14).
    p = run([order("MO/1", JAN, 5)], [stock(20)], [receipt(18, NOV)])
    a = advise(cut(p, first=JAN), fault="", unread=0, freed=ZERO, differ=False)
    assert a.conditions == [Condition.ENOUGH] and a.actions == [(Action.CONFIRM, 0)]


def test_t080_a_day_before_the_files_is_not_known():
    p = run([order("MO/1", day(2), 5)], [stock(0)], [receipt(9, day(4))], cutoff=day(4))
    assert [m.missed for m in cut(p, "week", count=1)] == [None] * 5
    # Red is what is missing when something starts: nothing does on the day a part of it comes.
    p = run(
        [order("MO/1", day(5), 9), order("MO/2", day(20), 1)], [stock(0)], [receipt(4, day(8)), receipt(8, day(11))]
    )
    assert [m.missed for m in cut(p, "week", count=1)] == [(day(5), -9), None, None, None, None]


def test_t080_what_cannot_be_worked_out_stays_unknown_in_every_period():
    twins = [order("MO/7", day(5), 5), order("PCON/7", day(5), 5)]
    for p, dated in (
        (run(twins, [stock(5)], [receipt(4, day(9)), receipt(2, NOV)]), 4),
        (run([order("MO/1", day(5), 5)], [stock(5, uom="M")], [receipt(4, day(9), uom="KG")]), None),
        (run([order("MO/1", day(5), 5)], [], [receipt(4, day(9))]), 4),
    ):
        assert pool(p).fault
        for by in By:
            for m in cut(p, by):
                assert m.closing is m.gap is m.missed is m.before is None and not m.hangs
            assert sum(m.demand for m in cut(p, by)) in (5, 10)
            total = [m.dated for m in cut(p, by)]
            assert (None if None in total else sum(total)) == dated


# ------------------------------------------------------------ against others


def slow(p, x, view):
    """Day after day with sums over everything, as p11 says it. {(first, last): figures}"""
    out, first = {}, month_of(p.cutoff)
    late = sum((r.qty or ZERO for r in x.receipts if r.overdue), ZERO)
    whole = view.by == By.MONTH

    def there(on, credited):
        come = sum((r.qty or ZERO for r in x.receipts if not r.overdue and r.usable <= on), ZERO)
        gone = sum((n.qty for n in x.needs if n.start <= on), ZERO)
        return (x.opening or ZERO) + come - gone + (late if credited else 0)

    month = view.first
    for _ in range(view.count):
        end = calendar.monthrange(month.year, month.month)[1]
        spans = {"month": [(1, end)], "half": [(1, 15), (16, end)], "week": [(1, 7), (8, 14), (15, 21), (22, end)],
                 "day": [(d, d) for d in range(1, end + 1)]}  # fmt: skip
        for a, b in spans[view.by.value]:
            a, b = month.replace(day=a), month.replace(day=b)
            credited = whole or month > first
            mine = [n for n in x.needs if (a <= n.start or (a == first and n.start < a)) and n.start <= b]
            days = {n.start for n in mine if n.qty > 0 and n.start >= p.cutoff}
            low = min(((there(d, credited), d) for d in sorted(days)), default=None)
            out[a, b] = {
                "demand": sum((n.qty for n in mine), ZERO),
                "backlog": sum((n.qty for n in mine if n.start < first), ZERO),
                "dated": sum((r.qty or ZERO for r in x.receipts if not r.overdue and a <= r.usable <= b), ZERO),
                "credit": late if whole and month == first else ZERO,
                "closing": there(b, credited),
                "unconfirmed": late if credited else ZERO,
                "missed": (low[1], low[0]) if low and low[0] < 0 else None,
                "gap": sum((n.qty - n.from_stock - (n.from_overdue if credited else 0) - n.dated_by(b) for n in mine), ZERO),
            }  # fmt: skip
        if not whole and month == first:
            nothing = {"demand": 0, "backlog": 0, "dated": 0, "credit": late, "missed": None, "gap": 0}
            out[month, None] = nothing | {"closing": there(b, True), "unconfirmed": late}
        month = next_month(month)
    return out


def tight(r):
    """Orders and deliveries close to each other, and now and then a unit that does not fit or a number twice."""
    cutoff = day(r.randint(1, 28))
    when = lambda: cutoff + timedelta(days=r.randint(-9, 40))  # noqa: E731
    orders = [
        order(f"{r.choice(['MO', 'PCON'])}/{i // 2}", when(), line(r.randint(1, 60))) for i in range(r.randint(3, 7))
    ]
    lots = [receipt(r.randint(40, 150), when()) for _ in range(r.randint(2, 5))]
    return Inputs(cutoff, orders, [stock(r.randint(0, 50), uom=r.choice(["KG"] * 9 + ["M"]))], lots)


def a_view(r, cutoff):
    skip = r.randint(0, 11)
    return View(months_from(cutoff, 12)[skip], r.randint(1, 12 - skip), r.choice(list(By)))


def test_t080_the_same_as_a_slow_count_from_day_to_day_on_900_plans():
    seen = Counter()
    for seed in range(900):
        r = random.Random(f"T080 {seed}")
        p = plan((_a_plan, made_up, tight)[seed % 3](r))
        for x in p.pools.values():
            if x.fault:
                continue
            view = (
                a_view(r, p.cutoff)
                if seed % 3 < 2
                else View(month_of(p.cutoff), 3, r.choice([By.HALF, By.WEEK, By.DAY]))
            )
            got = ledger(x, p.cutoff, view.count, view.first, view.by)
            want = slow(p, x, view)
            assert [(m.first, m.last) for m in got] == list(want), (seed, view)
            for m, w in zip(got, want.values(), strict=True):
                for name, q in w.items():
                    assert getattr(m, name) == q, (seed, x.code, view, m.first, name)
                seen["missed and enough"] += m.missed is not None and m.closing >= 0
                seen["hangs"] += m.hangs
            seen["carried below zero"] += view.first > p.cutoff and got[0].before < 0
            seen[view.by.value] += 1
    assert len(seen) == 7 and min(seen.values()) > 20, seen


def ledger_before(pool, cutoff, count):
    """As it was at 99ea25a, before half months and weeks."""
    months = [Month(m) for m in months_from(cutoff, count)]
    index = {m.first: m for m in months}
    first = months[0]
    waiting = {m.first: set() for m in months}
    for need in pool.needs:
        m = index.get(max(month_of(need.start), first.first))
        if m is None:
            continue
        m.demand += need.qty
        if month_of(need.start) < first.first:
            m.backlog += need.qty
        if need.qty > 0 and need.status in ("data", "short", "late"):
            waiting[m.first].add(need.order.row)
        if pool.fault:
            continue
        m.gap = (m.gap or ZERO) + gap_at_month_end(need, m.first)
        m.buy += need.uncovered
        m.advance += need.late
        m.credit_used += need.from_overdue
        if need.qty > 0 and differs(pool, need):
            m.disputed += 1
    for m in months:
        m.waiting = len(waiting[m.first])
    if pool.fault is Fault.UNIT:
        for m in months:
            m.dated = m.credit = m.next_month = None
        return months
    for r in pool.receipts:
        if r.overdue:
            first.credit = (first.credit or ZERO) + (r.qty or ZERO)
        elif r.usable and r.scheduled:
            if m := index.get(month_of(r.usable)):
                m.dated = (m.dated or ZERO) + (r.qty or ZERO)
            if month_of(r.usable) != month_of(r.scheduled) and (m := index.get(month_of(r.scheduled))):
                m.next_month = (m.next_month or ZERO) + (r.qty or ZERO)
    if pool.fault:
        return months
    balance = pool.opening or ZERO
    for m in months:
        balance += (m.incoming or ZERO) - m.demand
        m.closing, m.gap = balance, m.gap or ZERO
    return months


KEPT = ("first", "demand", "backlog", "dated", "credit", "closing", "gap", "buy", "advance", "credit_used", "disputed",
        "waiting", "next_month")  # fmt: skip


def test_t080_by_month_every_figure_is_that_of_the_version_before():
    seen = Counter()
    for seed in range(400):
        r = random.Random(f"T080 before {seed}")
        p = plan((_a_plan, made_up, tight)[seed % 3](r))
        for x in p.pools.values():
            count = r.choice([1, 3, 6, 12])
            was, now = ledger_before(x, p.cutoff, count), ledger(x, p.cutoff, count)
            assert [[getattr(m, k) for k in KEPT] for m in was] == [[getattr(m, k) for k in KEPT] for m in now], seed
            # And what a plan stores: the version before reads it by these names, and no others.
            assert all(tuple(store._month_out(m)) == KEPT for m in now)
            # “If it comes” and the advice of the version before read the first month.
            credit = was[0].credit or ZERO
            assert [m.hangs for m in now] == [m.closing is not None and 0 <= m.closing < credit for m in was]
            a = advice_of(x, p.cutoff, count)
            if not x.fault:
                low = min(m.closing for m in was)
                assert (Condition.RISK in a.conditions) == (low >= 0 and credit > 0 and low - credit < 0)
                assert (Action.CONFIRM in dict(a.actions)) == (credit > 0)
            seen[x.fault or "good"] += 1
            seen["risk"] += Condition.RISK in a.conditions
    assert seen["good"] > 500 and seen["risk"] > 20 and len(seen) >= 5, seen


def test_t080_i09_the_last_balance_of_a_month_is_the_same_in_every_cut_for_the_sample(tmp_path):
    p = plan(read(tmp_path, Size(MATERIALS, orders=300)))
    known = [x for x in p.pools.values() if not x.fault]
    assert len(known) >= 14
    for x in known:
        by_month = [m.closing for m in ledger(x, p.cutoff, 6)]
        for by in (By.HALF, By.WEEK, By.DAY):
            assert months_end(ledger(x, p.cutoff, 6, by=by)) == by_month, (x.code, by)


# ------------------------------------------------------------ the answers and the files (T081)


@pytest.fixture
def c(db):
    return person()


def a_plan_with_everything():
    """A shortage in one week, a late delivery, one that is wanted in January, and a material with a fault."""
    use(
        [
            order("MO/1", NOV, 5),
            order("MO/2", day(9), 30, line(2, "TWIN")),
            order("MO/3", MAR, 200),
            order("PCON/2", day(9), line(2, "TWIN")),
            order("MO/4", day(28), 4),
            order("MO/5", date(2027, 6, 2), 7),
            order("MO/6", date(2027, 1, 12), 3),
        ],
        [stock(50, 10), stock(9, code="TWIN")],
        [receipt(18, NOV), receipt(300, date(2027, 3, 2)), receipt(2, day(26)), receipt(1, NOV, "TWIN")],
        cutoff=day(4),
    )


def test_t081_a26_the_answer_the_panel_and_the_file_say_what_was_missing_on_its_day(c):
    use([order("MO/1", MAR, 200)], [stock(0)], [receipt(300, date(2027, 3, 2))])
    asked = {"by": "week", "from": "2027-03", "months": 1}
    said = get(c, "materials", **asked)
    assert said["by"] == "week" and said["months"] == ["2027-03-01"]
    assert said["periods"][0] == {"first": "2027-03-01", "last": "2027-03-07"} and len(said["periods"]) == 4
    x = said["rows"][0]
    assert x["balances"] == [100] * 4 and x["carried"] == 0
    assert x["missed"] == [{"day": "2027-03-01", "qty": -200}, None, None, None]
    d = panel(c, **asked)
    assert d["months"][0]["missed"] == x["missed"][0] and d["needs"][0]["gapAtStart"] == 200
    _, lines_, notes, _ = book(c, asked)
    assert (lines_[0]["1–7 Mar 2027 Missing on a Day"], lines_[0]["1–7 Mar 2027 Balance"]) == (200, 100)
    assert "on which an order starts" in notes["Missing on a Day"]


@pytest.mark.parametrize("asked", [{"from": "2027-01", "months": 3}, {"by": "week", "from": "2027-01", "months": 2}])
def test_p20_each_period_of_the_file_has_its_three_columns_and_the_rest_stands_after_them(c, asked):
    a_plan_with_everything()
    heads, lines_, *_ = book(c, asked)
    heads = list(heads)
    data = get(c, "materials", **asked)
    names = list(dict.fromkeys(h.rsplit(" ", 1)[0] for h in heads if h.endswith(" Balance") and h != "Closing Balance"))
    assert len(names) == len(data.get("periods", data["months"]))
    assert heads[4 : 4 + 3 * len(names) + 1] == [
        *(f"{name} {what}" for name in names for what in ("Demand", "Incoming", "Balance")), "UoM",
    ]  # fmt: skip
    # What was missing on a day is told as before, after all the others, each figure under the head of its period.
    assert heads[-len(names) :] == [f"{name} Missing on a Day" for name in names]
    rows = {(x["code"], x["uom"]): zip(x["missed"], x["balances"], strict=True) for x in data["rows"]}
    for x in lines_:
        each = rows[x["Material Code"], x["UoM"]]
        said = ["unknown" if balance is None else m and -m["qty"] for m, balance in each]
        assert [x[f"{name} Missing on a Day"] for name in names] == said


def book(c, asked):
    """The Excel file of these periods, read as `excel` of the materials does."""
    data = get(c, "materials", **asked)
    r = post(
        c, "/api/materials.xlsx", revision=data["revision"], rows=[x["n"] for x in data["rows"]], shown="", **asked
    )
    assert r.status_code == 200, r.content
    import io

    b = openpyxl.load_workbook(io.BytesIO(r.content))
    heads, *lines_ = b["Data"].values
    return heads, [dict(zip(heads, x, strict=True)) for x in lines_], dict(b["Report Notes"].values), data


def test_t081_without_the_new_choices_everything_is_as_before(c):
    a_plan_with_everything()
    plain = get(c, "materials", months=6)
    assert set(plain) == {"revision", "months", "rows"}
    assert not {"carried", "missed"} & set(plain["rows"][0])
    assert set(panel(c)["months"][0]) == {"first", "opening", "demand", "backlog", "fromStock", "incoming", "dated",
        "credit", "nextMonth", "gap", "closing", "hangs"}  # fmt: skip
    assert not {"by", "earlierNeeds"} & set(panel(c)) and "earlier" not in panel(c)["receipts"][0]
    # The first month and “by month” are what a page opens with, however they are written.
    assert get(c, "materials", months=6, by="month", **{"from": "2026-12"}) == plain
    assert book(c, {"months": 6, "by": "month"})[:3] == excel(c)[:3]


@pytest.mark.parametrize("by", ["month", "half", "week"])
def test_t081_each_row_adds_up_and_the_panel_and_the_file_say_the_same(c, by):
    a_plan_with_everything()
    whole = {x["code"]: x for x in get(c, "materials", months=12)["rows"]}
    for start, count in (("2026-12", 12), ("2027-01", 3), ("2027-03", 1), ("2027-06", 6)):
        if (by, start) == ("month", "2026-12"):
            continue
        asked = {"by": by, "from": start, "months": count}
        heads, lines_, notes, said = book(c, asked)
        first = said["months"][0]
        for x, cells in zip(said["rows"], lines_, strict=True):
            d = get(c, f"materials/{x['n']}", **asked)
            assert d["by"] == by and [m["closing"] for m in d["months"]] == x["balances"]
            assert [m["demand"] for m in d["months"]] == x["demand"] and d["months"][0]["opening"] == x["carried"]
            assert [(m["first"], m["last"]) for m in d["months"]] == [(p["first"], p["last"]) for p in said["periods"]]
            for p, *figures in zip(said["periods"], x["demand"], x["incoming"], x["balances"], strict=True):
                name = heads_of(p, by)
                got = [v for k, v in cells.items() if k.startswith(name) and "Missing" not in k]
                want = figures if p["last"] else figures[1:]
                assert got == ["unknown" if q is None else q for q in want], (x["code"], p)
            assert (cells["On Hand"], cells["QC Hold Qty"]) == (x["onHand"], x["held"])
            if x["code"] == "TWIN":
                assert set(x["balances"]) == {None} and x["carried"] is None
                continue
            before = x["carried"]
            for m in d["months"]:
                assert m["opening"] == before
                assert before + m["dated"] + m["credit"] - m["demand"] == m["closing"]
                before = m["closing"]
            at = [str(m) for m in whole["RM-01"] and get(c, "materials", months=12)["months"]].index(first)
            assert x["carried"] == (whole["RM-01"]["balances"][at - 1] if at else x["opening"])
            assert before == whole["RM-01"]["balances"][at + count - 1]
            assert x["credit"] == 18 and cells["Overdue Incoming — Delivery Date Unconfirmed"] == 18
            assert ("Carried In" in cells) == (at > 0) and cells.get("Carried In", x["carried"]) == x["carried"]
            # The orders of these months, and how many came before and come after.
            assert len(d["needs"]) + d["earlierNeeds"] + d["laterNeeds"] == 6
            assert all(n["start"] >= first or at == 0 for n in d["needs"])
            for r in d["receipts"]:
                assert r["qty"] == r["used"] + r["later"] + r["earlier"] + r["spare"]
        assert notes["Period"].endswith({"month": "2027", "half": ", by half month", "week": ", by week"}[by])
        assert ("Carried In" in notes) == (start != "2026-12")
        assert ("No Date Yet" in notes) == ("No Date Yet Balance" in heads) == (start == "2026-12")


def heads_of(p, by):
    a = date.fromisoformat(p["first"])
    if not p["last"]:
        return "No Date Yet"
    return f"{a:%b %Y}" if by == "month" else f"{a.day}–{date.fromisoformat(p['last']).day} {a:%b %Y}"


def test_t081_what_is_judged_is_judged_by_month_however_it_is_cut(c):
    """Below zero for a week and enough at the end of the month: no shortage, and the same advice in all three."""
    use([order("MO/1", day(9), 30)], [stock(20)], [receipt(18, NOV)])
    asked = [get(c, "materials", months=3, by=by)["rows"][0] for by in ("month", "half", "week")]
    assert asked[2]["balances"][:5] == [20, -10, -10, -10, 8]
    for k in ("conditions", "actions", "shortFrom", "waiting", "first", "disputed", "credit"):
        assert asked[0][k] == asked[1][k] == asked[2][k], k
    assert asked[0]["conditions"] == ["risk", "wait"] or asked[0]["conditions"] == ["risk"]


def test_t081_a_later_range_counts_only_its_own_orders(c):
    use(
        [order("MO/1", day(9), 30), order("MO/2", date(2027, 1, 9), 10), order("MO/3", date(2027, 2, 9), 10)],
        [stock(20)],
        [receipt(5, NOV)],
    )
    x = row(c, months=1, **{"from": "2027-01"})
    assert (x["carried"], x["balances"], x["demand"]) == (-5, [-15], [10])
    assert (x["waiting"], x["first"], x["shortFrom"], x["older"]) == (1, "2027-01-09", "2027-01-01", 0)
    assert dict((a["kind"], a["qty"]) for a in x["actions"]) == {"confirm": 0, "buy": 10}
    d = panel(c, months=1, **{"from": "2027-01"})
    assert [n["order"] for n in d["needs"]] == ["MO/2"] and (d["earlierNeeds"], d["laterNeeds"]) == (1, 1)
    assert d["olderDemand"] == [] and d["receipts"][0]["earlier"] == 5


@pytest.mark.parametrize(
    "asked",
    [
        {"from": "2026-11"},
        {"from": "2027-07", "months": 7},
        {"from": "2027-12", "months": 1},
        {"from": "2027-13"},
        {"from": "2027-1"},
        {"from": "soon"},
        {"from": "0000-01"},
        {"from": "9999-12"},
        {"by": "day"},
        {"by": "Week"},
        {"months": 13, "by": "week"},
    ],
)
def test_t081_what_a_plan_does_not_reach_is_refused(c, asked):
    use([order("MO/1", day(9), 30)], [stock(20)])
    revision = Site.objects.get().revision
    for path in ("materials", f"materials/{row(c)['n']}"):
        r = c.get(f"/api/{path}", asked)
        assert r.status_code == 400 and r.json()["code"] == "bad_request", (path, r.json())
    assert post(c, "/api/materials.xlsx", revision=revision, rows=[1], **{"months": 6} | asked).status_code == 400


def test_t081_what_is_added_up_from_the_stored_rows_is_the_ledger(c):
    """A list is added up from sums of the database, a panel from the rows of one material, and a plan was stored from
    the calculation: three roads to one figure."""
    seen = 0
    for seed in range(60):
        r = random.Random(f"T081 {seed}")
        inputs = _a_plan(r) if seed % 2 else made_up(r)
        batch = keep(inputs)
        store.lines.cache_clear()
        p = plan(inputs)
        n_of = {(m.code, m.uom): m.n for m in Material.objects.filter(batch=batch)}
        for view in (a_view(r, p.cutoff), a_view(r, p.cutoff)):
            of = dict(periods.series(batch.pk, p.cutoff, view))
            for key, x in p.pools.items():
                want = ledger(x, p.cutoff, view.count, view.first, view.by)
                names = ("first", "last", "demand", "backlog", "dated", "credit", "closing", "unconfirmed", "missed")
                assert [[getattr(m, k) for k in names] for m in of[n_of[key]]] == [
                    [getattr(m, k) for k in names] for m in want
                ], (seed, view, key)
                d = store.material_detail(batch, n_of[key], view.count, p.cutoff, view)
                if x.unread and all(m.demand == 0 for m in ledger(x, p.cutoff, 12)):
                    continue  # nothing of it can be read, so none of it is shown
                for m, w in zip(d["months"], want, strict=True):
                    for name in ("demand", "backlog", "gap", "closing", "next_month", "incoming"):
                        said = m[{"next_month": "nextMonth"}.get(name, name)]
                        assert said == store.number(getattr(w, name)), (seed, view, key, name)
                given = [n for n in x.needs if view.first <= max(n.start, month_of(p.cutoff)) <= want[-1].last]
                if not x.fault:
                    assert sum(m["fromStock"] for m in d["months"]) == pytest.approx(
                        float(sum(n.from_stock for n in given))
                    )
                seen += 1
    assert seen > 200


def test_t080_a_plan_stored_before_says_what_it_said(c):
    """Its months have the names of the version before, and nothing of it is written again."""
    batch = keep(_a_plan(random.Random("kept")))
    before = {m.n: m.months for m in Material.objects.filter(batch=batch)}
    assert all(set(month) == set(KEPT) for of in before.values() for month in of)
    store.lines.cache_clear()
    for x in store.lines(batch.pk, 12):
        stored = before[x.n]
        assert [str(m.closing) for m in x.advice.months] == [m["closing"] for m in stored]
        credit = Decimal(stored[0]["credit"])
        assert x.unconfirmed == credit and x.hangs == [0 <= Decimal(m["closing"]) < credit for m in stored]
    store.period_rows(batch, View(JAN, 3, By.WEEK))
    assert {m.n: m.months for m in Material.objects.filter(batch=batch)} == before


def test_t081_the_number_of_questions_does_not_grow_with_the_plan(c):
    def asked(n):
        orders = [order(f"MO/{i}", day(5), line(5, f"A{i}"), line(5)) for i in range(n)]
        use(
            orders,
            [stock(0), *(stock(0, code=f"A{i}") for i in range(n))],
            [receipt(3, NOV, f"A{i}") for i in range(n)],
        )
        store.lines.cache_clear()
        with CaptureQueriesContext(connection) as q:
            get(c, "materials", by="week", months=12)
        return len(q)

    assert asked(3) == asked(40) <= 12


def test_t081_an_empty_plan_has_its_periods_and_no_row(c):
    use([order("MO/1", day(9))], [stock(20)])
    said = get(c, "materials", by="half", months=1)
    assert said["rows"] == [] and len(said["periods"]) == 3 == len(Cut(day(1), View(day(1), 1, By.HALF)).shown)
    assert Batch.objects.count() == 1


# ------------------------------------------------------------ the way into a month (A090)


def test_a090_what_a_chart_asks_for_on_its_way_is_what_the_panel_says_and_each_step_adds_up(c):
    seen = Counter()
    for seed in range(2100, 2190):
        r = random.Random(f"A090 {seed}")
        batch = keep((_a_plan, made_up, tight)[seed % 3](r))
        first, count = r.randint(0, 9), r.choice([1, 2, 3])
        start = months_from(batch.cutoff, 12)[first]
        asked = {"from": f"{start:%Y-%m}", "months": count}
        for x in get(c, "materials", **asked)["rows"]:
            near = {by: get(c, f"materials/{x['n']}/near", by=by, **asked)["months"] for by in ("half", "week", "day")}
            for by in ("half", "week"):
                assert near[by] == get(c, f"materials/{x['n']}", by=by, **asked)["months"], (seed, x["code"], by)
            days = [t for t in near["day"] if t["last"]]
            assert all(t["first"] == t["last"] for t in days)
            for by in ("half", "week"):
                for t in near[by]:
                    mine = [d for d in near["day"] if d["last"] is None] if t["last"] is None else [
                        d for d in days if t["first"] <= d["first"] <= t["last"]]  # fmt: skip
                    for name in ("demand", "dated", "credit", "incoming", "fromStock", "backlog"):
                        each = [d[name] for d in mine]
                        assert (t[name] is None) == (None in each), (seed, by, name)
                        assert t[name] is None or t[name] == pytest.approx(sum(each)), (seed, by, name)
                    assert t["closing"] == mine[-1]["closing"] and t["opening"] == mine[0]["opening"], (seed, by)
                    seen["below" if (t["closing"] or 0) < 0 else "not"] += 1
            seen["late"] += any(t["credit"] for t in near["day"])
            seen["unknown"] += near["day"][0]["closing"] is None
    assert min(seen[k] for k in ("below", "not", "late", "unknown")) >= 5, seen


def test_a090_only_one_material_is_cut_by_day_and_only_in_the_months_of_the_plan(c):
    a_plan_with_everything()
    n = get(c, "materials")["rows"][0]["n"]
    ask = lambda where, **of: c.get(f"/api/{where}", of)  # noqa: E731
    assert ask("materials", by="day").status_code == ask(f"materials/{n}", by="day").status_code == 400
    assert ask(f"materials/{n}/near", by="day", months=1).status_code == 200
    assert ask(f"materials/{n}/near", months=1).status_code == 400
    assert ask(f"materials/{n}/near", by="hour").status_code == 400
    assert ask(f"materials/{n}/near", by="day", months=2, **{"from": "2027-11"}).status_code == 400
    assert ask("materials/999/near", by="day").status_code == 404
