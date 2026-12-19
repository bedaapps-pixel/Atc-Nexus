from django.utils.dateparse import parse_date
from rest_framework import generics
from rest_framework.exceptions import ValidationError

from apps.accounts.capabilities import Capability
from apps.accounts.permissions import capability_required

from .models import AuditEvent
from .serializers import AuditEventSerializer


class AuditList(generics.ListAPIView):
    serializer_class = AuditEventSerializer
    permission_classes = [capability_required(Capability.VIEW_AUDIT)]

    def get_queryset(self):
        qs = AuditEvent.objects.select_related("actor")
        p = self.request.query_params
        if p.get("action"):
            qs = qs.filter(action__startswith=p["action"])
        if p.get("actor"):
            qs = qs.filter(actor_name=p["actor"].strip().lower())
        if p.get("result"):
            qs = qs.filter(result=p["result"])
        if p.get("target_type"):
            qs = qs.filter(target_type=p["target_type"])
        for key, lookup in (("from", "at__date__gte"), ("to", "at__date__lte")):
            if p.get(key):
                day = parse_date(p[key])
                if day is None:
                    raise ValidationError({key: "Use YYYY-MM-DD."})
                qs = qs.filter(**{lookup: day})
        return qs
