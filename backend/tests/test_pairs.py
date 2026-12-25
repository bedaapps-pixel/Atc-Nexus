"""Written twice (T085, T086): one test for each line of “Done when”, by R045 and R046, the figures of A13 and A14, and
the deductions held against slow and simple sums on many made-up plans."""

import copy
import json
import os
import random
import threading
from collections import Counter, defaultdict
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

import pytest
from django.db import connection
from django.db.models import F

from engine import hands, pairs
from engine.allocate import plan
from engine.model import Inputs, Off, Status
from engine.pairs import NotFit, Row, Why, check, side_by_side
from engine.steps import step, waits
from planning import deductions, jobs, steps, store
from planning.models import Batch, Deduction, Event, Material, Need, Order, Pair, Site, User
from tests.make import CUTOFF, fixture, line, order, order_row, receipt_row, stock, stock_row
from tests.test_answers import written
from tests.test_buying import keep
from tests.test_left_out import back, exclude, get, judge
from tests.test_material_book import _a_plan
from tests.test_server import fresh, person, post, publish, send, work  # noqa: F401
from tests.test_steps import made_up
from tests.test_steps_store import rows, two_sides  # noqa: F401
from tests.whole import plant_with_twins, said, sheets, twins

django = pytest.mark.django_db
MO, PCON = "P/MO/00001", "P/PCON/00002"
PROOF = "Both are written on the sales order, read by Sam"


# ------------------------------------------------------------ which are found (R045)


def test_t085_a13_a_pair_is_one_mo_and_one_pcon_of_one_sales_line_and_one_product():
    def names(*orders):
        return [(mo.ref, pcon.ref) for mo, pcon in pairs.found(orders)]

    mo, pcon = order(MO, CUTOFF, 10), order(PCON, CUTOFF, 6)
    assert names(mo, pcon) == names(pcon, mo) == [(MO, PCON)]
    assert names(mo, order("P/MO/00003", CUTOFF, 10)) == [] == names(pcon, order("P/PCON/00004", CUTOFF, 6))
    assert names(order(MO, CUTOFF, 1, so=""), order(PCON, CUTOFF, 1, so="")) == []
    assert names(order(MO, CUTOFF, 1, so="  "), order(PCON, CUTOFF, 1, so="  ")) == []
    assert names(mo, order(PCON, CUTOFF, 6, so="S-2")) == [] == names(mo, order(PCON, CUTOFF, 6, product="[FG-Y] B"))
    assert names(order(MO, CUTOFF, 1, product="Test"), order(PCON, CUTOFF, 1, product="Test")) == []  # no code
    assert names(mo, order(PCON, CUTOFF, 6, product="[FG-X] The same code, said otherwise")) == [(MO, PCON)]
    assert names(mo, order("P/OUT/00002", CUTOFF, 6)) == []  # neither of the two


def test_t085_one_reservation_and_three_orders_are_three_pairs_each_named():
    orders = [order(f"P/MO/0000{i}", CUTOFF, 1) for i in (1, 3, 4)]
    found = pairs.found([orders[0], order(PCON, CUTOFF, 1), *orders[1:]])
    assert [(mo.ref, pcon.ref) for mo, pcon in found] == [(f"P/MO/0000{i}", PCON) for i in (1, 3, 4)]


def test_t085_side_by_side_by_code_and_unit_and_never_more_than_either_row_has():
    row = lambda n, code, qty, uom="KG": Row(n, code, uom, Decimal(str(qty)))  # noqa: E731
    a = [row(1, "A", 5), row(2, "A", 3), row(3, "B", 1), row(4, "C", 0), row(5, "D", 2, "PC")]
    b = [row(11, "A", 7), row(12, "B", 4), row(13, "C", 2), row(14, "D", 2, "KG"), row(15, "E", 9)]
    said_ = [(c.keep.n, c.reduce.n, c.most) for c in side_by_side(a, b)]
    assert said_ == [(1, 11, 5), (2, 11, 2), (3, 12, 1)]
    # What was taken off before, and what a row keeps for another already.
    there = [Off(1, 11, Decimal(4)), Off(3, 20, Decimal(1))]
    assert [(c.keep.n, c.reduce.n, c.most) for c in side_by_side(a, b, there)] == [(1, 11, 1), (2, 11, 2), (3, 12, 0)]
    assert [(c.keep.n, c.reduce.n, c.most) for c in side_by_side(b, a, there)] == [(11, 1, 0), (12, 3, 0)]  # a chain


def test_t086_what_was_taken_off_before_is_laid_on_what_can_be_taken_off_now():
    row = lambda n, code, qty: Row(n, code, "KG", Decimal(str(qty)))  # noqa: E731
    one, other = [row(1, "A", 5), row(2, "B", 4)], [row(11, "A", 5), row(12, "A", 5), row(13, "B", 4)]
    rows_ = {r.n: r for r in (*one, *other)}
    off = lambda *of: [Off(k, r, Decimal(str(q))) for k, r, q in of]  # noqa: E731
    now = side_by_side(one, other)
    assert pairs.once_more(off((1, 11, 3), (2, 13, 4)), now, rows_) == off((1, 11, 3), (2, 13, 4))
    # Another pair held the first line then, and has not been confirmed: this one was taken off the second line.
    assert pairs.once_more(off((1, 12, 3), (2, 13, 4)), now, rows_) == off((1, 11, 3), (2, 13, 4))
    there = off((9, 11, 4), (9, 12, 1))
    assert pairs.once_more(off((1, 12, 5)), side_by_side(one, other, there), rows_) == off((1, 11, 1), (1, 12, 4))
    assert pairs.once_more(off((1, 12, 5)), side_by_side(one, other, [*there, *off((9, 12, 1))]), rows_) is None


def test_t086_what_still_counts_in_both():
    row = lambda n, code, qty: Row(n, code, "KG", Decimal(str(qty)))  # noqa: E731
    one, other = [row(1, "A", 10), row(2, "B", 5), row(3, "C", 1)], [row(11, "A", 6), row(12, "B", 7), row(13, "D", 1)]
    still = lambda *of: [  # noqa: E731
        (r.code, q) for r, q in pairs.still_in_both(one, other, [Off(k, r, Decimal(q)) for k, r, q in of])
    ]
    assert still() == [("A", 6), ("B", 5)]
    assert still((1, 11, 6)) == [("B", 5)] and still((1, 11, 4)) == [("A", 2), ("B", 5)]
    assert still((1, 11, 6), (2, 12, 5)) == [] == still((11, 1, 6), (12, 2, 5))
    # What an order keeps for a third one is one need with that one, and not with this.
    assert still((1, 99, 7), (2, 12, 5)) == [("A", 3)]


def test_t085_what_is_offered_always_fits_and_is_all_there_is():
    """On many made-up orders: the couples can be approved together, one unit more of any of them cannot, and together
    they are the smaller of what the two orders have of each material."""
    seen = 0
    for seed in range(3000):
        r = random.Random(seed)
        some = lambda first, n, r=r: [  # noqa: E731
            Row(first + i, r.choice("AB"), "KG", Decimal(r.randint(0, 9))) for i in range(r.randint(0, n))
        ]
        a, b, by_n = some(1, 4), some(50, 4), {}
        by_n = {x.n: x for x in (*a, *b)}
        couples = [Off(c.keep.n, c.reduce.n, c.most) for c in side_by_side(a, b) if c.most]
        check(couples, by_n)
        for i, x in enumerate(couples):
            with pytest.raises(NotFit):
                check([*couples[:i], x._replace(qty=x.qty + 1), *couples[i + 1 :]], by_n)
        for code in "AB":
            has = [sum(x.qty for x in of if x.code == code) for of in (a, b)]
            assert sum(x.qty for x in couples if by_n[x.keep].code == code) == min(has), seed
        seen += len(couples)
    assert seen > 3000


# ------------------------------------------------------------ what is refused (R046)


ROWS = {n: Row(n, code, uom, Decimal(q)) for n, code, uom, q in (
    (1, "A", "KG", 10), (2, "A", "KG", 6), (3, "A", "KG", 6), (4, "B", "KG", 6), (5, "A", "PC", 6),
)}  # fmt: skip


@pytest.mark.parametrize(
    ("off", "why", "most"),
    [
        ([(1, 2, 0)], Why.QUANTITY, None),
        ([(1, 2, -1)], Why.QUANTITY, None),
        ([(1, 2, "NaN")], Why.QUANTITY, None),
        ([(2, 2, 1)], Why.SAME_ROW, None),
        ([(1, 9, 1)], Why.GONE, None),
        ([(1, 4, 1)], Why.MATERIAL, None),
        ([(1, 5, 1)], Why.MATERIAL, None),
        ([(1, 2, 1), (1, 2, 1)], Why.TWICE, None),
        ([(1, 2, 1), (2, 1, 1)], Why.TWICE, None),
        ([(1, 2, 1), (2, 3, 1)], Why.CHAIN, None),
        ([(2, 3, 1), (1, 2, 1)], Why.CHAIN, None),
        ([(1, 2, 7)], Why.HAD, 6),
        ([(1, 2, 4), (3, 2, 3)], Why.HAD, 2),
        ([(2, 1, 7)], Why.KEPT, 6),
        ([(1, 2, 6), (1, 3, 5)], Why.KEPT, 4),
    ],
)
def test_t086_what_does_not_fit_is_refused(off, why, most):
    with pytest.raises(NotFit) as e:
        check([Off(k, r, Decimal(q)) for k, r, q in off], ROWS)
    assert (e.value.why, e.value.most) == (why, most)


