"""The work behind an upload, one at a time, in a program of its own. The queue is the table of batches."""

from __future__ import annotations

import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from engine.allocate import plan
from engine.workbooks import REFERENCE, Refused, Upload, read_batch

from . import store
from .models import Batch, Event, SignInTry, Site, SourceFile
from .sessions import SessionStore

log = logging.getLogger("nexus.work")
PREVIEW_LASTS = timedelta(hours=1)  # p5
PUBLICATIONS_KEPT = 10  # p5
TRIES = 2
PLAN_CHANGES = ("published", "used_again")  # the events after which another plan is in use


def next_batch() -> Batch | None:
    """Takes one waiting upload. Two workers never take the same."""
    if not Batch.objects.filter(state=Batch.State.WAITING).exists():
        return None
    with transaction.atomic():
        batch = Batch.objects.select_for_update(skip_locked=True).filter(state=Batch.State.WAITING).first()
        if batch:
            batch.state, batch.tries = Batch.State.WORKING, batch.tries + 1
            batch.save(update_fields=["state", "tries"])
        return batch


def take_up_again() -> None:
    """After a stop in the middle: what was being worked out starts again, once."""
    stuck = Batch.objects.filter(state=Batch.State.WORKING)
    stuck.filter(tries__gte=TRIES).update(
        state=Batch.State.FAILED, problems=["The calculation stopped twice. Upload the files again."]
    )
    stuck.filter(tries__lt=TRIES).update(state=Batch.State.WAITING)


def work_out(batch: Batch) -> None:
    try:
        _work_out(batch)
    except Refused as e:
        _end(batch, Batch.State.REFUSED, e.problems)
    except Exception:
        log.exception("batch %s could not be worked out", batch.pk)
        _end(batch, Batch.State.FAILED, ["Nexus could not work these files out. The plan in use was not touched."])


def _work_out(batch: Batch) -> None:
    site = Site.objects.select_related("active").get(pk=1)
    active = site.active
    files = list(batch.files.filter(kept=False))
    kept = active and active.files.filter(role=REFERENCE).first()
    reference = Upload(kept.name, bytes(kept.data)) if kept else None
    read = read_batch([Upload(f.name, bytes(f.data)) for f in files], batch.cutoff, reference)
    result = plan(read.inputs)
    with transaction.atomic():
        # Nobody changes the plan while this is written. Who did so since the start: it is compared with theirs.
        if Site.objects.select_for_update().get(pk=1).revision != site.revision:
            Batch.objects.filter(pk=batch.pk).update(state=Batch.State.WAITING, tries=0)
            return
        by_digest = {f.digest: f for f in files}
        batch.files.filter(kept=True).delete()
        for s in read.sources:
            if f := by_digest.get(s.digest):
                f.role, f.rows = s.role, s.rows
                f.save(update_fields=["role", "rows"])
            else:
                SourceFile.objects.create(
                    batch=batch, role=s.role, name=s.name, digest=s.digest, rows=s.rows, data=s.data, kept=True
                )
        store.save(batch, result)
        batch.summary = store.summarise(result, active)
        batch.state, batch.ready_at, batch.problems = Batch.State.READY, timezone.now(), []
        batch.compared_with = site.revision
        batch.save(update_fields=["summary", "state", "ready_at", "problems", "compared_with"])


def _end(batch: Batch, state: str, problems: list[str]) -> None:
    Batch.objects.filter(pk=batch.pk).update(state=state, problems=problems)


def kept_plans(active: int | None) -> list[int]:
    """The last ten, the plan in use, and the one that was in use before it: whoever changed the plan can take that
    step back."""
    published = Batch.objects.filter(state=Batch.State.PUBLISHED).order_by("-published_at")
    change = Event.objects.filter(what__in=PLAN_CHANGES).order_by("-pk").first()
    before = change and change.detail.get("before")
    return [p for p in (*published.values_list("pk", flat=True)[:PUBLICATIONS_KEPT], active, before) if p]


def clean_up() -> None:
    """Uploads nobody published within the hour, and plans that are not kept any more."""
    now = timezone.now()
    with transaction.atomic():
        active = Site.objects.select_for_update().get(pk=1).active_id  # nobody publishes while this looks
        Batch.objects.filter(state=Batch.State.READY, ready_at__lt=now - PREVIEW_LASTS).delete()
        Batch.objects.filter(
            state__in=(Batch.State.REFUSED, Batch.State.FAILED), uploaded_at__lt=now - timedelta(days=1)
        ).delete()
        Batch.objects.filter(state=Batch.State.PUBLISHED).exclude(pk__in=kept_plans(active)).delete()
    SignInTry.objects.filter(at__lt=now - timedelta(days=1)).delete()
    SessionStore.clear_expired()
