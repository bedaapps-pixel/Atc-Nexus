from celery import shared_task

from . import services


@shared_task(name="reporting.build_export", acks_late=True)
def build_export(export_id: str) -> None:
    services.run(export_id)