# ------------------------------------------------------------ the figures (C6, A13, A14)


def of_page_42(off=()):
    """10 and 6 of one material, 10 on hand."""
    a, b = order(MO, CUTOFF + timedelta(2), 10), order(PCON, CUTOFF + timedelta(4), 6)
    keep_, reduce = (o.components[0].row for o in (a, b))
    inputs = Inputs(CUTOFF, [a, b], [stock(10, incoming=0)], [])
    inputs.deductions = tuple(Off(keep_, reduce, Decimal(q)) for q in off)
    return plan(inputs)


def figures(p):
    x = next(iter(p.pools.values()))
    needed, missing = sum(n.qty for n in x.needs), sum(n.uncovered for n in x.needs)
    return needed, missing, x.opening - needed


def test_t086_a13_a14_10_and_6_with_4_proven_and_with_all_6():
    assert figures(of_page_42()) == (16, 6, -6)  # both in full, whatever they look like (A13)
    assert figures(of_page_42([4])) == (12, 2, -2)
    assert figures(of_page_42([6])) == (10, 0, 0)
    assert [r.status for r in of_page_42([6]).orders] == [Status.READY, Status.NONE]
    assert [r.reasons for r in of_page_42([6]).orders] == [[], ["written_twice"]]
    with pytest.raises(NotFit):
        of_page_42([7])


@pytest.mark.parametrize(
    ("lines", "off", "left_out", "reasons"),
    [
        ([(6, "RM-01")], [6], {"RM-01"}, ["written_twice"]),  # nothing is left that could be excluded
        ([(6, "RM-01")], [4], {"RM-01"}, []),  # it still asks for 2, and that they are excluded is why (R043)
        ([(6, "RM-01"), (3, "RM-02")], [6], {"RM-02"}, ["twice_left_out"]),  # each of the two is why
        ([(6, "RM-01"), (3, "RM-02")], [6, 3], {"RM-02"}, ["written_twice"]),
        ([(6, "RM-01"), (3, "RM-02")], [4, 3], {"RM-01"}, ["twice_left_out"]),
        ([(6, "RM-01"), (3, "RM-02")], [6], {"RM-01", "RM-02"}, []),
        ([(6, "RM-01")], [], {"RM-01"}, []),
    ],
)
def test_t086_r043_why_an_order_has_no_material_lines_is_true_of_all_it_asks_for(lines, off, left_out, reasons):
    keeps = order(MO, CUTOFF + timedelta(2), *(line(20, code) for _, code in lines))
    asks = order(PCON, CUTOFF + timedelta(4), *(line(q, code) for q, code in lines))
    stocks = [stock(9, incoming=0, code=code) for _, code in lines]
    inputs = Inputs(CUTOFF, [keeps, asks], stocks, [], excluded=frozenset((code, "KG") for code in left_out))
    rows_ = zip(keeps.components, asks.components, off, strict=False)
    inputs.deductions = tuple(Off(a.row, b.row, Decimal(q)) for a, b, q in rows_)
    r = plan(inputs).orders[1]
    assert (r.status, r.reasons) == (Status.NONE, reasons)
    left = {c.code for c in asks.components if c.qty > c.off and c.code in left_out}
    assert r.left_out == len(left)


def with_offs(seed, make):
    """Files with twins, and deductions that fit: of some pairs, of some of their lines, all of it or a part."""
    r, inputs = random.Random(f"T086 {seed}"), twins(seed, make)
    off: list[Off] = []
    for pair in pairs.found(inputs.orders):
        if r.random() < 0.3:
            continue
        keep_, reduce = pair if r.random() < 0.6 else pair[::-1]
        lines = [
            [Row(c.row, c.code, c.uom, c.qty) for c in o.components if o.start and c.category.startswith("Raw")]
            for o in (keep_, reduce)
        ]
        for c in side_by_side(*lines, off):
            if c.most and r.random() < 0.8:
                off.append(Off(c.keep.n, c.reduce.n, c.most if r.random() < 0.6 else c.most / 2))
    return inputs, tuple(off)


def told(p, *, without=()):
    """Everything a plan says, but for the quantity of the file and what was taken off it."""
    held = waits(p)
    return [
        {
            key: (x.fault, x.on_hand, x.opening, x.received,
                  [(n.order.ref, n.component.row, n.qty, n.from_stock, n.uncovered, n.late, n.status, n.reason,
                    [(r.row, q) for r, q in (*n.overdue, *n.dated)]) for n in x.needs],
                  [(r.row, r.left) for r in x.receipts])
            for key, x in p.pools.items()
        },
        [(r.order.ref, r.status, [y for y in r.reasons if y not in without], r.ready, r.late_days, step(r, held[r.order.row]),
          [(w.kind, w.key, w.via.ref, w.qty) for w in held[r.order.row]]) for r in p.orders],
        [(f.kind, f.role, f.row, f.ref, f.code, f.detail) for f in p.findings if f.kind not in without],
    ]  # fmt: skip


@pytest.mark.parametrize("make", [made_up, _a_plan])
def test_t086_it_is_as_if_the_files_had_asked_for_less(make):
    """On many made-up plans: the same files with the smaller quantity written into the reduced row give the same plan;
    needed and taken off are what the files say; and what is missing is what a sum by hand says."""
    seen = Counter()
    for seed in range(1500 if make is made_up else 700):
        inputs, off = with_offs(seed, make)
        plain, less = plan(copy.deepcopy(inputs)), copy.deepcopy(inputs)
        inputs.deductions = off
        after = plan(copy.deepcopy(inputs))
        taken = defaultdict(Decimal)
        for x in off:
            taken[x.reduce] += x.qty
        for o in less.orders:
            for c in o.components:
                if c.row in taken:
                    c.qty -= taken[c.row]
        by_hand = plan(less)
        bom = "bom_differs"
        assert told(after, without=("written_twice", bom)) == told(by_hand, without=("written_twice", bom)), seed
        for key, x in after.pools.items():
            was = plain.pools[key]
            asked = {n.component.row: n.component.qty for n in was.needs}
            assert {n.component.row: n.qty + taken[n.component.row] for n in x.needs} == asked, seed
            assert (x.on_hand, x.opening, x.received) == (was.on_hand, was.opening, was.received)
            if not x.fault:
                have = x.opening + sum(r.qty for r in x.receipts)
                need = sum(asked.values()) - sum(taken[n] for n in asked)
                assert sum(n.uncovered for n in x.needs) == max(Decimal(0), need - have), seed
        for r in after.orders:
            asks = [n for x in after.pools.values() for n in x.needs if n.order is r.order]
            if "written_twice" in r.reasons:
                assert r.status is Status.NONE and not any(n.qty for n in asks)
                seen["none"] += 1
        seen["off"] += len(off)
        seen["plans"] += bool(off)
        seen["other state"] += sum(
            a.status != b.status for a, b in zip(plain.orders, after.orders, strict=True)
        )  # fmt: skip
        if not off:
            assert told(plain) == told(after)
    assert min(seen.values()) >= 50, seen


@pytest.mark.parametrize("make", [made_up, _a_plan])
def test_t086_what_the_look_before_says_is_what_comes_out(make):
    """For every order and every material, also those that the look does not name: they stay as they are."""
    seen = Counter()
    for seed in range(1500 if make is made_up else 700):
        inputs, off = with_offs(seed, make)
        if not off:
            continue
        cut = random.Random(seed).randint(0, len(off) - 1)  # some of it was approved before
        inputs.deductions = off[:cut]
        before = plan(copy.deepcopy(inputs))
        inputs.deductions = off
        after = plan(copy.deepcopy(inputs))
        code = {n.component.row: key for key, x in before.pools.items() for n in x.needs}
        touched = sorted({code[x.reduce] for x in off[cut:]})
        a = hands.take_off(hands.sheet(before), off[cut:], touched, [])
        for x in a.after:
            real = after.pools[x.code, x.uom]
            share = lambda y: (  # noqa: E731
                y.fault, [(n.component.row, n.qty, n.from_stock, n.uncovered, n.last_usable) for n in y.needs],
            )  # fmt: skip
            assert share(x) == share(real), seed
        held = waits(after)
        said_ = {c.order.ref: c for c in a.changes}
        was, was_held = {r.order.ref: r for r in before.orders}, waits(before)
        for r in after.orders:
            w = [(x.key, x.qty) for x in held[r.order.row]]
            now = (r.status, r.ready, step(r, held[r.order.row]), w)
            if c := said_.get(r.order.ref):
                assert now == (c.after.status, c.after.ready, c.after.step, [(x.key, x.qty) for x in c.after.waits]), (
                    seed
                )
                seen["named"] += 1
            else:
                o, h = was[r.order.ref], was_held[r.order.row]
                assert now == (o.status, o.ready, step(o, h), [(x.key, x.qty) for x in h]), (seed, r.order.ref)
                seen["not named"] += 1
    assert min(seen.values()) >= 300, seen


