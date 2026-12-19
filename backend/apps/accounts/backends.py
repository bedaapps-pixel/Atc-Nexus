from django.contrib.auth.backends import ModelBackend

from .models import User, normalize_username


class UsernameBackend(ModelBackend):
    """Case-insensitive username sign-in. Inactive accounts never authenticate."""

    def authenticate(self, request, username=None, password=None, **kwargs):
        if not username or not password:
            return None
        try:
            user = User.objects.prefetch_related("grants").get(username=normalize_username(username))
        except User.DoesNotExist:
            User().set_password(password)  # equalize timing with the found-user path
            return None
        if user.check_password(password) and self.user_can_authenticate(user):
            return user
        return None

    def get_user(self, user_id):
        user = User.objects.filter(pk=user_id, is_active=True).first()
        return user
