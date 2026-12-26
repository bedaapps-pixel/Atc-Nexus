"""Excluded materials (T083, T084): one test for each line of “Done when”, by R042 to R044, and the judgement held
against a slow and simple one on many made-up plans (A47 to A49, I06)."""

import copy
import hashlib
import io
import os
import random
import threading
import time
from collections import Counter
from dataclasses import astuple, replace
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

import openpyxl
import pytest
from django.db import connection, transaction

from engine.allocate import plan
from engine.model import Status
from engine.readiness import linked
from engine.rules import is_material
from engine.steps import step, waits
from engine.workbooks import Upload, read_batch
from planning import excluded, jobs, steps, store
from planning.models import (
    Batch,
    Event,
    Excluded,
    Idle,
    Material,
    Order,
    Site,
    User,
)
from tests.make import CUTOFF, fixture, order_row, receipt_row, stock_row
from tests.test_answers import written
from tests.test_material_book import _a_plan
from tests.test_server import fresh, more, person, post, publish, send, work  # noqa: F401
from tests.test_steps import made_up
from tests.test_steps_store import rows, two_sides  # noqa: F401
from tools.sample import MATERIALS, Size, write

django = pytest.mark.django_db
NOV = date(2026, 11, 20)
WIRE, CORE, BOLT = ("RM-01", "KG"), ("CORE-1", "KG"), ("FB-1700", "PC")


# ------------------------------------------------------------ the judgement, on made-up plans


def rough(seed, make=made_up):
    """A made-up plan with what real files have as well: lines that cannot be read, and another unit."""
    r = random.Random(f"T083 {seed}")
    inputs = make(random.Random(seed))
    for o in inputs.orders:
        for c in o.components:
            if is_material(c.category) and r.random() < 0.06:
                setattr(c, *r.choice([("qty", None), ("uom", ""), ("category", ""), ("code", ""), ("uom", "PC")]))
    asked = [c for o in inputs.orders for c in o.components if is_material(c.category)]
    keys = sorted({(c.code, c.uom) for c in asked if c.code and c.uom})
    return inputs, frozenset(k for k in keys if r.random() < 0.4)


def both(seed, make=made_up):
    """The same files, judged with an empty list and with some materials excluded."""
    inputs, some = rough(seed, make)
    return plan(copy.deepcopy(inputs)), plan(replace(copy.deepcopy(inputs), excluded=some)), some


def figures(p):
    """Everything that is counted, and nothing that is judged."""
    return {
        key: (
            x.on_hand, x.held, x.opening, x.control, x.received, x.fault, x.unread,
            [(astuple(n.component)[:-1], n.from_stock, n.uncovered, n.status, n.reason, n.last_usable,
              [(r.row, q) for r, q in (*n.overdue, *n.dated)]) for n in x.needs],
            [(r.row, r.qty, r.left, r.usable, r.overdue) for r in x.receipts],
        )
        for key, x in p.pools.items()
    }  # fmt: skip


def slowly(p, some):
    """The state of every order by the sentences of page 12, asked of each order anew. `some`: passed by."""
    orders = {r.order.ref: r.order for r in p.orders}
    parts = {}
    for row, children in linked(list(orders.values())).items():
        parts[row] = [c.ref for c in children]

    def family(ref):
        out = []
        look = [ref]
        while look:
            if (one := look.pop()) not in out:
                out.append(one)
                look += parts.get(orders[one].row, [])
        return [orders[x] for x in out]

    def lines(o):
        return [
            (x, n) for key, x in p.pools.items() if key not in some for n in x.needs if n.order is o and n.qty > 0
        ]  # fmt: skip

    def apart(x):
        return x.control is not None and abs(x.received - x.control) > Decimal("0.001")

    def of_line(x, n):
        late = any(r.usable > n.order.start for r, _ in n.dated)
        hangs = n.overdue or n.dated if x.received > (x.control or 0) else n.uncovered > 0 or late or n.overdue
        if x.fault or (apart(x) and hangs) or (n.overdue and not n.uncovered):
            return Status.DATA
        return Status.SHORT if n.uncovered else Status.LATE if late else Status.COVERED if n.dated else Status.READY

    def lost(o):
        return any(
            (not c.category or is_material(c.category))
            and (c.qty is None or not c.code or not c.uom or not c.category)
            and (c.code, c.uom or next((s.uom for s in stocks if s.code == c.code), "")) not in some
            for c in o.components
        )

    def of_order(o):
        everyone = family(o.ref)
        if any(not m.components or m.start is None or lost(m) for m in everyone if m is not o or o.start):
            return Status.DATA
        if not o.components or o.start is None:
            return Status.DATA
        found = {of_line(x, n) for m in everyone for x, n in lines(m)}
        for m in everyone:  # what comes too late for an order above it (R022)
            for below in family(m.ref):
                for x, n in lines(below):
                    if any(r.usable > m.start for r, _ in n.dated):
                        found.add(Status.DATA if apart(x) else Status.LATE)
        return next((s for s in Status if s in found), Status.NONE)

    stocks = [x.stock for x in p.pools.values() if x.stock]
    return {ref: of_order(o) for ref, o in orders.items()}


@pytest.mark.parametrize("make", [made_up, _a_plan])
def test_t083_a49_the_judgement_against_a_slow_and_simple_one(make):
    seen, changed = Counter(), Counter()
    for seed in range(1500 if make is made_up else 500):
        before, after, some = both(seed, make)
        assert figures(before) == figures(after), seed  # no quantity moves, nor what is said of a line (I06)
        assert {r.order.ref: r.status for r in before.orders} == slowly(before, ()), seed
        now = {r.order.ref: r.status for r in after.orders}
        assert now == slowly(after, some), seed
        held = waits(after)
        for was, r in zip(before.orders, after.orders, strict=True):
            w = held[r.order.row]
            assert bool(w) == (r.status in (Status.DATA, Status.SHORT, Status.LATE)), (seed, r.order.ref)
            assert not {(x.need.component.code, x.need.component.uom) for x in w if x.need} & some
            assert not any(x.receipt and x.receipt.excluded for x in w)
            seen[r.status] += 1
            changed[was.status, r.status] += was.status != r.status
            assert list(Status).index(r.status) >= list(Status).index(was.status)  # it only ever takes something away
    assert min(seen.values()) >= 20 and sum(changed.values()) >= 200, (seen, changed)


