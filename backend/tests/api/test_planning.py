"""Planning screens API: Material Plan, Explorer, MO Readiness, Shortage Analysis and Global exclusions."""

import random
from datetime import date, timedelta
from decimal import Decimal

import pytest

from apps.accounts.capabilities import Role
from apps.audit.models import AuditEvent
from apps.planning import exclusions, persist, queries
from apps.planning.models import (
    DemandLine,
    LedgerEntry,
    MaterialExclusion,
    OrderReadiness,
    PoolPeriod,
)
from apps.planning.rehydrate import as_plan, load_pools
from apps.snapshots.models import SnapshotPointer
from nexus_engine.dates import build_periods
from nexus_engine.model import Classification
from nexus_engine.procurement import material_actions
from nexus_engine.projection import project
from tests.engine.builders import Fixture

from .conftest import make_user, signed_in
from .planning_seed import publish_fixture

pytestmark = pytest.mark.django_db(transaction=True)
DEC1 = date(2026, 12, 1)
D = Decimal


@pytest.fixture(autouse=True)
def eager(settings):
    settings.CELERY_TASK_ALWAYS_EAGER = True


@pytest.fixture
def owner(db):
    return make_user("owner", Role.SUPER_ADMIN)


@pytest.fixture
def viewer(db):
    make_user("view1", Role.VIEWER)
    return signed_in("view1")


def scenario() -> Fixture:
    f = Fixture(DEC1)
    f.on_hand("CAB", 100, "M", incoming=90).hold("CAB", 20, "M")
    f.on_hand("CU", 0, incoming=0).on_hand("OIL", 5, "L", incoming=12).on_hand("SPARE/1", 7, "PC", incoming=0)
    f.order("PF01/MO/1", date(2026, 12, 10), ("CAB", 60, "M"), ("SF-1", 1, "PC", "Semi-FG / Winding"),
            product="[TX-1] Transformer", so_line="S-1")
    f.order("SF01/MO/2", date(2026, 12, 5), ("CU", 30), category="Semi-FG / Winding", product="[SF-1] Coil",
            so_line="S-1", source="PF01/MO/1")
    f.order("PF01/MO/3", date(2027, 1, 12), ("CAB", 70, "M"), product="[TX-2] Substation", so_line="S-2")
    f.order("PF01/MO/4", date(2026, 11, 3), ("OIL", 9, "L"), product="[TX-1] Transformer", state="In Progress")
    f.order("PF01/MO/5", date(2027, 2, 2), ("CAB", 0, "M"), (None, 4, "PC"), product="[TX-1] Transformer")
    f.receipt("CAB", 40, date(2027, 1, 26), "M", po="PO-7", ref="IN/7")
    f.receipt("CAB", 50, date(2027, 1, 4), "M", po="PO-8", ref="IN/8", country="Germany")
    f.receipt("OIL", 12, date(2026, 11, 20), "L", po="PO-9", ref="IN/9")
    return f


def seed(owner, f=None):
    snap = (f or scenario()).build()
    snap.classification.extend([
        Classification("TX-1", None, None, "Power", None, None, None, "7019/7023", None, None),
        Classification("TX-2", None, None, "Unit Substation", None, None, None, "-", None, None)])
    return publish_fixture(owner, snap)


def get(client, path, **params):
    r = client.get(f"/api/v1/{path}", {"revision": SnapshotPointer.get().revision, **params})
    assert r.status_code == 200, r.content
    return r.json()


def q(value):
    return None if value is None else D(value)


# ------------------------------------------------------------------ stored ledger = engine


def random_fixture(seed_value: int) -> Fixture:
    rnd = random.Random(seed_value)
    f = Fixture(DEC1)
    codes = [f"M{i}" for i in range(8)]
    for c in codes[:-1]:
        f.on_hand(c, rnd.choice([0, 15, 80, "33.333"]), incoming=rnd.choice([0, 20, 60]))
        if rnd.random() < 0.4:
            f.hold(c, rnd.choice([5, 200]))
    for n in range(1, 40):
        f.order(f"P/MO/{n}", DEC1 + timedelta(days=rnd.randint(-40, 300)),
                *[(c, rnd.choice([0, 4, "7.77", 25])) for c in rnd.sample(codes, 3)])
    for _ in range(25):
        f.receipt(rnd.choice(codes), rnd.choice([10, 20, "12.5"]), DEC1 + timedelta(days=rnd.randint(-30, 200)))
    return f


