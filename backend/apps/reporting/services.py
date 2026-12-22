"""Workbook generation in the worker, private storage and clean-up."""

from __future__ import annotations

import logging
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.audit.services import record
from apps.snapshots.models import ImportBatch, SnapshotPointer

from . import excel
from .catalog import REPORTS, Report
from .models import ReportExport
from .table import Config, build, read_config

log = logging.getLogger(__name__)
KEEP = timedelta(hours=24)
GIVE_UP = timedelta(minutes=30)
S = ReportExport.Status


def file_path(export: ReportExport) -> Path:
    return settings.PRIVATE_STORAGE_ROOT / "exports" / f"{export.pk}.xlsx"


def request_export(user, report: Report, config: Config, batch: ImportBatch, revision: int, title: str,
                   request=None) -> ReportExport:
    from .tasks import build_export

    export = ReportExport.objects.create(user=user, report=report.id, title=title or report.title,
                                         config=config.as_json(), batch=batch, revision=revision)
    record("report.export", request=request, target_type="report", target_id=report.id, target_label=export.title,
           detail={"revision": revision, **config.as_json()})
    transaction.on_commit(lambda: build_export.delay(str(export.pk)))
    return export


def _usable(export: ReportExport) -> ImportBatch | None:
    batch = ImportBatch.objects.filter(pk=export.batch_id).first()
    return batch if batch and batch.has_data else None


def run(export_id: str) -> None:
    purge_old()
    claimed = ReportExport.objects.filter(pk=export_id, status__in=(S.QUEUED, S.RUNNING)).update(status=S.RUNNING)
    if not claimed:
        return
    export = ReportExport.objects.select_related("user").get(pk=export_id)
    path = file_path(export)
    try:
        report = REPORTS[export.report]
        config = read_config(report, export.config)
        batch = _usable(export)
        pointer = SnapshotPointer.get()
        if batch and pointer.active_id == batch.pk:
            export.revision = pointer.revision  # an overlap approval may have moved it since the request
        table = build(report, config, batch, export.user) if batch else None
        # Checked again after reading: rows of an archived snapshot may be deleted meanwhile.
        after = _usable(export)
        if table is None or after is None or after.overlap_applied != batch.overlap_applied:
            return _fail(export, "This data is no longer available. Refresh and export again.")
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        excel.write(part, report, config, table, batch, export.revision, export.user)
        part.replace(path)
    except Exception:
        log.exception("Export %s failed", export_id)
        path.with_suffix(".part").unlink(missing_ok=True)
        return _fail(export, "The workbook could not be created. Try again.")
    name = "".join(ch for ch in export.title if ch.isalnum() or ch in " -&_()").strip() or report.title
    export.filename = f"{name} {batch.snapshot_date:%Y-%m-%d} R{export.revision}.xlsx"
    export.record_count, export.status, export.finished_at = len(table.rows), S.DONE, timezone.now()
    export.save(update_fields=["filename", "revision", "record_count", "status", "finished_at"])


def _fail(export: ReportExport, message: str) -> None:
    export.status, export.error, export.finished_at = S.FAILED, message, timezone.now()
    export.save(update_fields=["status", "error", "finished_at"])


def current(export: ReportExport) -> ReportExport:
    """A lost worker must not leave an export waiting for ever."""
    if export.status in (S.QUEUED, S.RUNNING) and export.created_at < timezone.now() - GIVE_UP:
        _fail(export, "The workbook took too long. Try again.")
    return export


def purge_old() -> int:
    old = list(ReportExport.objects.filter(created_at__lt=timezone.now() - KEEP))
    for export in old:
        file_path(export).unlink(missing_ok=True)
        export.delete()
    return len(old)
