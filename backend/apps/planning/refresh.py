"""Bring the stored results of a batch up to date after a Global exclusion or an overlap approval changed.

Exclusions only re-assess readiness. An overlap approval changes demand, so every result is replaced and the active
data gets a new revision.
"""

from __future__ import annotations

import logging

from django.db import transaction

from apps.notifications import services as notify
from apps.snapshots.models import Activation, DataIssue, ImportBatch, SnapshotPointer
from nexus_engine import RULE_VERSION
from nexus_engine.allocation import AllocationPlan, allocate
from nexus_engine.model import MaterialKey, SnapshotInput
from nexus_engine.procurement import MaterialActions, material_actions
from nexus_engine.readiness import Assessment, assess

from . import exclusions, persist, queries
from .models import RESULT_MODELS, ExclusionState, OrderReadiness, OverlapApproval

log = logging.getLogger(__name__)


def calculate(snap: SnapshotInput, excluded: frozenset[str]
              ) -> tuple[AllocationPlan, Assessment, dict[MaterialKey, MaterialActions]]:
    plan = allocate(snap)
    assessment = assess(plan, exclusions=excluded, classification=snap.classification)
    return plan, assessment, material_actions(plan, 0, persist.ACTION_MONTHS - 1, excluded)


def queue_if_outdated(batch: ImportBatch) -> bool:
    """Queue a refresh when the results stand for other exclusions or overlap approvals than the current ones."""
    if batch.exclusion_revision == ExclusionState.get().revision and batch.overlap_applied == batch.overlap_wanted:
        return False
    from .tasks import refresh_readiness

    transaction.on_commit(lambda: refresh_readiness.delay(batch.pk))
    return True


def run(batch_id: int) -> None:
    """Calculate from the stored sources, then swap the results in one transaction. Starts again when something
    changed meanwhile."""
    while True:
        before = ImportBatch.objects.get(pk=batch_id)
        revision, codes = exclusions.current()
        full = before.overlap_applied != before.overlap_wanted
        if not before.has_data or (not full and before.exclusion_revision == revision):
            return
        plan, assessment, actions = calculate(persist.load_input(batch_id, before.snapshot_date), codes)
        with transaction.atomic():
            # The same order everywhere: pointer, exclusions, batch.
            pointer = SnapshotPointer.get(lock=True) if full else None
            state = ExclusionState.get(lock=True)
            batch = ImportBatch.objects.select_for_update().get(pk=batch_id)
            if state.revision != revision or not batch.has_data or any(
                    getattr(batch, f) != getattr(before, f)
                    for f in ("exclusion_revision", "overlap_wanted", "overlap_applied")):
                continue
            batch.exclusion_revision = revision
            if full:
                _replace_results(batch, plan, assessment, actions)
                if pointer.active_id == batch.pk:
                    _new_revision(pointer, batch)
            else:
                OrderReadiness.objects.filter(batch_id=batch_id).delete()
                persist.save_readiness(batch_id, assessment, batch.snapshot_date, revision)
                batch.summary = {**batch.summary, **persist.readiness_summary(assessment, actions)}
            batch.save(update_fields=["exclusion_revision", "overlap_applied", "rule_version", "summary"])
        if full:
            queries.prepare_quietly(batch, plan)
        return


def _replace_results(batch: ImportBatch, plan, assessment, actions) -> None:
    persist.purge_batch_rows(batch.pk, RESULT_MODELS)
    rows = persist.save_results(batch.pk, plan, assessment, batch.exclusion_revision)
    DataIssue.objects.filter(batch=batch, stage="engine").delete()
    persist.save_issues(batch.pk, "engine", persist.engine_issues(plan))
    batch.summary = {**batch.summary, **persist.build_summary(plan, assessment, actions),
                     "rows": {**batch.summary.get("rows", {}), **rows}}
    batch.overlap_applied = batch.overlap_wanted
    batch.rule_version = RULE_VERSION


def _new_revision(pointer: SnapshotPointer, batch: ImportBatch) -> None:
    """Open screens must notice that the numbers moved. Open previews stay valid: no newer workbooks were published."""
    from apps.snapshots.services import compare

    previous = pointer.revision
    last = max(OverlapApproval.objects.filter(batch=batch).select_related("created_by", "removed_by"),
               key=lambda a: a.until or a.since)
    actor = last.removed_by or last.created_by
    pointer.activate(batch, actor, Activation.Kind.OVERLAP)
    for preview in ImportBatch.objects.select_for_update().filter(
            status=ImportBatch.Status.PREVIEW, base_revision=previous, base_batch=batch):
        preview.base_revision = pointer.revision
        preview.changes = compare(preview, preview.summary, batch)
        preview.save(update_fields=["base_revision", "changes"])
    notify.new_revision(actor, pointer.revision, "Planning numbers changed: an MO and PCON overlap approval was "
                                                 f"{'removed' if last.removed_by else 'added'}")
