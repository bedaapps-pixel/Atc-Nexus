"""The step of an order and what holds it (T050): R020 to R024, R028, R029, R033, with the scenarios of the specification."""

import random
from collections import Counter
from dataclasses import astuple
from datetime import date, timedelta
from itertools import count

import pytest

from engine.allocate import plan
from engine.model import Inputs, Status
from engine.steps import Kind, Step, alone, step, still_coming, still_needed, waits
from tests.make import CUTOFF, line, need, order, pool, receipt, result, run, stock

NOV = date(2026, 11, 20)


def day(n, month=12, year=2026):
    return date(year, month, n)


def held(p, ref="MO/1"):
    return waits(p)[result(p, ref).order.row]


def told(p, ref="MO/1"):
    """The step, then what holds it: kind, key and the order whose component it is."""
    w = held(p, ref)
    return step(result(p, ref), w), [(x.kind.value, x.key, x.via.ref) for x in w]


def family(parent_day, part_day, *lines, own=(), ref="MO/2"):
    """An order and the order that makes its part."""
    part = order(ref, part_day, *lines, category="Semi-FG / Frame", product="[FR-1] Frame", source="MO/1")
    return [order("MO/1", parent_day, line(1, "FR-1", category="Semi-FG / Frame"), *own), part]


def by(r, supplier="", po="", ref=""):
    r.supplier, r.po, r.ref = supplier, po, ref or r.ref
    return r


SUPPLIER = ("supplier:Test Vendor", "MO/1")


# ---------------------------------------------------------------- one step


def test_t050_ready_on_its_way_and_no_material():
    p = run([order("MO/1", day(5), 5)], [stock(5)])
    assert told(p) == (Step.READY, []) and alone(held(p)) == ""
    p = run([order("MO/1", day(5), 5)], [stock(0)], [receipt(5, day(4))])
    assert told(p) == (Step.WAY, [])
    p = run([order("MO/1", day(5), line(1, "SF", category="Semi-FG / Core"))], [stock(5)])
    assert told(p) == (Step.NONE, [])


def test_t050_to_buy_comes_before_date_unconfirmed_and_both_are_named():
    lines = [line(5), line(5, "RM-02")]
    p = run([order("MO/1", day(5), *lines)], [stock(0), stock(0, code="RM-02")], [receipt(5, NOV, "RM-02")])
    assert told(p) == (Step.BUY, [("buy", "buy:RM-01|KG", "MO/1"), ("confirm", *SUPPLIER)])
    # The state of page 12 puts the missing date first; the step puts first what nobody has ordered.
    assert result(p, "MO/1").status is Status.DATA and alone(held(p)) == ""


def test_t050_an_order_that_only_counts_on_a_late_delivery_waits_for_a_date():
    """A30, A32: the state of page 12 stays a data issue, the step says what to do."""
    p = run([order("MO/1", day(5), 100)], [stock(0)], [receipt(60, NOV), receipt(40, day(4))])
    assert told(p) == (Step.CONFIRM, [("confirm", *SUPPLIER)])
    assert result(p, "MO/1").status is Status.DATA and held(p)[0].qty == 60
    assert alone(held(p)) == "supplier:Test Vendor"


def test_t050_arrives_late_names_the_delivery_to_bring_forward():
    p = run([order("MO/1", day(5), 100)], [stock(0)], [receipt(40, day(4)), receipt(60, day(10))])
    assert told(p) == (Step.LATE, [("advance", *SUPPLIER)])
    assert (held(p)[0].qty, held(p)[0].receipt.scheduled) == (60, day(10))


def test_a7_the_last_material_decides_beside_the_step():
    lines = [line(5), line(5, "RM-02")]
    p = run([order("MO/1", day(3), *lines)], [stock(5), stock(0, code="RM-02")], [receipt(5, day(4), "RM-02")])
    r = result(p, "MO/1")
    assert (told(p)[0], r.status, r.late_days) == (Step.LATE, Status.LATE, 2)
    p = run([order("MO/1", day(3), line(5), line(5, code=""))], [stock(5)])
    assert told(p) == (Step.CHECK, [("check", "data:line_unread:MO/1", "MO/1")])


def test_a18_an_order_without_components_is_to_check():
    p = run([order("MO/1", day(3))], [stock(1)])
    assert told(p) == (Step.CHECK, [("check", "data:no_components:MO/1", "MO/1")])
    p = run([order("MO/1", None, 5)], [stock(9)])
    assert told(p) == (Step.CHECK, [("check", "data:no_start:MO/1", "MO/1")])