@pytest.mark.parametrize("seed_value", [1, 2, 3])
def test_rehydrated_ledger_gives_the_engine_answers(owner, seed_value):
    batch, plan, _ = seed(owner, random_fixture(seed_value))
    pools = load_pools(batch)
    assert set(pools) == set(plan.pools)
    for granularity in ("month", "half", "week"):
        periods = build_periods(DEC1, 12, granularity)
        for key, pool in plan.pools.items():
            assert project(pools[key], periods) == project(pool, periods)
    for first, last in [(0, 5), (0, 0), (2, 4), (0, 11)]:
        ours, engine = material_actions(as_plan(batch, pools), first, last), material_actions(plan, first, last)
        assert set(ours) == set(engine)
        for key in engine:
            a, b = ours[key], engine[key]
            assert a.actions == b.actions and a.affected == b.affected and a.earliest_need == b.earliest_need
            assert (a.purchase, a.expedite, a.late_open, a.late_credit, a.qc_relief) == (
                b.purchase, b.expedite, b.late_open, b.late_credit, b.qc_relief)
            assert [(x.action, x.quantity, x.po, x.target_date) for x in a.lines] == [
                (x.action, x.quantity, x.po, x.target_date) for x in b.lines]


# ------------------------------------------------------------------ Material Plan


def test_material_plan_periods_and_carry_forward(owner, viewer):
    seed(owner)
    body = get(viewer, "plan/materials", search="CAB")
    assert [p["label"] for p in body["periods"]][:2] == ["Dec 2026", "Jan 2027"] and len(body["periods"]) == 6
    row = body["results"][0]
    assert row["on_hand"] == "100" and row["periods"][1]["closing"] == "0"  # exact strings, never floats
    assert (q(row["on_hand"]), q(row["hold"]), q(row["opening"]), q(row["allocated_stock"])) == (100, 20, 80, 80)
    assert [q(p["closing"]) for p in row["periods"]][:3] == [20, 0, 40]
    # A later first month keeps earlier commitments and the inherited balance
    late = get(viewer, "plan/materials", search="CAB", first=1, last=2)
    assert [q(p["opening"]) for p in late["results"][0]["periods"]] == [20, 0]
    assert late["results"][0]["periods"] == row["periods"][1:3]
    # Month-end balances reconcile in every view (I09)
    for granularity, per_month in (("half", 2), ("week", 4)):
        view = get(viewer, "plan/materials", search="CAB", granularity=granularity)["results"][0]["periods"]
        assert [p["closing"] for p in view][per_month - 1::per_month] == [p["closing"] for p in row["periods"]]


def test_material_plan_filters_sorting_and_unknown_stock(owner, viewer):
    f = scenario()
    f.order("PF01/MO/6", date(2026, 12, 20), ("GHOST", 3))
    seed(owner, f)
    codes = lambda **kw: [r["code"] for r in get(viewer, "plan/materials", **kw)["results"]]  # noqa: E731
    assert codes() == ["CAB", "CU", "GHOST", "OIL"]
    assert codes(flag="unknown") == ["GHOST"] and codes(flag="uncovered") == ["CU"]
    assert codes(flag="held") == ["CAB"] and codes(flag="overdue") == ["OIL"] and codes(flag="negative") == ["CU"]
    assert codes(sort="-on_hand")[-1] == "GHOST"  # unknown sorts last, never as zero
    assert codes(uom=["M", "L"]) == ["CAB", "OIL"]
    assert codes(search="PO-9") == ["OIL"] and codes(search="SF01/MO/2") == ["CU"]
    ghost = get(viewer, "plan/materials", search="GHOST")["results"][0]
    assert ghost["on_hand"] is None and ghost["opening"] is None and ghost["periods"][0]["closing"] is None
    assert viewer.get("/api/v1/plan/materials", {"revision": 1, "first": 4, "last": 2}).status_code == 400
    assert viewer.get("/api/v1/plan/materials", {"revision": 0}).json()["code"] == "stale_revision"
    assert viewer.get("/api/v1/plan/materials", {"revision": 1, "last": 12}).status_code == 400


