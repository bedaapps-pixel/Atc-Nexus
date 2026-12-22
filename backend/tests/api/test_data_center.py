"""Data Center: upload, validation, isolated calculation, preview, atomic publish, retention, restore (I02–I04)."""

from datetime import timedelta
from pathlib import Path

import pytest
from django.utils import timezone

from apps.accounts.capabilities import Role
from apps.audit.models import AuditEvent
from apps.planning import refresh
from apps.planning.models import DemandLine, LedgerEntry, MaterialPool, OrderReadiness
from apps.snapshots import services
from apps.snapshots.models import Activation, ImportBatch, SnapshotPointer
from tests.ingest.synthetic import write_annex_d

from .conftest import make_user, signed_in

pytestmark = pytest.mark.django_db(transaction=True)
DATE = "2026-12-01"


@pytest.fixture(autouse=True)
def private_storage(settings, tmp_path):
    settings.PRIVATE_STORAGE_ROOT = tmp_path / "private"
    settings.CELERY_TASK_ALWAYS_EAGER = True
    return settings.PRIVATE_STORAGE_ROOT


@pytest.fixture
def publisher(db):
    make_user("pub1", Role.ENGINEER, grants=("publish_data",))
    return signed_in("pub1")


@pytest.fixture
def owner_client(db):
    make_user("owner", Role.SUPER_ADMIN)
    return signed_in("owner")


_counter = iter(range(10_000))


def upload(client, tmp_path, snapshot_date=DATE, files=None, **kw):
    folder = tmp_path / f"set{next(_counter)}"
    paths = files if files is not None else write_annex_d(folder, **kw)
    handles = [open(p, "rb") for p in paths]
    try:
        return client.post("/api/v1/imports/", {"snapshot_date": snapshot_date, "files": handles}, format="multipart")
    finally:
        for h in handles:
            h.close()


def preview(client, tmp_path, **kw):
    r = upload(client, tmp_path, **kw)
    assert r.status_code == 202, r.content
    detail = client.get(f"/api/v1/imports/{r.json()['id']}").json()
    assert detail["status"] == "preview", detail
    return detail


def publish(client, batch_id, revision=None):
    if revision is None:
        revision = SnapshotPointer.get().revision
    return client.post(f"/api/v1/imports/{batch_id}/publish", {"expected_revision": revision}, format="json")


# ------------------------------------------------------------------ upload and preview


def test_upload_validates_calculates_in_isolation_and_previews(publisher, tmp_path, private_storage):
    detail = preview(publisher, tmp_path)
    assert {f["role"] for f in detail["files"]} == {"mo", "stock", "hm01", "transfer", "classification"}
    assert all(f["row_count"] for f in detail["files"])
    assert detail["summary"]["orders_active"] == 2
    assert detail["summary"]["readiness"]["ready_now"] + detail["summary"]["readiness"].get("covered_by_incoming", 0) >= 1
    assert detail["changes"] == {"first_publication": True}
    assert detail["can_publish"] is True
    assert detail["base_revision"] == 0
    stored = sorted(p.name for p in Path(private_storage, "imports").rglob("*.xlsx"))
    assert stored == ["1.xlsx", "2.xlsx", "3.xlsx", "4.xlsx", "5.xlsx"]  # never the user's file names
    # nothing is active until publish
    active = publisher.get("/api/v1/snapshots/active").json()
    assert active == {"revision": 0, "changed_at": None, "batch": None, "exclusions": {"applied": None, "wanted": 1},
                      "overlaps": {"applied": None, "wanted": None}}
    assert MaterialPool.objects.filter(batch_id=detail["id"]).count() == 1  # pools exist only for demanded materials


def test_publish_activates_atomically_and_is_audited(publisher, owner_client, tmp_path):
    detail = preview(publisher, tmp_path)
    r = publish(publisher, detail["id"], 0)
    assert r.status_code == 200 and r.json()["revision"] == 1
    active = publisher.get("/api/v1/snapshots/active").json()
    assert active["revision"] == 1 and active["batch"]["id"] == detail["id"]
    assert active["batch"]["snapshot_date"] == DATE
    event = AuditEvent.objects.get(action="data.publish")
    assert event.detail["revision"] == 1 and len(event.detail["files"]) == 5
    assert Activation.objects.get().kind == "publish"
    told = owner_client.get("/api/v1/notifications/").json()["results"]
    assert [(n["kind"], n["revision"]) for n in told] == [("revision", 1)]
    assert publisher.get("/api/v1/notifications/").json()["results"] == []  # published it themselves


