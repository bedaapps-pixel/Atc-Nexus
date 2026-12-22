from celery import shared_task
from django.core.cache import cache

HEARTBEAT_KEY = "worker:heartbeat"
HEARTBEAT_SECONDS = 180


@shared_task(name="core.ping")
def ping() -> str:
    """Worker liveness check used by deployment smoke tests."""
    return "pong"


@shared_task(name="core.heartbeat", expires=60)
def heartbeat() -> None:
    """Runs every minute; `/health` reports the worker as unavailable when it stops."""
    cache.set(HEARTBEAT_KEY, "1", HEARTBEAT_SECONDS)


@shared_task(name="core.housekeeping", expires=3600)
def housekeeping() -> None:
    from .housekeeping import run

    run()
