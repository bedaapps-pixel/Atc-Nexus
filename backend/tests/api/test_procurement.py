"""Procurement follow-up: engine action lines, grouped and worded, with their follow-up tasks."""

from dataclasses import replace
from datetime import date
from decimal import Decimal
from unittest.mock import patch

import pytest

from apps.accounts.capabilities import Role
from apps.planning.queries import prepare_quietly
from nexus_engine.procurement import material_actions

from tests.engine.builders import Fixture

from .conftest import make_user, signed_in
from .test_planning import DEC1, get, random_fixture, seed

pytestmark = pytest.mark.django_db(transaction=True)
D = Decimal


@pytest.fixture
def owner(db):
    return make_user("owner", Role.SUPER_ADMIN)


@pytest.fixture
def viewer(db):
    make_user("view1", Role.VIEWER)
    return signed_in("view1")


def lines(client, **params):
    return get(client, "procurement/actions", **params)


def scenario():
    f = Fixture(DEC1)
    f.on_hand("CU", 0, incoming=0).on_hand("OIL", 5, "L", incoming=12).on_hand("TAPE", 0, incoming=50)
    f.on_hand("HELD", 10, incoming=0).hold("HELD", 10).on_hand("ODD", 0, incoming=99)
    f.order("P/MO/1", date(2026, 12, 21), ("CU", 30), ("HELD", 4))
    f.order("P/MO/2", date(2026, 12, 10), ("OIL", 9, "L"))
    f.order("P/MO/3", date(2027, 1, 12), ("TAPE", 45), ("ODD", 3))
    f.receipt("OIL", 12, date(2026, 11, 20), "L", po="PO-9", ref="IN/9")
    f.receipt("TAPE", 50, date(2027, 1, 18), po="PO-5", ref="IN/5", country="Germany")
    f.receipt("ODD", 2, date(2027, 1, 4), po="PO-6", ref="IN/6")
    return f


def test_each_action_says_what_happened_and_what_to_do(owner, viewer):
    seed(owner, scenario())
    body = lines(viewer)
    assert body["action_counts"] == {"purchase": 2, "late": 1, "expedite": 1, "qc_review": 1, "verify": 1}
    rows = {(r["action"], r["code"]): r for r in body["results"]}

    buy = rows["purchase", "CU"]
    assert buy["what"] == "30 KG is not covered by stock or any open receipt."
    assert buy["next_step"] == "Buy 30 KG, received by 20 Dec 2026."
    assert buy["target_date"] == "2026-12-20" and buy["supplier"] == "Unassigned" and buy["affected_orders"] == ["P/MO/1"]

    late = rows["late", "OIL"]
    assert late["what"] == "12 L on PO-9 was due 20 Nov 2026, 11 days ago. Orders count on 4 of it."
    assert late["next_step"] == "Get a confirmed delivery date from Test Vendor." and late["days"] == 11
    assert late["earliest_need"] == "2026-12-10" and late["affected_orders"] == ["P/MO/2"]

    sooner = rows["expedite", "TAPE"]
    assert (D(sooner["quantity"]), D(sooner["open_qty"]), sooner["origin"]) == (45, 50, "Import")
    assert sooner["target_date"] == "2027-01-11" and sooner["days"] == 7
    assert sooner["next_step"] == "Ask Test Vendor to deliver by 11 Jan 2027, 7 days earlier."
    assert "4 KG of the shortage" in rows["qc_review", "HELD"]["next_step"]
    assert "Incoming 99" in rows["verify", "ODD"]["what"]


def test_modes_filters_and_groups(owner, viewer):
    seed(owner, scenario())
    by_supplier = lines(viewer)
    assert [(g["label"], g["lines"]) for g in by_supplier["groups"]] == [("Test Vendor", 2), ("Unassigned", 4)]
    only = lines(viewer, group="Test Vendor")
    assert only["count"] == 2 and only["action_counts"] == {"late": 1, "expedite": 1}
    assert only["groups"] == by_supplier["groups"]  # choosing a supplier keeps the list
    by_material = lines(viewer, mode="material", group="HELD|KG")
    assert {r["action"] for r in by_material["results"]} == {"purchase", "qc_review"}
    late = lines(viewer, action="late")
    assert late["count"] == 1 and late["action_counts"] == by_supplier["action_counts"] and len(late["groups"]) == 1
    codes = lambda **kw: [r["code"] for r in lines(viewer, **kw)["results"]]  # noqa: E731
    assert codes(search="po-5") == ["TAPE"] and codes(search="P/MO/2") == ["OIL"] and codes(search="cu") == ["CU"]
    assert codes(origin="Import") == ["TAPE"] and codes(uom="L") == ["OIL"] and codes(supplier="Test Vendor", action="late") == ["OIL"]
    assert codes(sort="-quantity")[0] == "TAPE"
    assert codes(first=2, last=3) == []  # overdue supply is listed in full only from the snapshot month