def attention_scenario() -> Fixture:
    """One material for each place in the order the page opens with."""
    f = Fixture(DEC1)
    for code, stock in (("REST", 50), ("HUGE", 0), ("SOON", 0), ("BUSY", 0), ("WAIT", 0), ("EDGE", 9), ("SKIP", 0)):
        f.on_hand(code, stock, incoming={"WAIT": 12, "EDGE": 5}.get(code, 0))
    f.order("P/MO/1", date(2026, 12, 9), ("REST", 5), ("SOON", 1), ("WAIT", 9), ("EDGE", 9), ("GHOST", 3), ("SKIP", 4))
    f.order("P/MO/2", date(2027, 1, 11), ("HUGE", 9000), ("BUSY", 1))
    f.order("P/MO/3", date(2027, 1, 12), ("BUSY", 1))
    f.receipt("WAIT", 12, date(2026, 11, 20), po="PO-1", ref="IN/1")
    f.receipt("EDGE", 5, date(2026, 11, 20), po="PO-2", ref="IN/2")
    return f


def test_balances_state_whether_they_are_short_or_not_confirmed(owner, viewer):
    batch, _, _ = seed(owner, attention_scenario())
    exclusions.add(owner, batch, ["SKIP"], "code", "SKIP", "Bulk")
    rows = {r["code"]: r for r in get(viewer, "plan/materials", last=2)["results"]}
    states = {code: [p["state"] for p in r["periods"]] for code, r in rows.items()}
    assert states["HUGE"] == [None, "short", "short"] and states["SOON"] == ["short"] * 3
    assert states["WAIT"] == ["not_confirmed"] * 3 and q(rows["WAIT"]["periods"][0]["closing"]) == 3
    assert states["EDGE"] == states["REST"] == [None] * 3  # exactly covered without the overdue receipt
    assert states["GHOST"] == [None] * 3 and rows["GHOST"]["periods"][0]["closing"] is None
    assert (rows["HUGE"]["first_short"], q(rows["HUGE"]["most_short"])) == ("2027-01-01", -9000)
    assert (rows["WAIT"]["first_short"], rows["WAIT"]["most_short"]) == (None, None)
    assert rows["SOON"]["actions"] == ["purchase"] and rows["WAIT"]["actions"] == ["late"]
    assert rows["SKIP"]["actions"] == [] and states["SKIP"] == ["short"] * 3  # excluded: no action, same balance
    # Short since before the range: there is no first month to name in it.
    later = {r["code"]: r for r in get(viewer, "plan/materials", first=1, last=2)["results"]}
    assert (later["SOON"]["first_short"], q(later["SOON"]["most_short"])) == (None, -1)
    assert [r["code"] for r in get(viewer, "plan/materials", first=1, last=2, sort="short_since")["results"]][:4] == [
        "SKIP", "SOON", "BUSY", "HUGE"]  # the oldest shortage first
    cell = get(viewer, "plan/material/period", code="WAIT", uom="KG", start="2027-01-01")
    assert cell["state"] == "not_confirmed" and q(cell["overdue_total"]) == 12


def test_the_page_asks_for_what_needs_attention_first(owner, viewer):
    batch, _, _ = seed(owner, attention_scenario())
    exclusions.add(owner, batch, ["SKIP"], "code", "SKIP", "Bulk")
    codes = lambda **kw: [r["code"] for r in get(viewer, "plan/materials", **kw)["results"]]  # noqa: E731
    # HUGE needs far more than BUSY, but quantities of different units never rank materials.
    assert codes(sort="attention") == ["SOON", "BUSY", "HUGE", "WAIT", "GHOST", "EDGE", "REST", "SKIP"]
    assert codes(sort="attention", first=1) == ["SOON", "BUSY", "HUGE", "WAIT", "GHOST", "EDGE", "REST", "SKIP"]
    assert codes() == sorted(codes())  # only the page that asks for it gets this order


