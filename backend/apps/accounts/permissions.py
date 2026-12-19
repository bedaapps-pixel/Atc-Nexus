from rest_framework.permissions import BasePermission


class IsReady(BasePermission):
    """Signed in, active, and not waiting on a forced password change.

    Views that must stay reachable during a forced change set `allow_pending_password = True`.
    """

    message = "Change your temporary password to continue."
    code = "password_change_required"

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated and user.is_active):
            return False
        if user.must_change_password and not getattr(view, "allow_pending_password", False):
            return False
        return True


def capability_required(capability: str):
    class HasCapability(IsReady):
        def has_permission(self, request, view):
            if not super().has_permission(request, view):
                return False
            if not request.user.has_capability(capability):
                self.message = "You do not have permission for this action."
                self.code = "permission_denied"
                return False
            return True

    HasCapability.__name__ = f"Has_{capability}"
    return HasCapability