def test_t085_t086_without_a_deduction_the_plan_is_the_one_before():
    """No pair, however it looks, changes a figure. The same is shown of every answer and every Excel file in the paper
    T086, against the version before."""
    seen = 0
    for make in (made_up, _a_plan):
        for seed in range(300):
            inputs = twins(seed, make)
            other, found = copy.deepcopy(inputs), pairs.found(inputs.orders)
            for o in other.orders:  # each has its turn by its number: the kind says nothing to the calculation (C2)
                o.ref, o.source = (x.replace("/PCON/", "/MO/") for x in (o.ref, o.source))
            assert not pairs.found(other.orders)
            assert str(told(plan(inputs))).replace("/PCON/", "/MO/") == str(told(plan(other))), seed
            seen += len(found)
    assert seen > 500


def test_t086_needed_and_taken_off_are_the_files_over_the_sample_of_the_plant(tmp_path):
    inputs = plant_with_twins(tmp_path, date(2030, 1, 15))
    files = defaultdict(Decimal)
    for o in inputs.orders:
        for c in o.components:
            if o.start and c.qty:
                files[c.code, c.uom] += c.qty
    off = []
    of = {o.ref: [Row(c.row, c.code, c.uom, c.qty) for c in o.components if c.qty] for o in inputs.orders if o.start}
    for mo, pcon in pairs.found(inputs.orders):
        off += [Off(c.keep.n, c.reduce.n, c.most) for c in side_by_side(of[mo.ref], of[pcon.ref], off) if c.most]
    assert len(off) > 1000
    inputs.deductions = tuple(off)
    p = plan(inputs)
    taken = sum(x.qty for x in off)
    assert sum(n.component.off for x in p.pools.values() for n in x.needs) == taken
    assert {key: sum(n.qty + n.component.off for n in x.needs) for key, x in p.pools.items()} == {
        key: q for key, q in files.items() if key in p.pools
    }


# ------------------------------------------------------------ from the files to the pages


@pytest.fixture
def c(monkeypatch):
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)
    return person()


def two(first=10, second=6, **more_):
    """The two orders of A14 in files, and a third one that lacks what the two have."""
    rows_ = {
        "orders": [
            order_row(MO, date(2026, 12, 3), first),
            order_row(None, None, 5, code="RM-02"),
            order_row(PCON, date(2026, 12, 5), second),
            order_row("P/MO/00003", date(2026, 12, 9), 4, so="S-C"),
        ],
        "stock": [stock_row("RM-01", 10), stock_row("RM-02", 9)],
        "hold": [stock_row("RM-01", 0)],
        "receipts": [receipt_row("IN/1", date(2027, 3, 9), 1, "RM-02")],
    } | more_
    return fixture(**rows_)


def listed(c):
    return get(c, "pairs")["rows"]


def ask(c, what, *lines, pair=0, status=200, client=None, **more_):
    """The pair as the page read it. `lines`: how much of each couple, reduced in the reservation."""
    x = pair if isinstance(pair, dict) else listed(c)[pair if isinstance(pair, int) else 0]
    of = get(c, "pairs/{}/{}".format(*x["pair"]))["reduces"]["reservation"]
    off = [{"keep": o["keep"], "reduce": o["reduce"], "qty": q} for o, q in zip(of, lines, strict=False) if q]
    data = {"revision": Site.objects.get().revision, "pair": x["pair"], "version": x["version"], "off": off}
    data |= {"proof": PROOF} if what == "approve" else {}
    data |= {"pair": pair} if isinstance(pair, list) else {}
    r = post(client or c, f"/api/pairs/{what}", **(data | more_))
    assert r.status_code == status, r.json()
    return r.json()


def approve(c, *lines, worker=True, **more_):
    out = ask(c, "approve", *lines, **more_)
    if worker:
        judge()
    return out


def rm01(c):
    """Needed, to buy and the last balance, as the Material Explorer has it."""
    x = next(x for x in get(c, "materials")["rows"] if x["code"] == "RM-01")
    return sum(x["demand"]), {a["kind"]: a["qty"] for a in x["actions"]}.get("buy", 0), x["balances"][-1]


def in_rows(batch):
    out = rows(batch)
    for some in out.values():
        for x in some:
            x.pop("batch_id")
    return out


@django
def test_t086_a14_from_the_yes_to_every_page(c):
    batch = publish(c, two(second=6, orders=[
        order_row(MO, date(2026, 12, 3), 10), order_row(PCON, date(2026, 12, 5), 6),
    ]))  # fmt: skip
    assert rm01(c) == (16, 6, -6)
    before, seen = in_rows(batch), get(c, "data")
    assert "takenOff" not in seen
    look = ask(c, "look", 4)
    assert [(x["code"], x["before"], x["after"]) for x in look["materials"]] == [
        ("RM-01", {"need": 16, "buy": 6, "advance": 0, "late": 0, "balance": -6},
         {"need": 12, "buy": 2, "advance": 0, "late": 0, "balance": -2})
    ]  # fmt: skip
    assert in_rows(batch) == before and not Deduction.objects.exists()  # looking writes nothing
    said_ = approve(c, 4, worker=False)
    assert (said_["decision"], said_["work"], said_["off"][0]["qty"], said_["off"][0]["by"]) == ("off", "due", 4, "Pat")
    assert in_rows(batch) == before and get(c, "revision") == {
        "revision": 1, "today": str(CUTOFF), "steps": "ready", "written": seen["written"], "judging": "due",
    }  # the figures stay until the worker is done, and every page says so  # fmt: skip
    judge()
    assert rm01(c) == (12, 2, -2)
    now = get(c, "data")
    assert (now["revision"], now["judging"], now["takenOff"], now["written"]) == (2, "ready", 1, seen["written"] + 1)
    x = listed(c)[0]
    assert (x["decision"], x["work"], x["look"], x["lines"]) == ("off", "", False, 1)
    ask(c, "undo")
    assert get(c, "data")["takenOff"] == 1  # still in the figures
    judge()
    assert in_rows(batch) == before and rm01(c) == (16, 6, -6)  # line by line
    assert not Deduction.objects.exists() and get(c, "revision")["revision"] == 3
    assert approve(c, 6)["decision"] == "off" and rm01(c) == (10, 0, 0)
    history = Event.objects.filter(what__in=("taken_off", "undone", "taken_off_worked")).order_by("pk")
    assert [e.what for e in history] == [
        x for what in ("taken_off", "undone", "taken_off") for x in (what, "taken_off_worked")
    ]
    first = history[0]
    assert (first.who, first.detail["proof"], first.detail["pair"]) == ("planner", PROOF, [MO, PCON])


@django
def test_t086_all_taken_off_is_no_material_lines_written_twice_with_the_other(c):
    publish(c, two())
    approve(c, 6)
    row = next(x for x in get(c, "orders")["rows"] if x["ref"] == PCON)
    assert (row["status"], row["why"], row["twiceWith"], row["held"]) == ("none", "written_twice", [MO], [])
    panel = get(c, f"orders/{row['n']}")
    assert [(x["code"], x["need"], x["off"]) for x in panel["lines"]] == [("RM-01", 0, [{"qty": 6, "with": MO}])]
    assert panel["order"]["why"] == "written_twice"
    assert [x["ref"] for x in get(c, "orders")["rows"] if "twiceWith" in x] == [PCON]


@django
def test_t086_r043_what_is_taken_off_and_what_is_excluded_are_each_named_for_what_they_do(c):
    """10 and 6: with 4 taken off the reservation still asks for 2, and nobody waits for them because they are excluded."""
    publish(c, two())
    approve(c, 4)
    why = lambda: next(  # noqa: E731
        (x["status"], x["why"], x["leftOut"], x["twiceWith"]) for x in get(c, "orders")["rows"] if x["ref"] == PCON
    )
    assert why()[1] != "written_twice"
    exclude(c, ("RM-01", "KG"))
    assert why() == ("none", "left_out", 1, [MO])
    # Of two materials one is taken off whole and the other excluded: each is said.
    publish(c, fixture(**written_twice()))
    ask(c, "approve", pair=next(x for x in listed(c) if x["soLine"] == "S-A"), off=[{"keep": 3, "reduce": 5, "qty": 5}])
    judge()
    assert why() == ("none", "twice_left_out", 1, [MO])


@django
def test_t086_a_part_that_is_written_twice_is_said_of_the_order_above_it(c):
    part = dict(so="S-9", kind="Semi-FG / Frame", product="[FR-1] Frame")
    files = two(orders=[
        order_row("P/MO/00005", date(2026, 12, 20), 1, code="FR-1", uom="PC", category="Semi-FG / Frame", so="S-9"),
        order_row("P/MO/00006", date(2026, 12, 14), 2, source="P/MO/00005", **part),
        order_row("P/PCON/00007", date(2026, 12, 15), 2, **part),
    ])  # fmt: skip
    publish(c, files)
    x = listed(c)[0]
    detail = get(c, "pairs/{}/{}".format(*x["pair"]))["reduces"]["order"]
    off = [{"keep": o["keep"], "reduce": o["reduce"], "qty": 2} for o in detail]  # the order is reduced this time
    approve(c, off=off)
    said_ = {x["ref"][-1]: (x["status"], x["why"], x.get("twiceWith")) for x in get(c, "orders")["rows"]}
    twice = ("none", "written_twice", ["P/PCON/00007"])
    assert said_ == {"5": twice, "6": twice, "7": ("ready", "", None)}