@pytest.mark.parametrize("make", [made_up, _a_plan])
def test_t083_it_is_judged_as_if_the_material_were_none(make):
    """The same files with a service in the place of every excluded material: each order is held by the same things and
    can start on the same day. And taken off the list again, everything is as it was."""
    for seed in range(1000 if make is made_up else 300):
        inputs, some = rough(seed, make)
        after = plan(replace(copy.deepcopy(inputs), excluded=some))
        other = copy.deepcopy(inputs)
        of_stock = {s.code: s.uom for s in other.stock}
        for o in other.orders:
            for c in o.components:
                if (c.code, c.uom or of_stock.get(c.code, "")) in some:
                    c.category = "Service"
                    c.qty, c.uom = Decimal(1), "PC"
        other = plan(other)

        def told(p):
            held = waits(p)
            return [
                (r.order.ref, r.status, set(r.reasons), r.ready, r.late_days, step(r, held[r.order.row]),
                 [(w.kind, w.key, w.via.ref, w.receipt and w.receipt.row, w.qty) for w in held[r.order.row]])
                for r in p.orders
            ]  # fmt: skip

        assert told(after) == told(other), seed


def said_of(p):
    """Everything a plan says, without the numbers of the rows, which are counted over all tests of a run."""
    held = waits(p)
    return [
        [
            (key, str(x.fault), x.unread, x.on_hand, x.opening, x.received,
             [(n.order.ref, n.qty, n.from_stock, n.uncovered, n.late, n.status.value, n.reason, n.last_usable) for n in x.needs],
             [(r.ref, r.qty, r.left, r.usable, r.overdue, r.counted) for r in x.receipts])
            for key, x in sorted(p.pools.items())
        ],
        [
            (r.order.ref, r.status.value, r.reasons, r.ready, r.late_days, r.sec, r.group, step(r, held[r.order.row]).value,
             [(w.kind.value, w.key, w.via.ref, w.qty) for w in held[r.order.row]])
            for r in p.orders
        ],
        [(str(f.kind), f.role, f.ref, f.code, f.detail) for f in p.findings],
    ]  # fmt: skip


def test_t083_with_an_empty_list_every_figure_is_as_it_was_before_there_was_one(tmp_path):
    """The sums were taken with the version before the list, 99ea25a, over the same plans."""
    sums = {}
    for name, make in (("steps", made_up), ("months", _a_plan)):
        said = hashlib.sha256()
        for seed in range(400):
            said.update(repr(said_of(plan(rough(seed, make)[0]))).encode())
        sums[name] = said.hexdigest()[:16]
    write(tmp_path, date(2030, 1, 15), Size(MATERIALS, orders=600))
    files = [Upload(f.name, f.read_bytes()) for f in sorted(tmp_path.iterdir())]
    sums["files"] = hashlib.sha256(
        repr(said_of(plan(read_batch(files, date(2030, 1, 15)).inputs))).encode()
    ).hexdigest()[:16]
    assert sums == {"steps": "c080a54037b15b6a", "months": "41699dc89d5c92c0", "files": "37c24ec89f964e72"}


# ------------------------------------------------------------ from the files to the pages


@pytest.fixture
def c(monkeypatch):
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)
    return person()


def get(c, path, status=200, **asked):
    r = c.get(f"/api/{path}", asked)
    assert r.status_code == status, r.json()
    return r.json()


def judge():
    """What the worker does, until there is nothing left."""
    while jobs.fill_steps():
        pass


def plan_now(c):
    """What a page says of the plan that it shows."""
    said = get(c, "revision")
    return {"revision": said["revision"], "written": said.get("written", 0)}  # before the first plan there is none


def change(c, path, codes, status=200, **more_):
    data = {"version": get(c, "excluded")["version"], "codes": [{"code": x, "uom": u} for x, u in codes]}
    data |= plan_now(c) | more_
    r = post(c, f"/api/excluded{path}", **data)
    assert r.status_code == status, r.json()
    return r.json()


def exclude(c, *codes, why="Bought by the workshop", worker=True):
    change(c, "", codes, why=why)
    if worker:
        judge()


def back(c, *codes):
    change(c, "/back", codes)
    judge()


def bolts(**more_):
    """Order 1 has its wire and lacks bolts, of which some are late. Order 2 lacks its core as well. Order 3 asks for
    bolts alone, order 4 for bolts and for a line that cannot be read, and order 6 is a part of order 5."""
    lines = {
        "P/MO/00001": [(5, "RM-01", "KG"), (8, "FB-1700", "PC")],
        "P/MO/00002": [(8, "FB-1700", "PC"), (3, "CORE-1", "KG")],
        "P/MO/00003": [(4, "FB-1700", "PC")],
        "P/MO/00004": [(4, "FB-1700", "PC"), (1, None, "KG")],
    }
    out = []
    for i, (ref, asks) in enumerate(lines.items()):
        for j, (qty, code, uom) in enumerate(asks):
            out.append(order_row(None if j else ref, date(2026, 12, 7 + i), qty, code=code, uom=uom))
    part = dict(so="S-9", kind="Semi-FG / Frame", product="[FR-1] Frame", source="P/MO/00005")
    out += [
        order_row("P/MO/00005", date(2026, 12, 20), 1, code="FR-1", uom="PC", category="Semi-FG / Frame", so="S-9"),
        order_row("P/MO/00006", date(2026, 12, 14), 2, code="FB-1700", uom="PC", **part),
    ]
    rows = {
        "orders": out,
        "stock": [stock_row("RM-01", 50), stock_row("FB-1700", 3, 6, "PC"), stock_row("CORE-1", 1), stock_row("FB-9", 2, 0, "PC")],
        "hold": [stock_row("RM-01", 2)],
        "receipts": [receipt_row("IN/1", NOV, 6, "FB-1700", "PC")],
    }  # fmt: skip
    return fixture(**(rows | more_))


def states(c, **asked):
    return {
        x["ref"][-1]: (x["status"], x["why"], x["leftOut"], len(x["held"])) for x in get(c, "orders", **asked)["rows"]
    }


