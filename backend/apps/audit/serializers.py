from rest_framework import serializers

from .models import AuditEvent


class AuditEventSerializer(serializers.ModelSerializer):
    actor_full_name = serializers.SerializerMethodField()

    class Meta:
        model = AuditEvent
        fields = ["id", "at", "actor", "actor_name", "actor_full_name", "action", "result",
                  "target_type", "target_id", "target_label", "ip_address", "detail"]

    def get_actor_full_name(self, obj):
        return obj.actor.full_name if obj.actor_id else ""
