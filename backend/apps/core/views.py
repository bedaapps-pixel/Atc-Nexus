from django.conf import settings
from django.core.cache import cache
from django.db import connection
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.capabilities import Capability
from apps.accounts.permissions import capability_required
from apps.audit.models import AuditEvent
from nexus_engine import rules

from .models import ErrorReport
from .tasks import HEARTBEAT_KEY

BACKUP_ACTION = "system.backup"


class Health(APIView):
    """Liveness for Docker and Nginx. Reports dependency state only, no configuration."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        checks = {"database": _check_db(), "cache": _check_cache()}
        ok = all(v == "ok" for v in checks.values())
        # The worker is reported but does not fail the check: the screens keep working without it.
        worker = _check_worker() if checks["cache"] == "ok" else "unknown"
        return Response({"status": "ok" if ok else "degraded", "version": settings.NEXUS_VERSION, **checks,
                         "worker": worker},
                        status=200 if ok else 503)


def _check_db():
    try:
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
        return "ok"
    except Exception:
        return "unavailable"


def _check_cache():
    try:
        cache.set("health:ping", "1", 5)
        return "ok" if cache.get("health:ping") == "1" else "unavailable"
    except Exception:
        return "unavailable"


def _check_worker():
    if settings.CELERY_TASK_ALWAYS_EAGER:
        return "ok"
    return "ok" if cache.get(HEARTBEAT_KEY) else "unavailable"


class System(APIView):
    """Version, dependency state and the last backup, for the people who run the application."""

    permission_classes = [capability_required(Capability.MANAGE_SETTINGS)]

    def get(self, request):
        cache_state = _check_cache()
        backup = AuditEvent.objects.filter(action=BACKUP_ACTION).first()
        return Response({
            "version": settings.NEXUS_VERSION,
            "rule_version": rules.RULE_VERSION,
            "database": _check_db(),
            "cache": cache_state,
            "worker": _check_worker() if cache_state == "ok" else "unknown",
            "open_errors": ErrorReport.objects.filter(status=ErrorReport.Status.OPEN).count(),
            "last_backup": {"at": backup.at, "name": backup.target_label, "bytes": backup.detail.get("bytes")}
            if backup else None,
        })


class Rules(APIView):
    """Fixed planning rules, read-only for everyone (no role can edit calculation rules)."""

    def get(self, request):
        r = rules
        items = [
            ("Demand quantity", "Components/Real Quantity of the order as exported; never a Bill of Material quantity",
             "C8, C44"),
            ("Eligible MO states", ", ".join(sorted(r.ELIGIBLE_MO_STATES)), "C8–C12"),
            ("Planned material categories", ", ".join(sorted(r.MATERIAL_ROOTS)), "C30–C33"),
            ("Available opening stock",
             "On Hand less QC hold (HM01), never below zero; a missing inventory row means unknown, not zero",
             "C14, C29, C36"),
            ("Incoming supply status", r.READY_STATUS, "C26"),
            ("Incoming supply source location", r.VENDOR_LOCATION, "C26"),
            ("Receipt usable date",
             f"Next day; scheduled on day {r.DEFERRAL_DAY} or later becomes usable on day 1 of the next month",
             "C19–C27"),
            ("Overdue receipts",
             "The open quantity counts once in the snapshot month, without a confirmed date, "
             "so orders that depend on it are Data Issue", "C19–C24, C45"),
            ("Supply control tolerance (both directions)", str(r.SUPPLY_TOLERANCE), "C43 / Q5"),
            ("Allocation order", "Stock, then overdue supply, then dated supply, then uncovered", "C19–C27"),
            ("Demand priority", "Start date, then MO number, then split suffix, then source row", "C16–C18"),
            ("Gap at Start", "Requirement less stock and confirmed receipts usable by the Start date", "A1, A6"),
            ("Monthly shortage",
             "Requirement less stock, overdue credit and receipts usable by the end of the month of need", "A41, A42"),
            ("Purchase required", "What no eligible open supply covers, however late it arrives", "PROC-01"),
            ("Closing balance", "Previous balance plus incoming less demand; may be negative and is carried forward",
             "C3"),
            ("Readiness priority",
             "Data Issue, then Uncovered Shortage, Late Material, Covered by Incoming, Ready Now", "C39"),
            ("Local supplier country", r.LOCAL_COUNTRY.title(), "PROC-01"),
            ("Planning horizon", f"{r.DEFAULT_HORIZON_MONTHS} months (up to {r.MAX_HORIZON_MONTHS})", "Q6"),
        ]
        return Response({"rule_version": r.RULE_VERSION,
                         "rules": [{"name": n, "value": v, "reference": ref} for n, v, ref in items]})
