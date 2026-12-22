"""Record search, purchase order and supplier receipts, favorites, last missing material and quick filters."""

from datetime import date
from decimal import Decimal

import pytest

from apps.accounts.capabilities import Role
from apps.favorites.models import Favorite
from apps.reporting.models import SavedReport
from tests.engine.builders import Fixture

from .conftest import make_user, signed_in
from .test_planning import DEC1, get, random_fixture, scenario, seed

pytestmark = pytest.mark.django_db(transaction=True)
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


def found(client, term) -> dict:
    return {g["kind"]: g for g in get(client, "plan/search", q=term)["groups"]}


# ------------------------------------------------------------------ search


def test_search_covers_every_record_type(owner, viewer):
    seed(owner)
    labels = lambda term, kind, key="ref": [r[key] for r in found(viewer, term)[kind]["results"]]  # noqa: E731
    assert labels("cab", "material", "code") == ["CAB"]
    assert labels("spare/1", "material", "code") == ["SPARE/1"]  # in stock only
    assert labels("mo/3", "order") == ["PF01/MO/3"]
    assert labels("po-8", "po") == ["PO-8"]
    assert labels("test ven", "supplier") == ["Test Vendor"]
    assert labels("s-1", "so_line") == ["S-1"]
    assert labels("7019", "sec_item") == ["7019/7023"]
    assert found(viewer, "S-1")["so_line"]["results"][0]["note"] == "2 open orders"
    assert get(viewer, "plan/search", q="c")["groups"] == [] == get(viewer, "plan/search", q="zzz")["groups"]


def test_search_ranks_exact_then_prefix_and_limits_each_group(owner, viewer):
    f = Fixture(DEC1)
    codes = ["XCU", "CU-9", "CU", "CU-1", "ACU", "BCU", "CCU"]
    for c in codes:
        f.on_hand(c, 0, incoming=0)
    f.order("P/MO/1", date(2026, 12, 10), *[(c, 1) for c in codes])
    seed(owner, f)
    group = found(viewer, "cu")["material"]
    assert [r["code"] for r in group["results"]] == ["CU", "CU-1", "CU-9", "ACU", "BCU"] and group["more"]


def test_search_text_is_literal(owner, viewer):
    seed(owner)
    assert get(viewer, "plan/search", q="%%")["groups"] == [] == get(viewer, "plan/search", q="__")["groups"]


# ------------------------------------------------------------------ receipts of a PO or supplier


def test_receipts_of_a_purchase_order_and_supplier(owner, viewer):
    seed(owner)
    body = get(viewer, "plan/receipts", po="PO-9")
    assert body["count"] == 1
    line = body["lines"][0]
    assert (line["code"], line["overdue"], line["planned"], line["opens"]) == ("OIL", True, True, True)
    assert D(line["open_qty"]) == 12 and D(line["allocated"]) == 4
    assert [x["po"] for x in get(viewer, "plan/receipts", supplier="Test Vendor")["lines"]] == ["PO-9", "PO-8", "PO-7"]
    assert viewer.get("/api/v1/plan/receipts", {"revision": 1, "po": "NOPE"}).status_code == 404
    assert viewer.get("/api/v1/plan/receipts", {"revision": 1}).status_code == 400
    assert viewer.get("/api/v1/plan/receipts", {"revision": 9, "po": "PO-9"}).status_code == 409


# ------------------------------------------------------------------ last missing material


def test_last_missing_material_describes_the_blocker(owner, viewer):
    seed(owner)
    rows = {r["ref"]: r["last_missing"] for r in get(viewer, "plan/orders", one_blocker=1)["results"]}
    parent = rows["PF01/MO/1"]  # blocked by its child order's copper
    assert (parent["code"], parent["uom"], parent["kind"], parent["expected"]) == ("CU", "KG", "shortage", None)
    assert D(parent["required"]) == D(parent["missing"]) == 30 and parent["reasons"]
    assert "last_missing" not in get(viewer, "plan/orders")["results"][0]


def test_last_missing_separates_late_supply_and_uncertain_data(owner, viewer):
    f = Fixture(DEC1)
    f.on_hand("LATE", 10, incoming=20).on_hand("NEED", 0, incoming=0)
    f.order("P/MO/1", date(2026, 12, 10), ("LATE", 25)).order("P/MO/2", date(2026, 12, 10), ("GHOST", 3))
    f.order("P/MO/3", date(2026, 12, 10), ("NEED", 4), ("NEED", 5))
    f.receipt("LATE", 20, date(2026, 12, 20), po="PO-1", ref="IN/1")
    seed(owner, f)
    rows = {r["ref"]: r["last_missing"] for r in get(viewer, "plan/orders", one_blocker=1)["results"]}
    assert {k: v["kind"] for k, v in rows.items()} == {"P/MO/1": "timing", "P/MO/2": "uncertain", "P/MO/3": "shortage"}
    assert (D(rows["P/MO/1"]["required"]), D(rows["P/MO/1"]["missing"])) == (25, 15) and rows["P/MO/1"]["expected"]
    assert rows["P/MO/2"]["missing"] is None and rows["P/MO/2"]["expected"] is None  # unknown is never zero
    assert D(rows["P/MO/3"]["missing"]) == 9


