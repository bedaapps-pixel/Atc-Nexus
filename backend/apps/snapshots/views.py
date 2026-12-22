from django.db import transaction
from django.db.models import Count, Q
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.generics import ListAPIView, get_object_or_404
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.capabilities import Capability
from apps.accounts.permissions import capability_required
from apps.audit.services import record
from apps.core.exceptions import Conflict
from apps.planning.models import ExclusionState

from . import intake, services
from .models import Activation, DataIssue, ImportBatch, SnapshotPointer
from .serializers import (
    ActivationSerializer,
    BatchSerializer,
    IssueSerializer,
    RevisionSerializer,
    UploadSerializer,
)

Publish = capability_required(Capability.PUBLISH_DATA)
ViewPlan = capability_required(Capability.VIEW_PLAN)
Restore = capability_required(Capability.RESTORE_SNAPSHOTS)


def active_batch_for(request) -> tuple[SnapshotPointer, ImportBatch]:
    """Bind a read to the revision the client is showing; refuse it once newer data is active (I02)."""
    raw = request.query_params.get("revision")
    if raw is None or not raw.isdigit():
        raise ValidationError({"revision": "Send the data revision you are viewing."})
    pointer = SnapshotPointer.get()
    if int(raw) != pointer.revision:
        raise Conflict(f"The data changed to revision {pointer.revision}. Refresh to continue.",
                       code="stale_revision")
    if pointer.active is None:
        raise Conflict("No planning data has been published yet.", code="no_data")
    return pointer, pointer.active


def _issue_queryset(batch, params):
    qs = DataIssue.objects.filter(batch=batch)
    for key in ("stage", "severity", "role", "code"):
        if params.get(key):
            qs = qs.filter(**{key: params[key]})
    if params.get("search"):
        term = params["search"].strip()
        qs = qs.filter(Q(message__icontains=term) | Q(material_code__icontains=term) | Q(order_ref__icontains=term))
    return qs


def _issue_summary(batch):
    rows = (DataIssue.objects.filter(batch=batch).values("stage", "severity", "code")
            .annotate(n=Count("id")).order_by("stage", "severity", "code"))
    return [{"stage": r["stage"], "severity": r["severity"], "code": r["code"], "count": r["n"]} for r in rows]


# ------------------------------------------------------------------ imports


class ImportList(APIView):
    permission_classes = [Publish]
    parser_classes = [MultiPartParser]

    def get(self, request):
        services.expire_due_previews()
        batches = (ImportBatch.objects.select_related("uploaded_by", "published_by").prefetch_related("files")
                   .exclude(status__in=[ImportBatch.Status.PUBLISHED, ImportBatch.Status.ARCHIVED])[:20])
        return Response({"results": BatchSerializer([services.refresh_state(b) for b in batches], many=True).data})

    def post(self, request):
        data = UploadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.expire_due_previews()
        batch = intake.create_batch(user=request.user, uploads=request.FILES.getlist("files"),
                                    snapshot_date=data.validated_data["snapshot_date"])
        record("data.upload", request=request, target=batch, target_label=f"Batch {batch.pk}",
               detail={"snapshot_date": batch.snapshot_date.isoformat(),
                       "files": [{"name": f.filename, "sha256": f.sha256, "size": f.size} for f in batch.files.all()]})
        from .tasks import process_batch

        transaction.on_commit(lambda: process_batch.delay(batch.pk))
        return Response(BatchSerializer(batch).data, status=status.HTTP_202_ACCEPTED)


class ImportDetail(APIView):
    permission_classes = [Publish]

    def get(self, request, pk):
        batch = services.refresh_state(get_object_or_404(ImportBatch.objects.select_related("uploaded_by"), pk=pk))
        body = BatchSerializer(batch).data
        body["issue_summary"] = _issue_summary(batch)
        body["can_publish"] = batch.status == ImportBatch.Status.PREVIEW and batch.uploaded_by_id == request.user.pk
        body["active_revision"] = SnapshotPointer.get().revision
        return Response(body)


