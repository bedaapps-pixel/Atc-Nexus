from rest_framework import serializers

from .models import Activation, DataIssue, ImportBatch, ImportFile


def _user(u):
    return None if u is None else {"id": u.pk, "username": u.username, "full_name": u.full_name}


class FileSerializer(serializers.ModelSerializer):
    class Meta:
        model = ImportFile
        fields = ["id", "role", "filename", "sha256", "size", "row_count"]


class BatchSerializer(serializers.ModelSerializer):
    files = FileSerializer(many=True, read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    stage_label = serializers.CharField(source="get_stage_display", read_only=True)
    uploaded_by = serializers.SerializerMethodField()
    published_by = serializers.SerializerMethodField()
    issue_counts = serializers.SerializerMethodField()

    class Meta:
        model = ImportBatch
        fields = ["id", "snapshot_date", "status", "status_label", "stage", "stage_label", "created_at",
                  "uploaded_by", "rule_version", "base_revision", "preview_expires_at", "revision", "published_at",
                  "published_by", "summary", "changes", "durations", "error", "data_purged", "files",
                  "issue_counts", "classification_source"]

    def get_uploaded_by(self, obj):
        return _user(obj.uploaded_by)

    def get_published_by(self, obj):
        return _user(obj.published_by)

    def get_issue_counts(self, obj):
        counts = getattr(obj, "_issue_counts", None)
        if counts is None:
            from django.db.models import Count

            counts = {}
            for row in obj.issues.values("stage", "severity").annotate(n=Count("id")):
                counts.setdefault(row["stage"], {})[row["severity"]] = row["n"]
        return counts


class IssueSerializer(serializers.ModelSerializer):
    class Meta:
        model = DataIssue
        fields = ["id", "stage", "severity", "role", "row", "column", "code", "message", "material_code",
                  "material_uom", "order_ref"]


class ActivationSerializer(serializers.ModelSerializer):
    actor = serializers.SerializerMethodField()
    publication = serializers.IntegerField(source="batch.revision")
    snapshot_date = serializers.DateField(source="batch.snapshot_date")

    class Meta:
        model = Activation
        fields = ["revision", "kind", "at", "actor", "batch", "publication", "snapshot_date"]

    def get_actor(self, obj):
        return _user(obj.actor)


class UploadSerializer(serializers.Serializer):
    snapshot_date = serializers.DateField()


class RevisionSerializer(serializers.Serializer):
    expected_revision = serializers.IntegerField(min_value=0)
