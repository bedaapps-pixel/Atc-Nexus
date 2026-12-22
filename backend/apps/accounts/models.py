from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.sessions.base_session import AbstractBaseSession
from django.core.validators import RegexValidator
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone

from .capabilities import Grant as GrantName
from .capabilities import Role


def normalize_username(value: str) -> str:
    return (value or "").strip().lower()


class UserManager(BaseUserManager):
    def get_by_natural_key(self, username):
        return self.get(username=normalize_username(username))

    def create_user(self, username, password=None, **fields):
        user = self.model(username=normalize_username(username), **fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.full_clean(exclude=["password"])
        user.save(using=self._db)
        return user


class User(AbstractBaseUser):
    """Named local account. No self-registration; deactivation keeps history."""

    username = models.CharField(
        max_length=64,
        unique=True,
        validators=[RegexValidator(r"^[a-z0-9][a-z0-9._-]{2,63}$",
                                   "Use 3–64 lowercase letters, digits, dot, dash or underscore.")],
    )
    full_name = models.CharField(max_length=150)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.VIEWER)
    is_active = models.BooleanField(default=True)
    must_change_password = models.BooleanField(default=True)
    position = models.CharField(max_length=120, blank=True)
    department = models.CharField(max_length=120, blank=True)
    email = models.EmailField(blank=True)
    photo_key = models.CharField(max_length=16, blank=True, editable=False)  # empty without a ProfilePhoto
    preferences = models.JSONField(default=dict, blank=True)
    date_joined = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    password_changed_at = models.DateTimeField(null=True, blank=True)

    objects = UserManager()

    USERNAME_FIELD = "username"
    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        ordering = ["full_name", "username"]
        constraints = [models.UniqueConstraint(Lower("username"), name="user_username_ci_unique")]

    def __str__(self):
        return self.username

    def save(self, *args, **kwargs):
        self.username = normalize_username(self.username)
        super().save(*args, **kwargs)

    @property
    def grant_names(self) -> set[str]:
        cache = getattr(self, "_grant_cache", None)
        if cache is None:
            cache = set(self.grants.values_list("permission", flat=True))
            self._grant_cache = cache
        return cache

    def has_capability(self, capability: str) -> bool:
        from .capabilities import has_capability

        return self.is_active and has_capability(self.role, self.grant_names, capability)

    def capabilities(self) -> list[str]:
        from .capabilities import effective_capabilities

        return effective_capabilities(self.role, self.grant_names) if self.is_active else []


class Grant(models.Model):
    """Individual permission on top of the role (see capabilities.GRANTABLE)."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="grants")
    permission = models.CharField(max_length=40, choices=GrantName.choices)
    granted_by = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name="+")
    granted_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "permission"], name="grant_unique")]
        ordering = ["permission"]


class ProfilePhoto(models.Model):
    """Kept apart from the account, so that reading accounts never reads pictures. Written by photos.py only."""

    user = models.OneToOneField(User, primary_key=True, on_delete=models.CASCADE, related_name="+")
    image = models.BinaryField()


class UserSession(AbstractBaseSession):
    """Server-side session. `session_key` holds the SHA-256 digest of the cookie value, never the value."""

    session_key = models.CharField(max_length=64, primary_key=True)
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.CASCADE, related_name="sessions")

    @classmethod
    def get_session_store_class(cls):
        from .session_store import SessionStore

        return SessionStore

    class Meta:
        indexes = [models.Index(fields=["expire_date"])]