def places(c):
    """Every place where the bolts would ask for something: page, and whether they stand there."""
    n = Material.objects.get(batch=Site.objects.get().active_id, code="FB-1700").n
    buying, overview, short = get(c, "buying"), get(c, "overview"), get(c, "shortages")
    named = lambda rows: any("FB-1700" in str(x) for x in rows)  # noqa: E731
    return {
        "material explorer": named(get(c, "materials")["rows"]),
        "its panel": c.get(f"/api/materials/{n}").status_code == 200,
        "shortage analysis": named(short["rows"]),
        "call": named(buying["calls"]),
        "actions": named(buying["actions"]),
        "by material": named(buying["materials"]),
        "buy": c.get(f"/api/buying/material/{n}").status_code == 200,
        "critical": named(overview["critical"]["rows"]),
        "suppliers": bool(overview["suppliers"]["count"]),
        "supplier found by search": bool(get(c, "find", q="Test Vendor")["suppliers"]["rows"]),
        "holds an order": any(named(x["held"]) for x in get(c, "orders")["rows"]),
        "asked in the panel": named(get(c, f"orders/{get(c, 'orders')['rows'][0]['n']}")["todo"]),
    }


@django
def test_t083_a49_one_excluded_code_short_the_order_is_ready_and_nobody_is_asked(c):
    publish(c, bolts())
    before, kept = states(c), rows_of_figures(Site.objects.get().active)
    assert {k for k, v in places(c).items() if v} == set(places(c)), "each of them is about the bolts before"
    assert before["1"][0] == "data" or before["1"][0] == "short"
    exclude(c, BOLT)
    assert {k for k, v in places(c).items() if v} == set()
    now = states(c)
    assert now["1"] == ("ready", "", 1, 0)
    first = get(c, f"orders/{next(x['n'] for x in get(c, 'orders')['rows'] if x['ref'] == 'P/MO/00001')}")
    assert first["order"]["leftOut"] == 1 and first["todo"] == []
    assert [(x["code"], x["holds"], x["noDay"], x["need"]) for x in first["lines"]] == [("RM-01", False, False, 5)]
    # Only the list says who excluded it, and why.
    (row,) = get(c, "excluded")["rows"]
    assert (row["code"], row["why"], row["by"], row["orders"]) == ("FB-1700", "Bought by the workshop", "Pat", 5)
    assert rows_of_figures(Site.objects.get().active) == kept  # every quantity the same (I06)
    back(c, BOLT)
    assert states(c) == before and rows_of_figures(Site.objects.get().active) == kept
    assert all(places(c).values())


def rows_of_figures(batch):
    """Every row of the plan, without what the list of excluded materials is about."""
    judged = {
        "Order": {"status", "reasons", "ready", "late_days", "step", "alone", "held", "left_out"},
        "Wait": None, "Finding": {"excluded"}, "Material": {"excluded"}, "Receipt": {"excluded"}, "Idle": {"excluded"},
    }  # fmt: skip
    kept = {}
    for name, some in rows(batch).items():
        if judged.get(name, ()) is not None:
            kept[name] = [{k: v for k, v in x.items() if k not in judged.get(name, ())} for x in some]
    return kept


@django
def test_t083_a47_what_else_is_short_stays(c):
    """Copper and a core are short as well: both alerts stay."""
    publish(c, bolts(stock=[stock_row("RM-01", 2), stock_row("FB-1700", 3, 6, "PC"), stock_row("CORE-1", 1)]))
    exclude(c, BOLT)
    now = states(c)
    assert (now["1"][0], now["2"][0]) == ("short", "short") and now["1"][2] == now["2"][2] == 1
    held = {x["ref"][-1]: [h["material"] for h in x["held"]] for x in get(c, "orders")["rows"]}
    assert held["1"] == ["RM-01"] and held["2"] == ["CORE-1"]
    bought = [x["code"] for x in get(c, "buying")["actions"] if x["action"] == "purchase"]
    assert sorted(bought) == ["CORE-1", "RM-01"]


@django
def test_t083_p12_all_excluded_is_no_material_lines_and_a_line_nobody_can_read_still_holds(c):
    publish(c, bolts())
    assert states(c)["4"][0] == "data"
    exclude(c, BOLT)
    now = states(c)
    assert now["3"] == ("none", "left_out", 1, 0)
    assert now["4"] == ("data", "line_unread", 1, 1)  # it has no code, so nobody can exclude it
    # A part that lacks nothing but bolts holds neither itself nor the order it is made for.
    assert (now["6"][0], now["5"][0]) == ("none", "none") and now["5"][2] == 1
    count = {x["group"]: 0 for x in get(c, "overview")["readiness"]}
    for x in get(c, "overview")["readiness"]:
        count[x["group"]] += x["orders"]
    assert sum(count.values()) == 6  # each stands in the chart once, whatever is excluded


@django
def test_t083_a_code_is_matched_whole_and_in_its_own_unit(c):
    publish(c, bolts())
    exclude(c, ("FB-9", "PC"))
    assert not Material.objects.filter(excluded=True).exists() and Idle.objects.get(excluded=True).code == "FB-9"
    assert states(c)["1"][2] == 0  # FB-9 is not the beginning of anything
    r = post(c, "/api/excluded", **plan_now(c), codes=[{"code": "FB-1700", "uom": "KG"}], why="x", version=1)
    assert (r.status_code, r.json()["code"]) == (404, "gone") and Excluded.objects.count() == 1
    for part in ("FB-", "FB-170", "fb-1700", "FB-1700 "):
        assert (
            post(c, "/api/excluded", **plan_now(c), codes=[{"code": part, "uom": "PC"}], why="x", version=1).status_code
            == 404
        )


@django
def test_t083_a_new_upload_is_judged_with_the_list_and_newly_short_leaves_them_out(c):
    publish(c, bolts(stock=[stock_row("RM-01", 50), stock_row("FB-1700", 60, 6, "PC"), stock_row("CORE-1", 9)]))
    exclude(c, BOLT)
    send(c, bolts())  # now the bolts and the core are short
    b = work()
    assert b.summary["against"]["newlyShort"] == 1 and b.summary["conditions"]["short"] == 1 == b.summary["excluded"]
    assert b.judged == 1 and Order.objects.get(batch=b, ref="P/MO/00001").status == "ready"
    said = get(c, "data")
    assert said["excluded"] == 1 and said["judging"] == "ready"
    found = c.get(f"/api/findings?upload={b.pk}&kind=no_code").json()["rows"]
    assert len(found) == 1