@pytest.mark.parametrize(("today", "is_ready"), [(5, True), (4, False)])
def test_a_start_that_has_passed_and_stock_that_covers_today_is_ready_not_late(today, is_ready):
    p = run([order("MO/1", day(10, 11), 5)], [stock(today)], [receipt(9, day(4))])
    assert told(p)[0] is (Step.READY if is_ready else Step.LATE)


def test_a11_the_kind_in_the_number_changes_nothing():
    for a, b in (("P/PCON/1", "P/MO/2"), ("P/MO/1", "P/PCON/2")):
        p = run([order(a, day(2), 8), order(b, day(3), 7)], [stock(10)])
        assert told(p, a)[0] is Step.READY and told(p, b) == (Step.BUY, [("buy", "buy:RM-01|KG", b)])
        assert held(p, b)[0].qty == 5


def test_a12_on_one_day_the_number_decides_and_not_the_kind():
    p = run([order("P/MO/9", day(2), 8), order("P/PCON/1", day(2), 7)], [stock(10)])
    assert told(p, "P/PCON/1")[0] is Step.READY and told(p, "P/MO/9")[0] is Step.BUY


def test_a52_an_overdue_delivery_is_a_question_not_a_purchase():
    p = run([order("MO/1", day(5), 12)], [stock(0)], [receipt(12, NOV)])
    assert told(p) == (Step.CONFIRM, [("confirm", *SUPPLIER)]) and held(p)[0].qty == 12
    assert result(p, "MO/1").status is Status.DATA


def test_a_wait_carries_what_the_order_takes_not_the_whole_delivery():
    p = run([order("MO/1", day(5), 6), order("MO/2", day(6), 9)], [stock(0)], [receipt(8, NOV), receipt(20, day(9))])
    assert [(w.kind, w.qty) for w in held(p)] == [(Kind.CONFIRM, 6)]
    assert [(w.kind, w.qty) for w in held(p, "MO/2")] == [(Kind.CONFIRM, 2), (Kind.ADVANCE, 7)]


def test_a_line_that_cannot_be_read_counts_only_when_it_may_be_a_material():
    service = line(None, "SRV", category="Service / Test")
    p = run([order("MO/1", day(5), 5, service)], [stock(5)])
    assert told(p) == (Step.READY, []) and result(p, "MO/1").status is Status.READY
    p = run([order("MO/1", day(5), 5, line(None, "??", category=""))], [stock(5)])
    assert told(p) == (Step.CHECK, [("check", "data:line_unread:MO/1", "MO/1")])
    assert result(p, "MO/1").status is Status.DATA


def test_one_code_in_two_units_is_two_answers():
    lines = [line(5), line(5, uom="M")]
    p = run([order("MO/1", day(5), *lines)], [stock(0)])
    assert [k for _, k, _ in told(p)[1]] == ["buy:RM-01|KG", "data:unit:RM-01|M"]


# ---------------------------------------------------------------- figures that do not agree


def test_c43_nobody_is_told_to_buy_on_figures_that_differ():
    """R033: 10 on the way, the stock report says 8. A needs 10, B 5."""
    p = run([order("MO/1", day(5), 10), order("MO/2", day(6), 5)], [stock(0, incoming=8)], [receipt(10, day(4))])
    check = ("check", "data:incoming_differs:RM-01|KG")
    assert told(p) == (Step.CHECK, [(*check, "MO/1")]) and told(p, "MO/2") == (Step.CHECK, [(*check, "MO/2")])
    assert need(p, "MO/2").uncovered == 5 and result(p, "MO/2").status is Status.SHORT


def test_c43_who_is_covered_in_time_is_not_touched():
    p = run([order("MO/1", day(20), 10)], [stock(0, incoming=12)], [receipt(10, day(4))])
    assert told(p) == (Step.WAY, [])


def test_c43_the_late_delivery_is_asked_about_all_the_same():
    p = run([order("MO/1", day(5), 10)], [stock(0, incoming=8)], [receipt(10, NOV)])
    kinds = [("check", "data:incoming_differs:RM-01|KG", "MO/1"), ("confirm", *SUPPLIER)]
    assert told(p) == (Step.CHECK, kinds) and alone(held(p)) == ""


