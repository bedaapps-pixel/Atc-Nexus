"""If material changed hands (T051): R025 and R026, with A43 and the rules of the turn, on the two answers themselves."""

import random
from collections import Counter
from collections.abc import Collection
from dataclasses import replace
from datetime import date, datetime

import pytest

from engine import hands
from engine.allocate import plan
from engine.hands import Refused, Why, gather, givers, let_go, move, sheet
from engine.model import SEVERITY, ZERO, Fault, Status
from engine.readiness import family_of, faults_of, judge_orders, linked
from engine.steps import Kind, Step, step, waits
from engine.workbooks import read_batch
from planning import models as db
from planning.hands import sheet as kept
from planning.store import save
from tests.make import (
    CUTOFF,
    d,
    day,
    fixture,
    line,
    need,
    order,
    order_row,
    pool,
    receipt,
    result,
    run,
    stock,
    stock_row,
    uploads,
)
from tests.test_steps import family, made_up, shuffled

NOV = date(2026, 11, 20)
RM = ("RM-01", "KG")
STEEL = line(50, "ST")  # what a blocked order waits for: nothing of it is there


def row(p, ref):
    return result(p, ref).order.row


def letting(p, ref="MO/1"):
    """The answer. The plan has to be the same after it, row for row."""
    before = repr(p)
    a = let_go(sheet(p), row(p, ref))
    assert repr(p) == before
    return a


def moving(p, qty, giver="MO/1", to="MO/2", material=RM):
    before = repr(p)
    try:
        return move(sheet(p), row(p, giver), row(p, to), material, d(qty))
    finally:
        assert repr(p) == before


def refs(changes):
    return [c.order.ref for c in changes]


def steps(c):
    return c.before.step, c.after.step


def lacks(stand):
    """What is to be bought for it."""
    return {w.need.component.code: w.qty for w in stand.waits if w.kind is Kind.BUY}


def stock_of(a, code="RM-01"):
    """What each order would have from stock."""
    out = Counter()
    for n in next(x for x in a.pools if x.code == code).needs:
        out[n.order.ref] += n.from_stock
    return dict(out)


# ---------------------------------------------------------------- a move


def test_t051_a43_copper_moves_to_the_later_order():
    first = order("MO/1", day(5), line(100, "CU"), line(50, "ST"))
    p = run([first, order("MO/2", day(9), line(100, "CU"))], [stock(100, code="CU"), stock(0, code="ST")])
    assert lacks(letting(p).order.before) == {"ST": 50}
    a = moving(p, 100, material=("CU", "KG"))
    assert steps(a.receiver) == (Step.BUY, Step.READY) and a.receiver.after.waits == []
    assert steps(a.giver) == (Step.BUY, Step.BUY) and lacks(a.giver.after) == {"CU": 100, "ST": 50}
    assert stock_of(a, "CU") == {"MO/1": 0, "MO/2": 100}
    assert (a.others, a.same_step) == ([], [])
    # The view is closed: the plan is as it was.
    assert (need(p, "MO/1", "CU").from_stock, need(p, "MO/2", "CU").from_stock) == (100, 0)
    assert refs(letting(p).starts) == ["MO/2"]


def test_t051_the_giver_goes_from_ready_to_buy_and_the_answer_says_so():
    p = run([order("MO/1", day(5), 10), order("MO/2", day(9), 4)], [stock(10)])
    a = moving(p, 4)
    assert steps(a.giver) == (Step.READY, Step.BUY) and lacks(a.giver.after) == {"RM-01": 4}
    assert steps(a.receiver) == (Step.BUY, Step.READY)
    assert (a.giver.before.ready, a.giver.after.ready, a.receiver.after.ready) == (CUTOFF, None, CUTOFF)