def test_rejected_submissions(publisher, tmp_path):
    folder = tmp_path / "base"
    files = write_annex_d(folder)
    assert upload(publisher, tmp_path, files=files[:3]).json()["code"] == "file_count"
    bad = tmp_path / "notes.txt"
    bad.write_text("x")
    assert upload(publisher, tmp_path, files=files[:4] + [bad]).json()["code"] == "file_type"
    fake = tmp_path / "fake.xlsx"
    fake.write_text("not a zip")
    assert upload(publisher, tmp_path, files=files[:4] + [fake]).json()["code"] == "file_type"
    copy = tmp_path / "copy.xlsx"
    copy.write_bytes(files[0].read_bytes())
    assert upload(publisher, tmp_path, files=files[:4] + [copy]).json()["code"] == "duplicate_file"
    tomorrow = (timezone.localdate() + timedelta(days=1)).isoformat()
    assert upload(publisher, tmp_path, snapshot_date=tomorrow).json()["code"] == "future_snapshot"

    detail = preview(publisher, tmp_path, files=files)
    assert publish(publisher, detail["id"]).status_code == 200
    r = upload(publisher, tmp_path, files=files)
    assert r.status_code == 422 and r.json()["code"] == "duplicate_submission"
    # the same workbooks with another date are a correction, not a repetition
    corrected = preview(publisher, tmp_path, files=files, snapshot_date="2026-12-02")
    publisher.post(f"/api/v1/imports/{corrected['id']}/discard")
    r = upload(publisher, tmp_path, snapshot_date="2026-11-30", variant=4)
    assert r.status_code == 422 and r.json()["code"] == "older_snapshot"
    # a different batch with the same date is allowed
    assert upload(publisher, tmp_path, variant=5).status_code == 202


def test_failed_validation_keeps_active_data(publisher, tmp_path, private_storage):
    first = preview(publisher, tmp_path)
    publish(publisher, first["id"])
    r = upload(publisher, tmp_path, include_hold=False, variant=2)
    assert r.status_code == 202
    detail = publisher.get(f"/api/v1/imports/{r.json()['id']}").json()
    assert detail["status"] == "failed"
    assert any(i["code"] == "stock_pair" and i["severity"] == "critical" for i in detail["issue_summary"])
    issues = publisher.get(f"/api/v1/imports/{detail['id']}/issues", {"severity": "critical"}).json()
    assert issues["count"] >= 1
    assert publish(publisher, detail["id"]).json()["code"] == "invalid_state"
    assert SnapshotPointer.get().active_id == first["id"]
    remaining = list(Path(private_storage, "imports").glob("*/*.xlsx"))
    assert len(remaining) == 5  # the failed batch's files are deleted; the published batch's are kept


def test_formula_is_rejected_with_row_numbers(publisher, tmp_path):
    r = upload(publisher, tmp_path, formula=True)
    issues = publisher.get(f"/api/v1/imports/{r.json()['id']}/issues").json()["results"]
    formula = [i for i in issues if i["code"] == "formula"]
    assert formula and formula[0]["row"] == 2 and formula[0]["role"] == "mo"


def test_permissions_and_preview_binding(publisher, tmp_path):
    make_user("view1", Role.VIEWER)
    make_user("eng2", Role.ENGINEER)
    make_user("pub2", Role.ENGINEER, grants=("publish_data",))
    assert upload(signed_in("view1"), tmp_path).status_code == 403
    assert upload(signed_in("eng2"), tmp_path).status_code == 403
    detail = preview(publisher, tmp_path)
    other = signed_in("pub2")
    r = publish(other, detail["id"])
    assert r.status_code == 422 and r.json()["code"] == "not_owner"
    assert other.get(f"/api/v1/imports/{detail['id']}").json()["can_publish"] is False
    assert signed_in("view1").get("/api/v1/snapshots/active").status_code == 200


