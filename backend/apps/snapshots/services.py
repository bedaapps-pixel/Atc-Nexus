"""Batch lifecycle: process (validate + calculate in isolation), publish, restore, retention."""

from __future__ import annotations

import logging
import time
from datetime import timedelta

from django.db import connection, transaction
from django.utils import timezone

from apps.audit.services import record
from apps.core.exceptions import BusinessRuleError, Conflict
from apps.notifications import services as notify
from apps.planning import exclusions, persist, queries
from nexus_engine import RULE_VERSION
from nexus_engine.allocation import allocate
from nexus_engine.ingest.workbooks import parse_batch
from nexus_engine.procurement import material_actions
from nexus_engine.readiness import assess

from . import intake
from .models import Activation, DataIssue, ImportBatch, SnapshotPointer

log = logging.getLogger(__name__)

PREVIEW_TTL = timedelta(hours=1)
RETAINED_PUBLICATIONS = 10
ACTION_MONTHS = 6
S = ImportBatch.Status


# ------------------------------------------------------------------ processing (Celery)


def _save_issues(batch: ImportBatch, stage: str, issues: list[dict]):
    DataIssue.objects.bulk_create(
        [DataIssue(batch=batch, stage=stage, severity=i["severity"], role=i.get("role") or "",
                   row=i.get("row"), column=i.get("column") or "", code=i["code"], message=i["message"],
                   material_code=(i.get("material_code") or "")[:120], material_uom=(i.get("material_uom") or "")[:60],
                   order_ref=(i.get("order_ref") or "")[:80])
         for i in issues], batch_size=2000)


def _stage(batch: ImportBatch, stage: str):
    batch.stage = stage
    batch.save(update_fields=["stage"])


def process_batch(batch_id: int) -> None:
    """Validate and calculate a batch without touching the active data."""
    batch = ImportBatch.objects.select_related("uploaded_by").get(pk=batch_id)
    if batch.status != S.PROCESSING:
        return
    timings: dict[str, float] = {}
    try:
        _stage(batch, ImportBatch.Stage.VALIDATING)
        pointer = SnapshotPointer.get()
        active = pointer.active
        files = list(batch.files.all())
        previous = None
        if active is not None and active.has_data:
            previous = persist.load_classification(active.pk)
        t0 = time.perf_counter()
        result = parse_batch([(f.filename, intake.storage_root() / f.storage_name) for f in files],
                             batch.snapshot_date, previous_classification=previous)
        timings["parse"] = round(time.perf_counter() - t0, 2)
        for f in files:
            role = next((r for r, name in result.roles.items() if name == f.filename), "")
            f.role = role
            f.row_count = result.row_counts.get(role)
            f.save(update_fields=["role", "row_count"])
        _save_issues(batch, "validation", [i.__dict__ for i in result.issues])
        has_classification = any(f.role == "classification" for f in files)
        if not result.ok:
            batch.status = S.FAILED
            batch.stage = ImportBatch.Stage.DONE
            batch.summary = {"critical": len(result.critical), "warnings": len(result.issues) - len(result.critical)}
            batch.durations = timings
            batch.save(update_fields=["status", "stage", "summary", "durations"])
            intake.delete_files(batch)
            return

        _stage(batch, ImportBatch.Stage.CALCULATING)
        t0 = time.perf_counter()
        snap = result.snapshot
        plan = allocate(snap)
        excl_revision, excluded = exclusions.current()
        assessment = assess(plan, exclusions=excluded, classification=snap.classification)
        actions = material_actions(plan, 0, ACTION_MONTHS - 1, excluded)
        timings["calculate"] = round(time.perf_counter() - t0, 2)

        _stage(batch, ImportBatch.Stage.SAVING)
        t0 = time.perf_counter()
        with transaction.atomic():
            rows = persist.save_sources(batch.pk, snap)
            rows.update(persist.save_results(batch.pk, plan, assessment, excl_revision))
            _save_issues(batch, "engine", persist.engine_issues(plan))
        timings["save"] = round(time.perf_counter() - t0, 2)

        summary = persist.build_summary(plan, assessment, actions)
        summary["rows"] = rows
        summary["warnings"] = len(result.issues)
        summary["classification"] = "submitted" if has_classification else ("reused" if previous else "none")

        if has_classification:
            pointer = SnapshotPointer.get()
        # Otherwise the reference came from the data that was active at the start. If someone published since,
        # this preview must be refused as stale instead of bringing the older reference back.
        batch.base_revision = pointer.revision
        batch.base_batch = pointer.active
        if not has_classification and previous:
            batch.classification_source = active
        batch.summary = summary
        batch.exclusion_revision = excl_revision
        batch.changes = compare(batch, summary, pointer.active)
        batch.rule_version = RULE_VERSION
        batch.durations = timings
        batch.status = S.PREVIEW
        batch.stage = ImportBatch.Stage.DONE
        batch.preview_expires_at = timezone.now() + PREVIEW_TTL
        with transaction.atomic():
            # Housekeeping may have given this batch up while it waited in the queue; its rows go with it then.
            if not ImportBatch.objects.select_for_update().filter(pk=batch_id, status=S.PROCESSING).exists():
                raise RuntimeError("The batch was stopped before its calculation finished.")
            batch.save()
    except Exception as exc:  # unexpected failure: keep the active data, report on the batch
        log.exception("Processing batch %s failed", batch_id)
        persist.purge_batch_rows(batch_id)
        ImportBatch.objects.filter(pk=batch_id).update(status=S.ERROR, stage=ImportBatch.Stage.DONE,
                                                       error=f"{type(exc).__name__}: {exc}"[:2000],
                                                       durations=timings)
        intake.delete_files(batch)
        return
    try:
        queries.warm_actions(batch, plan)
    except Exception:  # only a speed-up: the first reader calculates instead
        log.warning("Could not warm action cache for batch %s", batch_id, exc_info=True)