@pytest.mark.parametrize(
    ("qty", "to", "material", "why", "most"),
    [
        (11, "MO/2", RM, Why.HOLDS, 8),  # it has 10, and more than 8 would be refused again
        (10, "MO/1", RM, Why.SAME_ORDER, None),
        (10, "MO/3", RM, Why.UNIT, None),
        (10, "MO/3", ("RM-01", "M"), Why.UNIT, None),
        (0, "MO/2", RM, Why.QUANTITY, None),
        (-1, "MO/2", RM, Why.QUANTITY, None),
        ("NaN", "MO/2", RM, Why.QUANTITY, None),
        (9, "MO/2", RM, Why.LACKS, 8),
        (1, "MO/4", RM, Why.NOT_ASKED, None),
        (1, "MO/2", ("RM-99", "KG"), Why.NOT_ASKED, None),
    ],
)
def test_t051_a_move_that_cannot_be_is_refused_with_its_reason(qty, to, material, why, most):
    """MO/1 has 10 KG from stock, MO/2 lacks 8, MO/3 asks for metres and MO/4 for something else."""
    others = [order("MO/2", day(9), 8), order("MO/3", day(9), line(5, uom="M")), order("MO/4", day(9), line(5, "ST"))]
    p = run([order("MO/1", day(5), 10), *others], [stock(10), stock(0, code="ST")])
    with pytest.raises(Refused) as no:
        moving(p, qty, to=to, material=material)
    assert (no.value.why, no.value.most, str(no.value)) == (why, most, why.value)
    assert steps(moving(p, 8).receiver) == (Step.BUY, Step.READY)


def test_nothing_moves_of_a_material_with_a_fault():
    p = run([order("A/MO/7", day(5), 10), order("B/MO/7", day(5), 10), order("MO/8", day(9), 5)], [stock(50)])
    assert pool(p).fault is Fault.SAME_RANK
    with pytest.raises(Refused) as no:
        moving(p, 1, "A/MO/7", "MO/8")
    assert no.value.why is Why.FAULT and givers(sheet(p), row(p, "MO/8"), RM) == []
    assert letting(p, "A/MO/7").holds == {}


def test_t051_an_order_above_changes_through_its_parts_order():
    p = run([*family(day(9), day(5), 10), order("MO/3", day(20), 4)], [stock(10)])
    a = moving(p, 4, "MO/2", "MO/3")
    assert refs(a.others) == ["MO/1"] and steps(a.others[0]) == (Step.READY, Step.BUY)
    assert (a.others[0].before.status, a.others[0].after.status) == (Status.READY, Status.SHORT)
    assert a.others[0].after.waits[0].via.ref == "MO/2"


def test_t051_everyone_who_shares_a_delivery_is_covered_again_in_turn():
    """The first gives its stock to the last, and takes the delivery that the one between them counted on."""
    p = run([order(f"MO/{i}", day(18 + i), 10) for i in (1, 2, 3)], [stock(10)], [receipt(10, day(4))])
    a = moving(p, 10, to="MO/3")
    assert steps(a.giver) == (Step.READY, Step.WAY) and steps(a.receiver) == (Step.BUY, Step.READY)
    assert refs(a.others) == ["MO/2"] and steps(a.others[0]) == (Step.WAY, Step.BUY)


def test_t051_an_order_whose_day_alone_changes_is_in_the_list():
    p = run(
        [order(f"MO/{i}", day(18 + i), 10) for i in (1, 2, 3)], [stock(10)], [receipt(10, day(4)), receipt(10, day(8))]
    )
    a = moving(p, 10, to="MO/3")
    assert refs(a.others) == ["MO/2"] and steps(a.others[0]) == (Step.WAY, Step.WAY)
    assert (a.others[0].before.ready, a.others[0].after.ready) == (day(5), day(9))


def test_who_lacks_more_on_the_same_step_is_named_apart():
    """“No other order changes” would not be true: 5 to buy become 10."""
    p = run(
        [order("MO/1", day(5), 5), order("MO/2", day(6), 10), order("MO/3", day(7), 5)],
        [stock(5)],
        [receipt(5, day(3))],
    )
    a = moving(p, 5, to="MO/3")
    assert a.others == [] and refs(a.same_step) == ["MO/2"]
    assert (lacks(a.same_step[0].before), lacks(a.same_step[0].after)) == ({"RM-01": 5}, {"RM-01": 10})


def test_an_overdue_delivery_is_taken_before_one_with_a_day():
    p = run([order("MO/1", day(5), 5), order("MO/2", day(9), 5)], [stock(5)], [receipt(3, NOV)])
    a = moving(p, 5)
    assert steps(a.giver) == (Step.READY, Step.BUY) and {w.kind for w in a.giver.after.waits} == {
        Kind.BUY,
        Kind.CONFIRM,
    }
    assert lacks(a.giver.after) == {"RM-01": 2}