@django
def test_t083_the_preview_that_waits_is_compared_again_when_the_list_changes(c):
    publish(c, bolts(stock=[stock_row("RM-01", 50), stock_row("FB-1700", 60, 6, "PC"), stock_row("CORE-1", 9)]))
    send(c, bolts())
    b = work()
    assert b.summary["against"]["newlyShort"] == 2
    exclude(c, BOLT, worker=False)
    b.refresh_from_db()
    assert b.state == "waiting"
    b = work()
    assert (b.state, b.summary["against"]["newlyShort"], b.judged) == ("ready", 1, 1)
    # The version before may have worked it out, and knows no list: then it is compared again before it is published.
    Order.objects.filter(batch=b).update(left_out=None)
    r = post(c, f"/api/uploads/{b.pk}/publish", revision=1)
    b.refresh_from_db()
    assert (r.status_code, r.json()["code"], b.state) == (409, "compare", "waiting")
    assert work().state == "ready" and post(c, f"/api/uploads/{b.pk}/publish", revision=1).status_code == 200


@django
def test_t083_every_kept_plan_is_judged_again_the_one_in_use_first_and_the_revision_stays(c):
    old, now = publish(c, bolts()), publish(c, bolts(receipts=[receipt_row("IN/1", NOV, 7, "FB-1700", "PC")]))
    exclude(c, BOLT, worker=False)
    said = get(c, "revision")
    assert said["judging"] == "pending" and said["revision"] == 2 and said["steps"] == "ready"
    assert jobs.fill_steps() and get(c, "revision")["judging"] == "ready"
    old.refresh_from_db(), now.refresh_from_db()
    assert (now.judged, old.judged, now.written, old.written) == (1, 0, 2, 1)
    judge()
    old.refresh_from_db()
    assert old.judged == 1 and get(c, "revision")["revision"] == 2
    told = Event.objects.filter(what="judged_again").order_by("pk")
    assert [x.target for x in told] == [str(now.pk), str(old.pk)] and told[0].detail["exclusions"] == [0, 1]
    assert sum(told[0].detail["orders"].values()) == 5
    assert post(c, f"/api/plans/{old.pk}/use", revision=2).status_code == 200
    assert get(c, "revision")["judging"] == "ready" and states(c)["1"][0] == "ready"


@django
def test_t083_a_newer_calculation_keeps_the_list(c, monkeypatch):
    batch = publish(c, bolts())
    exclude(c, BOLT)
    right = states(c)
    monkeypatch.setattr(steps, "RULES", steps.RULES + 1)
    assert get(c, "revision")["steps"] == "pending"
    judge()
    batch.refresh_from_db()
    assert states(c) == right and (batch.rules, batch.judged, batch.written) == (steps.RULES, 1, 3)
    assert Event.objects.filter(what="worked_again").count() == 1 == Event.objects.filter(what="judged_again").count()


@django
def test_t083_a_plan_that_the_version_before_wrote_is_seen_and_judged_again(c):
    batch = publish(c, bolts())
    exclude(c, BOLT)
    right = rows(batch)
    # As it leaves them: no mark on any row, and nothing said of how many are excluded.
    Order.objects.filter(batch=batch).update(left_out=None)
    Material.objects.filter(batch=batch).update(excluded=False)
    assert get(c, "revision")["judging"] == "pending"
    judge()
    assert rows(batch) == right and get(c, "revision")["judging"] == "ready"


@django
def test_t083_a_plan_that_cannot_be_judged_again_stays_as_it_was_and_says_so(c):
    batch = publish(c, bolts())
    before = states(c)
    broken = batch.files.get(role="orders")
    kept = bytes(broken.data)
    batch.files.filter(pk=broken.pk).update(data=b"broken")
    exclude(c, BOLT)
    assert get(c, "revision")["judging"] == "never" and get(c, "revision")["steps"] == "ready"
    assert states(c) == before and jobs.fill_steps() is False  # not tried again and again
    assert get(c, "data")["judgedWith"] == steps.CANNOT
    batch.files.filter(pk=broken.pk).update(data=kept)
    exclude(c, CORE)  # with the next list it is tried again
    assert get(c, "revision")["judging"] == "ready" and states(c)["2"][:1] == ("none",)
    assert get(c, "data")["judgedWith"] == 2


@django
def test_t083_no_page_mixes_the_old_and_the_new_state(c):
    """A page says at which writing it read the plan. After the next writing it is told so, and reads again."""
    publish(c, bolts())
    seen = get(c, "data")["written"]
    ask = lambda path, n: c.get(f"/api/{path}", headers={"Nexus-Written": str(n)})  # noqa: E731
    assert ask("orders", seen).status_code == 200
    exclude(c, BOLT)
    now = get(c, "data")["written"]
    assert now == seen + 1 == get(c, "revision")["written"]
    for path in ("orders", "materials", "buying", "overview", "shortages"):
        assert (ask(path, seen).status_code, ask(path, seen).json()["code"]) == (409, "stale"), path
        assert ask(path, now).status_code == 200
    asked = dict(months=6, view="readiness", revision=1)
    for n, status in ((seen, 409), (now, 200)):
        r = c.post("/api/orders.xlsx", asked, content_type="application/json", headers={"Nexus-Written": str(n)})
        assert r.status_code == status
    assert ask("orders", "x").status_code == 400


# ------------------------------------------------------------ the files for Excel


def book(c, path, **more_):
    r = post(c, f"/api/{path}.xlsx", **({"revision": Site.objects.get().revision, "months": 6} | more_))
    assert r.status_code == 200, r.content[:300]
    sheets = openpyxl.load_workbook(io.BytesIO(r.content))
    head, *cells = [[x.value for x in row] for row in sheets["Data"].iter_rows()]
    notes = {a.value: b.value for a, b in sheets["Report Notes"].iter_rows()}
    return [dict(zip(head, row, strict=True)) for row in cells], notes