@django
def test_t086_the_panel_and_every_excel_file_say_it_and_only_then(c):
    publish(c, two())
    before = said(c)
    text = json.dumps(before, default=str).lower()
    for name in ("takenoff", "twicewith", "written twice", '"twice"', '"off"'):
        assert name not in text
    approve(c, 4)
    n = next(x["n"] for x in get(c, "materials")["rows"] if x["code"] == "RM-01")
    panel = get(c, f"materials/{n}")
    at = panel["twice"][0].pop("at")
    assert panel["off"] == 4 and panel["twice"] == [
        {"qty": 4, "order": PCON, "keep": MO, "proof": PROOF, "by": "Pat"}
    ]  # fmt: skip
    assert at and [(x["order"], x["qty"], x.get("off")) for x in panel["needs"]] == [
        (MO, 10, None), (PCON, 2, 4), ("P/MO/00003", 4, None)
    ]  # fmt: skip
    for page in ("materials", "shortages"):
        assert {x["code"]: x.get("off") for x in get(c, page)["rows"]} == {"RM-01": 4, "RM-02": None}
    critical = get(c, "overview")["critical"]["rows"]
    assert [x["off"] for x in critical if x["code"] == "RM-01"] == [4]
    assert [x["off"] for x in get(c, "buying")["actions"] if x["action"] == "purchase"] == [4]
    assert get(c, f"buying/material/{n}")["off"] == 4
    after = said(c)
    noted = "RM-01: 4 KG taken off P/PCON/00002, needed once and written in P/MO/00001 too. "
    for path in (x for x in after if x.endswith(".xlsx")):
        cells, notes = after[path]
        about = [text for name, text in notes if name == "Taken Off, Written Twice"]
        assert len(about) == 1 and about[0].startswith(f"{noted}Proof: {PROOF}. Approved by Pat, "), path
    head, *cells = after["materials.xlsx"][0]
    assert [row[-1] for row in cells] == [4, None] and head[-1] == "Taken Off, Written Twice"
    head, *cells = after["orders.xlsx"][0]
    assert head[-1] == "Written Twice With" and [row[-1] for row in cells] == [None, MO, None]
    ask(c, "undo")
    _, notes = sheets(c, "orders", view="readiness", months=6)
    assert sum("being worked out again" in str(text) for _, text in notes) == 1
    judge()
    after = said(c)
    for of in (before, after):
        for path in [x for x in of if x.endswith(".xlsx")]:
            of[path][1] = [x for x in of[path][1] if x[0] != "Plan revision"]

    def drop(of):
        one = lambda x: {k: v for k, v in x.items() if k != "revision"}  # noqa: E731
        return json.loads(json.dumps(of, default=str), object_hook=one)

    assert drop(after) == drop(before)


@django
def test_t085_two_real_needs_change_nothing_and_are_remembered_unless_the_two_changed(c):
    batch = publish(c, two())
    before = said(c)
    ask(c, "both")
    assert said(c) == before and get(c, "revision")["judging"] == "ready"
    batch.refresh_from_db()
    assert not batch.due and listed(c)[0]["decision"] == "both" and get(c, "pairs")["toLook"] == 0
    decided = listed(c)[0]
    # The next upload with another Start and another stock: the same two needs.
    later = [
        order_row("P/MO/00000", date(2026, 12, 2), 1, so="S-0"),  # so that every row has another number
        order_row(MO, date(2026, 12, 9), 10), order_row(None, None, 5, code="RM-02"),
        order_row(PCON, date(2026, 12, 7), 6),
    ]  # fmt: skip
    publish(c, two(orders=later))
    x = listed(c)[0]
    assert (x["decision"], x["by"], x["at"], x["version"]) == ("both", "Pat", decided["at"], 1)
    others = {
        "quantity": [order_row(MO, date(2026, 12, 9), 10), order_row(PCON, date(2026, 12, 7), 7)],
        "product": [order_row(MO, date(2026, 12, 9), 10, product="[FG-Y] B"),
                    order_row(PCON, date(2026, 12, 7), 6, product="[FG-Y] B")],
        "sales line": [order_row(MO, date(2026, 12, 9), 10, so="S-Z"), order_row(PCON, date(2026, 12, 7), 6, so="S-Z")],
        "another line": [*later[1:3], later[3], order_row(None, None, 1, code="RM-02")],
    }  # fmt: skip
    for i, (why, orders) in enumerate(others.items()):
        Pair.objects.all().delete()
        publish(c, two(orders=later, hold=[stock_row("RM-01", i + 1)]))
        ask(c, "both")
        publish(c, two(orders=orders))
        assert [(x["decision"], x["version"]) for x in listed(c)] == [("look", 0)], why


@django
def test_t086_new_files_start_without_and_ask_to_confirm_again(c):
    publish(c, two())
    approve(c, 4)
    same = [
        order_row("P/MO/00000", date(2026, 12, 2), 1, so="S-0"),
        order_row(MO, date(2026, 12, 9), 10), order_row(None, None, 5, code="RM-02"),
        order_row(PCON, date(2026, 12, 7), 6),
    ]  # fmt: skip
    for _ in range(2):  # and nobody forgets it when it was passed over once
        same[0]["Components/Real Quantity"] += 1
        batch = publish(c, two(orders=same))
        assert not Deduction.objects.filter(batch=batch).exists() and "takenOff" not in get(c, "data")
        assert not Need.objects.filter(batch=batch, off__gt=0).exists()
        x = listed(c)[0]
        assert (x["decision"], x["again"], x["look"], x["lines"]) == ("look", True, True, 0)
        detail = get(c, "pairs/{}/{}".format(*x["pair"]))
        couple, was = detail["reduces"]["reservation"][0], detail["before"]
        put = {"side": "reservation", "off": [{"keep": couple["keep"], "reduce": couple["reduce"], "qty": 4}]}
        told_ = {"code": "RM-01", "uom": "KG", "name": "Test wire", "qty": 4, "order": PCON, "keep": MO}
        assert (was["off"], was["put"]) == ([told_], put)
        assert (was["proof"], was["by"]) == (PROOF, "Pat")
    approve(c, off=put["off"], proof="Confirmed once more")
    assert [t.qty for t in deductions.told(batch)] == [4] and not listed(c)[0]["again"]
    same[3] = order_row(PCON, date(2026, 12, 7), 5)
    publish(c, two(orders=same))
    assert [(x["decision"], x["again"], x["version"]) for x in listed(c)] == [("look", False, 0)]


@pytest.fixture
def by_the_version_before(monkeypatch):
    """It excludes also while the plan is due. This one asks to wait, and a material can be brought back all the same."""
    monkeypatch.setattr("planning.excluded.stop_waiting", lambda _: None)


def of_two():
    """The two orders with two materials in common."""
    return [order_row(MO, date(2026, 12, 9), 10), order_row(None, None, 5, code="RM-02"),
            order_row(PCON, date(2026, 12, 7), 6), order_row(None, None, 3, code="RM-02")]  # fmt: skip


MORE = order_row("P/MO/00000", date(2026, 12, 2), 1, so="S-0")  # so that the files are others


def panel(c):
    return get(c, "pairs/{}/{}".format(*listed(c)[0]["pair"]))


@django
def test_t086_r042_undone_while_a_material_is_excluded_all_of_it_is_offered_again(c):
    publish(c, two(orders=of_two()))
    approve(c, 4, 2)
    exclude(c, ("RM-02", "KG"))
    ask(c, "undo")
    judge()
    assert "RM-02" not in str(panel(c)) and not Deduction.objects.exists()
    back(c, ("RM-02", "KG"))
    before = panel(c)["before"]
    assert [(o["code"], o["qty"]) for o in before["off"]] == [("RM-01", 4), ("RM-02", 2)]
    approve(c, off=before["put"]["off"])
    assert sorted(t.qty for t in deductions.told(Site.objects.get().active)) == [2, 4]
    # Undone by somebody who sees all of it, nothing is offered again.
    ask(c, "undo")
    judge()
    assert [(x["decision"], x["again"]) for x in listed(c)] == [("look", False)]


@django
@pytest.mark.parametrize("decided", ["approve", "both"])
@pytest.mark.parametrize("new_files", [False, True])
def test_t086_r042_what_nobody_saw_when_the_pair_was_decided_waits_with_its_own_proof(c, decided, new_files):
    publish(c, two(orders=of_two()))
    approve(c, 4, 2, proof="Drawing 7 says so")
    publish(c, two(orders=[*of_two(), MORE]))
    exclude(c, ("RM-02", "KG"))
    if decided == "approve":
        approve(c, 4, proof="Seen on the floor")
    else:
        ask(c, "both")
    stands = {"approve": "off", "both": "both"}[decided]
    x = listed(c)[0]
    assert (x["decision"], x["again"], x["look"]) == (stands, False, False) and "RM-02" not in str(panel(c))
    if new_files:
        publish(c, two(orders=of_two()))
        assert "RM-02" not in str(panel(c))
    back(c, ("RM-02", "KG"))
    x, before = listed(c)[0], panel(c)["before"]
    assert (x["again"], x["look"]) == (True, True)
    offered = {o["code"]: o["qty"] for o in before["off"]}
    if decided == "approve" and new_files:  # with what was confirmed, which has to be confirmed again as well
        assert offered == {"RM-01": 4, "RM-02": 2} and before["proof"] == "Seen on the floor; Drawing 7 says so"
    else:
        assert offered == {"RM-02": 2} and before["proof"] == "Drawing 7 says so"
    if x["decision"] != "look":
        ask(c, "undo")
        judge()
    before = panel(c)["before"]
    assert "RM-02" in [o["code"] for o in before["off"]] and before["put"]
    approve(c, off=before["put"]["off"])
    x = listed(c)[0]
    assert (x["decision"], x["again"], x["look"]) == ("off", False, False)