@pytest.mark.parametrize("seed_value", [2, 5, 8])
@pytest.mark.parametrize("rng", [{"first": 0, "last": 5}, {"first": 2, "last": 6}])
def test_order_and_cells_follow_one_rule(owner, viewer, seed_value, rng):
    seed(owner, random_fixture(seed_value))
    rows = get(viewer, "plan/materials", sort="attention", **rng)["results"]
    expected = []
    for r in rows:
        states = [p["state"] for p in r["periods"]]
        expected.append(0 if "short" in states else 1 if "not_confirmed" in states else 2 if r["status"] != "ok" else 3)
        firsts = [p["start"] for p in r["periods"] if q(p["shortage"] or 0) > 0] or [
            p["start"] for p in r["periods"] if p["closing"] is not None and q(p["closing"]) < 0 <= q(p["opening"])]
        assert r["first_short"] == (firsts[0] if firsts else None)
        lowest = min((q(p["closing"]) for p in r["periods"] if p["closing"] is not None), default=D(0))
        assert q(r["most_short"]) == (lowest if lowest < 0 else None)
        listed = get(viewer, "plan/shortages", search=r["code"], **rng)["results"]
        assert r["actions"] == next((x["actions"] for x in listed if x["code"] == r["code"]), [])
    assert expected == sorted(expected)
    short = [r["first_short"] or "" for r, rank in zip(rows, expected, strict=True) if rank == 0]
    assert short == sorted(short)


def test_uncovered_filter_follows_the_range(owner, viewer):
    f = Fixture(DEC1)
    f.on_hand("LATER", 0)
    f.on_hand("BOTH", 0)
    f.order("P/MO/1", date(2026, 12, 9), ("BOTH", 4))
    f.order("P/MO/2", date(2027, 4, 12), ("LATER", 7), ("BOTH", 2))
    seed(owner, f)
    listed = lambda **kw: {r["code"]: q(r["uncovered_in_range"]) for r in get(viewer, "plan/materials", flag="uncovered", **kw)["results"]}  # noqa: E731
    assert listed(last=2) == {"BOTH": 4}  # the whole plan also misses LATER, but not in these months
    assert listed(first=3, last=5) == {"LATER": 7, "BOTH": 2}
    assert listed(last=11) == {"LATER": 7, "BOTH": 6}
    detail = get(viewer, "plan/material", code="BOTH", uom="KG", first=3, last=5)
    assert (q(detail["uncovered"]), q(detail["uncovered_in_range"])) == (6, 2)


@pytest.mark.parametrize("params", [{}, {"first": 1, "last": 1}, {"search": "S"}, {"flag": "overdue"}, {"flag": "short"}])
def test_each_count_is_what_its_filter_lists(owner, viewer, params):
    batch, _, _ = seed(owner, attention_scenario())
    exclusions.add(owner, batch, ["SKIP"], "code", "SKIP", "Bulk")
    counts = get(viewer, "plan/materials", **params)["counts"]
    flags = [params["flag"]] if params.get("flag") == "overdue" else []  # choosing a count leaves the others as they are
    assert counts == {name: get(viewer, "plan/materials", **{**params, "flag": [*flags, name]})["count"] for name in counts}
    if params in ({}, {"flag": "short"}):  # SKIP is excluded, so it raises no alert
        assert counts == {"short": 3, "not_confirmed": 1, "due_week": 0, "held": 0, "unknown": 1}


def test_first_short_month_when_an_order_has_no_start_date(owner, viewer):
    """Nobody can say who runs short then, so shortages are unknown, but the balance still turns negative in March."""
    f = Fixture(DEC1)
    f.on_hand("RM", 10)
    f.order("P/MO/1", None, ("RM", 5))
    f.order("P/MO/2", date(2027, 3, 8), ("RM", 50))
    seed(owner, f)
    row = get(viewer, "plan/materials", last=5)["results"][0]
    assert (row["status"], row["first_short"]) == ("unresolved_priority", "2027-03-01")
    assert [p["state"] for p in row["periods"]] == [None] * 3 + ["short"] * 3
    assert get(viewer, "plan/materials", first=4, last=5)["results"][0]["first_short"] is None