@django
def test_t083_every_excel_file_says_what_is_excluded_and_only_then(c):
    publish(c, bolts())
    every = {
        "materials": lambda: {"rows": [x["n"] for x in get(c, "materials")["rows"]]},
        "shortages": lambda: {"rows": [x["n"] for x in get(c, "shortages")["rows"]]},
        "plan": lambda: {"rows": [[x["n"], 0] for x in get(c, "materials")["rows"]]},
        "orders": lambda: {"rows": [x["n"] for x in get(c, "orders")["rows"]]},
        "buying": lambda: {"rows": [x["key"] for x in get(c, "buying")["actions"]]},
    }
    before = {name: book(c, name, **asked()) for name, asked in every.items()}
    assert "excluded" not in str(before).lower()
    exclude(c, BOLT)
    after = {name: book(c, name, **asked()) for name, asked in every.items()}
    for name, (_, notes) in after.items():
        assert notes["Excluded materials"].startswith("1. They are left out of every page"), name
        assert "FB-1700" not in str(after[name]), name
    assert after["materials"][0] == [x for x in before["materials"][0] if x["Material Code"] != "FB-1700"]
    first, *_ = after["orders"][0]
    assert (first["Order"], first["State"], first["Excluded Materials"]) == ("P/MO/00001", "Ready Now", 1)
    third = next(x for x in after["orders"][0] if x["Order"] == "P/MO/00003")
    assert (third["State"], third["Why No Day"]) == ("No material lines", "All its materials are excluded")
    listed, _ = book(c, "excluded")
    assert [(x["Material Code"], x["Why"], x["By"], x["Orders It Would Hold"], x["In the Plan"]) for x in listed] == [
        ("FB-1700", "Bought by the workshop", "Pat", 5, "Asked for")
    ]
    # As the page shows them: only those that say what was searched for, in their code, name, reason or person.
    for text, found in (("workshop pat", 1), ("fb-17", 1), ("elsewhere", 0)):
        listed, notes = book(c, "excluded", text=text)
        assert (len(listed), notes["Shown"]) == (found, f"“{text}”")
    refused = post(c, "/api/excluded.xlsx", revision=Site.objects.get().revision, text=["x"])
    assert (refused.status_code, refused.json()["code"]) == (400, "bad_request")
    back(c, BOLT)
    assert {name: said(book(c, name, **asked())) for name, asked in every.items()} == {
        k: said(v) for k, v in before.items()
    }


def said(file):
    cells, notes = file
    return cells, {k: v for k, v in notes.items() if k != "Exported"}


@django
def test_t083_a_file_taken_while_the_plan_is_judged_again_says_so(c):
    publish(c, bolts())
    exclude(c, BOLT, worker=False)
    _, notes = book(c, "orders", view="readiness")
    assert "being judged again" in notes["Excluded materials"]


@django
def test_t083_a_message_to_a_supplier_does_not_speak_of_it(c):
    lots = [receipt_row("IN/1", NOV, 6, "FB-1700", "PC"), receipt_row("IN/2", NOV, 1, "CORE-1")]
    publish(c, bolts(receipts=lots))
    before = get(c, "buying/supplier", key="supplier:Test Vendor")
    assert "FB-1700" in before["message"] and "CORE-1" in before["message"]
    exclude(c, BOLT)
    now = get(c, "buying/supplier", key="supplier:Test Vendor")
    assert "FB-1700" not in now["message"] and "CORE-1" in now["message"]
    assert [x["material"] for x in now["deliveries"]] == ["CORE-1"]
    assert get(c, "buying")["calls"][0]["still"] + get(c, "buying")["calls"][0]["dates"] == 1


@django
def test_t083_what_if_material_changed_hands_passes_them_by(c):
    publish(c, bolts())
    exclude(c, BOLT)
    by_ref = {x["ref"][-1]: x["n"] for x in get(c, "orders")["rows"]}
    first = get(c, f"orders/{by_ref['1']}/let-go")
    assert first["order"]["before"]["status"] == "ready" and first["order"]["after"]["held"] == []
    assert [x["code"] for x in first["holds"]] == ["RM-01"]
    second = get(c, f"orders/{by_ref['2']}/let-go")
    assert [x["material"] for x in second["order"]["before"]["held"]] == ["CORE-1"]
    assert [x["code"] for x in second["takes"]] == ["CORE-1"]


# ------------------------------------------------------------ two processes, two hands


@pytest.mark.django_db(transaction=True)
def test_t083_the_list_changes_while_the_worker_is_working(two_sides, monkeypatch):  # noqa: F811
    c = person()
    batch = publish(c, bolts())
    exclude(c, BOLT, worker=False)
    with two_sides(monkeypatch, (jobs, "read_batch")) as other:
        change(c, "", [CORE], why="Comes with the tank")  # nobody waits for the worker
        assert get(c, "revision")["judging"] == "pending"
    assert other.said == [True]
    batch.refresh_from_db()
    assert (batch.judged, batch.begun) == (0, 0)  # nothing of the older list was written, and it was no failed try
    judge()
    batch.refresh_from_db()
    assert batch.judged == 2 and {k: v[0] for k, v in states(c).items() if k in "12"} == {"1": "ready", "2": "none"}


@pytest.mark.django_db(transaction=True)
def test_t083_the_list_changes_while_an_upload_is_worked_out(two_sides, monkeypatch):  # noqa: F811
    c = person()
    publish(c, bolts())
    send(c, more(9))
    b = jobs.next_batch()
    real = store.save

    def save(*a, **k):
        real(*a, **k)
        if not Excluded.objects.exists():
            t = threading.Thread(target=other)
            t.start()
            t.join(0.3)
            waited.append(t.is_alive())
            left.append(t)

    def other():
        change(c, "", [BOLT], why="x")
        connection.close()

    waited, left = [], []
    monkeypatch.setattr(store, "save", save)
    jobs.work_out(b)
    left[0].join(20)
    b.refresh_from_db()
    # Whoever changes the list waits the moment it is written; the preview was made with the list before, so it waits.
    assert waited == [True] and b.state == "waiting" and work().judged == 1


@django
def test_t083_the_other_process_does_not_keep_the_old_rows(c):
    """Each process keeps the rows of a plan in its memory (`store.lines`). What it read before the worker was done is
    not what it answers afterwards."""
    batch = publish(c, bolts())
    stands = lambda: [x.advice.conditions for x in store.lines(batch.pk, 6) if x.code == "FB-1700"]  # noqa: E731
    was = stands()
    exclude(c, BOLT, worker=False)
    assert stands() == was and get(c, "revision")["judging"] == "pending"  # asked while the worker is at it
    judge()  # nothing of the memory is emptied by hand
    assert stands() == []
    assert states(c)["1"][0] == "ready"


