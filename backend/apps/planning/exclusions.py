"""Global exclusions (C40–C42): shared reviewed codes that suppress readiness impact, alerts and actions.

Demand, stock, receipts, allocation and balances never change. A change bumps the exclusion revision;
the worker then re-assesses readiness for the active batch and swaps the rows in one transaction.
"""

from __future__ import annotations

from django.db import transaction
from django.utils import timezone

from apps.audit.services import record
from apps.core.exceptions import BusinessRuleError
from apps.snapshots.models import ImportBatch, SnapshotPointer

from . import refresh
from .models import ExclusionState, MaterialExclusion, MaterialPool


def active_codes() -> frozenset[str]:
    return frozenset(MaterialExclusion.objects.filter(removed_at__isnull=True).values_list("code", flat=True))


def current() -> tuple[int, frozenset[str]]:
    """Revision and codes that belong together (writers hold the same row lock)."""
    with transaction.atomic():
        return ExclusionState.get(lock=True).revision, active_codes()


def _bump(state: ExclusionState) -> None:
    state.revision += 1
    state.changed_at = timezone.now()
    state.save()
    batch = SnapshotPointer.get().active
    if batch is not None:
        refresh.queue_if_outdated(batch)


def candidates(batch: ImportBatch, method: str, value: str):
    """Materials with demand in the active data that match; the user confirms exact codes."""
    lookup = {"code": "code", "prefix": "code__startswith", "category": "category"}[method]
    return MaterialPool.objects.filter(batch=batch, **{lookup: value})


def candidate_list(batch: ImportBatch, method: str, value: str) -> list[dict]:
    """One entry per code (a code may be planned in several units)."""
    excluded = active_codes()
    out: dict[str, dict] = {}
    for p in candidates(batch, method, value).order_by("code", "uom"):
        row = out.setdefault(p.code, {"code": p.code, "name": p.name or "", "category": p.category or "", "uoms": [],
                                      "order_count": 0, "excluded": p.code in excluded})
        row["uoms"].append(p.uom)
        row["order_count"] += p.order_count
    return list(out.values())


def unreviewed(batch: ImportBatch) -> list[dict]:
    """Codes that match an earlier prefix or category review but are not excluded: never added automatically."""
    out = []
    searches = (MaterialExclusion.objects.filter(removed_at__isnull=True).exclude(method="code").order_by()
                .values_list("method", "method_value").distinct())
    for method, value in sorted(searches):
        codes = [c["code"] for c in candidate_list(batch, method, value) if not c["excluded"]]
        if codes:
            out.append({"method": method, "value": value, "count": len(codes)})
    return out


def add(user, batch: ImportBatch, codes: list[str], method: str, value: str, reason: str, request=None) -> int:
    codes = sorted(set(codes))
    with transaction.atomic():
        state = ExclusionState.get(lock=True)
        found = {p.code: p for p in candidates(batch, method, value).filter(code__in=codes)}
        missing = [c for c in codes if c not in found]
        if missing:
            raise BusinessRuleError(f"{missing[0]} does not match this search in the active data.",
                                    code="unknown_code", detail={"codes": missing})
        already = active_codes() & set(codes)
        if already:
            raise BusinessRuleError(f"{sorted(already)[0]} is already excluded.", code="already_excluded",
                                    detail={"codes": sorted(already)})
        MaterialExclusion.objects.bulk_create([
            MaterialExclusion(code=c, name=found[c].name or "", category=found[c].category or "", method=method,
                              method_value=value, reason=reason, created_by=user) for c in codes])
        record("exclusion.add", request=request, actor=user, target_type="exclusion",
               target_label=", ".join(codes), detail={"codes": codes, "method": method, "value": value,
                                                      "reason": reason})
        _bump(state)
        return state.revision


def remove(user, exclusion_id: int, reason: str, request=None) -> int:
    with transaction.atomic():
        state = ExclusionState.get(lock=True)
        row = MaterialExclusion.objects.filter(pk=exclusion_id, removed_at__isnull=True).first()
        if row is None:
            raise BusinessRuleError("This exclusion was already removed.", code="already_removed")
        row.removed_by, row.removed_at, row.removed_reason = user, timezone.now(), reason
        row.save()
        record("exclusion.remove", request=request, actor=user, target=row, target_label=row.code,
               detail={"code": row.code, "reason": reason})
        _bump(state)
        return state.revision