def compare(batch: ImportBatch, summary: dict, active: ImportBatch | None) -> dict:
    """What publishing would change compared with the active data."""
    if active is None or not active.has_data:
        return {"first_publication": True}
    old = active.summary or {}
    keys = ["orders_active", "pools", "pools_unknown_stock", "pools_unresolved", "pools_supply_flags",
            "demand_lines", "line_issues", "uncovered_materials", "action_materials_6m"]
    metrics = {k: {"active": old.get(k), "proposed": summary.get(k)} for k in keys}
    statuses = sorted(set(old.get("readiness", {})) | set(summary.get("readiness", {})))
    readiness = {s: {"active": old.get("readiness", {}).get(s, 0), "proposed": summary["readiness"].get(s, 0)}
                 for s in statuses}
    with connection.cursor() as cur:
        cur.execute(
            """
            SELECT
              COUNT(*) FILTER (WHERE a.order_ref IS NOT NULL AND b.order_ref IS NOT NULL AND a.status <> b.status),
              COUNT(*) FILTER (WHERE a.order_ref IS NULL),
              COUNT(*) FILTER (WHERE b.order_ref IS NULL)
            FROM (SELECT order_ref, status FROM planning_orderreadiness WHERE batch_id = %s AND exclusion_revision = %s) a
            FULL OUTER JOIN
                 (SELECT order_ref, status FROM planning_orderreadiness WHERE batch_id = %s AND exclusion_revision = %s) b
            ON a.order_ref = b.order_ref
            """,
            [active.pk, active.exclusion_revision, batch.pk, batch.exclusion_revision],
        )
        changed, added, removed = cur.fetchone()
    return {
        "first_publication": False,
        "active_snapshot_date": active.snapshot_date.isoformat(),
        "metrics": metrics,
        "readiness": readiness,
        "orders_status_changed": changed,
        "orders_added": added,
        "orders_removed": removed,
    }


# ------------------------------------------------------------------ preview housekeeping