def test_an_order_with_two_lines_of_it_gives_and_gets_as_one_order():
    p = run([order("MO/1", day(5), 6, 4), order("MO/2", day(9), 5, 5)], [stock(10)])
    a = moving(p, 7)
    assert [n.from_stock for n in a.pools[0].needs] == [3, 0, 5, 2]
    assert steps(a.receiver) == (Step.BUY, Step.BUY) and sum(w.qty for w in a.receiver.after.waits) == 3
    assert steps(moving(p, 10).receiver) == (Step.BUY, Step.READY)


def test_figures_that_differ_are_still_to_check_after_a_move():
    """R033: 10 on the way, the stock report says 8. Whoever then waits for the delivery is to check, not to buy."""
    p = run([order("MO/1", day(5), 10), order("MO/2", day(9), 10)], [stock(10, incoming=8)], [receipt(10, day(3))])
    a = moving(p, 10)
    assert steps(a.giver) == (Step.READY, Step.CHECK) and steps(a.receiver) == (Step.CHECK, Step.READY)


# ---------------------------------------------------------------- letting go


def test_t051_letting_go_lets_a_later_order_start():
    p = run([order("MO/1", day(5), 10, STEEL), order("MO/2", day(9), 10)], [stock(10), stock(0, code="ST")])
    a = letting(p)
    assert refs(a.starts) == ["MO/2"] and a.holds == {RM: 10}
    assert steps(a.order) == (Step.BUY, Step.BUY) and lacks(a.order.after) == {"RM-01": 10, "ST": 50}
    assert (a.others, a.same_step) == ([], [])


def test_t051_an_order_that_waits_for_something_else_too_does_not_start():
    both = order("MO/2", day(9), 10, line(1, "ST"))
    p = run([order("MO/1", day(5), 10, STEEL), both], [stock(10), stock(0, code="ST")])
    a = letting(p)
    assert a.starts == a.others == [] and refs(a.same_step) == ["MO/2"]


def test_t051_the_parts_orders_let_go_too_and_are_never_listed():
    """MO/2 makes a part for MO/1 and asks for the same material: it does not get what MO/1 lets go."""
    p = run(
        [*family(day(5), day(8), 10, own=[line(10), STEEL]), order("MO/3", day(20), 10)],
        [stock(10), stock(0, code="ST")],
    )
    a = letting(p)
    assert refs(a.starts) == ["MO/3"] and stock_of(a) == {"MO/1": 0, "MO/2": 0, "MO/3": 10}
    # What the parts order has from stock is let go with the order it is made for.
    p = run([*family(day(9), day(5), 10, own=[STEEL]), order("MO/3", day(20), 10)], [stock(10), stock(0, code="ST")])
    a = letting(p)
    assert a.holds == {RM: 10} and refs(a.starts) == ["MO/3"]
    assert refs(a.others) == ["MO/2"] and steps(a.others[0]) == (Step.READY, Step.BUY)


def test_t051_an_order_that_was_ready_or_on_its_way_is_not_said_to_start():
    ready, way = order("MO/2", day(9), 5), order("MO/3", day(20), 10)
    p = run([order("MO/1", day(5), 10, STEEL), ready, way], [stock(15), stock(0, code="ST")], [receipt(10, day(4))])
    a = letting(p)
    assert a.starts == [] and refs(a.others) == ["MO/3"] and steps(a.others[0]) == (Step.WAY, Step.READY)


def test_r025_last_for_the_stock_and_in_its_turn_for_the_deliveries():
    """The stock goes to the second. The delivery it no longer needs goes to the first, not to the third."""
    lines = [order("MO/1", day(18), 10, STEEL), order("MO/2", day(19), 10), order("MO/3", day(20), 10)]
    a = letting(run(lines, [stock(10), stock(0, code="ST")], [receipt(10, day(4))]))
    assert stock_of(a) == {"MO/1": 0, "MO/2": 10, "MO/3": 0}
    assert lacks(a.order.after) == {"ST": 50} and a.starts == a.same_step == [] and refs(a.others) == ["MO/2"]
    assert [(n.order.ref, n.from_dated, n.uncovered) for n in a.pools[0].needs] == [
        ("MO/1", 10, 0),
        ("MO/2", 0, 0),
        ("MO/3", 0, 10),
    ]