def test_a46_what_nothing_covers_stays_in_sight():
    p = run([order("MO/1", day(3), 10)], [stock(0, incoming=3)])
    assert told(p)[0] is Step.CHECK and need(p, "MO/1").uncovered == 10 and alone(held(p)) == ""
    p = run([order("MO/1", day(3), line(5), line(5, "RM-02"))], [stock(0)])
    assert told(p) == (
        Step.CHECK,
        [("buy", "buy:RM-01|KG", "MO/1"), ("check", "data:no_stock:RM-02|KG", "MO/1")],
    )


@pytest.mark.parametrize(
    ("incoming", "to"), [(257.6, Step.CHECK), (267.4, Step.WAY), (267.4005, Step.WAY), (300, Step.WAY)]
)
def test_a50_the_control_column_is_only_a_check(incoming, to):
    p = run([order("MO/1", day(20), 2405.1)], [stock(2140.4, incoming=incoming)], [receipt(267.4, day(4))])
    assert told(p)[0] is to


# ---------------------------------------------------------------- parts orders


def test_a38_the_order_waits_for_what_its_part_waits_for():
    p = run(family(day(9), day(2), 5), [stock(0)])
    assert told(p) == told(p, "MO/2") == (Step.BUY, [("buy", "buy:RM-01|KG", "MO/2")])
    assert alone(held(p)) == "buy:RM-01|KG"


def test_r021_a_parts_order_without_components_or_without_a_start():
    p = run(family(day(9), day(2), own=[line(5)]), [stock(5)])
    assert told(p) == (Step.CHECK, [("check", "data:no_components:MO/2", "MO/2")])
    assert (result(p, "MO/1").status, result(p, "MO/1").reasons) == (Status.DATA, ["no_components"])
    p = run(family(day(9), None, 5), [stock(5)])
    assert told(p) == (Step.CHECK, [("check", "data:no_start:MO/2", "MO/2")])
    assert result(p, "MO/1").status is Status.DATA and "no_start" in result(p, "MO/1").reasons


def test_r022_the_last_day_of_the_whole_family_against_the_start_of_the_order():
    """Order of the 5th, its part starts on the 10th, the last delivery can be used on the 9th."""
    p = run(family(day(5), day(10), 5), [stock(0)], [receipt(5, day(8))])
    r = result(p, "MO/1")
    assert (r.status, r.ready, r.late_days) == (Status.LATE, day(9), 4)
    assert told(p) == (Step.LATE, [("start", "data:start:MO/2", "MO/2")]) and alone(held(p)) == ""
    assert told(p, "MO/2") == (Step.WAY, [])


def test_r022_usable_after_both_starts_is_two_things_to_do():
    p = run(family(day(5), day(10), 5), [stock(0)], [receipt(5, day(11))])
    assert result(p, "MO/1").late_days == 7
    waits_for = [("advance", "supplier:Test Vendor", "MO/2"), ("start", "data:start:MO/2", "MO/2")]
    assert sorted(told(p)[1]) == waits_for and told(p)[0] is Step.LATE and alone(held(p)) == ""
    assert alone(held(p, "MO/2")) == "supplier:Test Vendor"


@pytest.mark.parametrize(("receipts", "to", "kind"), [([], Step.BUY, "buy"), ([(5, NOV)], Step.CONFIRM, "confirm")])
def test_r022_the_two_starts_are_told_beside_what_is_missing_or_overdue(receipts, to, kind):
    p = run(family(day(5), day(10), 5), [stock(0)], [receipt(*r) for r in receipts])
    assert told(p)[0] is to and sorted(k for k, *_ in told(p)[1]) == sorted([kind, "start"])
    assert alone(held(p)) == "" and alone(held(p, "MO/2")) != ""


def test_a_part_that_starts_later_with_its_material_there_by_then_holds_nobody():
    p = run(family(day(5), day(10), 5), [stock(0)], [receipt(5, day(4))])
    assert told(p) == (Step.WAY, [])
    p = run(family(day(5), day(10), 5), [stock(5)])
    assert told(p) == (Step.READY, [])


def low_part(top_day, middle_day, low_day):
    """An order, the order that makes its part, and the one that makes a part for that. The last needs 5."""
    middle = order("MO/2", middle_day, line(1, "CO-1", category="Semi-FG / Core"),
                   category="Semi-FG / Frame", product="[FR-1] Frame", source="MO/1")  # fmt: skip
    low = order("MO/3", low_day, 5, category="Semi-FG / Core", product="[CO-1] Core", source="MO/2")
    return [order("MO/1", top_day, line(1, "FR-1", category="Semi-FG / Frame")), middle, low]