def refresh_state(batch: ImportBatch) -> ImportBatch:
    """Expire an old preview lazily, on read."""
    if batch.status == S.PREVIEW and batch.preview_expires_at and batch.preview_expires_at <= timezone.now():
        # Conditional: a publication that finishes at the same moment must win.
        if ImportBatch.objects.filter(pk=batch.pk, status=S.PREVIEW).update(status=S.EXPIRED):
            batch.status = S.EXPIRED
            transaction.on_commit(lambda: _schedule_purge(batch.pk))
        else:
            batch.refresh_from_db(fields=["status"])
    return batch


def expire_due_previews() -> int:
    """Expire every preview past its hour so abandoned previews do not keep their rows."""
    due = list(ImportBatch.objects.filter(status=S.PREVIEW, preview_expires_at__lte=timezone.now()))
    for batch in due:
        refresh_state(batch)
    return len(due)


def _schedule_purge(batch_id: int):
    from .tasks import purge_batch

    purge_batch.delay(batch_id)


def purge(batch_id: int):
    """Drop rows and files of a batch that will never be read again (status row and issues stay)."""
    batch = ImportBatch.objects.get(pk=batch_id)
    if batch.status in (S.PREVIEW, S.PROCESSING, S.PUBLISHED) or batch.data_purged:
        return
    pointer = SnapshotPointer.get()
    if pointer.active_id == batch_id:
        return
    persist.purge_batch_rows(batch_id)
    intake.delete_files(batch)
    ImportBatch.objects.filter(pk=batch_id).update(data_purged=True)


@transaction.atomic
def discard(batch_id: int, user, request=None) -> ImportBatch:
    batch = ImportBatch.objects.select_for_update().get(pk=batch_id)  # a publication may be finishing
    if batch.uploaded_by_id != user.pk:
        raise BusinessRuleError("Only the person who uploaded this batch can discard it.", code="not_owner")
    if batch.status not in (S.PREVIEW, S.FAILED, S.ERROR, S.STALE, S.EXPIRED):
        raise BusinessRuleError("This batch cannot be discarded.", code="invalid_state")
    batch.status = S.DISCARDED
    batch.save(update_fields=["status"])
    record("data.discard", request=request, target=batch, target_label=f"Batch {batch.pk}")
    transaction.on_commit(lambda: _schedule_purge(batch.pk))
    return batch


# ------------------------------------------------------------------ publish and restore


def publish(batch_id: int, user, expected_revision: int, request=None) -> ImportBatch:
    """Atomic activation: lock the pointer, re-verify, move it, bump the revision, audit, apply retention.

    Refusals that change the batch (expired, stale) are committed before the error is raised.
    """
    error: Exception | None = None
    archived: list[int] = []
    with transaction.atomic():
        pointer = SnapshotPointer.get(lock=True)
        batch = ImportBatch.objects.select_for_update().get(pk=batch_id)
        refresh_state(batch)
        if batch.uploaded_by_id != user.pk:
            error = BusinessRuleError("A preview can only be published by the person who uploaded it.",
                                      code="not_owner")
        elif not user.has_capability("publish_data"):
            error = BusinessRuleError("You do not have permission to publish data.", code="permission_denied")
        elif batch.status == S.STALE:
            error = Conflict("Newer data was published after this preview. Upload the workbooks again.",
                             code="stale_revision")
        elif batch.status != S.PREVIEW:
            error = BusinessRuleError(
                f"This batch is {batch.get_status_display().lower()} and cannot be published.", code="invalid_state")
        elif batch.base_revision != pointer.revision:
            batch.status = S.STALE
            batch.save(update_fields=["status"])
            transaction.on_commit(lambda: _schedule_purge(batch.pk))
            error = Conflict(f"Newer data was published (revision {pointer.revision}). Upload the workbooks again.",
                             code="stale_revision")
        elif pointer.revision != expected_revision:
            # The client is showing an older revision; the preview itself is still current.
            error = Conflict(f"The active data changed to revision {pointer.revision}. Refresh, then review again.",
                             code="stale_revision")
        if error is None:
            intake.check_against_active(batch.snapshot_date, batch.digest, pointer)
            pointer.revision += 1
            pointer.active = batch
            pointer.changed_at = timezone.now()
            pointer.save()
            batch.status = S.PUBLISHED
            batch.revision = pointer.revision
            batch.published_at = pointer.changed_at
            batch.published_by = user
            batch.preview_expires_at = None
            batch.save()
            Activation.objects.create(revision=pointer.revision, batch=batch, kind=Activation.Kind.PUBLISH,
                                      actor=user)
            record("data.publish", request=request, actor=user, target=batch,
                   target_label=f"Revision {pointer.revision} — {batch.snapshot_date:%d %b %Y}",
                   detail={"revision": pointer.revision, "snapshot_date": batch.snapshot_date.isoformat(),
                           "files": [{"role": f.role, "name": f.filename, "rows": f.row_count, "sha256": f.sha256}
                                     for f in batch.files.all()]})
            notify.new_revision(user, pointer.revision,
                                f"New planning data was published: snapshot {batch.snapshot_date:%d %b %Y}")
            archived = apply_retention(pointer)
            _supersede_open_previews(pointer.revision)
            exclusions.refresh_if_outdated(batch)
            for batch_pk in archived:
                transaction.on_commit(lambda pk=batch_pk: _schedule_purge(pk))
    if error is not None:
        raise error
    return batch