def test_an_order_without_stock_has_nothing_to_let_go():
    p = run([order("MO/1", day(5), 10), order("MO/2", day(9), 10)], [stock(0)])
    a = letting(p)
    assert (a.holds, a.pools, a.starts, a.others, a.same_step) == ({}, [], [], [], []) and steps(a.order) == (
        Step.BUY,
    ) * 2


# ---------------------------------------------------------------- who could give


def test_t051_givers_come_before_it_have_it_from_stock_and_wait_for_something_else():
    orders = [
        order("MO/1", day(2), 5, STEEL),  # gives 5 of the 8
        order("MO/2", day(3), 9, STEEL),  # gives all 8, and starts after MO/1
        order("MO/3", day(4), 5),  # is ready
        order("MO/4", day(5), 5),  # has 1, and waits for this material alone
        order("MO/5", day(6), 8),
        order("MO/6", day(7), 1, STEEL),  # comes later
    ]
    p = run(orders, [stock(20), stock(0, code="ST")])
    found = givers(sheet(p), row(p, "MO/5"), RM)
    assert [(g.order.ref, g.holds, g.could_give) for g in found] == [("MO/2", 9, 8), ("MO/1", 5, 5)]
    assert steps(moving(p, found[0].could_give, "MO/2", "MO/5").receiver) == (Step.BUY, Step.READY)
    assert givers(sheet(p), row(p, "MO/3"), RM) == [] == givers(sheet(p), row(p, "MO/3"), ("ST", "KG"))


def test_t051_whoever_has_all_of_it_stands_before_whoever_starts_later():
    orders = [order("MO/1", day(2), 8, STEEL), order("MO/2", day(3), 1, STEEL), order("MO/3", day(4), 8)]
    p = run(orders, [stock(9), stock(0, code="ST")])
    assert [(g.order.ref, g.could_give) for g in givers(sheet(p), row(p, "MO/3"), RM)] == [("MO/1", 8), ("MO/2", 1)]


def test_t051_an_order_that_makes_a_part_of_the_receiver_is_no_giver():
    """The panel needs 10 and so does its frame, which has them and lacks steel: the panel waits for the frame too."""
    frame = order("MO/2", day(2), 10, STEEL, category="Semi-FG / Frame", product="[FR-1] Frame", source="MO/1")
    panel = order("MO/1", day(5), line(1, "FR-1", category="Semi-FG / Frame"), 10)
    other = order("MO/3", day(3), 4, STEEL)
    p = run([panel, frame, other], [stock(14), stock(0, code="ST")])
    assert [g.order.ref for g in givers(sheet(p), row(p, "MO/1"), RM)] == ["MO/3"]
    p = run([panel, frame], [stock(10), stock(0, code="ST")])
    assert givers(sheet(p), row(p, "MO/1"), RM) == []


def test_t051_a_giver_may_wait_for_a_fault_of_its_own_or_for_the_same_code_in_another_unit():
    unread = order("MO/1", day(2), 5, line(None, "??", category=""))
    metres = order("MO/2", day(3), 5, line(5, uom="M"))
    p = run([unread, metres, order("MO/3", day(4), 10)], [stock(10)])
    assert [g.order.ref for g in givers(sheet(p), row(p, "MO/3"), RM)] == ["MO/2", "MO/1"]


# ---------------------------------------------------------------- the rules of the book, on these answers


def test_c3_nothing_is_given_out_twice():
    """The figures of A1: 10 in stock, 8 and 7 asked for, 5 to come."""
    p = run([order("MO/1", day(1), 8), order("MO/2", day(2), 7)], [stock(10)], [receipt(5, day(2))])
    for a in (moving(p, 5), letting(p)):
        assert sum(stock_of(a).values()) == 10
        assert sum(n.from_dated for n in a.pools[0].needs) == 5 and a.pools[0].receipts[0].left == 0
    assert stock_of(moving(p, 5)) == {"MO/1": 3, "MO/2": 7} and stock_of(letting(p)) == {"MO/1": 3, "MO/2": 7}