M6, M7, P8 = "P/MO/00106", "P/MO/00107", "P/PCON/00108"


def one_reservation_for_two(held=0):
    """The order 106 and the reservation 108 ask for a material on two lines each, the order 107 on one. `held`: so
    that they are other files."""
    return two(orders=[
        order_row(M6, date(2026, 12, 3), 5), order_row(None, None, 5),
        order_row(M7, date(2026, 12, 4), 5),
        order_row(P8, date(2026, 12, 9), 5), order_row(None, None, 5),
    ], hold=[stock_row("RM-01", held)])  # fmt: skip


@django
def test_t086_what_was_taken_off_before_is_always_shown_whatever_can_be_taken_off_now(c):
    """106 is taken off first, on the first line of the reservation, so 107 gets the second. In the next plan neither
    is confirmed, and 107 is offered the first line."""
    publish(c, one_reservation_for_two())
    of = lambda ref: next(x for x in listed(c) if x["order"] == ref)  # noqa: E731
    for_ = lambda ref, who=c: get(who, "pairs/{}/{}".format(*of(ref)["pair"]))  # noqa: E731
    approve(c, 5, 2, pair=of(M6))
    couple = for_(M7)["reduces"]["reservation"][0]
    assert couple["most"] == 3
    approve(c, pair=of(M7), off=[{"keep": couple["keep"], "reduce": couple["reduce"], "qty": 3}])
    batch = publish(c, one_reservation_for_two(1))
    now = for_(M7)
    line_ = now["reduces"]["reservation"][0]
    assert of(M7)["again"] and line_["reduce"] != couple["reduce"] and line_["most"] == 5
    was = now["before"]
    assert [(x["code"], x["qty"], x["uom"], x["order"], x["keep"]) for x in was["off"]] == [("RM-01", 3, "KG", P8, M7)]
    assert (was["proof"], was["by"], now) == (PROOF, "Pat", for_(M7, person("reader", publish=False)))
    # What it puts in is the same quantity, where it can be taken off now.
    put = {"side": "reservation", "off": [{"keep": line_["keep"], "reduce": line_["reduce"], "qty": 3}]}
    assert was["put"] == put
    approve(c, pair=of(M7), off=put["off"])
    assert [(t.keep, t.qty) for t in deductions.told(batch)] == [(M7, 3)]
    assert for_(M7)["before"] is None and [x["qty"] for x in for_(M6)["before"]["off"]] == [5, 2]
    # Once 106 has the rest of the reservation, so much cannot be taken off for 107 any more: it is shown all the same.
    publish(c, one_reservation_for_two(2))
    ask(c, "approve", 5, 4, pair=of(M6))
    judge()
    late = for_(M7)["before"]
    assert [x["qty"] for x in late["off"]] == [3] and late["put"] is None


@django
def test_t086_what_was_taken_off_before_stays_in_sight_until_it_is_in_the_figures(c, monkeypatch):
    publish(c, two())
    approve(c, 4)
    publish(c, two(hold=[stock_row("RM-01", 2)]))
    seen = lambda: (listed(c)[0]["again"], get(c, "pairs/{}/{}".format(*listed(c)[0]["pair"]))["before"])  # noqa: E731
    was = seen()
    assert was[0] and was[1]["off"][0]["qty"] == 4
    ask(c, "both")  # two real needs, and then somebody looks at it again
    assert seen() == (False, None)
    ask(c, "undo")
    assert seen() == was
    monkeypatch.setattr(jobs, "read_batch", lambda *a, **k: 1 / 0)
    approve(c, 4)
    assert listed(c)[0]["work"] == "fail" and seen() == was  # it was taken back
    monkeypatch.undo()
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)
    ask(c, "both")
    publish(c, two(hold=[stock_row("RM-01", 1)]))
    assert listed(c)[0]["decision"] == "both" and seen() == (False, None)  # what was decided last goes over


@django
def test_t086_with_a_part_of_it_taken_off_what_still_counts_twice_is_named(c):
    publish(c, fixture(**written_twice()))
    pair = lambda: next(x for x in listed(c) if x["soLine"] == "S-A")  # noqa: E731
    still = lambda: [  # noqa: E731
        (x["code"], x["qty"], x["uom"]) for x in get(c, "pairs/{}/{}".format(*pair()["pair"]))["still"]
    ]
    assert still() == []  # nothing is decided, and all of it counts in both
    approve(c, 6, pair=pair())
    assert still() == [("RM-02", 5, "KG")]
    ask(c, "undo", pair=pair())
    judge()
    approve(c, 4, 5, pair=pair())
    assert still() == [("RM-01", 2, "KG")]
    ask(c, "undo", pair=pair())
    judge()
    approve(c, 6, 5, pair=pair())
    assert still() == []


@django
def test_t086_r042_an_excluded_material_is_not_named_among_what_still_counts_twice(c):
    publish(c, fixture(**written_twice()))
    pair = lambda: next(x for x in listed(c) if x["soLine"] == "S-A")  # noqa: E731
    still = lambda: [x["code"] for x in get(c, "pairs/{}/{}".format(*pair()["pair"]))["still"]]  # noqa: E731
    approve(c, 6, pair=pair())
    assert still() == ["RM-02"]
    exclude(c, ("RM-02", "KG"))
    assert still() == []
    back(c, ("RM-02", "KG"))
    assert still() == ["RM-02"]


@django
def test_p18_the_two_of_a_pair_and_every_order_that_changes_have_their_sec_item(c):
    publish(c, two())
    (x,) = listed(c)
    assert get(c, "pairs/{}/{}".format(*x["pair"]))["secs"] == {"order": "TEST-01", "reservation": "TEST-01"}
    changes = ask(c, "look", 4)["orders"]
    assert changes and {x["sec"] for x in changes} == {"TEST-01"}


@django
def test_t085_an_order_that_makes_another_quantity_is_not_the_same_one(c):
    """Its lines ask for as much as before, and it makes 2 where it made 1: nothing of before is taken over."""
    of = {"both": lambda: ask(c, "both"), "off": lambda: approve(c, 4)}
    for i, (what, decide) in enumerate(of.items()):
        for place in (0, 2):  # the order, and the reservation
            Pair.objects.all().delete()
            publish(c, two(hold=[stock_row("RM-01", i + 1)]))
            decide()
            files = [
                order_row(MO, date(2026, 12, 3), 10), order_row(None, None, 5, code="RM-02"),
                order_row(PCON, date(2026, 12, 5), 6),
            ]  # fmt: skip
            files[place]["Quantity To Produce"] = 2
            publish(c, two(orders=files))
            assert [(x["decision"], x["again"], x["version"]) for x in listed(c)] == [("look", False, 0)], (what, place)


@django
def test_t086_a_line_that_was_wholly_taken_off_is_not_counted_as_one_that_starts_later(c):
    orders = [
        order_row(MO, date(2026, 12, 3), 10), order_row(PCON, date(2027, 9, 5), 6),
        order_row("P/MO/00003", date(2027, 9, 9), 4, so="S-C"),
    ]  # fmt: skip
    publish(c, two(orders=orders))
    n = lambda: next(x["n"] for x in get(c, "materials")["rows"] if x["code"] == "RM-01")  # noqa: E731
    assert get(c, f"materials/{n()}")["laterNeeds"] == 2
    approve(c, 6)
    assert get(c, f"materials/{n()}")["laterNeeds"] == 1
    later = {"months": 1, "from": "2027-10"}
    assert get(c, f"materials/{n()}", **later)["earlierNeeds"] == 2  # the order, and the third one
    ask(c, "undo")
    judge()
    assert get(c, f"materials/{n()}", **later)["earlierNeeds"] == 3


@django
@pytest.mark.parametrize(
    ("proof", "said_"),
    [
        ("Mail of 3 Dec", "Mail of 3 Dec."), ("Ann said so.", "Ann said so."), ("Is it one? Yes!", "Is it one? Yes!"),
        ("“Both are one.”", "“Both are one.”"), ("(read by Sam)", "(read by Sam)."),
    ],
)  # fmt: skip
def test_t086_the_proof_ends_before_who_approved_it_begins(c, proof, said_):
    publish(c, two())
    approve(c, 4, proof=proof)
    notes = dict(sheets(c, "orders", view="readiness", months=6)[1])
    assert f"Proof: {said_} Approved by Pat, " in notes["Taken Off, Written Twice"]


@django
def test_t086_going_back_brings_a_plan_with_its_own_deductions(c):
    first = publish(c, two())
    approve(c, 4)
    with_4 = in_rows(first)
    second = publish(c, two(first=11))
    approve(c, 6)
    with_6, revision = in_rows(second), Site.objects.get().revision
    assert get(c, "data")["takenOff"] == 1
    r = post(c, f"/api/plans/{first.pk}/use", revision=revision)
    assert r.status_code == 200
    judge()
    assert (in_rows(first), in_rows(second)) == (with_4, with_6)
    x = listed(c)[0]
    assert (x["decision"], x["lines"]) == ("off", 1) and rm01(c)[0] == 16
    assert [t.qty for t in deductions.told(first)] == [4]


