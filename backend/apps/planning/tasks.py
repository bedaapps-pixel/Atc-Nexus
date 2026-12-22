from celery import shared_task
from celery.signals import worker_ready


@shared_task(name="planning.refresh_readiness", acks_late=True)
def refresh_readiness(batch_id: int) -> None:
    from . import exclusions

    exclusions.refresh(batch_id)


@shared_task(name="planning.refresh_active")
def refresh_active() -> None:
    from apps.snapshots.models import SnapshotPointer

    from . import exclusions

    batch = SnapshotPointer.get().active
    if batch is not None:
        exclusions.refresh(batch.pk)


@worker_ready.connect
def _catch_up(**_):
    """Redis keeps no queue across restarts: finish a refresh that was lost, or one needed after an upgrade."""
    refresh_active.delay()
