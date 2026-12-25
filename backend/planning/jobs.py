"""The work behind an upload, one at a time, in a program of its own. The queue is the table of batches."""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

from django.db import DatabaseError, connection, transaction
from django.db.models import Case, F, Model, QuerySet, When
from django.utils import timezone

from engine import workbooks
from engine.allocate import plan
from engine.model import Off, Plan
from engine.workbooks import REFERENCE, Refused, Upload, read_batch
from team import faults, notices

from . import bulk, deductions, steps, store
from .models import BATCH_TABLES, STEP_TABLES, Batch, Event, Order, SignInTry, Site, SourceFile
from .sessions import SessionStore
from .web import note

log = logging.getLogger("nexus.work")
PREVIEW_LASTS = timedelta(hours=1)  # p5
PUBLICATIONS_KEPT = 10  # p5
TRIES = 2
PLAN_CHANGES = ("published", "used_again")  # read through plan_changes()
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
    for batch in stuck.filter(tries__gte=TRIES).select_related("uploaded_by"):
        _end(batch, Batch.State.FAILED, ["The calculation stopped twice. Upload the files again."])
        _not_taken(batch, "stopped")
    stuck.filter(tries__lt=TRIES).update(state=Batch.State.WAITING)


def work_out(batch: Batch) -> None:
    try:
        written = _work_out(batch)
    except Refused as e:
        _end(batch, Batch.State.REFUSED, e.problems)
        _not_taken(batch, "files", problems=len(e.problems))
    except Exception as e:
        log.exception("batch %s could not be worked out", batch.pk)
        n = faults.caught(e, "worker")
        words = "Nexus could not work these files out. The plan in use was not touched."
        _end(batch, Batch.State.FAILED, [faults.told(words, n)])
        _not_taken(batch, "fault", **({"fault": faults.number(n)} if n else {}))
    else:
        if written:
            bulk.count(BATCH_TABLES)


@dataclass(slots=True, frozen=True)
class Worked:
    """What the files of a plan give, and what beside them it was worked out with."""

    read: workbooks.Batch
    plan: Plan
    exclusions: int  # the state of the list of excluded materials
    excluded: frozenset[steps.Material]


def _written(
    batch: Batch,
    files: list[SourceFile],
    kept: SourceFile | None,
    write: Callable[[Site, Worked], bool],
    *,
    whole: bool = True,
) -> bool:
    """The one road of every plan that is worked out, new or again (D021): reads its files, its deductions and the list
    of excluded materials, works out, and writes with `Site` locked, all in one transaction. What `write` puts into the
    rows is kept together with the state of the list, and under a new number (`Batch.written`). A plan that was `due`
    has its deductions in its figures with that, and when it is the one in use the revision grows: a figure never
    changes under the old one (D019).

    False, and nothing is written: the list or the deductions changed since they were read, or `write` said so. It has
    to begin again.
    """
    exclusions, excluded = steps.excluded()
    off = deductions.approved(batch)
    read, result = _from_files(batch, files, kept, excluded, off, whole=whole)
    with transaction.atomic():
        # Nobody changes the plan, the list or a deduction while this is written.
        site = Site.objects.select_for_update().get(pk=1)
        if site.exclusions != exclusions or deductions.approved(batch) != off:
            return False
        if not write(site, Worked(read, result, exclusions, excluded)):
            return False
        of_plan = Batch.objects.filter(pk=batch.pk)
        due = of_plan.values_list("due", flat=True).get()
        of_plan.update(written=F("written") + 1, judged=exclusions, due=False)
        if due:
            deductions.settle(batch)
            if site.active_id == batch.pk:
                site.revision += 1
                site.save(update_fields=["revision"])
                compare_again()
    return True


def _work_out(batch: Batch) -> bool:
    """False: the plan in use or the list of excluded materials changed meanwhile, so nothing was written and it waits
    again."""
    site = Site.objects.select_related("active").get(pk=1)
    active = site.active
    files = list(batch.files.filter(kept=False))
    kept = active and active.files.filter(role=REFERENCE).first()

    def write(now: Site, worked: Worked) -> bool:
        if now.revision != site.revision:
            return False  # it is compared with the plan of whoever changed it since the start
        read, result = worked.read, worked.plan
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
        store.save(batch, result, read.inputs.stock, worked.excluded)
        batch.summary = store.summarise(result, active, worked.excluded)
        batch.state, batch.ready_at, batch.problems = Batch.State.READY, timezone.now(), []
        batch.compared_with, batch.rules = site.revision, steps.RULES
        batch.save(update_fields=["summary", "state", "ready_at", "problems", "compared_with", "rules"])
        return True

    if _written(batch, files, kept, write):
        return True
    Batch.objects.filter(pk=batch.pk).update(state=Batch.State.WAITING, tries=0)
    return False


