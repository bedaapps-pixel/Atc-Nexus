from rest_framework import serializers

from . import photos
from .capabilities import Grant, Role
from .models import User

THEMES = {"light", "dark", "system"}


class UserSerializer(serializers.ModelSerializer):
    grants = serializers.SerializerMethodField()
    capabilities = serializers.SerializerMethodField()
    photo = serializers.SerializerMethodField()
    role_label = serializers.CharField(source="get_role_display", read_only=True)

    class Meta:
        model = User
        fields = ["id", "username", "full_name", "photo", "role", "role_label", "is_active", "must_change_password",
                  "position", "department", "email", "last_login", "date_joined", "updated_at",
                  "grants", "capabilities"]

    def get_photo(self, obj):
        return photos.url(obj)

    def get_grants(self, obj):
        return sorted(obj.grant_names)

    def get_capabilities(self, obj):
        return obj.capabilities()


class MeSerializer(UserSerializer):
    class Meta(UserSerializer.Meta):
        fields = UserSerializer.Meta.fields + ["preferences"]


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=64, trim_whitespace=True)
    password = serializers.CharField(max_length=256, trim_whitespace=False)


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(max_length=256, trim_whitespace=False)
    new_password = serializers.CharField(max_length=256, trim_whitespace=False)


class PreferencesSerializer(serializers.Serializer):
    theme = serializers.ChoiceField(choices=sorted(THEMES), required=False)
    sidebar_collapsed = serializers.BooleanField(required=False)


GRANT_FIELD = serializers.ListField(child=serializers.ChoiceField(choices=Grant.choices), allow_empty=True)


class UserCreateSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=64)
    full_name = serializers.CharField(max_length=150)
    role = serializers.ChoiceField(choices=Role.choices)
    position = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    department = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    email = serializers.EmailField(required=False, allow_blank=True, default="")
    grants = serializers.ListField(child=serializers.ChoiceField(choices=Grant.choices), required=False,
                                   default=list)


class UserUpdateSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=150, required=False)
    role = serializers.ChoiceField(choices=Role.choices, required=False)
    is_active = serializers.BooleanField(required=False)
    position = serializers.CharField(max_length=120, required=False, allow_blank=True)
    department = serializers.CharField(max_length=120, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    grants = serializers.ListField(child=serializers.ChoiceField(choices=Grant.choices), required=False)
    expected_updated_at = serializers.DateTimeField(required=False)