# ------------------------------------------------------------------ Material Explorer


def test_material_detail_traces_supply_to_orders(owner, viewer):
    seed(owner)
    m = get(viewer, "plan/material", code="CAB", uom="M")
    assert q(m["demand_total"]) == 130 and q(m["incoming"]) == 90 and q(m["incoming_conditional"]) == 0
    first, second = m["receipts"]
    assert (first["po"], first["usable"], q(first["allocated"]), q(first["remaining"])) == ("PO-8", "2027-01-05", 50, 0)
    assert first["affected_orders"] == [{"ref": "PF01/MO/3", "qty": first["allocated"]}]
    assert second["usable"] == "2027-02-01" and q(second["remaining"]) == 40  # day-25 rule
    demand = get(viewer, "plan/material/demand", code="CAB", uom="M")["results"]
    assert [d["order_ref"] for d in demand] == ["PF01/MO/1", "PF01/MO/3"]
    assert [(s["kind"], q(s["qty"])) for s in demand[1]["sources"]] == [("stock", 20), ("dated", 50)]
    assert demand[0]["sec_item"] == "7019/7023"
    for d in demand:
        assert sum(q(s["qty"]) for s in d["sources"]) + q(d["uncovered"]) == q(d["required"])


def test_explain_period_lists_the_rows_behind_a_balance(owner, viewer):
    seed(owner)
    e = get(viewer, "plan/material/period", code="OIL", uom="L", start="2026-12-01")
    assert (q(e["opening"]), q(e["incoming_conditional"]), q(e["demand"]), q(e["closing"])) == (5, 12, 9, 8)
    assert e["demand_lines"][0]["backlog"] and e["receipt_lines"][0]["overdue"]
    assert sum(q(d["required"]) for d in e["demand_lines"]) == q(e["demand"])
    assert [r["kind"] for r in e["stock_rows"]] == ["stock"]
    jan = get(viewer, "plan/material/period", code="CAB", uom="M", start="2027-01-01")
    assert q(jan["incoming_dated"]) == sum(q(r["qty"]) for r in jan["receipt_lines"]) == 50
    assert q(jan["deferred_out"]) == 40
    r = viewer.get("/api/v1/plan/material/period", {"revision": 1, "code": "CAB", "uom": "M", "start": "2026-12-02"})
    assert r.status_code == 404


def test_stock_only_materials_are_separate(owner, viewer):
    seed(owner)
    rows = get(viewer, "plan/materials", scope="stock_only")["results"]
    assert [(r["code"], q(r["opening"]), q(r["demand_total"])) for r in rows] == [("SPARE/1", 7, 0)]
    m = get(viewer, "plan/material", code="SPARE/1", uom="PC")
    assert m["stock_only"] and q(m["periods"][-1]["closing"]) == 7
    assert "SPARE/1" not in [r["code"] for r in get(viewer, "plan/materials")["results"]]


# ------------------------------------------------------------------ MO Readiness


def test_order_list_filters_and_counts(owner, viewer):
    seed(owner)
    refs = lambda **kw: [r["ref"] for r in get(viewer, "plan/orders", **kw)["results"]]  # noqa: E731
    body = get(viewer, "plan/orders")
    assert body["status_counts"] == {"uncovered_shortage": 2, "covered_by_incoming": 1, "data_issue": 2}
    assert refs() == ["PF01/MO/4", "SF01/MO/2", "PF01/MO/1", "PF01/MO/3", "PF01/MO/5"]
    assert refs(first=0, last=0) == ["PF01/MO/4", "SF01/MO/2", "PF01/MO/1"]  # backlog belongs to the snapshot month
    assert refs(first=1, last=1) == ["PF01/MO/3"]
    assert refs(status=["covered_by_incoming", "data_issue"]) == ["PF01/MO/4", "PF01/MO/3", "PF01/MO/5"]
    assert get(viewer, "plan/orders", status="data_issue")["status_counts"] == body["status_counts"]
    assert refs(awaiting=1) == ["PF01/MO/4"] and refs(state="In Progress") == ["PF01/MO/4"]
    assert refs(material="CU") == ["SF01/MO/2", "PF01/MO/1"]  # through the linked child order
    assert refs(one_blocker=1) == ["PF01/MO/4", "SF01/MO/2", "PF01/MO/1"]
    assert refs(group="Unit Substation") == ["PF01/MO/3"] and refs(sec="__none__", last=5)[-1] == "PF01/MO/3"
    parent = next(r for r in body["results"] if r["ref"] == "PF01/MO/1")
    assert [(b["code"], b["status"]) for b in parent["blockers"]] == [("CU", "uncovered_shortage")]


