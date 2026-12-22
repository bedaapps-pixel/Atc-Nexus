"""Transfer comparison (C35, A43): advice only, with the effect on both orders and their parents."""

from datetime import date

import pytest

from apps.accounts.capabilities import Role
from apps.planning import exclusions
from apps.planning.models import DemandLine
from tests.engine.builders import Fixture

from .conftest import make_user, signed_in
from .planning_seed import publish_fixture
from .test_overlaps import everything

pytestmark = pytest.mark.django_db(transaction=True)
SNAPSHOT = date(2026, 12, 1)


@pytest.fixture
def viewer(db):
    make_user("viewer1", Role.VIEWER)
    return signed_in("viewer1")


def a43() -> Fixture:
    f = Fixture(SNAPSHOT)
    f.order("P/MO/001", date(2026, 12, 5), ("COPPER", 100), ("STEEL", 50))
    f.order("P/MO/002", date(2026, 12, 9), ("COPPER", 100))
    return f.on_hand("COPPER", 100, incoming=0).on_hand("STEEL", 0, incoming=0)


def ids() -> dict:
    return {(d.order_ref, d.code): d.line_id for d in DemandLine.objects.all()}


def compare(client, donor, recipient, quantity, revision=1):
    return client.get("/api/v1/plan/transfer/compare", {"revision": revision, "donor": donor, "recipient": recipient,
                                                        "quantity": quantity})


def test_a43_shows_both_orders_and_stores_nothing(admin, viewer):
    batch, _, _ = publish_fixture(admin, a43().build())
    before, line = everything(batch), ids()
    r = compare(viewer, line["P/MO/001", "COPPER"], line["P/MO/002", "COPPER"], 100)
    assert r.status_code == 200, r.content
    recipient, donor = r.json()["impacts"]
    assert (recipient["ref"], recipient["role"], recipient["before"]["status"], recipient["after"]["status"]) == (
        "P/MO/002", "recipient", "uncovered_shortage", "ready_now")
    assert recipient["after"]["ready_date"] == "2026-12-01"
    assert donor["before"]["status"] == donor["after"]["status"] == "uncovered_shortage"
    change, = donor["lines"]
    assert (change["before"]["uncovered"], change["after"]["uncovered"]) == ("0", "100")
    assert everything(batch) == before


def test_suggestions_come_from_orders_that_wait_anyway(admin, viewer):
    f = Fixture(SNAPSHOT)
    f.order("P/MO/1", date(2026, 12, 3), ("CU", 5), ("NONE", 1))
    f.order("P/MO/2", date(2026, 12, 4), ("CU", 5))
    f.order("P/MO/3", date(2026, 12, 5), ("CU", 2), ("NONE", 1))
    f.order("P/MO/4", date(2026, 12, 6), ("CU", 4))
    f.on_hand("CU", 12, incoming=0).on_hand("NONE", 0, incoming=0)
    publish_fixture(admin, f.build())
    query = {"revision": 1, "ref": "P/MO/4"}
    material, = viewer.get("/api/v1/plan/transfer/options", query).json()["materials"]
    assert material["need"] == "4" and material["donor_count"] == 2
    # A full cover comes first, then the latest Start.
    assert [(d["ref"], d["quantity"]) for d in material["donors"]] == [("P/MO/1", "4"), ("P/MO/3", "2")]
    everyone, = viewer.get("/api/v1/plan/transfer/options", {**query, "all": "1"}).json()["materials"]
    assert [(d["ref"], d["waits_for_other"]) for d in everyone["donors"]] == [
        ("P/MO/2", False), ("P/MO/1", True), ("P/MO/3", True)]
    found, = viewer.get("/api/v1/plan/transfer/options", {**query, "all": "1", "search": "mo/2"}).json()["materials"]
    assert found["donor_count"] == 1
    assert viewer.get("/api/v1/plan/transfer/options", {**query, "ref": "nope"}).status_code == 404