def test_expired_preview_cannot_be_published(publisher, tmp_path):
    detail = preview(publisher, tmp_path)
    ImportBatch.objects.filter(pk=detail["id"]).update(preview_expires_at=timezone.now() - timedelta(seconds=1))
    assert publisher.get(f"/api/v1/imports/{detail['id']}").json()["status"] == "expired"
    assert publish(publisher, detail["id"]).json()["code"] == "invalid_state"
    assert DemandLine.objects.filter(batch_id=detail["id"]).count() == 0  # purged


def test_abandoned_previews_are_expired_by_the_next_upload(publisher, tmp_path):
    old = preview(publisher, tmp_path, variant=1)
    ImportBatch.objects.filter(pk=old["id"]).update(preview_expires_at=timezone.now() - timedelta(minutes=1))
    preview(publisher, tmp_path, variant=2)
    old_batch = ImportBatch.objects.get(pk=old["id"])
    assert old_batch.status == "expired" and old_batch.data_purged
    assert MaterialPool.objects.filter(batch=old_batch).count() == 0


def test_i02_stale_preview_and_stale_reads_are_refused(publisher, tmp_path):
    a = preview(publisher, tmp_path, variant=1)
    b = preview(publisher, tmp_path, variant=2)
    assert publish(publisher, b["id"], 0).status_code == 200
    r = publish(publisher, a["id"], 1)
    assert r.status_code == 409 and r.json()["code"] == "stale_revision"
    assert ImportBatch.objects.get(pk=a["id"]).status == "stale"
    c = preview(publisher, tmp_path, variant=3)
    r = publish(publisher, c["id"], 0)  # client still shows revision 0
    assert r.status_code == 409 and SnapshotPointer.get().revision == 1
    assert ImportBatch.objects.get(pk=c["id"]).status == "preview"  # the preview itself is still current
    # reads bound to an old revision are refused, never mixed
    assert publisher.get("/api/v1/quality/summary", {"revision": 1}).status_code == 200
    assert publisher.get("/api/v1/quality/", {"revision": 0}).json()["code"] == "stale_revision"
    assert publisher.get("/api/v1/quality/").status_code == 400


def test_i03_retention_restore_and_atomic_failure(publisher, owner_client, tmp_path, monkeypatch):
    ids = []
    for n in range(1, 12):
        detail = preview(publisher, tmp_path, variant=n)
        assert publish(publisher, detail["id"]).status_code == 200
        ids.append(detail["id"])
    assert SnapshotPointer.get().revision == 11
    assert ImportBatch.objects.filter(status="published").count() == 10
    oldest = ImportBatch.objects.get(pk=ids[0])
    assert oldest.status == "archived" and oldest.data_purged
    assert DemandLine.objects.filter(batch_id=ids[0]).count() == 0

    history = owner_client.get("/api/v1/snapshots/").json()
    assert len([b for b in history["results"] if b["restorable"]]) == 9
    target = ids[3]
    assert publisher.post(f"/api/v1/snapshots/{target}/restore", {"expected_revision": 11},
                          format="json").status_code == 403
    assert owner_client.post(f"/api/v1/snapshots/{target}/restore", {"expected_revision": 10},
                             format="json").json()["code"] == "stale_revision"
    r = owner_client.post(f"/api/v1/snapshots/{target}/restore", {"expected_revision": 11}, format="json")
    assert r.status_code == 200
    pointer = SnapshotPointer.get()
    assert pointer.revision == 12 and pointer.active_id == target
    assert ImportBatch.objects.filter(status="published").count() == 10  # no new history slot
    assert Activation.objects.get(revision=12).kind == "restore"
    assert owner_client.post(f"/api/v1/snapshots/{ids[0]}/restore", {"expected_revision": 12},
                             format="json").json()["code"] == "not_restorable"
    assert AuditEvent.objects.filter(action="data.restore").count() == 1

    # an injected failure during publication leaves everything as it was
    detail = preview(publisher, tmp_path, variant=40)
    monkeypatch.setattr(services, "apply_retention", lambda pointer: (_ for _ in ()).throw(RuntimeError("disk")))
    with pytest.raises(RuntimeError):
        publish(publisher, detail["id"])
    pointer = SnapshotPointer.get()
    assert pointer.revision == 12 and pointer.active_id == target
    assert ImportBatch.objects.get(pk=detail["id"]).status == "preview"
    assert not Activation.objects.filter(revision=13).exists()


