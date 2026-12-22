"""Planning screens. Every read is bound to the revision the client shows (409 once newer data is active)."""

from decimal import Decimal

from rest_framework import serializers, status
from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.capabilities import Capability
from apps.accounts.permissions import capability_required
from apps.core.db import consistent_read
from apps.core.exceptions import Conflict
from apps.core.pagination import Pagination
from apps.snapshots.models import SnapshotPointer
from apps.snapshots.views import active_batch_for
from nexus_engine.rules import DEFAULT_HORIZON_MONTHS, MAX_HORIZON_MONTHS

from . import exclusions, overlaps, procurement, queries, transfers
from . import search as record_search
from .causes import LABEL as CAUSE_LABEL
from .models import ExclusionState, MaterialExclusion
from .overview import overview

ViewPlan = capability_required(Capability.VIEW_PLAN)
ManageExclusions = capability_required(Capability.MANAGE_EXCLUSIONS)
ApproveOverlap = capability_required(Capability.APPROVE_OVERLAP)


class RangeSerializer(serializers.Serializer):
    first = serializers.IntegerField(min_value=0, max_value=MAX_HORIZON_MONTHS - 1, default=0)
    last = serializers.IntegerField(min_value=0, max_value=MAX_HORIZON_MONTHS - 1, default=DEFAULT_HORIZON_MONTHS - 1)
    granularity = serializers.ChoiceField(choices=["month", "half", "week"], default="month")

    def validate(self, data):
        if data["last"] < data["first"]:
            raise serializers.ValidationError("The last month is before the first month.")
        return data


class KeySerializer(serializers.Serializer):
    code = serializers.CharField(trim_whitespace=False)
    uom = serializers.CharField(trim_whitespace=False)


class PlanView(APIView):
    """Answers in `read`, from one consistent state of the database."""

    permission_classes = [ViewPlan]

    def get(self, request):
        with consistent_read():
            return self.read(request)

    def range(self) -> queries.Range:
        q = self.request.query_params
        data = RangeSerializer(data={k: q[k] for k in ("first", "last", "granularity") if q.get(k)})
        data.is_valid(raise_exception=True)
        return queries.Range(**data.validated_data)

    def key(self):
        data = KeySerializer(data=self.request.query_params)
        data.is_valid(raise_exception=True)
        return data.validated_data["code"], data.validated_data["uom"]

    def paged(self, rows, build, **extra) -> Response:
        paginator = Pagination()
        page = paginator.paginate_queryset(rows, self.request, view=self)
        response = paginator.get_paginated_response(build(page))
        response.data.update(extra)
        return response