def test_the_parent_order_moves_with_its_child(admin, viewer):
    f = Fixture(SNAPSHOT)
    f.order("P/MO/1", date(2026, 12, 3), ("CU", 5), ("NONE", 1))
    f.order("P/MO/2", date(2026, 12, 8), ("CORE", 1, "PC", "Semi-FG / Core"), ("OIL", 1), so_line="S1")
    f.order("P/MO/3", date(2026, 12, 6), ("CU", 5), so_line="S1", source="P/MO/2", product="[CORE] Core",
            category="Semi-FG / Core")
    f.on_hand("CU", 5, incoming=0).on_hand("NONE", 0, incoming=0).on_hand("OIL", 1, incoming=0)
    _, _, assessment = publish_fixture(admin, f.build())
    assert assessment.children_of == {"P/MO/2": ["P/MO/3"]}
    line = ids()
    body = compare(viewer, line["P/MO/1", "CU"], line["P/MO/3", "CU"], 5).json()
    parent = next(x for x in body["impacts"] if x["ref"] == "P/MO/2")
    assert parent["role"] == "other" and parent["before"]["status"] == "uncovered_shortage"
    assert parent["after"]["status"] == "ready_now"
    material, = viewer.get("/api/v1/plan/transfer/options", {"revision": 1, "ref": "P/MO/2"}).json()["materials"]
    assert material["order_ref"] == "P/MO/3" and material["donors"][0]["ref"] == "P/MO/1"


@pytest.mark.parametrize("quantity,status", [(101, 422), (0, 400), ("x", 400)])
def test_impossible_comparisons_are_refused(admin, viewer, quantity, status):
    publish_fixture(admin, a43().build())
    line = ids()
    assert compare(viewer, line["P/MO/001", "COPPER"], line["P/MO/002", "COPPER"], quantity).status_code == status
    assert compare(viewer, line["P/MO/001", "STEEL"], line["P/MO/002", "COPPER"], 1).json()["code"] == "invalid_transfer"
    assert compare(viewer, line["P/MO/001", "COPPER"], line["P/MO/002", "COPPER"], 1, revision=9).status_code == 409


def test_an_exclusion_that_is_still_being_applied_is_no_effect_of_the_transfer(admin, viewer):
    f = Fixture(SNAPSHOT)
    f.order("P/MO/1", date(2026, 12, 3), ("CU", 5))
    f.order("P/MO/2", date(2026, 12, 8), ("CU", 5), ("STEEL", 1))
    f.on_hand("CU", 5, incoming=5).on_hand("STEEL", 0, incoming=0).receipt("CU", 5, date(2026, 12, 12))
    batch, _, _ = publish_fixture(admin, f.build())
    exclusions.add(admin, batch, ["STEEL"], "code", "STEEL", "bulk")
    line = ids()
    body = compare(viewer, line["P/MO/1", "CU"], line["P/MO/2", "CU"], 1).json()
    recipient = body["impacts"][0]
    assert recipient["before"]["status"] == recipient["after"]["status"] == "late_material"


def test_a_parent_without_a_start_is_listed_last(admin, viewer):
    f = Fixture(SNAPSHOT)
    f.order("P/MO/1", date(2026, 12, 3), ("CU", 5), ("NONE", 1))
    f.order("P/MO/2", None, ("CORE", 1, "PC", "Semi-FG / Core"), so_line="S1")
    f.order("P/MO/3", date(2026, 12, 6), ("CU", 5), so_line="S1", source="P/MO/2", product="[CORE] Core",
            category="Semi-FG / Core")
    f.order("P/MO/4", date(2026, 12, 8), ("CORE", 1, "PC", "Semi-FG / Core"), so_line="S2")
    f.order("P/MO/5", date(2026, 12, 2), ("CU", 5), so_line="S2", source="P/MO/4", product="[CORE] Core",
            category="Semi-FG / Core")
    f.on_hand("CU", 10, incoming=0).on_hand("NONE", 0, incoming=0)
    publish_fixture(admin, f.build())
    line = ids()
    r = compare(viewer, line["P/MO/5", "CU"], line["P/MO/3", "CU"], 5)
    assert r.status_code == 200, r.content
    assert [x["ref"] for x in r.json()["impacts"]] == ["P/MO/3", "P/MO/5", "P/MO/4", "P/MO/2"]
