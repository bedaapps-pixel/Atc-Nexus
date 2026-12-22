from celery import shared_task

from . import services


@shared_task(name="snapshots.process_batch", acks_late=True)
def process_batch(batch_id: int) -> None:
    services.process_batch(batch_id)


@shared_task(name="snapshots.purge_batch")
def purge_batch(batch_id: int) -> None:
    services.purge(batch_id)