class Overview(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        return Response(overview(batch, self.range(), exclusions.active_codes()))


class Materials(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        rng, excluded = self.range(), exclusions.active_codes()
        if request.query_params.get("scope") == "stock_only":
            return self.paged(queries.stock_only_rows(batch, request.query_params),
                              lambda page: queries.stock_only_payload(batch, page, excluded))
        return self.paged(queries.material_rows(batch, request.query_params, rng, excluded),
                          lambda page: queries.plan_rows(batch, page, rng, excluded),
                          periods=queries.period_headers(batch.snapshot_date, rng),
                          counts=queries.material_counts(batch, request.query_params, rng, excluded))


class Material(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        body = queries.material_detail(batch, self.key(), self.range(), exclusions.active_codes())
        if body is None:
            raise NotFound("This material and unit is not in the active data.")
        return Response(body)


class MaterialDemand(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        code, uom = self.key()
        rows = queries.DemandLine.objects.filter(batch=batch, code=code, uom=uom).order_by("fifo_rank")
        return self.paged(rows, lambda page: queries.demand_payload(batch, page))


class MaterialPeriod(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        start = serializers.DateField().run_validation(request.query_params.get("start"))
        body = queries.explain_period(batch, self.key(), self.range(), start)
        if body is None:
            raise NotFound("This period is not in the active data.")
        return Response(body)


class Orders(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        rng = self.range()
        statuses, causes = queries.order_counts(batch, request.query_params, rng)
        return self.paged(queries.order_rows(batch, request.query_params, rng),
                          lambda page: queries.order_list(batch, page, request.query_params),
                          status_counts=statuses, causes=causes)


class OrderDetail(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        body = queries.order_detail(batch, request.query_params.get("ref", ""))
        if body is None:
            raise NotFound("This order is not an open order in the active data.")
        return Response(body)


class Shortages(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        rng, excluded = self.range(), exclusions.active_codes()
        rows, counts = queries.shortage_rows(batch, request.query_params, rng, excluded)
        return self.paged(rows, lambda page: queries.shortage_payload(batch, page, rng, excluded),
                          periods=queries.period_headers(batch.snapshot_date, rng), action_counts=counts)


class Receipts(PlanView):
    """Open receipt lines of one purchase order or one supplier."""

    def read(self, request):
        _, batch = active_batch_for(request)
        chosen = [(k, request.query_params[k]) for k in ("po", "supplier") if request.query_params.get(k)]
        if len(chosen) != 1:
            raise serializers.ValidationError("Give either a purchase order or a supplier.")
        body = record_search.receipt_list(batch, *chosen[0])
        if body is None:
            raise NotFound("There are no open receipts for this in the active data.")
        return Response(body)


class Search(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        return Response({"groups": record_search.search(batch, request.query_params.get("q", "")[:100])})


class Facets(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        return Response({**queries.facets(batch), "causes": [{"value": k, "label": v} for k, v in CAUSE_LABEL.items()]})


class ProcurementActions(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        found = procurement.action_lines(batch, request.query_params, self.range(), exclusions.active_codes())
        return self.paged(found.rows, procurement.payload, action_counts=found.action_counts, groups=found.groups)


# ------------------------------------------------------------------ MO and PCON overlap, transfer comparison


def quantity_field() -> serializers.DecimalField:
    return serializers.DecimalField(max_digits=28, decimal_places=10, min_value=Decimal("0.0000000001"))


class ApproveSerializer(serializers.Serializer):
    keep = serializers.CharField(max_length=40)
    reduce = serializers.CharField(max_length=40)
    quantity = quantity_field()
    evidence = serializers.CharField(max_length=1000)


class ReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500)


class Overlaps(APIView):
    def get_permissions(self):
        return [(ApproveOverlap if self.request.method == "POST" else ViewPlan)()]

    def get(self, request):
        with consistent_read():
            _, batch = active_batch_for(request)
            return Response({"groups": overlaps.groups(batch), "approvals": overlaps.history(batch)})

    def post(self, request):
        _, batch = active_batch_for(request)
        data = ApproveSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        row = overlaps.approve(request.user, batch.pk, v["keep"], v["reduce"], v["quantity"], v["evidence"],
                               request=request)
        return Response({"id": row.pk}, status=status.HTTP_201_CREATED)


class OverlapRemove(APIView):
    permission_classes = [ApproveOverlap]

    def post(self, request, pk):
        _, batch = active_batch_for(request)
        data = ReasonSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        overlaps.remove(request.user, batch.pk, pk, data.validated_data["reason"], request=request)
        return Response({"id": pk})


class TransferOptions(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        body = transfers.options(batch, request.query_params.get("ref", ""), request.query_params)
        if body is None:
            raise NotFound("This order is not an open order in the active data.")
        return Response(body)


class CompareSerializer(serializers.Serializer):
    donor = serializers.CharField(max_length=40)
    recipient = serializers.CharField(max_length=40)
    quantity = quantity_field()


class TransferCompare(PlanView):
    def read(self, request):
        _, batch = active_batch_for(request)
        data = CompareSerializer(data=request.query_params)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        return Response(transfers.compare(batch, v["donor"], v["recipient"], v["quantity"], exclusions.active_codes()))


# ------------------------------------------------------------------ Global exclusions


class ExclusionSerializer(serializers.ModelSerializer):
    created_by = serializers.CharField(source="created_by.full_name")
    removed_by = serializers.CharField(source="removed_by.full_name", default=None)
    method_label = serializers.CharField(source="get_method_display")

    class Meta:
        model = MaterialExclusion
        fields = ["id", "code", "name", "category", "method", "method_label", "method_value", "reason", "created_by",
                  "created_at", "removed_by", "removed_at", "removed_reason"]


class SearchSerializer(serializers.Serializer):
    method = serializers.ChoiceField(choices=MaterialExclusion.Method.choices)
    value = serializers.CharField(max_length=300)


class AddSerializer(SearchSerializer):
    codes = serializers.ListField(child=serializers.CharField(trim_whitespace=False), min_length=1, max_length=2000)
    reason = serializers.CharField(max_length=500)


def _active_batch():
    batch = SnapshotPointer.get().active
    if batch is None:
        raise Conflict("No planning data has been published yet.", code="no_data")
    return batch


class Exclusions(APIView):
    """Shared list with its history. Not bound to a snapshot: exclusions persist across publications."""

    def get_permissions(self):
        return [(ManageExclusions if self.request.method == "POST" else ViewPlan)()]

    def get(self, request):
        rows = MaterialExclusion.objects.select_related("created_by", "removed_by")
        active = rows.filter(removed_at__isnull=True).order_by("code")
        history = rows.filter(removed_at__isnull=False).order_by("-removed_at")[:200]
        batch = SnapshotPointer.get().active
        return Response({
            "revision": ExclusionState.get().revision,
            "applied_revision": batch.exclusion_revision if batch else None,
            "active": ExclusionSerializer(active, many=True).data,
            "history": ExclusionSerializer(history, many=True).data,
            "to_review": exclusions.unreviewed(batch) if batch else [],
        })

    def post(self, request):
        data = AddSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        revision = exclusions.add(request.user, _active_batch(), v["codes"], v["method"], v["value"], v["reason"],
                                  request=request)
        return Response({"revision": revision}, status=status.HTTP_201_CREATED)


class ExclusionCandidates(APIView):
    permission_classes = [ManageExclusions]

    def get(self, request):
        data = SearchSerializer(data=request.query_params)
        data.is_valid(raise_exception=True)
        return Response({"results": exclusions.candidate_list(_active_batch(), **data.validated_data)})


class ExclusionRemove(APIView):
    permission_classes = [ManageExclusions]

    def post(self, request, pk):
        data = ReasonSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        return Response({"revision": exclusions.remove(request.user, pk, data.validated_data["reason"],
                                                       request=request)})