# ------------------------------------------------------------ who, and what is not understood


@django
def test_t087_i08_who_only_reads_sees_it_all_and_the_server_refuses_the_rest(c):
    publish(c, two())
    reader = person("reader", publish=False)
    for what in ("look", "approve", "both", "undo"):
        assert ask(c, what, 4, status=403, client=reader)["code"] == "not_allowed"
    assert not Pair.objects.exists()
    approve(c, 4)
    assert get(reader, "pairs") == get(c, "pairs")
    pair = "pairs/{}/{}".format(*listed(c)[0]["pair"])
    assert get(reader, pair) == get(c, pair) and get(reader, pair)["off"][0]["proof"] == PROOF
    assert sheets(reader, "pairs")[0][1][:4] == ["S-A", "[FG-X] Test assembly", MO, PCON]


@django
@pytest.mark.parametrize(
    ("asked", "status", "code"),
    [
        ({"proof": " "}, 400, "proof"),
        ({"proof": None}, 400, "proof"),
        ({"proof": "x" * 301}, 400, "proof"),
        ({"proof": "\u200b"}, 400, "proof"),  # signs with nothing to see
        ({"proof": "\ufeff\u2060 \u00ad\u3164."}, 400, "proof"),
        ({"off": []}, 400, "off"),
        ({"off": "all"}, 400, "bad_request"),
        ({"off": [{"keep": 2, "reduce": 4}]}, 400, "bad_request"),
        ({"off": [{"keep": 2, "reduce": True, "qty": 1}]}, 400, "bad_request"),
        ({"off": [{"keep": 2, "reduce": 4, "qty": 0}]}, 400, "quantity"),
        ({"off": [{"keep": 2, "reduce": 4, "qty": -1}]}, 400, "quantity"),
        ({"off": [{"keep": 2, "reduce": 4, "qty": 1e-30}]}, 400, "quantity"),
        ({"off": [{"keep": 2, "reduce": 4, "qty": "x"}]}, 400, "bad_request"),
        ({"off": [{"keep": 2, "reduce": 4, "qty": "Infinity"}]}, 400, "quantity"),
        ({"off": [{"keep": 4, "reduce": 4, "qty": 1}]}, 400, "same_row"),
        ({"off": [{"keep": 3, "reduce": 4, "qty": 1}]}, 400, "material"),
        ({"off": [{"keep": 2, "reduce": 5, "qty": 1}]}, 400, "gone"),  # the line of a third order
        ({"off": [{"keep": 2, "reduce": 10**12, "qty": 1}]}, 400, "gone"),
        ({"off": [{"keep": 2, "reduce": 4, "qty": 6.5}]}, 400, "had"),
        ({"off": [{"keep": 2, "reduce": 4, "qty": 1e40}]}, 400, "had"),
        ({"off": [{"keep": 2, "reduce": 4, "qty": 1}] * 2}, 400, "twice"),
        ({"off": [{"keep": 2, "reduce": 4, "qty": 1}, {"keep": 4, "reduce": 2, "qty": 1}]}, 400, "twice"),
        ({"pair": [2]}, 400, "bad_request"),
        ({"pair": [2, 5]}, 404, "gone"),
        ({"version": None}, 400, "bad_request"),
        ({"version": 7}, 409, "changed"),
        ({"revision": 7}, 409, "stale"),
    ],
)
def test_t086_what_does_not_fit_changes_nothing_and_says_which_row(c, asked, status, code):
    batch = publish(c, two())
    data = {"off": [{"keep": 2, "reduce": 4, "qty": 1}]} | asked
    said_ = ask(c, "approve", status=status, **data)
    assert (said_["code"] == code and len(said_["message"]) > 20) or code == "quantity"
    if status == 400 and code in {x.value for x in Why}:
        assert said_["row"] == len(data["off"]) - 1
    if code == "had":
        assert said_["message"].endswith("At most 6 KG can be taken off.")
    batch.refresh_from_db()
    assert not Pair.objects.exists() and not Deduction.objects.exists() and not batch.due


@django
def test_t086_a_quantity_as_the_page_knows_it_is_all_of_it(c):
    """A figure of the page is the nearest number a browser has. All that can be taken off is known here to its last
    digit."""
    orders = [order_row(MO, date(2026, 12, 3), 10), order_row(PCON, date(2026, 12, 5), 1)]
    batch = publish(c, two(orders=orders))
    exact = Decimal("0.12345678901234567891")
    Need.objects.filter(batch=batch, n=3).update(qty=exact)
    x = listed(c)[0]
    most = get(c, "pairs/{}/{}".format(*x["pair"]))["reduces"]["reservation"][0]["most"]
    assert f"At most {most} KG" in ask(c, "approve", 0.124, status=400)["message"]  # and not 0.12
    approve(c, most, worker=False)
    assert Deduction.objects.get().qty == exact


@django
def test_t086_one_reservation_and_three_orders_never_give_more_than_it_has(c):
    orders = [order_row(PCON, date(2026, 12, 9), 10)]
    orders += [order_row(f"P/MO/0000{i}", date(2026, 12, 2 + i), 4) for i in (1, 3, 4)]
    publish(c, two(orders=orders))
    rows_ = listed(c)
    assert [(x["order"], x["reservation"]) for x in rows_] == [(f"P/MO/0000{i}", PCON) for i in (1, 3, 4)]
    approve(c, 4, pair=rows_[0])
    approve(c, 4, pair=rows_[1])
    last = rows_[2]
    couple = get(c, "pairs/{}/{}".format(*last["pair"]))["reduces"]["reservation"][0]
    assert (couple["has"], couple["keeps"], couple["most"]) == (10, 4, 2)
    assert "At most 2 KG" in ask(c, "approve", 4, pair=last, status=400)["message"]
    # The reservation is reduced already, so it keeps for nobody: that would be a chain.
    other = get(c, "pairs/{}/{}".format(*last["pair"]))["reduces"]["order"][0]
    assert other["most"] == 0
    line_ = {"keep": other["keep"], "reduce": other["reduce"], "qty": 1}
    assert ask(c, "approve", pair=last, status=400, off=[line_])["code"] == "chain"
    approve(c, 2, pair=last)
    assert rm01(c)[0] == 12 and get(c, "data")["takenOff"] == 3
    row = next(x for x in get(c, "orders")["rows"] if x["ref"] == PCON)
    assert row["twiceWith"] == [f"P/MO/0000{i}" for i in (1, 3, 4)]
    # Undone in the middle: the other two stay as they are.
    ask(c, "undo", pair=next(x for x in listed(c) if x["order"] == "P/MO/00003"))
    judge()
    assert rm01(c)[0] == 16 and get(c, "data")["takenOff"] == 2


@django
def test_t086_nothing_is_decided_twice_and_nothing_undone_that_is_not_there(c):
    publish(c, two())
    assert ask(c, "undo", status=409)["code"] == "decided"
    ask(c, "both")
    for what in ("approve", "both"):
        assert ask(c, what, 4, status=409)["code"] == "decided"
    ask(c, "undo")
    x = listed(c)[0]
    assert (x["decision"], x["work"], x["version"]) == ("look", "", 2)
    approve(c, 4)
    for what in ("approve", "both"):
        assert ask(c, what, 1, status=409)["code"] == "decided"


@django
def test_t086_before_the_first_plan_and_with_no_pair(c):
    assert get(c, "pairs", 404)["code"] == "no_plan"
    publish(c)
    assert get(c, "pairs") == {"revision": 1, "toLook": 0, "rows": []}
    assert get(c, "pairs/2/3", 404)["code"] == "gone"


# ------------------------------------------------------------ while it is worked out


@django
def test_t086_while_the_plan_is_due_nothing_else_is_begun(c):
    orders = [*two_pairs()]
    batch = publish(c, two(orders=orders))
    first, second = listed(c)
    approve(c, 1, pair=first, worker=False)
    for what in ("look", "approve"):
        assert ask(c, what, 1, pair=second, status=409)["code"] == "working"
    assert ask(c, "undo", pair=listed(c)[0] if listed(c)[0]["decision"] == "off" else listed(c)[1], status=409)["code"] == "working"  # fmt: skip
    ask(c, "both", pair=second)  # this one changes no figure
    judge()
    batch.refresh_from_db()
    assert not batch.due and Counter(x["decision"] for x in listed(c)) == {"off": 1, "both": 1}


def two_pairs():
    yield order_row(MO, date(2026, 12, 3), 10)
    yield order_row(PCON, date(2026, 12, 5), 6)
    yield order_row("P/MO/00005", date(2026, 12, 7), 3, so="S-F")
    yield order_row("P/PCON/00006", date(2026, 12, 8), 3, so="S-F")


