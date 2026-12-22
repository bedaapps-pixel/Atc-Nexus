from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Notification

SHOWN = 30


class ReadSerializer(serializers.Serializer):
    """One notification, or everything up to the newest one on the user's screen."""

    id = serializers.IntegerField(required=False)
    up_to = serializers.IntegerField(required=False)

    def validate(self, data):
        if len(data) != 1:
            raise serializers.ValidationError("Send either id or up_to.")
        return data


def payload(user) -> dict:
    rows = Notification.objects.filter(user=user)
    return {
        "unread": rows.filter(read_at__isnull=True).count(),
        "results": [{"id": n.pk, "kind": n.kind, "title": n.title, "body": n.body, "task_id": n.task_id,
                     "revision": n.revision, "created_at": n.created_at, "read": n.read_at is not None}
                    for n in rows[:SHOWN]],
    }


class Notifications(APIView):
    def get(self, request):
        return Response(payload(request.user))


class Read(APIView):
    def post(self, request):
        data = ReadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        rows = Notification.objects.filter(user=request.user, read_at__isnull=True)
        rows = rows.filter(pk=v["id"]) if "id" in v else rows.filter(pk__lte=v["up_to"])
        rows.update(read_at=timezone.now())
        return Response(payload(request.user))
