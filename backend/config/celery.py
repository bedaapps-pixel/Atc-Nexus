import os

from celery import Celery
from celery.signals import after_setup_logger, worker_ready

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("atc_nexus")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()


@worker_ready.connect
def _announce(**_):
    """Healthy as soon as it takes jobs, without waiting for the first tick of the clock."""
    from apps.core.tasks import heartbeat

    heartbeat()


@after_setup_logger.connect
def _collect_errors(logger, **_):
    """Celery replaces the log handlers of Django with its own."""
    from apps.core.monitoring import ErrorCollector

    logger.addHandler(ErrorCollector(source="worker"))