class ImportIssues(ListAPIView):
    permission_classes = [Publish]
    serializer_class = IssueSerializer

    def get_queryset(self):
        return _issue_queryset(get_object_or_404(ImportBatch, pk=self.kwargs["pk"]), self.request.query_params)


class ImportPublish(APIView):
    permission_classes = [Publish]

    def post(self, request, pk):
        get_object_or_404(ImportBatch, pk=pk)
        data = RevisionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        batch = services.publish(pk, request.user, data.validated_data["expected_revision"], request=request)
        return Response(BatchSerializer(batch).data)


class ImportDiscard(APIView):
    permission_classes = [Publish]

    def post(self, request, pk):
        batch = services.discard(get_object_or_404(ImportBatch, pk=pk).pk, request.user, request=request)
        return Response(BatchSerializer(batch).data)


# ------------------------------------------------------------------ snapshots


class ActiveSnapshot(APIView):
    """Freshness for every signed-in tab: polled on focus and every minute."""

    permission_classes = [ViewPlan]

    def get(self, request):
        pointer = SnapshotPointer.get()
        batch = pointer.active
        return Response({
            "revision": pointer.revision,
            "changed_at": pointer.changed_at,
            # Readiness follows Global exclusions; `wanted` runs ahead while the worker re-assesses.
            "exclusions": {"applied": batch.exclusion_revision if batch else None,
                           "wanted": ExclusionState.get().revision},
            "overlaps": {"applied": batch.overlap_applied if batch else None,
                         "wanted": batch.overlap_wanted if batch else None},
            "batch": None if batch is None else {
                "id": batch.pk,
                "publication": batch.revision,
                "snapshot_date": batch.snapshot_date,
                "published_at": batch.published_at,
                "published_by": batch.published_by.full_name if batch.published_by_id else None,
                "rule_version": batch.rule_version,
                "files": [{"role": f.role, "filename": f.filename, "row_count": f.row_count}
                          for f in batch.files.all()],
                "summary": batch.summary,
            },
        })


class SnapshotHistory(APIView):
    permission_classes = [ViewPlan]

    def get(self, request):
        pointer = SnapshotPointer.get()
        batches = (ImportBatch.objects.filter(status__in=[ImportBatch.Status.PUBLISHED, ImportBatch.Status.ARCHIVED])
                   .select_related("uploaded_by", "published_by").prefetch_related("files").order_by("-revision"))
        rows = []
        for b in batches:
            item = BatchSerializer(b).data
            item["is_active"] = b.pk == pointer.active_id
            item["restorable"] = (b.status == ImportBatch.Status.PUBLISHED and not b.data_purged
                                  and b.pk != pointer.active_id)
            rows.append(item)
        activations = Activation.objects.select_related("actor", "batch")[:50]
        return Response({"revision": pointer.revision, "results": rows,
                         "activations": ActivationSerializer(activations, many=True).data})


class SnapshotRestore(APIView):
    permission_classes = [Restore]

    def post(self, request, pk):
        get_object_or_404(ImportBatch, pk=pk)
        data = RevisionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        batch = services.restore(pk, request.user, data.validated_data["expected_revision"], request=request)
        return Response(BatchSerializer(batch).data)


# ------------------------------------------------------------------ data quality


class QualitySummary(APIView):
    permission_classes = [ViewPlan]

    def get(self, request):
        pointer, batch = active_batch_for(request)
        return Response({"revision": pointer.revision, "batch": batch.pk, "summary": _issue_summary(batch)})


class QualityIssues(ListAPIView):
    permission_classes = [ViewPlan]
    serializer_class = IssueSerializer

    def get_queryset(self):
        _, batch = active_batch_for(self.request)
        return _issue_queryset(batch, self.request.query_params)