def test_r022_the_starts_are_compared_on_every_level_and_only_where_they_do_not_fit():
    """What the lowest order needs is on time for all three, for none above it, or for the middle one alone."""
    start = [("start", "data:start:MO/2", "MO/2")]
    p = run(low_part(day(5), day(10), day(10)), [stock(0)], [receipt(5, day(8))])
    assert told(p) == (Step.LATE, start) and told(p, "MO/2") == told(p, "MO/3") == (Step.WAY, [])
    p = run(low_part(day(20), day(10), day(5)), [stock(0)], [receipt(5, day(8))])
    assert [k for k, *_ in told(p)[1]] == ["advance"]  # late for itself: bringing it forward is enough
    p = run(low_part(day(5), day(10), day(3)), [stock(0)], [receipt(5, day(8))])
    assert [k for k, *_ in told(p)[1]] == ["advance"] and alone(held(p)) == "supplier:Test Vendor"


def test_r033_late_by_its_part_on_figures_that_differ_is_to_check():
    """The part is on time for itself. No day is promised to the order, as when it asked for the material itself."""
    p = run(family(day(5), day(10), 5), [stock(0, incoming=8)], [receipt(5, day(8))])
    r = result(p, "MO/1")
    assert (r.status, r.reasons, r.ready, r.late_days) == (Status.DATA, ["incoming_differs"], None, None)
    assert told(p)[0] is Step.CHECK and alone(held(p)) == ""
    assert sorted(told(p)[1]) == [
        ("check", "data:incoming_differs:RM-01|KG", "MO/2"),
        ("start", "data:start:MO/2", "MO/2"),
    ]
    assert told(p, "MO/2") == (Step.WAY, []) and result(p, "MO/2").status is Status.COVERED
    top = run(low_part(day(20), day(5), day(10)), [stock(0, incoming=8)], [receipt(5, day(8))])
    assert told(top)[0] is told(top, "MO/2")[0] is Step.CHECK and told(top, "MO/3")[0] is Step.WAY
    assert result(top, "MO/1").status is Status.DATA and len(held(top)) == 2


def test_r033_a_wait_found_for_two_orders_stands_once_and_two_lines_stay_two():
    parts = low_part(day(5), day(6), day(10))
    parts[2].components.append(line(3))
    p = run(parts, [stock(0, incoming=9)], [receipt(8, day(8))])
    differs = [w for w in held(p) if w.kind is Kind.CHECK]
    assert sorted(w.need.qty for w in differs) == [3, 5] and len(held(p, "MO/2")) == 3
    p = run(parts, [stock(0)])
    assert sorted(w.qty for w in held(p) if w.kind is Kind.BUY) == [3, 5]


def test_r022_late_is_said_beside_what_is_missing():
    p = run(
        family(day(5), day(10), 5, own=[line(5, "RM-02")]),
        [stock(0), stock(0, code="RM-02")],
        [receipt(5, day(8))],
    )
    assert (result(p, "MO/1").status, result(p, "MO/1").reasons) == (Status.SHORT, ["uncovered", "late"])


def test_r018_a_part_that_is_late_makes_its_order_late_by_no_day_of_its_own():
    p = run(family(day(15), day(5), 5), [stock(0)], [receipt(5, day(8))])
    r = result(p, "MO/1")
    assert (r.status, r.late_days, told(p)[0]) == (Status.LATE, 0, Step.LATE)
    assert result(p, "MO/2").late_days == 4


def test_a_part_of_a_part_whose_starts_do_not_fit_reaches_the_top():
    """The top is in time for itself; the order between is late by R022, so the top is late by R018."""
    p = run(low_part(day(20), day(5), day(10)), [stock(0)], [receipt(5, day(8))])
    assert [(result(p, r).status, result(p, r).late_days) for r in ("MO/1", "MO/2", "MO/3")] == [
        (Status.LATE, 0), (Status.LATE, 4), (Status.COVERED, 0),
    ]  # fmt: skip
    assert told(p) == told(p, "MO/2") == (Step.LATE, [("start", "data:start:MO/3", "MO/3")])


# ---------------------------------------------------------------- one answer


def test_r024_one_supplier_is_one_answer_and_two_are_none():
    def ask(*receipts):
        lines = [line(5), line(5, "RM-02")]
        return held(run([order("MO/1", day(5), *lines)], [stock(0), stock(0, code="RM-02")], receipts))

    one, two = receipt(5, NOV), receipt(5, day(9), "RM-02")
    assert alone(ask(one, two)) == "supplier:Test Vendor"
    assert alone(ask(by(one, "First"), by(two, "Second"))) == ""
    assert alone(ask(by(one, po="PO-7"), by(two, po="PO-7"))) == "po:PO-7"
    assert alone(ask(by(one, po="PO-7"), by(two, po="PO-8"))) == ""
    assert alone(ask(by(one, ref="IN/1"), by(two, ref="IN/1"))) == "transfer:IN/1"