@django
def test_t083_random_plans_kept_and_judged_again_are_those_judged_at_once(c):
    """What the worker writes into a plan that is there is what a new upload of it would write."""
    from tests.test_buying import keep

    for seed in range(40):
        inputs, some = rough(seed, made_up if seed % 2 else _a_plan)
        batch = keep(copy.deepcopy(inputs))
        after = plan(replace(copy.deepcopy(inputs), excluded=some))
        assert store.add_steps(batch, after, inputs.stock, some) is not None, seed
        again = rows(batch)
        new = Batch.objects.create(cutoff=inputs.cutoff, uploaded_by=User.objects.first(), state="published")
        store.save(new, after, inputs.stock, some)
        other = rows(new)
        for name in again:
            for x in (*again[name], *other[name]):
                x.pop("batch_id")
            assert again[name] == other[name], (seed, name)


# ------------------------------------------------------------ the list itself (T084)


@django
def test_t084_a48_only_what_is_ticked_and_a_new_code_that_begins_like_it_is_named(c):
    publish(c, bolts())
    exclude(c, BOLT, ("FB-9", "PC"))
    assert get(c, "excluded")["alike"] == []
    stocks = [stock_row("RM-01", 50), stock_row("FB-1700", 3, 0, "PC"), stock_row("CORE-1", 1), stock_row("FB-1800", 0, 0, "PC"),
              stock_row("FBX", 1), stock_row("RM-02", 1)]  # fmt: skip
    orders = [
        order_row("P/MO/00001", date(2026, 12, 7), 9, code="FB-1700", uom="PC"),
        order_row("P/MO/00002", date(2026, 12, 8), 9, code="FB-1800", uom="PC"),
    ]
    publish(c, bolts(orders=orders, stock=stocks))
    assert {k: v[0] for k, v in states(c).items()} == {"1": "none", "2": "short"}  # the new one counts
    said_ = get(c, "excluded")
    assert [(x["code"], x["uom"]) for x in said_["alike"]] == [("FB-1800", "PC")]
    # One that is not in the new files stays on the list, and says so.
    assert {x["code"]: x["there"] for x in said_["rows"]} == {"FB-1700": "asked", "FB-9": "gone"}
    back(c, ("FB-9", "PC"))
    assert [x["code"] for x in get(c, "excluded")["rows"]] == ["FB-1700"]


@pytest.mark.parametrize(
    ("code", "begins"),
    [("FB-1700", "fb-"), ("BOLT12", "bolt"), ("M12 X 40", "m12 "), ("170012", ""), ("BOLT", ""), ("-1", ""), ("", "")],
)
def test_t084_what_codes_of_one_kind_have_in_common(code, begins):
    assert excluded.beginning(code) == begins


@django
def test_t084_found_by_its_beginning_by_words_and_by_category(c):
    publish(c, bolts())
    asked = lambda **q: get(c, "excluded/find", **q)  # noqa: E731
    found = asked(text="fb")
    assert [(x["code"], x["orders"], x["excluded"]) for x in found["rows"]] == [
        ("FB-1700", 5, False),
        ("FB-9", 0, False),
    ]
    assert {x["code"] for x in asked(text="wire")["rows"]} == {"RM-01", "FB-1700", "CORE-1", "FB-9"}
    [category] = get(c, "excluded")["categories"]
    assert {x["code"] for x in asked(category=category)["rows"]} == {"RM-01", "FB-1700", "CORE-1"}
    assert asked(text="fb", category="None of them") == {"total": 0, "rows": []}
    exclude(c, BOLT)
    assert asked(text="fb-1700")["rows"][0]["excluded"] is True
    assert get(c, "excluded/find", 400)["code"] == get(c, "excluded/find", 400, text="  ")["code"] == "text"


@django
def test_t084_before_it_is_saved_it_says_how_many_orders_would_no_longer_be_held(c):
    publish(c, bolts())
    look = lambda *codes: {k: change(c, "/look", codes)[k] for k in ("held", "freed")}  # noqa: E731
    assert look(BOLT) == {"held": 6, "freed": 4}  # order 2 waits for its core too, order 4 for a line nobody can read
    assert look(BOLT, CORE) == {"held": 6, "freed": 5} and look(CORE) == {"held": 1, "freed": 0}
    assert look(("FB-9", "PC")) == {"held": 0, "freed": 0}
    moved = change(c, "/look", [BOLT])["moved"]
    assert [(x["ref"][-1], x["before"], x["after"]) for x in moved] == [
        ("1", "data", "ready"), ("3", "short", "none"), ("6", "short", "none"), ("5", "short", "none"),
    ]  # fmt: skip
    assert moved[0]["sec"] == "TEST-01" and moved[0]["start"] == "2026-12-07"
    assert not Excluded.objects.exists() and Site.objects.get().exclusions == 0


@django
def test_t084_an_order_that_only_counts_on_a_delivery_of_it_is_named_too(c):
    """Nothing holds it today, and it is ready at once when the material is excluded: the look says that as well."""
    lots = [receipt_row("IN/1", date(2026, 12, 5), 60, "FB-1700", "PC")]
    stocks = [stock_row("RM-01", 50), stock_row("FB-1700", 3, 60, "PC"), stock_row("CORE-1", 9)]
    publish(c, bolts(receipts=lots, stock=stocks))
    said_ = change(c, "/look", [BOLT])
    assert (said_["held"], said_["freed"]) == (0, 0)
    assert ("P/MO/00001", "covered", "ready") in [(x["ref"], x["before"], x["after"]) for x in said_["moved"]]