def apply_retention(pointer: SnapshotPointer) -> list[int]:
    """Keep the ten latest publications. The active batch is never archived."""
    published = list(ImportBatch.objects.filter(status=S.PUBLISHED).order_by("-revision")
                     .values_list("pk", flat=True))
    beyond = [pk for pk in published[RETAINED_PUBLICATIONS:] if pk != pointer.active_id]
    if beyond:
        ImportBatch.objects.filter(pk__in=beyond).update(status=S.ARCHIVED)
    return beyond


def _supersede_open_previews(revision: int):
    stale = list(ImportBatch.objects.filter(status=S.PREVIEW, base_revision__lt=revision).values_list("pk", flat=True))
    if stale:
        ImportBatch.objects.filter(pk__in=stale).update(status=S.STALE)
        for pk in stale:
            transaction.on_commit(lambda pk=pk: _schedule_purge(pk))


def restore(batch_id: int, user, expected_revision: int, request=None) -> ImportBatch:
    """Point back to a retained publication. New data revision, no new history slot."""
    with transaction.atomic():
        pointer = SnapshotPointer.get(lock=True)
        if not user.has_capability("restore_snapshots"):
            raise BusinessRuleError("Only a Super Admin can restore data.", code="permission_denied")
        if pointer.revision != expected_revision:
            raise Conflict(f"The active data changed (revision {pointer.revision}). Refresh and try again.",
                           code="stale_revision")
        batch = ImportBatch.objects.select_for_update().get(pk=batch_id)
        if batch.status != S.PUBLISHED or batch.data_purged:
            raise BusinessRuleError("Only one of the ten retained publications can be restored.",
                                    code="not_restorable")
        if pointer.active_id == batch.pk:
            raise BusinessRuleError("This publication is already active.", code="already_active")
        previous = pointer.active
        pointer.revision += 1
        pointer.active = batch
        pointer.changed_at = timezone.now()
        pointer.save()
        Activation.objects.create(revision=pointer.revision, batch=batch, kind=Activation.Kind.RESTORE, actor=user)
        record("data.restore", request=request, actor=user, target=batch,
               target_label=f"Revision {batch.revision} — {batch.snapshot_date:%d %b %Y}",
               detail={"new_revision": pointer.revision, "restored_publication": batch.revision,
                       "replaced_publication": previous.revision if previous else None})
        notify.new_revision(user, pointer.revision,
                            f"Earlier planning data was restored: snapshot {batch.snapshot_date:%d %b %Y}")
        _supersede_open_previews(pointer.revision)
        exclusions.refresh_if_outdated(batch)
    return batch
