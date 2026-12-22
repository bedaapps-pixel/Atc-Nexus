from django.conf import settings
from django.core.cache import cache
from django.db import connection
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from nexus_engine import rules

from .tasks import HEARTBEAT_KEY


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


class Rules(APIView):
    """Fixed planning rules, read-only for everyone (no role can edit calculation rules)."""

    def get(self, request):
        r = rules
        items = [
            ("Eligible MO states", ", ".join(sorted(r.ELIGIBLE_MO_STATES)), "C8–C12"),
            ("Planned material categories", ", ".join(sorted(r.MATERIAL_ROOTS)), "C30–C33"),
            ("Incoming supply status", r.READY_STATUS, "C26"),
            ("Incoming supply source location", r.VENDOR_LOCATION, "C26"),
            ("Receipt usable date",
             f"Next day; scheduled on day {r.DEFERRAL_DAY} or later becomes usable on day 1 of the next month",
             "C19–C27"),
            ("Supply control tolerance (both directions)", str(r.SUPPLY_TOLERANCE), "C43 / Q5"),
            ("Allocation order", "Stock, then overdue supply, then dated supply, then uncovered", "C19–C27"),
            ("Demand priority", "Start date, then MO number, then split suffix, then source row", "C16–C18"),
            ("Local supplier country", r.LOCAL_COUNTRY.title(), "PROC-01"),
            ("Planning horizon", f"{r.DEFAULT_HORIZON_MONTHS} months (up to {r.MAX_HORIZON_MONTHS})", "Q6"),
        ]
        return Response({"rule_version": r.RULE_VERSION,
                         "rules": [{"name": n, "value": v, "reference": ref} for n, v, ref in items]})