def _from_files(
    batch: Batch,
    files: list[SourceFile],
    kept: SourceFile | None,
    excluded: frozenset[steps.Material] = frozenset(),
    off: tuple[Off, ...] = (),
    *,
    whole: bool = True,
) -> tuple[workbooks.Batch, Plan]:
    """From files to figures. `kept`: the classification of the plan before; `whole` as in `read_batch`."""
    reference = Upload(kept.name, bytes(kept.data)) if kept else None
    read = read_batch([Upload(f.name, bytes(f.data)) for f in files], batch.cutoff, reference, whole=whole)
    read.inputs.excluded, read.inputs.deductions = excluded, off
    return read, plan(read.inputs)


def read_again(batch: Batch) -> tuple[workbooks.Batch, Plan]:
    """The files of a plan that is in use, worked out as they were for it. Nothing is written."""
    files = [*batch.files.all()]
    sent, kept = [f for f in files if not f.kept], next((f for f in files if f.kept), None)
    _, excluded = steps.excluded()
    return _from_files(batch, sent, kept, excluded, deductions.approved(batch), whole=False)


def fill_steps() -> bool:
    """Works out the steps of one published plan that has none, or judges one again after the list of excluded materials
    changed (D018), or works one out again after a deduction was approved or undone (D019), the one in use first
    (D014). True when there was one.

    Only the last of them changes a figure, and the revision with it. After the others nobody is told that the plan
    changed, and a preview can still be published. One worker at a time, or two would count each other's work as a try
    that failed.
    """
    with connection.cursor() as c:
        c.execute("select pg_try_advisory_lock(%s)", [FILLING])
        if not c.fetchone()[0]:
            return False
    try:
        if wrote := _fill_steps():
            bulk.count(wrote)
        return wrote is not None
    finally:
        try:
            with connection.cursor() as c:
                c.execute("select pg_advisory_unlock(%s)", [FILLING])
        except DatabaseError:
            connection.close()  # the lock goes with it


def _fill_steps() -> tuple[type[Model], ...] | None:
    """The tables that were written: none when it was given up or has to begin again. None: there was nothing to do."""
    with transaction.atomic():
        active = Site.objects.values_list("active", flat=True).get(pk=1)
        first = Case(When(pk=active or 0, then=0), default=1)
        behind = steps.behind().select_for_update(skip_locked=True, no_key=True)
        batch = behind.order_by(first, "-published_at").first()
        if batch is None:
            return None
        batch.begun += 1  # kept whatever comes next: also a stop of the whole program is counted
        batch.save(update_fields=["begun"])
    if batch.begun > TRIES_AGAIN:
        return _cannot(batch, "it was begun and stopped too often")
    log.info("working out the steps of plan %s", batch.pk)
    try:
        with transaction.atomic():
            # Held until the end: `clean_up` leaves it. Publishing and going back wait
            # only while it is written, a moment, and not while it is worked out.
            batch = steps.behind().select_for_update(skip_locked=True, no_key=True).filter(pk=batch.pk).first()
            if batch is None:
                return ()
            files = list(batch.files.all())
            other: list[bool] = []

            def write(_: Site, worked: Worked) -> bool:
                again = store.write_again if batch.due else store.add_steps
                changed = again(batch, worked.plan, worked.read.inputs.stock, worked.excluded)
                if changed is None:
                    other.append(True)
                    return False
                _tell(batch, worked, changed)
                if worked.exclusions != batch.judged or batch.due:
                    said = {k: v for k, v in batch.summary.items() if k != "excluded"}
                    batch.summary = said | store.standing(worked.plan)
                if batch.due:  # two orders with one turn: that can end with a deduction
                    batch.summary |= store.what_was_found(worked.plan)
                batch.rules, batch.begun = steps.RULES, 0
                batch.save(update_fields=["rules", "begun", "summary"])
                return True

            sent, kept = [f for f in files if not f.kept], next((f for f in files if f.kept), None)
            if _written(batch, sent, kept, write, whole=False):
                return BATCH_TABLES if batch.due else (*STEP_TABLES, Order)
            if not other:  # the list changed while it was judged: it was no try that failed
                Batch.objects.filter(pk=batch.pk).update(begun=0, judged=max(batch.judged, 0))
                return ()
        return _cannot(batch, "its files give other figures than those that were published")
    except DatabaseError:
        raise  # the database may be away for a moment: the next round tries again
    except Refused as e:
        return _cannot(batch, " ".join(e.problems))
    except Exception as e:
        log.exception("the steps of plan %s", batch.pk)
        faults.caught(e, "worker")
        return _cannot(batch, "the calculation stopped")


