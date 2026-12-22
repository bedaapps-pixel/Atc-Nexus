"""Publish an engine fixture directly, without workbooks."""

from apps.planning import exclusions, persist
from apps.snapshots.models import DataIssue, ImportBatch, SnapshotPointer
from nexus_engine import RULE_VERSION
from nexus_engine.allocation import allocate
from nexus_engine.procurement import material_actions
from nexus_engine.readiness import assess


def publish_fixture(user, snap):
    plan = allocate(snap)
    revision, codes = exclusions.current()
    assessment = assess(plan, exclusions=codes, classification=snap.classification)
    pointer = SnapshotPointer.get()
    batch = ImportBatch.objects.create(
        snapshot_date=snap.snapshot_date, uploaded_by=user, digest=f"fixture-{pointer.revision}", status="published",
        stage="done", rule_version=RULE_VERSION, revision=pointer.revision + 1, exclusion_revision=revision,
        summary=persist.build_summary(plan, assessment, material_actions(plan, 0, 5, codes)))
    persist.save_sources(batch.pk, snap)
    persist.save_results(batch.pk, plan, assessment, revision)
    DataIssue.objects.bulk_create([DataIssue(
        batch=batch, stage="engine", severity=i["severity"], role=i.get("role") or "", row=i.get("row"),
        code=i["code"], message=i["message"], material_code=i.get("material_code") or "",
        order_ref=i.get("order_ref") or "") for i in persist.engine_issues(plan)])
    pointer.active, pointer.revision = batch, pointer.revision + 1
    pointer.save()
    return batch, plan, assessment