@django
def test_t084_the_number_it_says_is_what_happens_on_200_made_up_plans(c):
    from tests.test_buying import keep

    told = Counter()
    for seed in range(200):
        inputs, some = rough(seed, made_up if seed % 4 else _a_plan)
        batch = keep(copy.deepcopy(inputs))
        held = lambda b: set(Order.objects.filter(batch=b).exclude(held=0).values_list("n", flat=True))  # noqa: E731
        was, states_ = held(batch), dict(Order.objects.filter(batch=batch).values_list("n", "status"))
        for some_ in (some, {*some} & {(m.code, m.uom) for m in Material.objects.filter(batch=batch)}):
            said_ = excluded.freed(batch, set(some_))
        store.add_steps(batch, plan(replace(copy.deepcopy(inputs), excluded=some)), inputs.stock, some)
        assert said_["freed"] == len(was - held(batch)) and held(batch) <= was and said_["held"] >= said_["freed"], seed
        # Every order that stands otherwise is named, with both of its states, whenever it starts.
        seen = Order.objects.filter(batch=batch).values_list("n", "status")
        moved = {n: (states_[n], status) for n, status in seen if states_[n] != status}
        assert {x["n"]: (x["before"], x["after"]) for x in said_["moved"]} == moved, seed
        told[bool(said_["freed"])] += 1
    assert min(told.values()) > 30


@django
def test_t084_before_the_press_only_the_plan_that_was_looked_at_counts(c):
    publish(c, bolts())
    seen, version = plan_now(c), get(c, "excluded")["version"]
    exclude(c, CORE, worker=False)
    # The rows still speak of the list before, so nothing is promised of them.
    assert change(c, "/look", [BOLT], 409)["code"] == "steps_pending"
    judge()
    assert [x["ref"][-1] for x in change(c, "/look", [BOLT])["moved"]] == ["1", "2", "3", "6", "5"]
    # It was judged again, and then another plan came: whoever looked before is asked to look again.
    later = seen | {"version": version + 1}
    assert change(c, "", [BOLT], 409, why="x", **later)["code"] == "stale"
    seen = plan_now(c)
    publish(c, bolts(stock=[stock_row("RM-01", 50), stock_row("FB-1700", 90, 6, "PC")]))
    assert change(c, "", [BOLT], 409, why="x", **seen)["code"] == "stale"
    assert Site.objects.get().exclusions == version + 1
    exclude(c, BOLT)


@django
def test_t084_an_order_that_starts_after_every_page_is_named_as_well(c):
    rows = [
        order_row("P/MO/00001", date(2026, 12, 7), 5), order_row("P/MO/00009", date(2028, 2, 7), 5, "FB-1700", "PC")
    ]  # fmt: skip
    publish(c, bolts(orders=rows))
    assert [x["ref"] for x in change(c, "/look", [BOLT])["moved"]] == ["P/MO/00009"]


@django
def test_t084_i08_who_only_reads_sees_the_list_and_the_server_refuses_the_rest(c):
    publish(c, bolts())
    exclude(c, BOLT)
    reader = person("reader", publish=False)
    assert [x["code"] for x in get(reader, "excluded")["rows"]] == ["FB-1700"]
    assert get(reader, "excluded/find", 403, text="fb")["code"] == "not_allowed"
    for path in ("", "/back", "/look"):
        change(reader, path, [BOLT], 403, why="x")
    assert Excluded.objects.count() == 1 and book(reader, "excluded")[0]
    c.logout()
    assert c.get("/api/excluded").status_code == 401


@django
def test_t084_who_when_which_codes_and_why_stand_in_the_history(c):
    publish(c, bolts())
    exclude(c, BOLT, CORE, why="  Bought by\nthe workshop ")
    back(c, BOLT)
    one, two = Event.objects.filter(what__in=("excluded", "counted_again")).order_by("pk")
    assert (one.who, one.target, one.detail) == (
        "planner", "FB-1700, CORE-1",
        {"codes": [["FB-1700", "PC"], ["CORE-1", "KG"]], "why": "Bought by the workshop", "version": 1},
    )  # fmt: skip
    assert (two.what, two.who, two.target, two.detail["version"]) == ("counted_again", "planner", "FB-1700", 2)
    [[code, uom, why, by, at]] = two.detail["codes"]
    assert (code, uom, why, by) == ("FB-1700", "PC", "Bought by the workshop", "planner")
    assert abs(datetime.fromisoformat(at) - one.at) < timedelta(seconds=5)


@django
def test_t084_two_people_at_once_the_second_is_told_and_nothing_is_lost(c):
    publish(c, bolts())
    r = post(c, "/api/excluded", **plan_now(c), codes=[{"code": "FB-1700", "uom": "PC"}], why="one", version=0)
    assert r.status_code == 200 and r.json()["version"] == 1
    for path in ("", "/back"):
        r = post(
            c, f"/api/excluded{path}", **plan_now(c), codes=[{"code": "CORE-1", "uom": "KG"}], why="two", version=0
        )
        assert (r.status_code, r.json()["code"]) == (409, "changed")
        assert [x["code"] for x in r.json()["list"]["rows"]] == ["FB-1700"] and r.json()["list"]["version"] == 1
    assert Excluded.objects.count() == 1 and Site.objects.get().exclusions == 1


@pytest.mark.django_db(transaction=True)
def test_t084_two_people_in_the_same_moment():
    Site.objects.get_or_create(pk=1)  # another test like this one has emptied the tables
    c = person()
    publish(c, bolts())
    codes, answered = [BOLT, CORE], []

    def one(key):
        r = post(c, "/api/excluded", **plan_now(c), codes=[{"code": key[0], "uom": key[1]}], why="x", version=0)
        answered.append(r.status_code)
        connection.close()

    hands = [threading.Thread(target=one, args=[x]) for x in codes]
    for t in hands:
        t.start()
    for t in hands:
        t.join(20)
    assert sorted(answered) == [200, 409] and Excluded.objects.count() == 1 == Site.objects.get().exclusions


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("path", ["", "/back"])
def test_t084_the_list_is_changed_while_another_plan_is_published(path):
    """It waits for the publication, and finds the plan that is in use then. What was ticked is of the one before."""
    Site.objects.get_or_create(pk=1)
    c = person()
    publish(c, bolts())
    exclude(c, BOLT)
    send(c, bolts(hold=[stock_row("RM-01", 3)]))
    second, answered = work(), []
    key = BOLT if path else CORE

    def change_it():
        with connection.cursor() as cursor:
            cursor.execute("select pg_backend_pid()")
            mine.append(cursor.fetchone()[0])
        ready.set()
        r = post(c, f"/api/excluded{path}", **plan_now(c), codes=[{"code": key[0], "uom": key[1]}], why="x", version=1)
        answered.append((r.status_code, r.json()))
        connection.close()

    mine, ready, other = [], threading.Event(), threading.Thread(target=change_it)
    with transaction.atomic():
        r = post(c, f"/api/uploads/{second.pk}/publish", revision=1)  # held open until the other one waits for it
        assert r.status_code == 200, r.json()
        other.start()
        assert ready.wait(20)
        with connection.cursor() as cursor:
            for _ in range(400):
                cursor.execute("select cardinality(pg_blocking_pids(%s))", mine)
                if cursor.fetchone()[0]:
                    break
                time.sleep(0.01)
            else:
                pytest.fail("the other one did not wait")
    other.join(20)
    ((status, said_),) = answered
    assert (status, said_["code"]) == (409, "stale") and "plan in use changed" in said_["message"]
    assert [x.code for x in Excluded.objects.all()] == [BOLT[0]] and Site.objects.get().exclusions == 1
    change(c, path, [key], **({} if path else {"why": "x"}))  # and tried again it goes well


