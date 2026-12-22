from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.capabilities import Capability
from apps.accounts.permissions import capability_required
from apps.core.exceptions import Conflict
from apps.planning.models import InventoryRow, MaterialPool
from apps.planning.queries import readiness_rows
from apps.reporting.catalog import REPORTS
from apps.reporting.models import SavedReport
from apps.snapshots.models import SnapshotPointer

from .models import Favorite

LIMIT = 200
Kind = Favorite.Kind


class FavoriteSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=Kind.choices)
    key = serializers.CharField(max_length=300, trim_whitespace=False)
    uom = serializers.CharField(max_length=60, trim_whitespace=False, allow_blank=True, default="")
    on = serializers.BooleanField()

    def validate(self, data):
        if (data["kind"] == Kind.MATERIAL) != bool(data["uom"]):
            raise serializers.ValidationError("A material needs its unit, and only a material has one.")
        return data


def _exists(user, kind: str, key: str) -> bool:
    if kind == Kind.REPORT:
        return key in REPORTS and REPORTS[key].listed
    if kind == Kind.SAVED_REPORT:
        return key.isdecimal() and SavedReport.objects.filter(user=user, pk=int(key)).exists()
    return True  # materials and orders come and go with the published data


def payload(user) -> list[dict]:
    """Newest first, each with its current description. `available` is false when it is not in the active data."""
    rows = list(Favorite.objects.filter(user=user))
    keys = {kind: [f.key for f in rows if f.kind == kind] for kind in Kind.values}
    batch = SnapshotPointer.get().active
    materials: dict[tuple[str, str], str] = {}
    orders: dict[str, dict] = {}
    if batch is not None:
        for model in (InventoryRow, MaterialPool):  # the planned name wins
            found = model.objects.filter(batch=batch, code__in=keys[Kind.MATERIAL])
            if model is InventoryRow:
                found = found.filter(kind="stock")
            materials |= {(m.code, m.uom): m.name or "" for m in found}
        orders = {o.order_ref: {"note": o.product, "status": o.status}
                  for o in readiness_rows(batch).filter(order_ref__in=keys[Kind.ORDER])}
    saved = {str(s.pk): s.name for s in SavedReport.objects.filter(user=user, pk__in=keys[Kind.SAVED_REPORT])}
    out = []
    for f in rows:
        x = {"id": f.pk, "kind": f.kind, "key": f.key, "uom": f.uom, "label": f.key, "note": "", "status": None,
             "available": True}
        if f.kind == Kind.MATERIAL:
            x["available"] = (f.key, f.uom) in materials
            x["note"] = materials.get((f.key, f.uom), "")
        elif f.kind == Kind.ORDER:
            x["available"] = f.key in orders
            x.update(orders.get(f.key, {}))
        elif f.kind == Kind.REPORT:
            if f.key not in REPORTS:
                continue
            x["label"], x["note"] = REPORTS[f.key].title, "Report"
        else:
            if f.key not in saved:
                continue
            x["label"], x["note"] = saved[f.key], "Saved report"
        out.append(x)
    return out


class Favorites(APIView):
    permission_classes = [capability_required(Capability.VIEW_PLAN)]

    def get(self, request):
        return Response({"results": payload(request.user)})

    def put(self, request):
        """Switch one bookmark on or off. Repeating the same request changes nothing."""
        data = FavoriteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        mine = Favorite.objects.filter(user=request.user)
        key = {k: v[k] for k in ("kind", "key", "uom")}
        if not v["on"]:
            mine.filter(**key).delete()
        elif not mine.filter(**key).exists():
            if not _exists(request.user, v["kind"], v["key"]):
                raise serializers.ValidationError({"key": "This report does not exist."})
            if mine.count() >= LIMIT:
                raise Conflict(f"You already have {LIMIT} favorites. Remove some first.", code="favorite_limit")
            Favorite.objects.get_or_create(user=request.user, **key)
        return Response({"results": payload(request.user)})