@django
def test_t086_a_page_of_before_the_last_writing_approves_nothing(c):
    publish(c, two(orders=[*two_pairs()]))
    seen, (first, second) = get(c, "data")["written"], listed(c)
    approve(c, 1, pair=first)
    data = {"revision": 2, "pair": second["pair"], "version": 0, "off": [], "proof": PROOF}
    for path in ("approve", "both", "undo", "look"):
        data["off"] = [{"keep": 1, "reduce": 2, "qty": 1}]
        r = c.post(f"/api/pairs/{path}", data, content_type="application/json", headers={"Nexus-Written": str(seen)})
        assert (r.status_code, r.json()["code"]) == (409, "stale"), path
    assert ask(c, "both", pair=second, revision=1, status=409)["code"] == "stale"


@django
def test_t086_a_plan_that_cannot_be_worked_out_keeps_its_figures_and_the_yes_is_taken_back(c, monkeypatch):
    batch = publish(c, two())
    before = in_rows(batch)

    def broken(*a, **k):
        raise ValueError("broken")

    monkeypatch.setattr(jobs, "read_batch", broken)
    approve(c, 4)
    assert in_rows(batch) == before and not Deduction.objects.exists()
    x = listed(c)[0]
    assert (x["decision"], x["work"], x["look"]) == ("look", "fail", True)
    revision = get(c, "revision")
    assert (revision["revision"], revision["judging"]) == (1, "ready")
    assert Event.objects.get(what="taken_back").detail["pair"] == [MO, PCON]
    monkeypatch.undo()
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)
    approve(c, 4)
    with_4 = in_rows(batch)
    monkeypatch.setattr(jobs, "read_batch", broken)
    ask(c, "undo")
    judge()
    x = listed(c)[0]
    assert (x["decision"], x["work"], x["by"]) == ("off", "fail", "Pat")  # and an undo that failed is none
    assert in_rows(batch) == with_4 and get(c, "data")["takenOff"] == 1
    monkeypatch.undo()
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)
    ask(c, "undo")
    judge()
    assert in_rows(batch) == before


@django
def test_t086_a_plan_whose_files_say_something_else_today_takes_nothing_off(c):
    batch = publish(c, two())
    Need.objects.filter(batch=batch, n=5).update(qty=F("qty") + 1)  # a line that has nothing to do with the pair
    before = in_rows(batch)
    approve(c, 4)
    assert in_rows(batch) == before and listed(c)[0]["work"] == "fail"


@django
@pytest.mark.parametrize("figure", ["from_stock", "uncovered"])
def test_t086_only_the_materials_of_the_deduction_get_other_figures(c, figure):
    """What the files ask for is the same, and of another material they give out other quantities today: the plan would
    change where nobody took anything off."""
    batch = publish(c, two())
    other, own = Need.objects.get(batch=batch, n=3), Need.objects.get(batch=batch, n=5)
    assert other.material_n != own.material_n  # RM-02, and a line of RM-01 that has nothing to do with the pair
    for need in (own, other):
        Need.objects.filter(pk=need.pk).update(**{figure: getattr(need, figure) + 1})
    before = in_rows(batch)
    approve(c, 4)
    assert in_rows(batch) == before and listed(c)[0]["work"] == "fail" and not Deduction.objects.exists()
    Need.objects.filter(pk=other.pk).update(**{figure: getattr(other, figure)})
    approve(c, 4)  # RM-01 is worked out anew, whatever stood there
    assert listed(c)[0]["work"] == "" and in_rows(batch) == worked_at_once(batch)


@django
def test_t086_a_plan_that_cannot_be_judged_says_so_at_once(c):
    batch = publish(c, two())
    exclude(c, ("RM-02", "KG"), worker=False)
    for what in ("look", "approve"):
        assert ask(c, what, 4, status=409)["code"] == "working"  # the list is not in its figures yet
    judge()
    Batch.objects.filter(pk=batch.pk).update(judged=steps.CANNOT)
    for what in ("look", "approve"):
        said_ = ask(c, what, 4, status=409)
        assert said_["code"] == "never"
        # Its files may be good, and the program was stopped three times: nothing is said of why.
        assert said_["message"].startswith("Nexus could not judge this plan again, so it stands as it was")


@django
def test_t086_a_newer_calculation_keeps_the_deductions(c, monkeypatch):
    batch = publish(c, two())
    approve(c, 4)
    before, revision = in_rows(batch), Site.objects.get().revision
    monkeypatch.setattr(steps, "RULES", 2)
    judge()
    batch.refresh_from_db()
    assert batch.rules == 2 and in_rows(batch) == before and Site.objects.get().revision == revision


# ------------------------------------------------------------ between the yes and the worker


@django
def test_t086_a_material_is_excluded_between_the_yes_and_the_worker(c, by_the_version_before):
    batch = publish(c, two())
    approve(c, 4, worker=False)
    exclude(c, ("RM-01", "KG"), worker=False)
    judge()
    batch.refresh_from_db()
    assert (batch.due, batch.judged, Site.objects.get().revision) == (False, 1, 2)
    m = Material.objects.get(batch=batch, code="RM-01")
    assert m.excluded and Need.objects.get(batch=batch, off__gt=0).qty == 2
    fresh_ = worked_at_once(batch)
    assert in_rows(batch) == fresh_


def worked_at_once(batch):
    """The rows that a new plan of the same files, deductions and list would have."""
    files, off = list(batch.files.all()), deductions.approved(batch)
    _, some = steps.excluded()
    read, result = jobs._from_files(batch, files, None, some, off)
    other = Batch.objects.create(cutoff=batch.cutoff, uploaded_by=User.objects.first(), state="published")
    store.save(other, result, read.inputs.stock, some)
    out = in_rows(other)
    other.delete()
    return out


@django
def test_t086_another_plan_is_published_and_the_first_used_again_before_the_worker_comes(c):
    first = publish(c, two())
    send(c, two(first=11))
    second = work()  # it waits as a preview
    before = in_rows(first)
    approve(c, 4, worker=False)
    r = post(c, f"/api/uploads/{second.pk}/publish", revision=1)
    assert r.status_code == 200, r.json()
    # The new one has no deduction, and asks to confirm nothing: the quantity of the order is another one.
    assert get(c, "revision")["judging"] == "ready" and in_rows(first) == before and rm01(c)[0] == 21
    r = post(c, f"/api/plans/{first.pk}/use", revision=2)
    assert r.status_code == 200 and get(c, "revision")["judging"] == "due"
    assert rm01(c)[0] == 20  # not in the figures yet, and said so
    judge()
    assert rm01(c)[0] == 16 and Site.objects.get().revision == 4  # none changed without a new revision
    assert in_rows(first) == worked_at_once(first)


@django
def test_t086_a_plan_that_is_not_in_use_any_more_is_worked_out_and_the_revision_stays(c):
    first = publish(c, two())
    send(c, two(first=11))
    second = work()
    approve(c, 4, worker=False)
    assert post(c, f"/api/uploads/{second.pk}/publish", revision=1).status_code == 200
    now = in_rows(second)
    judge()
    first.refresh_from_db()
    assert not first.due and Need.objects.get(batch=first, off__gt=0).qty == 2
    assert Site.objects.get().revision == 2 and in_rows(second) == now


@django
def test_t086_a_preview_that_waits_is_compared_again_with_the_new_figures(c):
    publish(c, two())
    send(c, two(first=11))
    preview = work()
    approve(c, 4)
    preview.refresh_from_db()
    assert preview.state == "waiting"  # its revision is not the one in use any more
    assert post(c, f"/api/uploads/{preview.pk}/publish", revision=2).json()["code"] == "compare"


@pytest.mark.django_db(transaction=True)
def test_t086_two_people_in_the_same_moment_and_nothing_is_taken_off_twice():
    Site.objects.get_or_create(pk=1)
    c = person()
    publish(c, two())
    x, answered = listed(c)[0], []

    def one():
        r = post(c, "/api/pairs/approve", revision=1, pair=x["pair"], version=0, proof=PROOF,
                 off=[{"keep": 2, "reduce": 4, "qty": 4}])  # fmt: skip
        answered.append((r.status_code, r.json().get("code")))
        connection.close()

    hands_ = [threading.Thread(target=one) for _ in range(2)]
    for t in hands_:
        t.start()
    for t in hands_:
        t.join(20)
    assert sorted(answered) in ([(200, None), (409, "changed")], [(200, None), (409, "working")])
    assert Deduction.objects.count() == 1
    judge()
    assert rm01(c)[0] == 16


@django
def test_t086_the_second_person_sees_what_the_first_one_did(c):
    publish(c, two())
    x = listed(c)[0]
    approve(c, 4, pair=x)
    said_ = ask(c, "approve", 4, pair=x, status=409)
    assert (said_["code"], said_["pair"]["decision"], said_["pair"]["off"][0]["qty"]) == ("changed", "off", 4)


@pytest.mark.django_db(transaction=True)
def test_t086_a_yes_while_the_worker_is_at_the_plan_waits_for_nobody(two_sides, monkeypatch):  # noqa: F811
    Site.objects.get_or_create(pk=1)
    c = person()
    batch = publish(c, two())
    exclude(c, ("RM-02", "KG"), worker=False)
    with two_sides(monkeypatch, (jobs, "read_batch")) as other:
        assert ask(c, "approve", 4, status=409)["code"] == "working"
        assert ask(c, "both", status=409)["code"] == "working"
    assert other.said == [True]
    approve(c, 4)
    assert in_rows(batch) == worked_at_once(batch) and rm01(c)[0] == 16