def test_c16_the_first_start_comes_first_and_held_stock_is_let_go_by_nobody():
    """The figures of A23: 100 with 40 held, 50 for the 4th and 30 for the 8th."""
    p = run([order("MO/8", day(8), 30), order("MO/4", day(4), 50)], [stock(100, held=40)])
    assert stock_of(letting(p, "MO/4")) == {"MO/8": 30, "MO/4": 30} and refs(letting(p, "MO/4").starts) == ["MO/8"]


def test_c17_the_hour_of_a_start_changes_nothing():
    """The figures of A5: 6 and 6 on one day, 7 in stock."""
    answers = []
    for early, late in ((1, 23), (23, 1)):
        rows = [
            order_row("X/MO/00002", datetime(2026, 12, 3, early), 6),
            order_row("Z/PCON/00001", datetime(2026, 12, 3, late), 6),
        ]
        p = plan(
            read_batch(
                uploads(fixture(orders=rows, stock=[stock_row("RM-01", 9, 6), stock_row("RM-02", 0)])), CUTOFF
            ).inputs
        )
        a = letting(p, "Z/PCON/00001")
        answers.append((stock_of(a), refs(a.starts), refs(a.others)))
    assert answers[0] == answers[1] and answers[0][0] == {"X/MO/00002": 6, "Z/PCON/00001": 1}


def test_c18_on_one_day_the_number_decides_who_gets_what_is_let_go():
    """The figures of A25: 60, 30 and 60 on one day, 100 in stock."""
    p = run([order(f"MO/00{i}", day(3), q) for i, q in ((3, 60), (1, 60), (2, 30))], [stock(100)])
    a = letting(p, "MO/001")
    assert stock_of(a) == {"MO/001": 10, "MO/002": 30, "MO/003": 60} and refs(a.starts) == ["MO/003"]
    a = letting(p, "MO/002")
    assert stock_of(a) == {"MO/001": 60, "MO/002": 0, "MO/003": 40}
    assert (a.starts, refs(a.same_step)) == ([], ["MO/003"])


def test_c35_both_sides_are_shown_and_the_turn_of_the_plan_stays():
    p = run([order("MO/1", day(5), 10, STEEL), order("MO/2", day(9), 10)], [stock(10), stock(0, code="ST")])
    for _ in range(2):  # asked twice, the second answer is the first
        a = letting(p)
        assert (refs(a.starts), lacks(a.order.after)) == (["MO/2"], {"RM-01": 10, "ST": 50})
    assert (need(p, "MO/1").from_stock, need(p, "MO/2").from_stock) == (10, 0)


# ---------------------------------------------------------------- only what is touched, and from the kept rows


def test_t051_only_what_is_touched_is_read():
    """A thousand orders of another material are not looked at, nor whoever keeps its share of this one."""
    far = [order(f"MO/{i}", day(9), line(1, "FAR")) for i in range(100, 1100)]
    same = order("MO/3", day(1), 5, line(1, "FAR"))
    near = [order("MO/1", day(5), 10, STEEL), *family(day(20), day(9), 10, ref="MO/2")]
    near[1].ref, near[2].source = "MO/4", "MO/4"
    p = run([*far, same, *near], [stock(15), stock(0, code="ST"), stock(99, code="FAR")])
    of, asked = sheet(p), {"pools": [], "lines": set()}

    def pools(keys: Collection):
        asked["pools"] += keys
        return of.pools(keys)

    def lines(rows: Collection):
        asked["lines"] |= {o.ref for o in map(of.orders.get, rows)}
        return of.lines(rows)

    a = let_go(replace(of, pools=pools, lines=lines), row(p, "MO/1"))
    assert refs(a.starts) == ["MO/2", "MO/4"]
    assert asked == {"pools": [RM], "lines": {"MO/1", "MO/2", "MO/4"}}


def in_words(a):
    """All of an answer that a page can show, without the objects behind it."""

    def stand(s):
        return s.step, s.status, s.ready, s.late_days, sorted((w.kind, w.key, w.via.ref, w.qty or 0) for w in s.waits)

    def changes(found):
        return [(c.order.ref, stand(c.before), stand(c.after)) for c in found]

    named = [a.order] if isinstance(a, hands.LetGo) else [a.giver, a.receiver]
    return [changes(x) for x in (named, getattr(a, "starts", []), a.others, a.same_step)]


