import os

from celery import Celery
from celery.signals import worker_ready

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("atc_nexus")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()


@worker_ready.connect
def _announce(**_):
    """Healthy as soon as it takes jobs, without waiting for the first tick of the clock."""
    from apps.core.tasks import heartbeat

    heartbeat()
