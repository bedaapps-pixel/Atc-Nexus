"""Approved MO and PCON overlap (C7, A13, A14): who may approve, what is refused, and what changes everywhere."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal

import pytest
from django.db import connection

from apps.accounts.capabilities import Role
from apps.audit.models import AuditEvent
from apps.core.db import consistent_read
from apps.core.exceptions import Conflict
from apps.notifications.models import Notification
from apps.planning import exclusions, overlaps, persist, refresh
from apps.planning.models import (
    DemandLine,
    LedgerEntry,
    MaterialPool,
    OrderReadiness,
    OverlapApproval,
    PoolPeriod,
    SupplyLot,
)
from apps.snapshots.models import Activation, DataIssue, ImportBatch, SnapshotPointer
from nexus_engine import RULE_VERSION
from tests.engine.builders import Fixture

from .conftest import make_user, signed_in
from .planning_seed import publish_fixture

pytestmark = pytest.mark.django_db(transaction=True)
SNAPSHOT, START = date(2026, 12, 1), date(2026, 12, 10)
URL = "/api/v1/plan/overlaps"


def sale(pcon=10, mo=6, snapshot=SNAPSHOT) -> Fixture:
    f = Fixture(snapshot)
    f.order("P/PCON/1", START, ("CU", pcon), ("OIL", 5), so_line="SO1")
    f.order("P/MO/2", START, ("CU", mo), ("TANK", 1), so_line="SO1")
    f.order("P/MO/3", START, ("CU", 3), so_line="SO2")
    return f.on_hand("CU", 12, incoming=0).on_hand("OIL", 5, incoming=0).on_hand("TANK", 1, incoming=0)


@pytest.fixture(autouse=True)
def eager(settings):
    settings.CELERY_TASK_ALWAYS_EAGER = True


@pytest.fixture
def owner(admin):
    return admin


@pytest.fixture
def engineer(db):
    make_user("eng1", Role.ENGINEER, grants=("approve_overlap",))
    return signed_in("eng1")


def lines(client, revision=1, code="CU"):
    body = client.get(URL, {"revision": revision}).json()
    shared = {m["code"]: m for g in body["groups"] for m in g["materials"]}
    return {x["ref"]: x["line"] for x in shared[code]["lines"]}


def go(client, keep="P/MO/2", reduce_="P/PCON/1", quantity="4", revision=1, **extra):
    ids = lines(client, revision)
    body = {"keep": ids.get(keep, keep), "reduce": ids.get(reduce_, reduce_), "quantity": quantity,
            "evidence": "Planning note 7", **extra}
    return client.post(f"{URL}?revision={revision}", body, format="json")


def required() -> dict:
    return {d.order_ref: d.required for d in DemandLine.objects.filter(code="CU")}


def everything(batch) -> dict:
    """All stored results of a batch without their row ids."""
    out = {}
    for model in (MaterialPool, DemandLine, SupplyLot, LedgerEntry, PoolPeriod, OrderReadiness):
        out[model.__name__] = [{k: v for k, v in row.items() if k != "id"}
                               for row in model.objects.filter(batch=batch).order_by("id").values()]
    out["issues"] = list(DataIssue.objects.filter(batch=batch).order_by("id").values_list("code", "message", "row"))
    return out


def test_groups_show_only_what_both_sides_need(owner, engineer):
    publish_fixture(owner, sale().build())
    group, = engineer.get(URL, {"revision": 1}).json()["groups"]
    assert (group["so_line"], group["product_code"]) == ("SO1", "FG-X")
    assert [(o["ref"], o["pcon"]) for o in group["orders"]] == [("P/MO/2", False), ("P/PCON/1", True)]
    material, = group["materials"]
    assert material["code"] == "CU" and {x["ref"]: x["quantity"] for x in material["lines"]} == {
        "P/PCON/1": "10", "P/MO/2": "6"}


def test_a14_approval_changes_every_screen_and_removal_restores_it(owner, engineer):
    batch, _, _ = publish_fixture(owner, sale().build())
    first, summary = everything(batch), ImportBatch.objects.get(pk=batch.pk).summary
    r = go(engineer)
    assert r.status_code == 201, r.content
    assert required() == {"P/PCON/1": 6, "P/MO/2": 6, "P/MO/3": 3}

    pointer = SnapshotPointer.get()
    assert pointer.revision == 2 and pointer.active_id == batch.pk
    assert Activation.objects.get(revision=2).kind == "overlap"
    assert engineer.get(URL, {"revision": 1}).status_code == 409
    material = engineer.get("/api/v1/plan/material", {"revision": 2, "code": "CU", "uom": "KG"}).json()
    assert material["demand_total"] == "15"
    order = engineer.get("/api/v1/plan/order", {"revision": 2, "ref": "P/PCON/1"}).json()
    assert order["overlap_reductions"] == [{"code": "CU", "uom": "KG", "quantity": "4", "keep_ref": "P/MO/2",
                                            "reduce_ref": "P/PCON/1", "evidence": "Planning note 7"}]
    assert Notification.objects.filter(kind="revision", revision=2, user=owner).exists()
    approval, = engineer.get(URL, {"revision": 2}).json()["approvals"]
    assert approval["applied"] and approval["approved_by"] == "Eng1"

    remove = f"{URL}/{r.json()['id']}/remove"
    assert engineer.post(f"{remove}?revision=2", {}, format="json").status_code == 400
    assert engineer.post(f"{remove}?revision=2", {"reason": "Wrong PCON"}, format="json").status_code == 200
    batch.refresh_from_db()
    assert everything(batch) == first and SnapshotPointer.get().revision == 3
    assert {k: v for k, v in batch.summary.items() if k != "rows"} == {k: v for k, v in summary.items() if k != "rows"}
    assert engineer.post(f"{remove}?revision=3", {"reason": "x"}, format="json").json()["code"] == "already_removed"
    assert list(AuditEvent.objects.filter(action__startswith="overlap").order_by("id")
                .values_list("action", flat=True)) == ["overlap.approve", "overlap.remove"]


def test_full_overlap_leaves_the_larger_need(owner, engineer):
    publish_fixture(owner, sale().build())
    assert go(engineer, keep="P/PCON/1", reduce_="P/MO/2", quantity="6").status_code == 201
    assert required() == {"P/PCON/1": 10, "P/MO/2": 0, "P/MO/3": 3}


@pytest.mark.parametrize("change,code", [
    ({"quantity": "6.0000000001"}, "quantity_too_large"), ({"reduce_": "P/MO/2"}, "unknown_line"),
    ({"reduce_": "mo:999"}, "unknown_line"), ({"quantity": "0"}, "invalid"), ({"quantity": "NaN"}, "invalid"),
    ({"evidence": "  "}, "invalid"),
])
def test_refused_approvals_change_nothing(owner, engineer, change, code):
    publish_fixture(owner, sale().build())
    r = go(engineer, **change)
    assert r.status_code == (400 if code == "invalid" else 422) and r.json()["code"] == code
    assert not OverlapApproval.objects.exists() and SnapshotPointer.get().revision == 1


def test_other_sales_and_materials_are_refused(owner, engineer):
    batch, _, _ = publish_fixture(owner, sale().build())
    ids = {(d.order_ref, d.code): d.line_id for d in DemandLine.objects.filter(batch=batch)}
    assert go(engineer, keep=ids["P/MO/3", "CU"], quantity="1").json()["code"] == "no_overlap"
    assert go(engineer, keep=ids["P/MO/2", "TANK"], quantity="1").json()["code"] == "material_differs"


def test_duplicates_chains_and_used_quantity(owner, engineer):
    f = sale()
    f.order("P/MO/4", START, ("CU", 9), so_line="SO1")
    publish_fixture(owner, f.build())
    assert go(engineer).status_code == 201
    assert go(engineer, revision=2, quantity="1").json()["code"] == "already_approved"
    assert go(engineer, revision=2, keep="P/PCON/1", reduce_="P/MO/4", quantity="1").json()["code"] == "chained_overlap"
    assert "At most 6 KG" in go(engineer, revision=2, keep="P/MO/4", quantity="7").json()["message"]
    assert go(engineer, revision=2, keep="P/MO/4", quantity="6").status_code == 201
    assert required()["P/PCON/1"] == 0


def test_only_approvers_change_and_everyone_reads(owner):
    publish_fixture(owner, sale().build())
    make_user("plain", Role.ENGINEER)
    make_user("view", Role.VIEWER)
    for name in ("plain", "view"):
        client = signed_in(name)
        assert client.get(URL, {"revision": 1}).status_code == 200
        assert go(client).status_code == 403
    assert go(signed_in("owner")).status_code == 201


def test_open_preview_stays_publishable_and_previous_numbers_are_not_cached(owner, engineer):
    batch, _, _ = publish_fixture(owner, sale().build())
    preview = ImportBatch.objects.create(snapshot_date=SNAPSHOT, uploaded_by=owner, digest="p", status="preview",
                                         base_revision=1, base_batch=batch, summary=batch.summary)
    batch.rule_version = "older"
    batch.save(update_fields=["rule_version"])
    query = {"revision": 1, "first": 0, "last": 5}
    before = engineer.get("/api/v1/procurement/actions", query).json()
    go(engineer, quantity="6")
    preview.refresh_from_db()
    assert preview.status == "preview" and preview.base_revision == 2
    batch.refresh_from_db()
    assert preview.changes["metrics"]["uncovered_materials"]["active"] == batch.summary["uncovered_materials"]
    assert batch.rule_version == RULE_VERSION
    after = engineer.get("/api/v1/procurement/actions", {**query, "revision": 2}).json()
    quantity = {name: sum(Decimal(x["quantity"]) for x in body["results"] if x["action"] == "purchase" and x["code"] == "CU")
                for name, body in (("before", before), ("after", after))}
    assert quantity == {"before": 7, "after": 1}


def test_an_exclusion_change_meanwhile_restarts_the_calculation(owner, engineer, monkeypatch):
    batch, _, _ = publish_fixture(owner, sale().build())
    real, calls = persist.load_input, []

    def load(*args):
        calls.append(1)
        if len(calls) == 1:
            exclusions.add(owner, batch, ["OIL"], "code", "OIL", "meanwhile")
        return real(*args)

    monkeypatch.setattr(persist, "load_input", load)
    go(engineer)
    batch.refresh_from_db()
    assert batch.exclusion_revision == 2 and batch.overlap_applied == batch.overlap_wanted == 1
    assert OrderReadiness.objects.get(order_ref="P/PCON/1").excluded_codes == ["OIL"]
    assert required()["P/PCON/1"] == 6 and SnapshotPointer.get().revision == 2


def test_a_lost_recalculation_is_finished_later(owner, engineer, monkeypatch):
    batch, _, _ = publish_fixture(owner, sale().build())
    with monkeypatch.context() as m:
        m.setattr(refresh, "queue_if_outdated", lambda b: False)
        assert go(engineer).status_code == 201
    active = engineer.get("/api/v1/snapshots/active").json()
    assert active["overlaps"] == {"applied": 0, "wanted": 1} and active["revision"] == 1
    assert engineer.get("/api/v1/plan/order", {"revision": 1, "ref": "P/PCON/1"}).json()["overlap_reductions"] == []
    assert not engineer.get(URL, {"revision": 1}).json()["approvals"][0]["applied"]
    from apps.planning.tasks import refresh_active
    refresh_active()
    assert required()["P/PCON/1"] == 6


def test_new_data_starts_clean_and_offers_the_approval_again(owner, engineer):
    publish_fixture(owner, sale().build())
    go(engineer)
    publish_fixture(owner, sale(pcon=3, snapshot=date(2026, 12, 2)).build())
    now = DemandLine.objects.filter(batch=SnapshotPointer.get().active, code="CU")
    assert now.get(order_ref="P/PCON/1").required == 3
    body = engineer.get(URL, {"revision": 3}).json()
    assert body["approvals"] == []
    offer, = body["groups"][0]["materials"][0]["suggestions"]
    assert offer["quantity"] == "3" and offer["evidence"] == "Planning note 7"  # the PCON now asks for only 3
    ids = lines(engineer, 3)
    assert (offer["keep"], offer["reduce"]) == (ids["P/MO/2"], ids["P/PCON/1"])
    assert go(engineer, revision=3, quantity="3").status_code == 201
    assert engineer.get(URL, {"revision": 4}).json()["groups"][0]["materials"][0]["suggestions"] == []


def test_removed_approvals_are_not_offered_again(owner, engineer):
    publish_fixture(owner, sale().build())
    pk = go(engineer).json()["id"]
    engineer.post(f"{URL}/{pk}/remove?revision=2", {"reason": "No"}, format="json")
    publish_fixture(owner, sale(snapshot=date(2026, 12, 2)).build())
    assert engineer.get(URL, {"revision": 4}).json()["groups"][0]["materials"][0]["suggestions"] == []


def test_report_notes_name_the_reduction(owner, engineer, settings, tmp_path):
    from openpyxl import load_workbook

    settings.PRIVATE_STORAGE_ROOT = tmp_path
    publish_fixture(owner, sale().build())
    go(engineer)
    export = engineer.post("/api/v1/reports/material-requirements/export?revision=2", {}, format="json").json()
    book = load_workbook(tmp_path / "exports" / f"{export['id']}.xlsx")
    notes = {row[0]: row[1] for row in book["Report Notes"].iter_rows(values_only=True) if row[0]}
    assert notes["Approved overlap"] == "CU: 4 KG of P/PCON/1 already counted in P/MO/2. Planning note 7"
    assert notes["Revision"] == 2


def test_quantities_keep_ten_decimals(owner, engineer):
    publish_fixture(owner, sale().build())
    assert go(engineer, quantity="0.0000000001").status_code == 201
    assert required()["P/PCON/1"] == Decimal("9.9999999999")


def test_a_line_counted_fully_elsewhere_needs_nothing_more(owner, engineer):
    """Its order is not held by the material any more, even with unknown stock, and is no reason to buy earlier."""
    f = Fixture(SNAPSHOT)
    f.order("P/PCON/1", date(2026, 12, 5), ("CU", 6), so_line="SO1")
    f.order("P/MO/2", START, ("CU", 6), so_line="SO1")
    batch, _, _ = publish_fixture(owner, f.build())
    assert OrderReadiness.objects.get(order_ref="P/PCON/1").status == "data_issue"
    assert go(engineer, quantity="6").status_code == 201
    assert OrderReadiness.objects.get(order_ref="P/PCON/1").status == "ready_now"
    assert OrderReadiness.objects.get(order_ref="P/MO/2").status == "data_issue"
    pool = MaterialPool.objects.get(batch=batch, code="CU")
    assert (pool.earliest_start, pool.order_count, pool.line_count) == (START, 1, 1)


def test_data_replaced_during_the_request_takes_no_approval(owner, engineer):
    batch, _, _ = publish_fixture(owner, sale().build())
    ids = lines(engineer)
    newer, _, _ = publish_fixture(owner, sale().build())
    assert SnapshotPointer.get().active_id == newer.pk != batch.pk
    with pytest.raises(Conflict):
        overlaps.approve(owner, batch.pk, ids["P/MO/2"], ids["P/PCON/1"], Decimal(1), "Planning note 7")
    assert not OverlapApproval.objects.exists()


def test_one_answer_never_mixes_old_and_new_numbers(owner):
    batch, _, _ = publish_fixture(owner, sale().build())
    with consistent_read():
        first = DemandLine.objects.filter(batch=batch).count()
        with ThreadPoolExecutor(1) as pool:
            pool.submit(lambda: (DemandLine.objects.filter(batch=batch).delete(), connection.close())).result()
        assert DemandLine.objects.filter(batch=batch).count() == first > 0
    assert not DemandLine.objects.filter(batch=batch).exists()