def test_data_issue_orders_are_split_by_cause(owner, viewer):
    """Built through the engine, so new wording of a reason there fails here."""
    f = Fixture(DEC1)
    f.on_hand("OIL", 0, "L", incoming=30).on_hand("ODD", 0, incoming=99).on_hand("CU", 0, incoming=0)
    f.receipt("OIL", 30, date(2026, 11, 20), "L", po="PO-1", ref="IN/1").receipt("ODD", 2, date(2027, 1, 4), po="PO-2", ref="IN/2")
    dec = date(2026, 12, 10)
    f.order("P/MO/1", dec, ("OIL", 1, "L")).order("P/MO/2", dec, ("OIL", 1, "L"), ("ODD", 1)).order("P/MO/3", dec, ("ODD", 1))
    f.order("P/MO/4", dec).order("P/MO/5", dec, ("GHOST", 1)).order("P/MO/6", dec, ("OIL", 1, "L"), ("CU", 5))
    f.order("P/MO/7", dec, ("ODD", 1), ("GHOST", 1)).order("P/MO/8", dec, ("CU", 1))
    f.on_hand("INK", 0, "L", incoming=2).receipt("INK", 2, date(2026, 11, 20), "L", po="PO-3", ref="IN/3")
    f.order("P/MO/9", dec, ("INK", 2, "L"), ("INK", 7, "L"))  # one material, one line not confirmed and one short
    seed(owner, f)
    body = get(viewer, "plan/orders")
    assert {r["ref"]: r["cause"] for r in body["results"]} == {
        "P/MO/1": "delivery", "P/MO/2": "delivery_more", "P/MO/3": "verify", "P/MO/4": "components", "P/MO/5": "record",
        "P/MO/6": "delivery", "P/MO/7": "record", "P/MO/8": None, "P/MO/9": "delivery"}
    counts = {c["key"]: (c["count"], c["also_blocked"]) for c in body["causes"]}
    assert counts == {"delivery": (3, 2), "delivery_more": (1, 0), "verify": (1, 0), "components": (1, 0), "record": (2, 0)}
    assert sum(n for n, _ in counts.values()) == body["status_counts"]["data_issue"]
    only = get(viewer, "plan/orders", cause="delivery", sort="-cause")
    assert [r["ref"] for r in only["results"]] == ["P/MO/1", "P/MO/6", "P/MO/9"]
    assert (only["causes"], only["status_counts"]) == (body["causes"], body["status_counts"])  # like the statuses
    order = get(viewer, "plan/order", ref="P/MO/1")
    assert (order["cause_label"], order["next_step"]) == ("Delivery date not confirmed", "Get a confirmed date from the supplier")


def test_order_detail_shows_blocking_first_with_child_orders(owner, viewer):
    seed(owner)
    o = get(viewer, "plan/order", ref="PF01/MO/1")
    assert [(x["code"], x["order_ref"]) for x in o["lines"]] == [("CU", "SF01/MO/2"), ("CAB", "PF01/MO/1")]
    assert [x["ref"] for x in o["linked"]] == ["SF01/MO/2"]
    assert [c["note"] for c in o["other_components"]] == ["Not a planned material category"]
    issue = get(viewer, "plan/order", ref="PF01/MO/5")
    assert issue["issues"][0]["message"].startswith("Material line without Internal Reference")
    assert [c["note"] for c in issue["other_components"]] == ["Zero quantity"]
    assert viewer.get("/api/v1/plan/order", {"revision": 1, "ref": "NOPE"}).status_code == 404