@django
@pytest.mark.parametrize(
    ("asked", "status", "code"),
    [
        ({"codes": []}, 400, "codes"),
        ({"codes": "FB"}, 400, "bad_request"),
        ({"codes": [{"code": "FB-1700"}]}, 400, "bad_request"),
        ({"codes": [{"code": "FB-1700", "uom": "PC"}] * 2}, 400, "codes"),
        ({"codes": [{"code": f"X{i}", "uom": "PC"} for i in range(501)]}, 400, "codes"),
        ({"codes": [{"code": "NOBODY", "uom": "PC"}]}, 404, "gone"),
        ({"why": " "}, 400, "why"),
        ({"why": "x" * 301}, 400, "why"),
        ({"why": None}, 400, "why"),
        ({"version": "0"}, 400, "bad_request"),
        ({"version": -1}, 400, "bad_request"),
        ({"version": True}, 400, "bad_request"),
    ],
)
def test_t084_what_is_not_understood_changes_nothing(c, asked, status, code):
    publish(c, bolts())
    data = plan_now(c) | {"codes": [{"code": "FB-1700", "uom": "PC"}], "why": "x", "version": 0} | asked
    r = post(c, "/api/excluded", **data)
    assert (r.status_code, r.json()["code"]) == (status, code)
    assert not Excluded.objects.exists() and not Event.objects.filter(what="excluded", result="done").exists()


@django
def test_t084_twice_and_what_is_not_there(c):
    publish(c, bolts())
    exclude(c, BOLT)
    assert change(c, "", [BOLT], 400, why="x")["code"] == "codes"
    assert change(c, "/back", [CORE], 404)["code"] == "gone"
    assert get(c, "excluded")["version"] == 1


@django
def test_t084_before_the_first_plan_there_is_an_empty_list(c):
    said_ = get(c, "excluded")
    assert (said_["version"], said_["rows"], said_["alike"], said_["categories"]) == (0, [], [], [])
    assert get(c, "excluded/find", 404, text="fb")["code"] == "no_plan"
    assert change(c, "", [BOLT], 404, why="x")["code"] == "no_plan"


# ------------------------------------------------------------ what the pages are built on

FILE = Path(__file__).parents[2] / "frontend/src/made/excluded.ts"
HEAD = """/**
 * What the server really answers when materials are excluded, of one small made-up plan. Written by
 * backend/tests/test_left_out.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_left_out.py -k built
 *
 * `satisfies` holds it against the types of the pages: a field more, a field less or another name is a fault of `tsc`.
 */
import type { ExcludedAnswers } from "./shape";

export const excludedAnswers = """


@django
def test_t084_the_answers_the_pages_are_built_on_are_those_of_the_server(c, monkeypatch):
    monkeypatch.setattr(
        "planning.excluded.timezone", SimpleNamespace(now=lambda: datetime(2026, 12, 3, 7, 5, tzinfo=UTC))
    )

    def refused(r):
        assert r.status_code >= 400
        return {"status": r.status_code, "body": r.json()}

    said_ = {"empty": get(c, "excluded")}
    stocks = [stock_row("RM-01", 50), stock_row("FB-1700", 3, 6, "PC"), stock_row("CORE-1", 1), stock_row("FB-9", 2, 0, "PC"),
              stock_row("FB-OLD", 1, 0, "PC")]  # fmt: skip
    old = publish(c, bolts(stock=stocks))
    Batch.objects.filter(pk=old.pk).update(published_at=datetime(2026, 12, 2, tzinfo=UTC))
    said_ |= {"find": get(c, "excluded/find", text="fb"), "look": change(c, "/look", [BOLT])}
    exclude(c, BOLT, ("FB-OLD", "PC"))
    exclude(c, ("FB-9", "PC"), why="Left over from an old job")
    stocks[-1] = stock_row("FB-1800", 9, 0, "PC")
    lots = [receipt_row("IN/1", NOV, 6, "FB-1700", "PC"), receipt_row("IN/2", NOV, 1, "CORE-1")]
    new = publish(c, bolts(stock=stocks, receipts=lots))
    Batch.objects.filter(pk=new.pk).update(published_at=datetime(2026, 12, 4, tzinfo=UTC))
    orders = get(c, "orders")
    said_ |= {
        "list": get(c, "excluded"),
        "orders": orders,
        "order": get(c, f"orders/{orders['rows'][0]['n']}"),
    }
    assert {x["there"] for x in said_["list"]["rows"]} == {"asked", "idle", "gone"} and said_["list"]["alike"]
    assert {x["why"] for x in orders["rows"]} >= {"left_out"} and "FB-1700" not in str(said_["order"])
    right = {"codes": [{"code": "CORE-1", "uom": "KG"}], "why": "x", "version": 2} | plan_now(c)
    said_["refusals"] = {
        "changed": refused(post(c, "/api/excluded", **(right | {"version": 1}))),
        "gone": refused(post(c, "/api/excluded/back", **right)),
        "text": refused(c.get("/api/excluded/find")),
        "why": refused(post(c, "/api/excluded", **(right | {"why": ""}))),
        "not_allowed": refused(post(person("reader", publish=False), "/api/excluded", **right)),
    }
    now = f"{HEAD}{written(said_)} satisfies ExcludedAnswers;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    kept = FILE.read_text(encoding="utf-8") if FILE.exists() else ""
    differ = [x for x in now.splitlines() if x not in set(kept.splitlines())]
    assert now == kept, f"The answers changed. Write {FILE.name} again (see its top). First: {differ[:3]}"
