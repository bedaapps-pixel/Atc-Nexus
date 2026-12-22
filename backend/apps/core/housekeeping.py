"""Regular clean-up. Every step only removes what no screen can reach any more, and each can be repeated safely."""

from __future__ import annotations

import logging
import shutil
from datetime import timedelta

from django.db.models import Q
from django.utils import timezone

from apps.accounts.models import UserSession
from apps.planning import refresh
from apps.reporting import services as reports
from apps.snapshots import intake
from apps.snapshots import services as snapshots
from apps.snapshots.models import ImportBatch, ImportFile, SnapshotPointer

from . import monitoring

log = logging.getLogger(__name__)
S = ImportBatch.Status
# Longer than CELERY_TASK_TIME_LIMIT, so a batch that is still being calculated is never touched.
PROCESSING_LIMIT = timedelta(minutes=60)
UNFINISHED_FOLDER = timedelta(hours=24)


def stop_lost_batches() -> int:
    """A worker that was killed leaves its batch "processing"; its owner must be able to upload again."""
    lost = list(ImportBatch.objects.filter(status=S.PROCESSING, created_at__lt=timezone.now() - PROCESSING_LIMIT)
                .values_list("pk", flat=True))
    return ImportBatch.objects.filter(pk__in=lost, status=S.PROCESSING).update(
        status=S.ERROR, stage=ImportBatch.Stage.DONE,
        error="Processing stopped before it finished. Upload the workbooks again.")


def purge_leftovers() -> int:
    """Rows and files of batches that ended, when the purge after them was lost."""
    ended = Q(status__in=(S.EXPIRED, S.DISCARDED, S.STALE, S.ERROR, S.ARCHIVED))
    left = list(ImportBatch.objects.filter(ended, data_purged=False).values_list("pk", flat=True))
    for pk in left:
        snapshots.purge(pk)
    return len(left)


def remove_orphan_folders() -> int:
    """Upload folders that no batch refers to (the server stopped in the middle of an upload)."""
    known = {name.split("/")[0] for name in ImportFile.objects.values_list("storage_name", flat=True)}
    limit = (timezone.now() - UNFINISHED_FOLDER).timestamp()
    gone = [f for f in intake.storage_root().iterdir() if f.is_dir() and f.name not in known and f.stat().st_mtime < limit]
    for folder in gone:
        shutil.rmtree(folder, ignore_errors=True)
    return len(gone)


def remove_expired_sessions() -> int:
    return UserSession.objects.filter(expire_date__lt=timezone.now()).delete()[0]


def finish_readiness_refresh() -> int:
    """Redis keeps no queue on disk: a refresh after an exclusion or overlap change can be lost, or can have failed."""
    batch = SnapshotPointer.get().active
    return int(batch is not None and refresh.queue_if_outdated(batch))


STEPS = {
    "previews expired": snapshots.expire_due_previews,
    "lost batches stopped": stop_lost_batches,
    "batches purged": purge_leftovers,
    "folders removed": remove_orphan_folders,
    "exports removed": reports.purge_old,
    "readiness refreshes queued": finish_readiness_refresh,
    "errors removed": monitoring.purge_old,
    "sessions removed": remove_expired_sessions,
}


def run() -> dict[str, int]:
    """One failing step never stops the others."""
    done = {}
    for name, step in STEPS.items():
        try:
            done[name] = step() or 0
        except Exception:
            log.exception("Housekeeping step failed: %s", name)
    if any(done.values()):
        log.info("Housekeeping: %s", ", ".join(f"{n} {name}" for name, n in done.items() if n))
    return done
