"""Report center. Everything here needs the export permission; saved reports and files are the user's own."""

from django.db import IntegrityError, transaction
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.capabilities import Capability
from apps.accounts.permissions import capability_required
from apps.core.db import consistent_read
from apps.core.exceptions import BusinessRuleError
from apps.snapshots.views import active_batch_for

from . import catalog, services
from .models import ReportExport, SavedReport
from .table import build, read_config

PREVIEW_ROWS = 50
MAX_SAVED = 100
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def report_or_404(report_id: str) -> catalog.Report:
    report = catalog.REPORTS.get(report_id)
    if report is None:
        raise NotFound("There is no such report.")
    return report


def export_payload(e: ReportExport) -> dict:
    return {"id": str(e.pk), "report": e.report, "title": e.title, "revision": e.revision, "status": e.status,
            "filename": e.filename, "record_count": e.record_count, "error": e.error, "created_at": e.created_at}


def saved_payload(s: SavedReport) -> dict:
    return {"id": s.pk, "report": s.report, "name": s.name, "config": s.config, "updated_at": s.updated_at}


class ReportView(APIView):
    permission_classes = [capability_required(Capability.EXPORT_REPORTS)]


class Catalog(ReportView):
    def get(self, request):
        return Response({"results": [catalog.payload(r) for r in catalog.REPORTS.values() if r.listed]})


class Preview(ReportView):
    def post(self, request, report_id):
        report = report_or_404(report_id)
        with consistent_read():
            _, batch = active_batch_for(request)
            table = build(report, read_config(report, request.data), batch, request.user, PREVIEW_ROWS)
        return Response({
            "count": table.count,
            "columns": [{"id": h.id, "label": h.label, "band": h.band, "kind": h.kind, "unknown": h.unknown}
                        for h in table.heads],
            "groups": [{"label": label, "rows": [table.cells(row) for row in rows]}
                       for label, rows in table.sections()],
        })


class Export(ReportView):
    def post(self, request, report_id):
        report = report_or_404(report_id)
        pointer, batch = active_batch_for(request)
        config = read_config(report, request.data)
        title = serializers.CharField(max_length=80, allow_blank=True).run_validation(request.data.get("title", ""))
        with transaction.atomic():
            export = services.request_export(request.user, report, config, batch, pointer.revision, title, request)
        export.refresh_from_db()
        return Response(export_payload(export), status=status.HTTP_202_ACCEPTED)


class Exports(ReportView):
    def get(self, request):
        rows = ReportExport.objects.filter(user=request.user, created_at__gte=timezone.now() - services.KEEP)[:20]
        return Response({"results": [export_payload(services.current(e)) for e in rows]})


class ExportDetail(ReportView):
    def get(self, request, pk):
        return Response(export_payload(services.current(get_object_or_404(ReportExport, pk=pk, user=request.user))))


class ExportDownload(ReportView):
    def get(self, request, pk):
        export = get_object_or_404(ReportExport, pk=pk, user=request.user, status=ReportExport.Status.DONE)
        try:
            file = services.file_path(export).open("rb")
        except FileNotFoundError:
            raise NotFound("This file was removed. Export the report again.") from None
        response = FileResponse(file, as_attachment=True, filename=export.filename, content_type=XLSX)
        response["Cache-Control"] = "private, no-store"
        return response


class SavedSerializer(serializers.Serializer):
    report = serializers.CharField(max_length=40)
    name = serializers.CharField(max_length=80)
    config = serializers.DictField()


def _save(row: SavedReport) -> Response:
    row.updated_at = timezone.now()
    created = row.pk is None
    try:
        with transaction.atomic():
            row.save()
    except IntegrityError:
        raise BusinessRuleError("You already have a saved report with this name.", code="name_taken") from None
    return Response(saved_payload(row), status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class Saved(ReportView):
    def get(self, request):
        return Response({"results": [saved_payload(s) for s in SavedReport.objects.filter(user=request.user)]})

    def post(self, request):
        data = SavedSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        config = read_config(report_or_404(v["report"]), v["config"])
        if SavedReport.objects.filter(user=request.user).count() >= MAX_SAVED:
            raise BusinessRuleError(f"You can keep up to {MAX_SAVED} saved reports.", code="too_many")
        return _save(SavedReport(user=request.user, report=v["report"], name=v["name"], config=config.as_json()))


class SavedDetail(ReportView):
    def row(self, request, pk) -> SavedReport:
        return get_object_or_404(SavedReport, pk=pk, user=request.user)

    def patch(self, request, pk):
        row = self.row(request, pk)
        data = SavedSerializer(data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        row.name = data.validated_data.get("name", row.name)
        if "config" in data.validated_data:
            row.config = read_config(report_or_404(row.report), data.validated_data["config"]).as_json()
        return _save(row)

    def delete(self, request, pk):
        self.row(request, pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