@pytest.mark.parametrize("seed_value", [1, 4, 8])
def test_last_missing_agrees_with_the_order_detail(owner, viewer, seed_value):
    seed(owner, random_fixture(seed_value))
    for r in get(viewer, "plan/orders", one_blocker=1)["results"]:
        m = r["last_missing"]
        lines = [x for x in get(viewer, "plan/order", ref=r["ref"])["lines"] if (x["code"], x["uom"]) == (m["code"], m["uom"])]
        assert D(m["required"]) == sum(D(x["required"]) for x in lines)
        assert m["status"] in {x["status"] for x in lines}
        assert m["kind"] != "uncertain" or m["missing"] is None


def test_last_missing_is_unknown_when_supply_does_not_agree(owner, viewer):
    f = Fixture(DEC1)
    f.on_hand("ODD", 0, incoming=99)
    f.order("P/MO/1", date(2026, 12, 10), ("ODD", 4))
    f.receipt("ODD", 5, date(2026, 12, 20), po="PO-1", ref="IN/1")
    seed(owner, f)
    m = get(viewer, "plan/orders", one_blocker=1)["results"][0]["last_missing"]
    assert m["kind"] == "uncertain" and m["missing"] is None and D(m["required"]) == 4 and m["reasons"]


# ------------------------------------------------------------------ quick filters


def test_quick_filter_counts_equal_their_lists(owner, viewer):
    f = scenario()
    f.receipt("CAB", 5, date(2026, 12, 7), "M", po="PO-W", ref="IN/W")  # last day of the week
    f.receipt("CU", 5, date(2026, 12, 8), po="PO-X", ref="IN/X")
    seed(owner, f)
    body = get(viewer, "plan/overview")
    assert [r["code"] for r in get(viewer, "plan/materials", flag="due_week")["results"]] == ["CAB"]
    assert body["due_week"] == 1
    assert body["held"] == get(viewer, "plan/materials", flag="held")["count"] == 1
    assert body["one_blocker"] == get(viewer, "plan/orders", one_blocker=1)["count"]
    assert body["overdue_receipts"] == get(viewer, "procurement/actions", action="late")["count"]


def test_explained_balance_shows_allocation(owner, viewer):
    seed(owner)
    e = get(viewer, "plan/material/period", code="CAB", uom="M", start="2026-12-01")
    line = e["demand_lines"][0]
    assert (D(line["required"]), D(line["stock"]), D(line["uncovered"])) == (60, 60, 0)
    jan = get(viewer, "plan/material/period", code="CAB", uom="M", start="2027-01-01")
    assert sum(D(r["allocated"]) for r in jan["receipt_lines"]) == sum(D(d["dated"]) for d in jan["demand_lines"])


# ------------------------------------------------------------------ favorites


def put(client, **body):
    return client.put("/api/v1/favorites/", body, format="json")


def test_favorites_are_personal_and_repeatable(owner, viewer):
    seed(owner)
    make_user("view2", Role.VIEWER)
    for _ in range(2):
        assert put(viewer, kind="material", key="CAB", uom="M", on=True).status_code == 200
    put(viewer, kind="order", key="PF01/MO/1", on=True)
    put(viewer, kind="report", key="shortages", on=True)
    r = put(viewer, kind="material", key="GONE", uom="M", on=True)
    rows = {x["key"]: x for x in r.json()["results"]}
    assert list(rows) == ["GONE", "shortages", "PF01/MO/1", "CAB"]
    assert not rows["GONE"]["available"] and rows["CAB"]["available"] and rows["shortages"]["label"] == "Shortage Analysis"
    assert rows["PF01/MO/1"]["status"] == "uncovered_shortage"
    assert signed_in("view2").get("/api/v1/favorites/").json()["results"] == []
    put(viewer, kind="order", key="PF01/MO/1", on=False)
    assert put(viewer, kind="order", key="PF01/MO/1", on=False).status_code == 200
    assert Favorite.objects.count() == 3


def test_favorite_reports_must_exist_and_belong_to_the_user(owner, viewer):
    other = SavedReport.objects.create(user=owner, report="shortages", name="Mine", config={})
    assert put(viewer, kind="saved_report", key=str(other.pk), on=True).status_code == 400
    assert put(viewer, kind="report", key="nope", on=True).status_code == 400
    assert put(viewer, kind="material", key="CAB", on=True).status_code == 400
    assert put(viewer, kind="order", key="X", uom="M", on=True).status_code == 400
    boss = signed_in("owner")
    assert put(boss, kind="saved_report", key=str(other.pk), on=True).json()["results"][0]["label"] == "Mine"
    other.delete()
    assert boss.get("/api/v1/favorites/").json()["results"] == []  # nothing dangling is shown