def test_most_waiting_orders_first_ranks_lines_and_suppliers(owner, viewer):
    """The supplier to call first is the one most orders wait for, not the one with most late receipts."""
    f = Fixture(DEC1)
    for i, code in enumerate(("A", "B", "C")):
        f.on_hand(code, 0, incoming=10).receipt(code, 10, date(2026, 11, 20), po=f"PO-{i}", ref=f"IN/{i}")
    f.receipts[2] = replace(f.receipts[2], supplier="Few")
    f.order("P/MO/1", date(2026, 12, 10), ("A", 1), ("B", 1), ("C", 1)).order("P/MO/2", date(2026, 12, 11), ("C", 1))
    seed(owner, f)
    usual, by_orders = lines(viewer, action="late"), lines(viewer, action="late", sort="-affected_count,code")
    assert [(g["label"], g["lines"], g["orders"]) for g in usual["groups"]] == [("Test Vendor", 2, 1), ("Few", 1, 2)]
    assert [g["label"] for g in by_orders["groups"]] == ["Few", "Test Vendor"] and by_orders["results"][0]["code"] == "C"
    assert [s["supplier"] for s in get(viewer, "plan/overview")["suppliers"]] == ["Few", "Test Vendor"]


def test_lines_reconcile_with_the_engine(owner, viewer):
    _, plan, _ = seed(owner, random_fixture(4))
    for first, last in [(0, 5), (2, 4)]:
        engine = [x for m in material_actions(plan, first, last).values() for x in m.lines]
        ours = lines(viewer, first=first, last=last, page_size=500)["results"]
        assert sorted((x.action, *x.key, x.quantity, x.po or "") for x in engine) == sorted(
            (x["action"], x["code"], x["uom"], D(x["quantity"]), x["po"] or "") for x in ours)


def test_warmed_and_first_read_agree(owner, viewer):
    batch, plan, _ = seed(owner, scenario())
    from django.core.cache import cache

    def screens():
        return [lines(viewer), *(viewer.get(f"/api/v1/plan/{name}?revision=1").json() for name in ("materials", "shortages"))]

    cache.clear()
    first = screens()
    assert screens() == first  # from what the first reader left
    cache.clear()
    prepare_quietly(batch, plan)
    with patch("apps.planning.queries.load_pools", side_effect=AssertionError("not prepared")):
        assert screens() == first


def test_excluded_materials_have_no_actions(owner, viewer, settings):
    settings.CELERY_TASK_ALWAYS_EAGER = True
    seed(owner, scenario())
    signed_in("owner").post("/api/v1/exclusions/", {"codes": ["CU"], "method": "code", "value": "CU", "reason": "Bulk"},
                            format="json")
    assert "CU" not in [r["code"] for r in lines(viewer)["results"]]


def test_one_open_task_per_action_across_publications(owner, viewer):
    seed(owner, scenario())
    row = lines(viewer, action="late")["results"][0]
    body = {"title": "Confirm PO-9", "assignee": owner.pk, "action": "late", "source_key": row["source_key"],
            "material_code": "OIL", "material_uom": "L", "po": "PO-9"}
    made = viewer.post("/api/v1/tasks/", body, format="json")
    assert made.status_code == 201, made.content
    again = viewer.post("/api/v1/tasks/", body, format="json")
    assert again.status_code == 409 and again.json()["code"] == "task_exists"
    seed(owner, scenario())  # new publication: still linked
    task = lines(viewer, action="late")["results"][0]["task"]
    assert task == {"id": made.json()["id"], "assignee": "Owner"}
    done = signed_in("owner").post(f"/api/v1/tasks/{task['id']}/complete", {"holder": owner.pk}, format="json")
    assert done.status_code == 200
    assert lines(viewer, action="late")["results"][0]["task"] is None
    assert viewer.post("/api/v1/tasks/", body, format="json").status_code == 201
