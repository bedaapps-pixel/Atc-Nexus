"""Receive a submission: file checks, digests, private storage, batch creation."""

from __future__ import annotations

import hashlib
import shutil
import uuid
import zipfile
from datetime import date
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.core.exceptions import BusinessRuleError

from .models import ImportBatch, ImportFile, SnapshotPointer

MAX_FILES = 5
MIN_FILES = 4
MAX_FILE_BYTES = 32 * 1024 * 1024
MAX_EXPANDED_BYTES = 300 * 1024 * 1024


def storage_root() -> Path:
    root = Path(settings.PRIVATE_STORAGE_ROOT) / "imports"
    root.mkdir(parents=True, exist_ok=True)
    return root


def plant_today() -> date:
    return timezone.localdate()  # TIME_ZONE is Asia/Riyadh


def _display_name(name: str) -> str:
    name = Path(name or "").name.strip() or "workbook.xlsx"
    return "".join(ch for ch in name if ch.isprintable())[:200]


def _check_workbook(upload, name: str) -> str:
    """Returns the SHA-256 digest; raises on anything that is not a safe .xlsx within limits."""
    if not name.lower().endswith(".xlsx"):
        raise BusinessRuleError(f"{name}: only .xlsx workbooks are accepted.", code="file_type")
    if upload.size > MAX_FILE_BYTES:
        raise BusinessRuleError(f"{name}: larger than 32 MiB.", code="file_too_large")
    digest = hashlib.sha256()
    upload.seek(0)
    for chunk in upload.chunks():
        digest.update(chunk)
    upload.seek(0)
    try:
        with zipfile.ZipFile(upload) as zf:
            expanded = sum(info.file_size for info in zf.infolist())
            if "xl/workbook.xml" not in zf.namelist():
                raise BusinessRuleError(f"{name}: not an Excel workbook.", code="file_type")
    except zipfile.BadZipFile:
        raise BusinessRuleError(f"{name}: not a valid .xlsx file.", code="file_type")
    finally:
        upload.seek(0)
    if expanded >= MAX_EXPANDED_BYTES:
        raise BusinessRuleError(f"{name}: expands to 300 MiB or more.", code="file_too_large")
    return digest.hexdigest()


def batch_digest(file_digests: list[str]) -> str:
    return hashlib.sha256("\n".join(sorted(file_digests)).encode()).hexdigest()


def check_against_active(snapshot_date: date, digest: str, pointer: SnapshotPointer):
    active = pointer.active
    if active is None:
        return
    if snapshot_date < active.snapshot_date:
        raise BusinessRuleError(
            f"The Snapshot Date {snapshot_date:%d %b %Y} is older than the active data ({active.snapshot_date:%d %b %Y}).",
            code="older_snapshot")
    if digest == active.digest and snapshot_date == active.snapshot_date:  # another date is a correction
        raise BusinessRuleError("These workbooks are identical to the active data.", code="duplicate_submission")


def create_batch(*, user, uploads: list, snapshot_date: date) -> ImportBatch:
    if not MIN_FILES <= len(uploads) <= MAX_FILES:
        raise BusinessRuleError(
            "Select the four Odoo workbooks together (MO, inventory, QC hold, incoming), plus the optional "
            "classification reference.", code="file_count")
    if snapshot_date > plant_today():
        raise BusinessRuleError("The Snapshot Date cannot be in the future.", code="future_snapshot")

    checked: list[tuple[object, str, str]] = []
    names: set[str] = set()
    digests: set[str] = set()
    for upload in uploads:
        name = _display_name(upload.name)
        if name.lower() in names:
            raise BusinessRuleError(f"Two files are named {name}.", code="duplicate_file")
        digest = _check_workbook(upload, name)
        if digest in digests:
            raise BusinessRuleError(f"{name} is the same file as another one in this submission.",
                                    code="duplicate_file")
        names.add(name.lower())
        digests.add(digest)
        checked.append((upload, name, digest))

    digest = batch_digest([d for _, _, d in checked])
    check_against_active(snapshot_date, digest, SnapshotPointer.get())

    folder_name = uuid.uuid4().hex
    folder = storage_root() / folder_name
    folder.mkdir(mode=0o700)
    try:
        with transaction.atomic():
            batch = ImportBatch.objects.create(snapshot_date=snapshot_date, uploaded_by=user, digest=digest)
            for index, (upload, name, file_digest) in enumerate(checked, start=1):
                stored = f"{folder_name}/{index}.xlsx"  # never the user's file name on disk
                with open(storage_root() / stored, "wb") as out:
                    for chunk in upload.chunks():
                        out.write(chunk)
                ImportFile.objects.create(batch=batch, filename=name, sha256=file_digest, size=upload.size,
                                          storage_name=stored)
    except Exception:
        shutil.rmtree(folder, ignore_errors=True)
        raise
    return batch


def delete_files(batch: ImportBatch):
    folders = {Path(f.storage_name).parts[0] for f in batch.files.all() if f.storage_name}
    for folder in folders:
        shutil.rmtree(storage_root() / folder, ignore_errors=True)
