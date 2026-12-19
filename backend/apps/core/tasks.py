from celery import shared_task


@shared_task(name="core.ping")
def ping() -> str:
    """Worker liveness check used by deployment smoke tests."""
    return "pong"
