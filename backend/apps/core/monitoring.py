"""Error monitoring that stays on the server.

Whatever the application logs at error level is collected: failed requests, background jobs, clean-up steps, imports
and exports. The browser adds its own failures through the API. Equal failures share one report with a count.

A report never holds request bodies, search terms, headers, cookies or the values of variables. The text of an
exception is kept, without the lines in which PostgreSQL quotes the row it refused.
"""

from __future__ import annotations

import hashlib
import logging
import re
import threading
import time
import traceback
from datetime import timedelta
from pathlib import Path

from django.apps import apps
from django.conf import settings
from django.db import connection, transaction
from django.db.models import Q
from django.utils import timezone

TRACE_CHARS = 8000
PAUSE_SECONDS = 60
KEEP_RESOLVED = timedelta(days=30)
KEEP = timedelta(days=90)

# Up to the end of that exception, because a quoted value can have lines of its own.
_QUOTED_ROW = re.compile(r"^(?:DETAIL|CONTEXT|LINE \d+):.*?(?=^The above exception|^During handling|\Z)",
                         re.MULTILINE | re.DOTALL)
_busy = threading.local()
_paused_until = 0.0


def generic(text: str) -> str:
    """The same failure on another record is the same failure. React numbers its own errors, so those stay apart."""
    return re.sub(r"(?<!\d)(?<!React error #)\d+", "#", text)


def _clean(text: str) -> str:
    return _QUOTED_ROW.sub("", text).replace("\x00", "")  # PostgreSQL stores no zero bytes


def report(*, source: str, kind: str, message: str, trace: str = "", location: str = "", same: str | None = None,
           context: dict | None = None):
    """Adds one occurrence. `same` is what makes two of them equal, besides source and kind: the place by default."""
    from apps.notifications import services as notify

    from .models import ErrorReport

    S = ErrorReport.Status
    kind, now = kind[:100], timezone.now()
    key = "\n".join((source, kind, location if same is None else same))
    latest = {"message": _clean(message).strip()[:1000], "trace": _clean(trace)[-TRACE_CHARS:],
              "context": {k: _clean(v) for k, v in (context or {}).items() if v}, "version": settings.NEXUS_VERSION,
              "location": location[:300], "last_seen": now}
    with transaction.atomic():
        row, created = ErrorReport.objects.select_for_update().get_or_create(
            fingerprint=hashlib.sha256(key.encode()).hexdigest(),
            defaults={"source": source, "kind": kind, "first_seen": now, **latest})
        returned = row.status == S.RESOLVED
        if not created:
            for field, value in latest.items():
                setattr(row, field, value)
            row.count += 1
            row.status, row.resolved_by, row.resolved_at = S.OPEN, None, None
            row.save()
        if created or returned:
            notify.system_error(row, returned=returned)
    return row


def _location(tb) -> str:
    """The innermost place in our own code, or else the innermost place."""
    frames = traceback.extract_tb(tb)
    root = Path(settings.BASE_DIR)
    ours = [f for f in frames if Path(f.filename).is_relative_to(root)]
    if not frames:
        return ""
    last = (ours or frames)[-1]
    name = Path(last.filename)
    return f"{name.relative_to(root) if ours else name.name}, {last.name}"


def _request_context(request) -> dict:
    user = getattr(request, "user", None)
    return {"method": request.method, "path": request.path, "user": getattr(user, "username", "")}


def _describe(record: logging.LogRecord) -> dict:
    request, job = getattr(record, "request", None), getattr(record, "data", None)
    context = _request_context(request) if request is not None else {}
    if isinstance(job, dict):  # Celery's own report of a failed job; its text repeats the arguments
        context["job"] = job.get("name")
    else:
        context["log"] = record.getMessage()[:500]
    if record.exc_info and record.exc_info[1] is not None:
        kind, exc, tb = record.exc_info
        return {"kind": kind.__name__, "message": str(exc), "location": _location(tb), "context": context,
                "trace": "".join(traceback.format_exception(kind, exc, tb))}
    place = generic(request.path) if request is not None else f"{record.name}, {record.funcName}"
    return {"kind": record.levelname.title(), "message": record.getMessage(), "location": place, "context": context,
            "same": f"{place}\n{record.msg}"}


class ErrorCollector(logging.Handler):
    """Never lets a failure of its own reach the code that logged. The console keeps the full log either way."""

    def __init__(self, source: str = "server"):
        super().__init__(level=logging.ERROR)
        self.source = source

    def emit(self, record):
        global _paused_until
        # Refused host names and the like are the caller's doing, not a failure of the application.
        if record.name.startswith("django.security") or not apps.ready:
            return
        if getattr(_busy, "on", False) or time.monotonic() < _paused_until:
            return
        if connection.in_atomic_block and connection.needs_rollback:
            return
        _busy.on = True
        try:
            if not connection.in_atomic_block:
                connection.close_if_unusable_or_obsolete()  # the failure may be a lost connection
            report(source=self.source, **_describe(record))
        except Exception:
            # Most likely the database is down: do not make every failing request wait for it twice.
            _paused_until = time.monotonic() + PAUSE_SECONDS
            self.handleError(record)
        finally:
            _busy.on = False


def purge_old() -> int:
    from .models import ErrorReport

    now = timezone.now()
    old = Q(last_seen__lt=now - KEEP) | Q(status=ErrorReport.Status.RESOLVED, last_seen__lt=now - KEEP_RESOLVED)
    return ErrorReport.objects.filter(old).delete()[0]
