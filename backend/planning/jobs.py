"""The work behind an upload, one at a time, in a program of its own. The queue is the table of batches."""

from __future__ import annotations

import logging
from datetime import timedelta

from django.db import DatabaseError, connection, transaction
from django.db.models import Case, When
from django.utils import timezone

from engine import workbooks
from engine.allocate import plan
from engine.model import Plan
from engine.workbooks import REFERENCE, Refused, Upload, read_batch

from . import bulk, steps, store
from .models import BATCH_TABLES, STEP_TABLES, Batch, Event, Order, SignInTry, Site, SourceFile
from .sessions import SessionStore
from .web import note

log = logging.getLogger("nexus.work")
PREVIEW_LASTS = timedelta(hours=1)  # p5
PUBLICATIONS_KEPT = 10  # p5
TRIES = 2
PLAN_CHANGES = ("published", "used_again")  # the events after which another plan is in use
FILLING = 2052  # the lock of whoever fills in steps: any number that nothing else uses
TRIES_AGAIN = 3  # for a plan that is published: its files are not sent again by themselves, so once more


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
        written = _work_out(batch)
    except Refused as e:
        _end(batch, Batch.State.REFUSED, e.problems)
    except Exception:
        log.exception("batch %s could not be worked out", batch.pk)
        _end(batch, Batch.State.FAILED, ["Nexus could not work these files out. The plan in use was not touched."])
    else:
        if written:
            bulk.count(BATCH_TABLES)


def _work_out(batch: Batch) -> bool:
    """False: the plan in use changed meanwhile, so nothing was written and it waits again."""
    site = Site.objects.select_related("active").get(pk=1)
    active = site.active
    files = list(batch.files.filter(kept=False))
    kept = active and active.files.filter(role=REFERENCE).first()
    read, result = _from_files(batch, files, kept)
    with transaction.atomic():
        # Nobody changes the plan while this is written. Who did so since the start: it is compared with theirs.
        if Site.objects.select_for_update().get(pk=1).revision != site.revision:
            Batch.objects.filter(pk=batch.pk).update(state=Batch.State.WAITING, tries=0)
            return False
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
        store.save(batch, result, read.inputs.stock)
        batch.summary = store.summarise(result, active)
        batch.state, batch.ready_at, batch.problems = Batch.State.READY, timezone.now(), []
        batch.compared_with, batch.rules = site.revision, steps.RULES
        batch.save(update_fields=["summary", "state", "ready_at", "problems", "compared_with", "rules"])
    return True


def _from_files(
    batch: Batch, files: list[SourceFile], kept: SourceFile | None, *, whole: bool = True
) -> tuple[workbooks.Batch, Plan]:
    """The one road from files to figures. `kept`: the classification of the plan before; `whole` as in `read_batch`."""
    reference = Upload(kept.name, bytes(kept.data)) if kept else None
    read = read_batch([Upload(f.name, bytes(f.data)) for f in files], batch.cutoff, reference, whole=whole)
    return read, plan(read.inputs)


def fill_steps() -> bool:
    """Works out the steps of one published plan that has none, the one in use first (D014). True when there was one.

    No figure changes, nor the revision: nobody is told that the plan changed, and a preview can still be published.
    One worker at a time, or two would count each other's work as a try that failed.
    """
    with connection.cursor() as c:
        c.execute("select pg_try_advisory_lock(%s)", [FILLING])
        if not c.fetchone()[0]:
            return False
    try:
        if done := _fill_steps():
            bulk.count((*STEP_TABLES, Order))
        return done
    finally:
        try:
            with connection.cursor() as c:
                c.execute("select pg_advisory_unlock(%s)", [FILLING])
        except DatabaseError:
            connection.close()  # the lock goes with it


def _fill_steps() -> bool:
    with transaction.atomic():
        active = Site.objects.values_list("active", flat=True).get(pk=1)
        first = Case(When(pk=active or 0, then=0), default=1)
        behind = steps.behind().select_for_update(skip_locked=True, no_key=True)
        batch = behind.order_by(first, "-published_at").first()
        if batch is None:
            return False
        batch.begun += 1  # kept whatever comes next: also a stop of the whole program is counted
        batch.save(update_fields=["begun"])
    if batch.begun > TRIES_AGAIN:
        return _cannot(batch, "it was begun and stopped too often")
    log.info("working out the steps of plan %s", batch.pk)
    try:
        with transaction.atomic():
            # Held until the end: `clean_up` leaves it. Publishing and going back do
            # not wait for it, they only point to a plan.
            batch = steps.behind().select_for_update(skip_locked=True, no_key=True).filter(pk=batch.pk).first()
            if batch is None:
                return True
            files = list(batch.files.all())
            read, result = _from_files(
                batch, [f for f in files if not f.kept], next((f for f in files if f.kept), None), whole=False
            )
            changed = store.add_steps(batch, result, read.inputs.stock)
            if changed is not None:
                # Who looks at an old plan later finds why an order in it stands otherwise than when it was published.
                note("Nexus", "worked_again", str(batch.pk), rules=[batch.rules, steps.RULES], orders=changed)
                batch.rules, batch.begun = steps.RULES, 0
                batch.save(update_fields=["rules", "begun"])
                return True
        return _cannot(batch, "its files give other figures than those that were published")
    except DatabaseError:
        raise  # the database may be away for a moment: the next round tries again
    except Refused as e:
        return _cannot(batch, " ".join(e.problems))
    except Exception:
        log.exception("the steps of plan %s", batch.pk)
        return _cannot(batch, "the calculation stopped")


def _cannot(batch: Batch, why: str) -> bool:
    """Said on the pages, and not tried again and again."""
    log.error("plan %s stays without steps: %s", batch.pk, why)
    Batch.objects.filter(pk=batch.pk).update(rules=steps.CANNOT, begun=0)
    return True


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
        # One whose steps are being filled in goes the next time: nobody has to wait for that here.
        old = Batch.objects.filter(state=Batch.State.PUBLISHED).exclude(pk__in=kept_plans(active))
        gone = list(old.select_for_update(skip_locked=True).values_list("pk", flat=True))
        Batch.objects.filter(pk__in=gone).delete()
    steps.sweep()
    SignInTry.objects.filter(at__lt=now - timedelta(days=1)).delete()
    SessionStore.clear_expired()