def test_i04_missing_code_then_correction(publisher, tmp_path):
    bad = preview(publisher, tmp_path, d54=True)
    order = OrderReadiness.objects.get(batch_id=bad["id"], order_ref="P/MO/00002")
    assert order.status == "data_issue" and order.issue_count == 1
    assert any("row" in r for r in order.reasons)
    # the valid RM-01 line of the same order still allocates
    line = DemandLine.objects.get(batch_id=bad["id"], order_ref="P/MO/00002", code="RM-01")
    assert line.stock + line.overdue + line.dated + line.uncovered == line.required
    assert LedgerEntry.objects.filter(batch_id=bad["id"], line_id=line.line_id).exists()
    assert publish(publisher, bad["id"]).status_code == 200
    quality = publisher.get("/api/v1/quality/", {"revision": 1, "code": "line_issue"}).json()
    assert quality["count"] == 1 and quality["results"][0]["order_ref"] == "P/MO/00002"

    fixed = preview(publisher, tmp_path, d54=False)
    order = OrderReadiness.objects.get(batch_id=fixed["id"], order_ref="P/MO/00002")
    assert order.status != "data_issue" and order.issue_count == 0
    assert fixed["changes"]["orders_status_changed"] == 1
    assert publish(publisher, fixed["id"]).status_code == 200
    assert publisher.get("/api/v1/quality/", {"revision": 2, "code": "line_issue"}).json()["count"] == 0


def test_classification_is_reused_when_omitted(publisher, tmp_path):
    first = preview(publisher, tmp_path)
    publish(publisher, first["id"])
    second = preview(publisher, tmp_path, include_classification=False, variant=7)
    assert second["summary"]["classification"] == "reused"
    assert second["classification_source"] == first["id"]
    assert len(second["files"]) == 4
    order = OrderReadiness.objects.get(batch_id=second["id"], order_ref="P/MO/00002")
    assert order.sec_item == "TEST-01"


def test_a_reused_classification_never_replaces_a_newer_one(publisher, tmp_path, monkeypatch):
    publish(publisher, preview(publisher, tmp_path)["id"])
    newer = preview(publisher, tmp_path, variant=8)["id"]
    allocate = refresh.allocate

    def meanwhile(snapshot):  # someone publishes while this batch is being calculated
        monkeypatch.setattr(refresh, "allocate", allocate)
        assert publish(publisher, newer).status_code == 200
        return allocate(snapshot)
    monkeypatch.setattr(refresh, "allocate", meanwhile)
    late = preview(publisher, tmp_path, include_classification=False, variant=9)
    r = publish(publisher, late["id"])
    assert r.status_code == 409 and r.json()["code"] == "stale_revision"
    assert SnapshotPointer.get().active_id == newer


def test_processing_error_leaves_no_partial_rows(publisher, tmp_path, monkeypatch):
    from apps.planning import persist

    def boom(*args, **kwargs):
        raise RuntimeError("simulated crash")

    monkeypatch.setattr(persist, "save_results", boom)
    r = upload(publisher, tmp_path)
    batch = ImportBatch.objects.get(pk=r.json()["id"])
    assert batch.status == "error" and "simulated crash" in batch.error
    assert MaterialPool.objects.filter(batch=batch).count() == 0
    assert SnapshotPointer.get().active is None


def test_discard_purges_preview(publisher, tmp_path):
    detail = preview(publisher, tmp_path)
    r = publisher.post(f"/api/v1/imports/{detail['id']}/discard")
    assert r.status_code == 200 and r.json()["status"] == "discarded"
    batch = ImportBatch.objects.get(pk=detail["id"])
    assert batch.data_purged
    assert MaterialPool.objects.filter(batch=batch).count() == 0