def test_r028_r029_the_two_questions_at_their_edge():
    assert still_needed(day(19, 11), day(20)) and not still_needed(day(20, 11), day(20))
    assert not still_needed(None, day(20))
    late = run([order("MO/1", day(5), 5)], [stock(0)], [receipt(5, CUTOFF - timedelta(days=61))])
    just = run([order("MO/1", day(5), 5)], [stock(0)], [receipt(5, CUTOFF - timedelta(days=60))])
    assert still_coming(pool(late).receipts[0], CUTOFF) and not still_coming(pool(just).receipts[0], CUTOFF)


# ---------------------------------------------------------------- many made-up plans


def made_up(r: random.Random) -> Inputs:
    codes = ["RM-01", "RM-02", "RM-03"]

    def start():
        return None if r.random() < 0.03 else CUTOFF + timedelta(days=r.randint(-40, 60))

    orders = []
    for i in range(1, r.randint(4, 9)):
        lines = [line(r.randint(0, 9), r.choice(codes)) for _ in range(r.randint(0, 3))]
        above = r.choice(orders) if orders and r.random() < 0.5 else None
        if above:
            above.components.append(line(1, f"SF-{i}", category="Semi-FG / Part"))
        orders.append(
            order(f"P/MO/{i}", start(), *lines, category="Semi-FG / Part" if above else "Finished Good / TX",
                  product=f"[SF-{i}] Part", source=above.ref if above else "")
        )  # fmt: skip
    receipts = [
        by(receipt(r.randint(1, 12), CUTOFF + timedelta(days=r.randint(-80, 50)), r.choice(codes)), r.choice("AB"))
        for _ in range(r.randint(0, 6))
    ]

    def said(code):
        return sum(x.qty for x in receipts if x.code == code) + r.choice([0, 0, 0, 0, 2, -2])

    stocks = [stock(r.randint(0, 12), r.choice([0, 0, 3]), said(c), c) for c in codes if r.random() < 0.97]
    return Inputs(CUTOFF, orders, stocks, receipts)


def shuffled(inputs: Inputs, r: random.Random) -> Inputs:
    """The same files with their rows in another order: every row gets another number."""
    row = count(2)
    for rows in (inputs.orders, inputs.stock, inputs.receipts):
        r.shuffle(rows)
        for x in rows:
            x.row = next(row)
    for o in inputs.orders:
        r.shuffle(o.components)
        for c in o.components:
            c.row = next(row)
    return inputs


def test_t050_two_thousand_made_up_plans():
    seen = Counter()
    holds_back = (Status.DATA, Status.SHORT, Status.LATE)
    for seed in range(2000):
        inputs = made_up(random.Random(seed))
        p = plan(inputs)
        before = [astuple(n) for x in p.pools.values() for n in x.needs]
        all_waits = waits(p)
        assert before == [astuple(n) for x in p.pools.values() for n in x.needs]
        steps = {r.order.ref: step(r, all_waits[r.order.row]) for r in p.orders}
        assert set(steps) == {o.ref for o in inputs.orders}  # all of them are open: none is left out
        seen.update(steps.values())
        for r in p.orders:
            w, to = all_waits[r.order.row], steps[r.order.ref]
            assert bool(w) == (to in (Step.CHECK, Step.BUY, Step.CONFIRM, Step.LATE)), (seed, r.order.ref)
            assert bool(w) == (r.status in holds_back), (seed, r.order.ref, r.status, w)
            if to is Step.LATE:
                assert r.status is Status.LATE, (seed, r.order.ref)
            if key := alone(w):
                assert not key.startswith("data:")
            for x in w:
                assert x.kind is not Kind.BUY or x.qty == x.need.uncovered > 0
                given = [*x.need.overdue, *x.need.dated] if x.receipt else []
                assert x.receipt is None or any(q == x.qty and lot is x.receipt for lot, q in given)
        again = plan(shuffled(inputs, random.Random(seed)))
        moved = waits(again)
        assert steps == {r.order.ref: step(r, moved[r.order.row]) for r in again.orders}, seed
    assert set(seen) == set(Step) and min(seen.values()) >= 20, seen
