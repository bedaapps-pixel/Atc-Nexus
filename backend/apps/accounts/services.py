"""Account rules: last-administrator protection, grants per role, session revocation, temporary passwords."""

import secrets
import string

from django.conf import settings
from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from apps.audit.services import record
from apps.core.exceptions import BusinessRuleError, Conflict

from .capabilities import Role, invalid_grants
from .models import Grant, User, UserSession, normalize_username

PROFILE_FIELDS = ("full_name", "position", "department", "email")


def validate_password(password: str, user: User, field: str = "new_password"):
    try:
        password_validation.validate_password(password, user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError({field: list(exc.messages)})


def revoke_sessions(user: User, keep_session_key: str | None = None) -> int:
    from .session_store import digest

    qs = UserSession.objects.filter(user=user)
    if keep_session_key:
        qs = qs.exclude(session_key=digest(keep_session_key))
    deleted, _ = qs.delete()
    return deleted


def temporary_password() -> str:
    alphabet = string.ascii_letters + string.digits
    while True:
        value = "".join(secrets.choice(alphabet) for _ in range(14))
        if any(c.isdigit() for c in value) and any(c.isalpha() for c in value):
            return value


def _other_active_admins(user: User) -> int:
    return (User.objects.select_for_update()
            .filter(role=Role.SUPER_ADMIN, is_active=True).exclude(pk=user.pk).count())


def _set_grants(user: User, wanted: set[str], actor: User) -> tuple[list[str], list[str]]:
    current = set(user.grants.values_list("permission", flat=True))
    added, removed = sorted(wanted - current), sorted(current - wanted)
    if removed:
        user.grants.filter(permission__in=removed).delete()
    Grant.objects.bulk_create([Grant(user=user, permission=p, granted_by=actor) for p in added])
    user._grant_cache = None
    return added, removed


def _full_clean(user: User):
    try:
        user.full_clean(exclude=["password"])
    except DjangoValidationError as exc:
        raise serializers.ValidationError(exc.message_dict)


def _check_grants(role: str, grants: set[str]):
    bad = invalid_grants(role, grants)
    if bad:
        raise BusinessRuleError(
            f"The {Role(role).label} role cannot hold: {', '.join(sorted(bad))}.",
            code="grant_not_allowed", detail={"grants": sorted(bad)})


@transaction.atomic
def create_user(*, actor: User, request=None, username: str, full_name: str, role: str,
                grants: set[str], password: str | None = None, **profile) -> tuple[User, str]:
    username = normalize_username(username)
    if User.objects.filter(username=username).exists():
        raise BusinessRuleError("That username is already used.", code="username_taken")
    _check_grants(role, grants)
    temp = password or temporary_password()
    candidate = User(username=username, full_name=full_name, role=role, **profile)
    _full_clean(candidate)
    validate_password(temp, candidate, field="password")
    user = User.objects.create_user(username, temp, full_name=full_name, role=role,
                                    must_change_password=True, **profile)
    _set_grants(user, grants, actor)
    record("user.create", request=request, actor=actor, target=user,
           detail={"role": role, "grants": sorted(grants), **{k: profile.get(k, "") for k in PROFILE_FIELDS[1:]}})
    return user, temp


@transaction.atomic
def update_user(*, actor: User, request=None, user_id: int, changes: dict,
                grants: set[str] | None, expected_updated_at=None) -> User:
    user = User.objects.select_for_update().get(pk=user_id)
    if expected_updated_at is not None and user.updated_at != expected_updated_at:
        raise Conflict("Someone else changed this account. Refresh and try again.", code="stale_record")

    before = {f: getattr(user, f) for f in (*PROFILE_FIELDS, "role", "is_active")}
    new_role = changes.get("role", user.role)
    new_active = changes.get("is_active", user.is_active)

    if user.pk == actor.pk and (new_role != user.role or not new_active):
        raise BusinessRuleError("You cannot change your own role or deactivate yourself.", code="self_change")
    was_admin = user.role == Role.SUPER_ADMIN and user.is_active
    stays_admin = new_role == Role.SUPER_ADMIN and new_active
    if was_admin and not stays_admin and _other_active_admins(user) == 0:
        raise BusinessRuleError("At least one active Super Admin must remain.", code="last_admin")

    for field, value in changes.items():
        setattr(user, field, value)
    _full_clean(user)
    user.save()

    current = set(user.grants.values_list("permission", flat=True))
    if grants is not None:
        _check_grants(new_role, grants)
        target = grants
    else:
        target = current - invalid_grants(new_role, current)  # role change drops grants the role cannot hold
    added, removed = _set_grants(user, target, actor)

    revoked = revoke_sessions(user) if before["is_active"] and not user.is_active else 0
    diff = {f: {"from": before[f], "to": getattr(user, f)} for f in before if before[f] != getattr(user, f)}
    if diff or added or removed:
        action = "user.deactivate" if "is_active" in diff and not user.is_active else (
            "user.reactivate" if "is_active" in diff else "user.update")
        record(action, request=request, actor=actor, target=user,
               detail={"changes": diff, "grants_added": added, "grants_removed": removed,
                       "sessions_revoked": revoked})
    return user


@transaction.atomic
def reset_password(*, actor: User, request=None, user_id: int) -> tuple[User, str]:
    user = User.objects.select_for_update().get(pk=user_id)
    if user.pk == actor.pk:
        raise BusinessRuleError("Use Change password for your own account.", code="self_change")
    temp = temporary_password()
    user.set_password(temp)
    user.must_change_password = True
    user.password_changed_at = timezone.now()
    user.save()
    revoked = revoke_sessions(user)
    record("user.reset_password", request=request, actor=actor, target=user, detail={"sessions_revoked": revoked})
    return user, temp


@transaction.atomic
def change_own_password(*, request, current_password: str, new_password: str) -> User:
    user = User.objects.select_for_update().get(pk=request.user.pk)
    if not user.check_password(current_password):
        record("auth.password_change", request=request, result="failure", target=user,
               detail={"reason": "wrong_current_password"})
        raise BusinessRuleError("The current password is not correct.", code="wrong_password")
    if current_password == new_password:
        raise BusinessRuleError("Choose a password different from the current one.", code="same_password")
    validate_password(new_password, user)
    user.set_password(new_password)
    user.must_change_password = False
    user.password_changed_at = timezone.now()
    user.save()
    return user


# ---- sign-in lockout (per username, independent of the per-IP throttle) ----

def _fail_key(username: str) -> str:
    return f"login-fail:{normalize_username(username)}"


def is_locked(username: str) -> bool:
    return cache.get(_fail_key(username), 0) >= settings.NEXUS_LOGIN_MAX_FAILURES


def note_failure(username: str) -> int:
    key = _fail_key(username)
    cache.add(key, 0, settings.NEXUS_LOGIN_LOCK_SECONDS)
    try:
        return cache.incr(key)
    except ValueError:
        cache.set(key, 1, settings.NEXUS_LOGIN_LOCK_SECONDS)
        return 1


def clear_failures(username: str):
    cache.delete(_fail_key(username))