@pytest.mark.django_db(transaction=True)
def test_t086_the_list_changes_while_the_deduction_is_worked_out(two_sides, monkeypatch, by_the_version_before):  # noqa: F811
    Site.objects.get_or_create(pk=1)
    c = person()
    batch = publish(c, two())
    approve(c, 4, worker=False)
    with two_sides(monkeypatch, (jobs, "read_batch")) as other:
        exclude(c, ("RM-01", "KG"), worker=False)
        assert get(c, "revision")["judging"] == "due"
    assert other.said == [True]
    batch.refresh_from_db()
    assert batch.due and batch.begun == 0 and not Need.objects.filter(batch=batch, off__gt=0).exists()
    judge()
    assert in_rows(batch) == worked_at_once(batch) and Site.objects.get().revision == 2


# ------------------------------------------------------------ many plans


@django
def test_t086_random_plans_written_again_are_those_written_at_once_and_the_look_told_it(c):
    """Kept, looked at, worked out again, and undone: line by line."""
    seen = Counter()
    for seed in range(60):
        inputs, off = with_offs(seed, made_up if seed % 2 else _a_plan)
        batch = keep(copy.deepcopy(inputs))
        site = Site.objects.get()
        before, plain = in_rows(batch), said(c, every=False)
        rows_ = {tuple(x["pair"]): x for x in listed(c)}
        assert len(rows_) == len(pairs.found([o for o in inputs.orders]))
        order_of = dict(Need.objects.filter(batch=batch).values_list("n", "order_n"))
        by_pair = defaultdict(list)
        for x in off:
            by_pair[next(p for p in rows_ if set(p) == {order_of[x.keep], order_of[x.reduce]})].append(x)
        if not by_pair:
            continue
        pair, own = next(iter(by_pair.items()))
        sent = [{"keep": x.keep, "reduce": x.reduce, "qty": float(x.qty)} for x in own]
        look = ask(c, "look", pair=rows_[pair], off=sent)
        inputs.deductions = tuple(own)
        after = plan(copy.deepcopy(inputs))
        batch.due = True
        assert store.write_again(batch, after, inputs.stock) is not None, seed
        batch.written += 1
        Batch.objects.filter(pk=batch.pk).update(written=batch.written)
        assert in_rows(batch) == at_once(inputs), seed
        months = look["months"]
        now = {x.code: x for x in store.lines(batch.pk, months)}
        for m in look["materials"]:
            x = now[m["code"]]
            hidden = bool(x.fault or x.blind)
            buy = {a: q for a, q in x.advice.actions}.get("buy", 0)
            assert m["after"]["need"] == (None if hidden else float(x.total("demand"))), seed
            assert m["after"]["balance"] == (None if hidden else float(x.advice.months[-1].closing)), seed
            assert m["after"]["buy"] == (None if hidden or x.advice.disputed else float(buy)), seed
            seen["materials"] += 1
        kept = {o.n: o for o in Order.objects.filter(batch=batch)}
        for x in look["orders"]:
            assert (x["after"]["status"], x["after"]["ready"]) == (
                kept[x["n"]].status, kept[x["n"]].ready and str(kept[x["n"]].ready)
            ), seed  # fmt: skip
            seen["orders"] += 1
        inputs.deductions = ()
        assert store.write_again(batch, plan(copy.deepcopy(inputs)), inputs.stock) is not None, seed
        Batch.objects.filter(pk=batch.pk).update(written=batch.written + 1)
        assert in_rows(batch) == before and said(c, every=False) == plain and site == Site.objects.get(), seed
    assert min(seen.values()) >= 40, seen


def at_once(inputs):
    other = Batch.objects.create(cutoff=inputs.cutoff, uploaded_by=User.objects.first(), state="published")
    store.save(other, plan(copy.deepcopy(inputs)), inputs.stock)
    out = in_rows(other)
    other.delete()
    return out


# ------------------------------------------------------------ what the pages are built on


FILE = Path(__file__).parents[2] / "frontend/src/made/pairs.ts"
HEAD = """/**
 * What the server really answers of one small made-up plan with orders that are written twice: before anything is
 * decided, while the plan is worked out again, with two deductions in every figure, and when new files ask again.
 * Written by backend/tests/test_pairs.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_pairs.py -k built_on
 *
 * `satisfies` holds it against the types of the pages: a field more, a field less or another name is a fault of `tsc`.
 */
import type { PairAnswers } from "./shape";

export const pairAnswers = """


def written_twice():
    """One order and its reservation, of which 6 KG and 5 KG are one need, and an order that waits for these 6; two
    that ask for the same, two that share no material."""
    row = lambda ref, day, qty, code="RM-01", so="S-A", x="FG-X": order_row(  # noqa: E731
        ref, ref and date(2026, 12, day), qty, code, so=so, product=f"[{x}] Test assembly"
    )
    return {
        "orders": [
            row(MO, 9, 10), row(None, 0, 5, "RM-02"), row(PCON, 7, 6), row(None, 0, 5, "RM-02"),
            row("P/MO/00003", 16, 4, so="S-C"),
            row("P/MO/00004", 21, 3, "RM-03", "S-B", "FG-Y"), row("P/PCON/00005", 22, 3, "RM-03", "S-B", "FG-Y"),
            row("P/MO/00006", 23, 2, "RM-02", "S-D", "FG-Y"), row("P/PCON/00007", 24, 1, "RM-03", "S-D", "FG-Y"),
        ],
        "stock": [stock_row("RM-01", 14), stock_row("RM-02", 4, 2), stock_row("RM-03", 5)],
        "hold": [stock_row("RM-01", 0)],
        "receipts": [receipt_row("IN/1", date(2026, 12, 12), 2, "RM-02")],
    }  # fmt: skip


@django
def test_t087_the_answers_the_pages_are_built_on_are_those_of_the_server(c, monkeypatch):
    monkeypatch.setattr("planning.pairs.timezone", SimpleNamespace(
        now=lambda: datetime(2026, 12, 3, 7, 5, tzinfo=UTC), localtime=None
    ))  # fmt: skip

    def pairs_now():
        rows_ = listed(c)
        out = {"data": get(c, "data"), "pairs": get(c, "pairs")}
        out["data"]["today"] = str(CUTOFF)
        for n, batch in enumerate(reversed(out["data"]["published"]), 1):
            batch |= {"id": n, "uploadedAt": "2026-12-03T06:00:00Z", "publishedAt": "2026-12-03T06:05:00Z"}
        return out | {"pair": [get(c, "pairs/{}/{}".format(*x["pair"])) for x in rows_]}

    def every_page():
        orders, materials, buying = get(c, "orders"), get(c, "materials"), get(c, "buying")
        return pairs_now() | {
            "materials": materials,
            "material": [get(c, f"materials/{x['n']}") for x in materials["rows"]],
            "shortages": get(c, "shortages"),
            "orders": orders,
            "order": [get(c, f"orders/{x['n']}") for x in orders["rows"]],
            "overview": get(c, "overview"),
            "buying": buying,
            "supplier": {x["key"]: get(c, "buying/supplier", key=x["key"]) for x in buying["calls"]},
            "toBuy": {
                x["key"].removeprefix("purchase:"): get(c, f"buying/material/{x['n']}")
                for x in buying["actions"] if x["action"] == "purchase"
            },
        }  # fmt: skip

    def refused(r):
        assert r.status_code >= 400
        return {"status": r.status_code, "body": r.json()}

    files = written_twice()
    publish(c, fixture(**files))
    of = {x["soLine"]: x for x in listed(c)}
    out = {"open": every_page(), "look": ask(c, "look", 6, 5, pair=of["S-A"])}
    right = {"revision": 1, "pair": of["S-A"]["pair"], "version": 0}
    couples = out["open"]["pair"][0]["reduces"]["reservation"]
    right["off"] = [{"keep": couples[0]["keep"], "reduce": couples[0]["reduce"], "qty": 7}]
    out["refusals"] = {
        "had": refused(post(c, "/api/pairs/look", **right)),
        "proof": refused(post(c, "/api/pairs/approve", **right)),
        "not_allowed": refused(post(person("reader", publish=False), "/api/pairs/both", **right)),
        "changed": refused(post(c, "/api/pairs/both", **(right | {"version": 3}))),
    }
    ask(c, "both", pair=of["S-B"])
    approve(c, 6, 5, pair=of["S-A"], worker=False)
    out["refusals"]["working"] = refused(post(c, "/api/pairs/look", **right))
    out["due"] = pairs_now()
    judge()
    out["off"] = every_page()
    files["stock"][0] = stock_row("RM-01", 13)  # new files, and the two orders say the same
    publish(c, fixture(**files))
    out["again"] = pairs_now()
    assert (out["look"]["ready"], out["look"]["worse"]) == (1, 0)
    assert [x["soLine"] for x in out["again"]["pairs"]["rows"] if x["again"]] == ["S-A"]
    assert {x["why"] for x in out["off"]["orders"]["rows"]} >= {"written_twice"}
    now = f"{HEAD}{written(json.loads(json.dumps(out, default=str)))} satisfies PairAnswers;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    kept = FILE.read_text(encoding="utf-8") if FILE.exists() else ""
    differ = [x for x in now.splitlines() if x not in set(kept.splitlines())]
    assert now == kept, f"The answers changed. Write {FILE.name} again (see its top). First: {differ[:3]}"