def _tell(batch: Batch, worked: Worked, changed: dict[str, int]) -> None:
    """Who looks at an old plan later finds why an order in it stands otherwise than when it was published."""
    if batch.due:
        off = [[*map(str, x)] for x in worked.read.inputs.deductions]
        note("Nexus", "taken_off_worked", str(batch.pk), deductions=off, orders=changed)
    elif batch.rules != steps.RULES or worked.exclusions == batch.judged:
        note("Nexus", "worked_again", str(batch.pk), rules=[batch.rules, steps.RULES], orders=changed)
    if worked.exclusions != batch.judged:
        note("Nexus", "judged_again", str(batch.pk), exclusions=[batch.judged, worked.exclusions], orders=changed)


def compare_again() -> None:
    """The previews that wait speak of the plan, or of the list of excluded materials, before this change. The caller
    holds `Site`."""
    Batch.objects.filter(state=Batch.State.READY).update(state=Batch.State.WAITING, tries=0)


def judge_again() -> None:
    """A plan that could not be judged with the list before is tried with this one. One that is worked on at this
    moment is not waited for: whoever writes it finds the list changed."""
    left = Batch.objects.filter(judged=steps.CANNOT).select_for_update(skip_locked=True, no_key=True)
    Batch.objects.filter(pk__in=list(left.values_list("pk", flat=True))).update(judged=0, begun=0)


def _cannot(batch: Batch, why: str) -> tuple[()]:
    """Said on the pages, and not tried again and again. A plan whose steps are there keeps them: only its judgement
    stays that of the list before. With a change of its deductions it is that change which is taken back (D019), and
    whatever else is to be done about the plan has its turn after that."""
    if batch.due:
        log.error("plan %s stays without the change of its deductions: %s", batch.pk, why)
        for pair in deductions.take_back(batch.pk):
            note("Nexus", "taken_back", str(batch.pk), pair=[pair.order_ref, pair.reservation_ref], why=why)
        return ()
    if steps.standing(batch) == "ready":
        log.error("plan %s stays as it was judged: %s", batch.pk, why)
        Batch.objects.filter(pk=batch.pk).update(judged=steps.CANNOT, begun=0)
    else:
        log.error("plan %s stays without steps: %s", batch.pk, why)
        Batch.objects.filter(pk=batch.pk).update(rules=steps.CANNOT, begun=0)
    return ()


def _not_taken(batch: Batch, why: str, **more: Any) -> None:
    """The files arrived, and that line says so; that they cannot be a plan is another one, for whoever sent them. Not
    what is wrong in them: that would be what a file holds."""
    refused = {"result": Event.Result.REFUSED, "why": why, "cutoff": str(batch.cutoff)}
    note(batch.uploaded_by.username, "uploaded", str(batch.pk), ref=batch.pk, **refused, **more)


def _end(batch: Batch, state: str, problems: list[str]) -> None:
    Batch.objects.filter(pk=batch.pk).update(state=state, problems=problems)


def plan_changes() -> QuerySet[Event]:
    """The lines after which another plan was in use, the newest first. One that was refused changed nothing (R062)."""
    return Event.objects.filter(what__in=PLAN_CHANGES, result=Event.Result.DONE).order_by("-pk")


def kept_plans(active: int | None) -> list[int]:
    """The last ten, the plan in use, and the one that was in use before it: whoever changed the plan can take that
    step back."""
    published = Batch.objects.filter(state=Batch.State.PUBLISHED).order_by("-published_at")
    change = plan_changes().first()
    before = change and change.detail.get("before")
    return [p for p in (*published.values_list("pk", flat=True)[:PUBLICATIONS_KEPT], active, before) if p]


def plans_in_line(active: int) -> QuerySet[Batch]:
    """The plans that are kept and led to the one in use, the oldest first. Back from it stands the plan over which it
    was published, and so on: one that was taken back is not among them, also after the next was published (R069)."""
    under = {of: d.get("before") for of, d in plan_changes().filter(what="published").values_list("target", "detail")}
    line, at = {active}, under.get(str(active))
    while at and at not in line:
        line.add(at)
        at = under.get(str(at))
    return Batch.objects.filter(pk__in=line.intersection(kept_plans(active))).order_by("published_at", "pk")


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
    faults.clean_up()
    notices.clean_up()