@pytest.mark.django_db
def test_t051_the_answer_is_the_same_from_the_kept_rows():
    user = db.User.objects.create(username="one")
    asked = 0
    for seed in range(40):
        p = plan(made_up(random.Random(seed)))
        batch = db.Batch.objects.create(cutoff=CUTOFF, uploaded_by=user, state="published")
        save(batch, p, [])
        of, back = sheet(p), kept(batch)
        orders = [r.order.row for r in p.orders]
        for n in orders:
            assert in_words(let_go(back, n)) == in_words(let_go(of, n)), (seed, n)
        for giver, receiver, key, most in could_move(p):
            told = in_words(move(of, giver, receiver, key, most))
            assert in_words(move(back, giver, receiver, key, most)) == told, (seed, giver, receiver)
            shown = [[(g.order.ref, g.holds, g.could_give) for g in givers(x, receiver, key)] for x in (of, back)]
            assert shown[0] == shown[1], (seed, receiver)
            asked += 1
    assert asked > 40


# ---------------------------------------------------------------- many made-up plans


def could_move(p):
    """Every pair of orders between which a move is possible, with the most that can go."""
    for key, x in p.pools.items():
        held, lacking = Counter(), Counter()
        for n in x.needs:
            held[n.order.row] += n.from_stock
            lacking[n.order.row] += n.qty - n.from_stock if not x.fault else ZERO
        for a in held:
            for b in lacking:
                if a != b and held[a] > 0 and lacking[b] > 0:
                    yield a, b, key, min(held[a], lacking[b])


def lines_in_turn(x):
    def number(n):
        return int(n.order.ref.rsplit("/")[-1])

    return sorted(x.needs, key=lambda n: (n.start, number(n), n.component.row))


def one_by_one(x, from_stock):
    """What each line gets, worked out here in another way: every single piece goes to the first who still wants one.

    `from_stock`: so many pieces, and the lines that they are offered to.
    """
    in_turn = [n.component.row for n in lines_in_turn(x)]
    wants = {n.component.row: int(n.qty) for n in x.needs}
    got = {r: Counter() for r in wants}
    offers = [(pieces, queue, "stock") for pieces, queue in from_stock]
    for lot in sorted(x.receipts, key=lambda r: (not r.overdue, r.scheduled if r.overdue else r.usable, r.row)):
        offers.append((int(lot.qty), in_turn, lot.row))
    for pieces, queue, name in offers:
        for _ in range(pieces):
            if (to := next((r for r in queue if wants[r]), None)) is not None:
                wants[to] -= 1
                got[to][name] += 1
    return got


def adds_up(x, opening):
    """Nothing is given out twice, and what is given equals what is there, or all that is asked for."""
    given = Counter()
    for n in x.needs:
        assert n.from_stock >= 0 and n.from_stock + n.from_overdue + n.from_dated + n.uncovered == n.qty
        for lot, q in [*n.overdue, *n.dated]:
            assert q > 0
            given[lot.row] += q
    assert sum(n.from_stock for n in x.needs) == min(opening, sum(n.qty for n in x.needs))
    assert all(given[lot.row] + lot.left == lot.qty and lot.left >= 0 for lot in x.receipts)
    if any(n.uncovered for n in x.needs):
        assert not any(lot.left for lot in x.receipts)


def shares(x):
    """As `one_by_one` says it. A `Counter` takes what is not there for zero."""
    return {
        n.component.row: Counter({"stock": n.from_stock} | {lot.row: q for lot, q in [*n.overdue, *n.dated]})
        for n in x.needs
    }


def whole(p, instead=()):
    """Every order judged, with these materials in place of those of the plan. Nothing is left out as untouched."""
    pools = p.pools | {(x.code, x.uom): x for x in instead}
    orders = [r.order for r in p.orders]
    children, lines = linked(orders), {}
    for x in pools.values():
        for n in x.needs:
            lines.setdefault(n.order.row, []).append((x, n))
    families = {o.row: family_of(o, children) for o in orders}
    judged = judge_orders(families, families, lines, {o.row: faults_of(o) for o in orders}, p.cutoff, [])
    held = waits(replace(p, pools=pools))
    return {r.order.row: (step(r, held[r.order.row]), r.status, r.ready, r.late_days) for r in judged}


