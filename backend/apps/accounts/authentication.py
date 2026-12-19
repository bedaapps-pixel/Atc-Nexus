from rest_framework import authentication, exceptions
from rest_framework.authentication import CSRFCheck


class SessionAuthentication(authentication.SessionAuthentication):
    """Session auth that answers 401 (not 403) when no session exists, so the SPA can route to sign-in."""

    def authenticate_header(self, request):
        return 'Session realm="api"'


def enforce_csrf(request):
    """CSRF check for endpoints that run before a session exists (sign-in)."""

    def dummy_get_response(_):  # pragma: no cover - never called
        return None

    check = CSRFCheck(dummy_get_response)
    check.process_request(request)
    reason = check.process_view(request, None, (), {})
    if reason:
        raise exceptions.PermissionDenied(f"CSRF Failed: {reason}", code="csrf_failed")
