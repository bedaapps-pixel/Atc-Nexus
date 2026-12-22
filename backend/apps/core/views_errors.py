from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.accounts.capabilities import Capability
from apps.accounts.permissions import capability_required
from apps.audit.services import record

from . import monitoring
from .models import ErrorReport
from .pagination import Pagination

ManageSettings = capability_required(Capability.MANAGE_SETTINGS)


class RowSerializer(serializers.ModelSerializer):
    source_label = serializers.CharField(source="get_source_display")
    resolved_by = serializers.CharField(source="resolved_by.full_name", default=None)

    class Meta:
        model = ErrorReport
        fields = ["id", "source", "source_label", "kind", "message", "location", "count", "first_seen", "last_seen",
                  "status", "resolved_by", "resolved_at"]


class DetailSerializer(RowSerializer):
    class Meta(RowSerializer.Meta):
        fields = RowSerializer.Meta.fields + ["trace", "context", "version"]


class StatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ErrorReport.Status.choices)


class BrowserSerializer(serializers.Serializer):
    kind = serializers.CharField(max_length=100)
    message = serializers.CharField(max_length=1000, allow_blank=True)
    trace = serializers.CharField(max_length=monitoring.TRACE_CHARS, allow_blank=True, default="")
    path = serializers.CharField(max_length=300, allow_blank=True, default="")


class Errors(APIView):
    permission_classes = [ManageSettings]

    def get(self, request):
        wanted = StatusSerializer(data={"status": request.query_params.get("status", ErrorReport.Status.OPEN)})
        wanted.is_valid(raise_exception=True)
        rows = ErrorReport.objects.filter(**wanted.validated_data).select_related("resolved_by").defer("trace")
        paginator = Pagination()
        page = paginator.paginate_queryset(rows, request, view=self)
        response = paginator.get_paginated_response(RowSerializer(page, many=True).data)
        response.data["open"] = ErrorReport.objects.filter(status=ErrorReport.Status.OPEN).count()
        return response


class ErrorDetail(APIView):
    permission_classes = [ManageSettings]

    def get(self, request, pk):
        return Response(DetailSerializer(get_object_or_404(ErrorReport, pk=pk)).data)

    def patch(self, request, pk):
        data = StatusSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        wanted = data.validated_data["status"]
        with transaction.atomic():
            row = get_object_or_404(ErrorReport.objects.select_for_update(), pk=pk)
            if row.status != wanted:
                resolved = wanted == ErrorReport.Status.RESOLVED
                row.status = wanted
                row.resolved_by = request.user if resolved else None
                row.resolved_at = timezone.now() if resolved else None
                row.save(update_fields=["status", "resolved_by", "resolved_at"])
                record("error.resolve" if resolved else "error.reopen", request=request, target=row)
        return Response(DetailSerializer(row).data)


class BrowserError(APIView):
    """Sent by the application in the browser of a signed-in user."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "browser_errors"

    def post(self, request):
        data = BrowserSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        path = v["path"].split("?")[0]
        # Code in the browser is compressed, so the place in it says nothing and changes with every version.
        monitoring.report(source=ErrorReport.Source.BROWSER, kind=v["kind"], message=v["message"], trace=v["trace"],
                          location=path, same=monitoring.generic(v["message"]),
                          context={"path": path, "user": request.user.username,
                                   "browser": request.META.get("HTTP_USER_AGENT", "")[:300]})
        return Response(status=status.HTTP_204_NO_CONTENT)
