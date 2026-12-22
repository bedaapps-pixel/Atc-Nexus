from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status
from rest_framework.exceptions import AuthenticationFailed, Throttled
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.audit.services import client_ip, record

from . import services
from .authentication import enforce_csrf
from .serializers import (
    LoginSerializer,
    MeSerializer,
    PasswordChangeSerializer,
    PreferencesSerializer,
)


@method_decorator(ensure_csrf_cookie, name="dispatch")
class Csrf(APIView):
    """Sets the CSRF cookie the SPA echoes in X-CSRFToken."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({"ok": True})


class Login(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def get_authenticate_header(self, request):
        return 'Session realm="api"'  # failed sign-in answers 401, not 403

    def post(self, request):
        enforce_csrf(request)
        data = LoginSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        username, password = data.validated_data["username"], data.validated_data["password"]
        address = client_ip(request)
        if services.is_locked(username, address):
            record("auth.sign_in", request=request, result="denied", actor_name=username.lower()[:64],
                   detail={"reason": "locked"})
            raise Throttled(detail="Too many failed attempts. Try again later.")
        user = authenticate(request, username=username, password=password)
        if user is None:
            services.note_failure(username, address)
            record("auth.sign_in", request=request, result="failure", actor_name=username.lower()[:64],
                   detail={"reason": "invalid_credentials"})
            raise AuthenticationFailed("Username or password is not correct.", code="invalid_credentials")
        services.clear_failures(username, address)
        login(request, user)  # rotates the session key
        record("auth.sign_in", request=request, actor=user, target=user)
        return Response(MeSerializer(user).data)


class Logout(APIView):
    allow_pending_password = True

    def post(self, request):
        user = request.user
        record("auth.sign_out", request=request, actor=user, target=user)
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class Me(APIView):
    allow_pending_password = True

    def get(self, request):
        return Response(MeSerializer(request.user).data)


class Preferences(APIView):
    allow_pending_password = True

    def patch(self, request):
        data = PreferencesSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = request.user
        user.preferences = {**(user.preferences or {}), **data.validated_data}
        user.save(update_fields=["preferences", "updated_at"])
        return Response(MeSerializer(user).data)


class PasswordChange(APIView):
    allow_pending_password = True

    def post(self, request):
        data = PasswordChangeSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = services.change_own_password(request=request, **data.validated_data)
        update_session_auth_hash(request, user)  # keep this session, rotate its key
        revoked = services.revoke_sessions(user, keep_session_key=request.session.session_key)
        record("auth.password_change", request=request, actor=user, target=user,
               detail={"other_sessions_revoked": revoked})
        return Response(MeSerializer(user).data)