# ------------------------------------------------------------------ Shortage Analysis


def test_shortages_keep_plant_wide_quantities_under_filters(owner, viewer):
    f = scenario()
    f.order("PF01/MO/7", date(2026, 12, 28), ("CU", 11), product="[TX-2] Substation", so_line="S-9")
    seed(owner, f)
    body = get(viewer, "plan/shortages")
    rows = {r["code"]: r for r in body["results"]}
    assert q(rows["CU"]["purchase"]) == 41 and rows["CU"]["actions"] == ["purchase"]
    assert rows["CU"]["affected_orders"] == ["PF01/MO/7", "SF01/MO/2"] and q(rows["CU"]["shortage"]) == 41
    assert q(rows["OIL"]["overdue"]) == 12 and rows["OIL"]["origins"] == ["Local"]
    assert body["action_counts"] == {"purchase": 1, "late": 1}
    filtered = get(viewer, "plan/shortages", group="Unit Substation")["results"]
    assert [r["code"] for r in filtered] == ["CU"] and q(filtered[0]["purchase"]) == 41
    codes = lambda **kw: [r["code"] for r in get(viewer, "plan/shortages", **kw)["results"]]  # noqa: E731
    assert codes(action="late") == ["OIL"] and codes(supplier="Test Vendor") == ["OIL"] and codes(origin="Import") == []
    assert codes(first=2, last=3) == [] and codes(sort="code") == ["CU", "OIL"]


# ------------------------------------------------------------------ Global exclusions (C40–C42, A49)


def manager():
    make_user("eng1", Role.ENGINEER, grants=("manage_exclusions",))
    return signed_in("eng1")


def test_exclusion_changes_readiness_and_actions_only(owner, viewer):
    batch, _, _ = seed(owner)
    client = manager()
    before = (list(DemandLine.objects.order_by("id").values()), list(LedgerEntry.objects.order_by("id").values()),
              list(PoolPeriod.objects.order_by("id").values()))
    plan_before = get(viewer, "plan/materials", search="CU")["results"][0]
    found = client.get("/api/v1/exclusions/candidates", {"method": "prefix", "value": "C"}).json()["results"]
    assert [c["code"] for c in found] == ["CAB", "CU"]
    r = client.post("/api/v1/exclusions/", {"codes": ["CU"], "method": "prefix", "value": "C",
                                            "reason": "Issued in bulk"}, format="json")
    assert r.status_code == 201, r.content

    batch.refresh_from_db()
    assert batch.exclusion_revision == r.json()["revision"] == 2
    parent = get(viewer, "plan/order", ref="PF01/MO/1")
    assert parent["status"] == "ready_now" and parent["excluded_codes"] == ["CU"]
    assert [x["code"] for x in parent["lines"] if x["excluded"]] == ["CU"]
    assert get(viewer, "plan/order", ref="SF01/MO/2")["status"] == "no_material_lines"
    assert "CU" not in [x["code"] for x in get(viewer, "plan/shortages")["results"]]
    assert "CU" in [x["code"] for x in get(viewer, "plan/shortages", excluded=1)["results"]]
    assert get(viewer, "snapshots/active")["batch"]["summary"]["readiness"]["ready_now"] == 1
    assert OrderReadiness.objects.exclude(exclusion_revision=2).count() == 0
    # demand, allocation and balances are untouched
    assert before == (list(DemandLine.objects.order_by("id").values()),
                      list(LedgerEntry.objects.order_by("id").values()),
                      list(PoolPeriod.objects.order_by("id").values()))
    assert {**plan_before, "excluded": True, "actions": []} == get(viewer, "plan/materials", search="CU")["results"][0]

    listed = viewer.get("/api/v1/exclusions/").json()
    assert listed["applied_revision"] == listed["revision"] == 2
    assert listed["to_review"] == [{"method": "prefix", "value": "C", "count": 1}]  # CAB: reviewed separately
    # reversible, with history
    pk = listed["active"][0]["id"]
    assert client.post(f"/api/v1/exclusions/{pk}/remove", {}, format="json").status_code == 400
    assert client.post(f"/api/v1/exclusions/{pk}/remove", {"reason": "Now tracked"}, format="json").status_code == 200
    assert get(viewer, "plan/order", ref="PF01/MO/1")["status"] == "uncovered_shortage"
    history = viewer.get("/api/v1/exclusions/").json()["history"]
    assert history[0]["removed_reason"] == "Now tracked" and history[0]["created_by"] == "Eng1"
    assert list(AuditEvent.objects.filter(action__startswith="exclusion").order_by("id")
                .values_list("action", flat=True)) == ["exclusion.add", "exclusion.remove"]
    again = client.post(f"/api/v1/exclusions/{pk}/remove", {"reason": "x"}, format="json")
    assert again.json()["code"] == "already_removed"


