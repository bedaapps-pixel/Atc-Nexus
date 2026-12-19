from .models import AuditEvent

SECRET_KEYS = {"password", "new_password", "current_password", "temporary_password", "token", "secret"}


def _clean(value):
    if isinstance(value, dict):
        return {k: ("***" if k in SECRET_KEYS else _clean(v)) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_clean(v) for v in value]
    return value


def client_ip(request) -> str | None:
    """Client address; trusts X-Forwarded-For only as far as the configured proxy count."""
    if request is None:
        return None
    from django.conf import settings

    hops = settings.NEXUS_PROXY_COUNT
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if hops and forwarded:
        chain = [part.strip() for part in forwarded.split(",") if part.strip()]
        if len(chain) >= hops:
            return chain[-hops] or None
    return request.META.get("REMOTE_ADDR") or None


def record(action: str, *, request=None, actor=None, result=AuditEvent.Result.SUCCESS,
           target=None, target_type: str = "", target_id: str = "", target_label: str = "",
           detail: dict | None = None, actor_name: str = "") -> AuditEvent:
    if actor is None and request is not None and getattr(request, "user", None) is not None:
        actor = request.user if request.user.is_authenticated else None
    if target is not None:
        target_type = target_type or target._meta.model_name
        target_id = target_id or str(target.pk)
        target_label = target_label or str(target)
    return AuditEvent.objects.create(
        action=action,
        actor=actor,
        actor_name=actor_name or (actor.username if actor else ""),
        result=result,
        target_type=target_type,
        target_id=target_id,
        target_label=target_label[:200],
        ip_address=client_ip(request),
        detail=_clean(detail or {}),
    )