def agrees(p, before, a, named):
    """The answer against the whole plan worked out again: the same states, and no order is left out."""
    after = whole(p, a.pools)
    listed = [*named, *getattr(a, "starts", []), *a.others, *a.same_step]
    assert len({c.order.row for c in listed}) == len(listed)
    for c in listed:
        for stand, then in ((c.before, before), (c.after, after)):
            assert (stand.step, stand.status, stand.ready, stand.late_days) == then[c.order.row]
    other = {n for n in before if (before[n][0], before[n][2]) != (after[n][0], after[n][2])}
    assert other == {c.order.row for c in listed if c.told} and not any(c.told for c in a.same_step)
    return after


def by_ref(a):
    """What of an answer may not depend on the rows of the files."""
    named = [a.order] if isinstance(a, hands.LetGo) else [a.giver, a.receiver]
    return [
        [(c.order.ref, c.before.step, c.after.step, c.before.ready, c.after.ready) for c in found]
        for found in (named, getattr(a, "starts", []), a.others)
    ], [sorted(stock_of(a, x.code).items()) for x in sorted(a.pools, key=lambda x: x.code)]


def test_t051_five_hundred_made_up_plans():
    seen = Counter()
    for seed in range(500):
        inputs = made_up(random.Random(seed))
        p = plan(inputs)
        of, before, was = sheet(p), whole(p), repr(p)
        children = linked([r.order for r in p.orders])
        said = {}
        for r in p.orders:
            a = let_go(of, r.order.row)
            after = agrees(p, before, a, [a.order])
            mine = {m.row for m in family_of(r.order, children)}
            held = Counter()
            for key, x in p.pools.items():
                held[key] += sum(n.from_stock for n in x.needs if n.order.row in mine)
            assert a.holds == +held and [(x.code, x.uom) for x in a.pools] == list(a.holds)
            for x in a.pools:
                adds_up(x, x.opening)
                plans = p.pools[x.code, x.uom]
                queue = [n.component.row for n in sorted(lines_in_turn(plans), key=lambda n: n.order.row in mine)]
                assert shares(x) == one_by_one(plans, [(int(x.opening), queue)]), seed
            starts = {c.order.row for c in a.starts}
            assert not starts & mine and all(before[n][0] is not Step.READY for n in starts)
            assert starts == {
                n for n in before if before[n][0] not in (Step.READY, Step.WAY) and after[n][0] is Step.READY
            }
            said["let go", r.order.ref] = by_ref(a)
            seen.update(starts=bool(a.starts), others=bool(a.others), same_step=bool(a.same_step))
        pairs = list(could_move(p))
        for giver, receiver, key, most in random.Random(seed).sample(pairs, min(4, len(pairs))):
            qty = d(random.Random(seed).randint(1, int(most)))
            a = move(of, giver, receiver, key, qty)
            agrees(p, before, a, [a.giver, a.receiver])
            held = Counter()
            for n in p.pools[key].needs:
                held[n.order.row] += int(n.from_stock)
            held[giver] -= int(qty)
            held[receiver] += int(qty)
            (x,) = a.pools
            adds_up(x, x.opening)
            plans = p.pools[key]
            own = [(q, [n.component.row for n in lines_in_turn(plans) if n.order.row == o]) for o, q in held.items()]
            assert shares(x) == one_by_one(plans, own), seed
            said["move", a.giver.order.ref, a.receiver.order.ref, key, qty] = by_ref(a)
            seen.update(moves=1, up=a.receiver.after.step is Step.READY, down=a.giver.before.step is Step.READY)
            for g in givers(of, receiver, key):
                move(of, g.order.row, receiver, key, g.could_give)  # what is suggested is never refused
        assert repr(p) == was, seed

        again = plan(shuffled(inputs, random.Random(seed)))
        moved, rows = sheet(again), {r.order.ref: r.order.row for r in again.orders}
        for what, answer in said.items():
            if what[0] == "let go":
                assert by_ref(let_go(moved, rows[what[1]])) == answer, (seed, what)
            else:
                _, giver, receiver, key, qty = what
                assert by_ref(move(moved, rows[giver], rows[receiver], key, qty)) == answer, (seed, what)
    assert min(seen.values()) >= 50, seen


# ---------------------------------------------------------------- all that others could hand over


def gathering(p, ref="MO/9"):
    before = repr(p)
    a = gather(sheet(p), row(p, ref))
    assert repr(p) == before
    return a