def test_exclusions_persist_and_apply_to_the_next_snapshot(owner, viewer):
    seed(owner)
    client = manager()
    body = {"codes": ["CU"], "method": "code", "value": "CU", "reason": "Bulk"}
    assert client.post("/api/v1/exclusions/", body, format="json").status_code == 201
    assert client.post("/api/v1/exclusions/", body, format="json").json()["code"] == "already_excluded"
    seed(owner)
    assert get(viewer, "plan/order", ref="PF01/MO/1")["status"] == "ready_now"


def test_exclusion_permissions_and_exact_codes(owner, viewer):
    seed(owner)
    make_user("eng2", Role.ENGINEER)
    body = {"codes": ["CU"], "method": "code", "value": "CU", "reason": "x"}
    for client in (viewer, signed_in("eng2")):
        assert client.post("/api/v1/exclusions/", body, format="json").status_code == 403
        assert client.get("/api/v1/exclusions/candidates", {"method": "code", "value": "CU"}).status_code == 403
    client = manager()
    wrong = client.post("/api/v1/exclusions/", {**body, "codes": ["CU", "OIL"]}, format="json")
    assert wrong.status_code == 422 and wrong.json()["code"] == "unknown_code"
    assert client.post("/api/v1/exclusions/", {**body, "reason": ""}, format="json").status_code == 400
    assert MaterialExclusion.objects.count() == 0


def test_refresh_restarts_when_exclusions_change_while_calculating(owner, monkeypatch):
    batch, _, _ = seed(owner)
    user = make_user("eng1", Role.ENGINEER, grants=("manage_exclusions",))
    real, calls = persist.load_input, []

    def load_and_change(*args):
        calls.append(1)
        if len(calls) == 2:  # a second user changes the list during the first refresh
            monkeypatch.setattr("apps.planning.refresh.queue_if_outdated", lambda b: None)
            exclusions.add(user, batch, ["OIL"], "code", "OIL", "second")
        return real(*args)

    calls.append(0)
    monkeypatch.setattr(persist, "load_input", load_and_change)
    exclusions.add(user, batch, ["CU"], "code", "CU", "first")
    batch.refresh_from_db()
    assert batch.exclusion_revision == 3
    assert OrderReadiness.objects.get(order_ref="PF01/MO/4").excluded_codes == ["OIL"]


def test_facets(owner, viewer):
    seed(owner)
    body = get(viewer, "plan/facets")
    assert body["groups"] == ["Power", "Unit Substation"] and body["sec_items"] == ["7019/7023"]
    assert "Confirmed" in body["states"] and body["suppliers"] == ["Test Vendor"]
    assert {**queries.facets(SnapshotPointer.get().active), "causes": body["causes"]} == body


def test_no_data_and_signed_out(db, client):
    make_user("view1", Role.VIEWER)
    c = signed_in("view1")
    for path in ("materials", "orders", "shortages", "facets"):
        assert c.get(f"/api/v1/plan/{path}", {"revision": 0}).json()["code"] == "no_data"
        assert client.get(f"/api/v1/plan/{path}", {"revision": 0}).status_code == 401
    assert c.get("/api/v1/exclusions/").json()["active"] == []