def handed(a):
    return [(m.giver.ref, m.receiver.ref, m.material[0], m.qty) for m in a.moves]


def test_whoever_waits_for_something_else_hands_over_and_the_last_to_start_first():
    blocked = [order(f"MO/{i}", day(i), 5, STEEL) for i in (1, 3, 2)]
    p = run([*blocked, order("MO/4", day(4), 5), order("MO/9", day(9), 5)], [stock(20), stock(0, code="ST")])
    a = gathering(p)
    assert handed(a) == [("MO/3", "MO/9", "RM-01", 5)]  # MO/4 starts later still, but nothing else holds it
    assert steps(a.order) == (Step.BUY, Step.READY)
    assert {c.order.ref: (c.before.status, c.after.status) for c in a.givers.values()} == {
        "MO/3": (Status.SHORT, Status.SHORT)
    }


def test_nobody_is_named_who_would_stand_worse_or_start_later():
    late = [order("MO/1", day(20), 5, line(5, "ST")), order("MO/9", day(21), 5)]
    steel = [stock(5), stock(0, 0, 5, "ST")]
    # Its steel comes too late, but on a day. Without the copper it has no day any more.
    p = run(late, steel, [receipt(5, day(22), "ST")])
    assert result(p, "MO/1").status is Status.LATE
    assert [g.order.ref for g in givers(sheet(p), row(p, "MO/9"), RM)] == ["MO/1"]
    assert gathering(p).moves == []
    # And whoever waits for the same thing is no giver at all.
    p = run([order("MO/1", day(5), 8), order("MO/9", day(9), 10)], [stock(5)])
    assert gathering(p).moves == []


def test_only_all_that_is_missing_is_handed_over():
    p = run([order("MO/1", day(5), 4, STEEL), order("MO/9", day(9), 5)], [stock(4), stock(0, code="ST")])
    assert gathering(p).moves == []


def test_its_own_parts_orders_hand_nothing_over_to_each_other():
    """Both parts are needed for the same day, so nothing is won."""
    top, part = family(day(9), day(7), 5, STEEL)
    other = family(day(9), day(8), 5, ref="MO/3")[1]
    p = run([top, part, other], [stock(5), stock(0, code="ST")])
    assert [g.order.ref for g in givers(sheet(p), row(p, "MO/3"), RM)] == ["MO/2"]
    assert gathering(p, "MO/1").moves == []


def test_two_that_need_the_same_do_not_get_it_twice():
    """MO/9 and the order that makes its part both lack 5, and MO/1 has 5 only."""
    top, part = family(day(9), day(8), 5, own=[line(5)])
    p = run([order("MO/0", day(5), 5, STEEL), top, part], [stock(5), stock(0, code="ST")])
    a = gathering(p, "MO/1")
    assert len(a.moves) == 1 and steps(a.order) == (Step.BUY, Step.BUY)
    assert sum(lacks(a.order.after).values()) == 5


def test_nothing_is_handed_over_on_figures_that_do_not_agree():
    p = run([order("MO/1", day(5), 5, STEEL), order("MO/9", day(9), 5)], [stock(5, incoming=3), stock(0, code="ST")])
    assert gathering(p).moves == []


def test_what_is_handed_over_in_a_thousand_made_up_plans():
    seen = Counter()
    for seed in range(1000):
        p = plan(made_up(random.Random(seed)))
        of, all_waits = sheet(p), waits(p)
        for r in p.orders:
            if not all_waits[r.order.row]:
                continue
            a = gather(of, r.order.row)
            seen["moves"] += len(a.moves)
            assert SEVERITY[a.order.after.status] >= SEVERITY[r.status], seed
            for m in a.moves:
                c = a.givers[m.giver.row]
                assert any((w.need and w.need.component.code) != m.material[0] for w in all_waits[m.giver.row]), seed
                assert SEVERITY[c.after.status] >= SEVERITY[c.before.status], seed
                assert c.before.ready is None or (c.after.ready and c.after.ready <= c.before.ready), seed
                # Nothing appears and nothing is lost: what is given out from stock is what it was.
                own = pool(p, *m.material)
                assert sum(n.from_stock for n in a.pools[m.material].needs) == sum(n.from_stock for n in own.needs)
    assert seen["moves"] > 50
