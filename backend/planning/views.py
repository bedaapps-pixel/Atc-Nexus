"""The addresses the pages call. They check, then hand over: the figures come from `store`, the work from `jobs`."""

from __future__ import annotations

import hashlib
import re
from collections import Counter
from collections.abc import Callable, Iterable, Mapping
from datetime import date
from functools import cache
from pathlib import Path
from typing import Any

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import DatabaseError, IntegrityError, connection, transaction
from django.http import FileResponse, HttpRequest, HttpResponse, JsonResponse
from django.middleware.csrf import get_token
from django.utils import timezone
from django.views.decorators.http import require_safe
from psycopg import Cursor

from engine.rules import DEFAULT_MONTHS, MAX_MONTHS, STALE_AFTER, months_from
from engine.steps import material_key
from engine.workbooks import MAX_FILE, REFERENCE
from team import beside, changed, own, things
from team.acts import UNKNOWN
from team.rights import rights_of
from team.turns import glance

from . import deductions, door, jobs, steps, store
from .excel import Column, chosen, handed, materials_book, words_of
from .jobs import PREVIEW_LASTS, kept_plans, plan_changes
from .models import Batch, Finding, Material, SignInTry, Site, SourceFile, User
from .once import once
from .periods import view_of
from .web import (
    POLICY,
    Stop,
    active,
    address,
    body,
    call,
    counted_as,
    let_try,
    may_try,
    months_of,
    needs,
    not_done,
    note,
    same_plan,
    speaks_of,
    whole,
    with_steps,
)

FINDINGS_SHOWN = 5000
COMPARE = (
    "Another plan came into use after this was compared, so it was not published. Look at the new comparison first."
)

# ------------------------------------------------------------------ the person


def me_of(request: HttpRequest) -> dict[str, Any]:
    user = request.user
    rights = rights_of(user) if user.is_authenticated else []
    return {
        "csrf": get_token(request),
        "rights": rights,  # what the page offers. The server asks again at each address
        "user": {
            "id": user.pk,  # by it a browser that several people use tells what it did for whom
            "fullName": user.shown,
            "mustChange": user.must_change,
            "mayPublish": "publish" in rights,  # for a page of the version before
        }
        if user.is_authenticated
        else None,
        # Asked while a page is drawn, so it comes with the answer about who is there and not after it.
        "own": own.of(user) if user.is_authenticated else None,
    }


@call("GET", open_to_all=True)
def me(request):
    return me_of(request)


@call("POST", open_to_all=True, most=4096)  # anyone may send this, so many at once must cost nothing
def sign_in(request):
    data = body(request)
    name, password = str(data.get("name", "")).strip()[:150], str(data.get("password", ""))
    # “Ann” and “ann” are one person, for the door and for the count of wrong tries.
    person = User.objects.filter(username__iexact=name).first()
    counted = counted_as(person.username if person else name)
    try:
        user = _right_password(request, person, name, counted, password)
    except Stop as e:
        # Whose name it is stands in the activity only when there is such an account: people type their password into
        # the wrong box. A sign-in that found no place to wait was never tried.
        if e.body["code"] != "busy":
            not_done(person.username if person else UNKNOWN, "signed_in", e.body["code"])
        raise
    login(request, user)
    note(user.username, "signed_in")
    response = JsonResponse(me_of(request))
    door.remember(request, response, user)
    return response


def _right_password(request: HttpRequest, person: User | None, name: str, counted: str, password: str) -> User:
    browser = door.known(request, person)
    where, own = browser or address(request), bool(browser)
    may_try(counted, where, own=own)  # who has to wait anyway takes nobody's turn
    with door.turn(counted, own=own):
        let_try(counted, where, own=own)
        user = authenticate(request, username=person.username if person else name, password=password)
    if user is None:
        raise Stop(401, "wrong", "The name or the password is wrong.")
    SignInTry.objects.filter(name=counted, address=where).delete()
    return user


@call("POST", open_to_all=True)
def sign_out(request):
    who = request.user.username  # blank: nobody was signed in, or not any more
    logout(request)
    if who:
        note(who, "signed_out")
    return me_of(request)


@call("POST", right="read", new_password=True, act="changed_password")
def password(request):
    data, user = body(request), request.user
    old, new = str(data.get("old", "")), str(data.get("new", ""))
    counted, where = counted_as(user.username), address(request)
    may_try(counted, where, own=True)
    with door.turn(counted, own=True):
        let_try(counted, where, own=True)
        right = user.check_password(old)
    if not right:
        raise Stop(400, "old", "The present password is wrong.")
    SignInTry.objects.filter(name=counted, address=where).delete()
    if old == new:
        raise Stop(400, "new", "Choose a password you have not used here.")
    try:
        validate_password(new, user)
    except ValidationError as e:
        raise Stop(400, "new", " ".join(e.messages)) from None
    with transaction.atomic():
        # A Super Admin may have given another one while this was looked at: that one stays (R054).
        now = User.objects.select_for_update(no_key=True).get(pk=user.pk)
        if now.password != user.password or not now.is_active:
            raise Stop(409, "changed", "The password was changed meanwhile, so nothing was changed. Sign in again.")
        user.set_password(new)  # every other session of the account ends with this
        user.must_change = False
        user.save(update_fields=["password", "must_change"])
    update_session_auth_hash(request, user)
    note(user.username, "changed_password")
    response = JsonResponse(me_of(request))
    door.remember(request, response, user)
    return response


# ------------------------------------------------------------------ the data


def _batch(b: Batch, site: Site, found: Mapping[int, Counter]) -> dict[str, Any]:
    return {
        "id": b.pk,
        "state": b.state,
        "cutoff": b.cutoff,
        "uploadedBy": b.uploaded_by.shown,
        "uploadedAt": b.uploaded_at,
        "publishedBy": b.published_by and b.published_by.shown,
        "publishedAt": b.published_at,
        "until": b.ready_at + PREVIEW_LASTS if b.state == Batch.State.READY else None,
        "inUse": b.pk == site.active_id,
        "problems": b.problems,
        "summary": store.shown_summary(b, found.get(b.pk, Counter())),
    }


@call("GET", right="read")
def revision(request):
    """Asked by every open page each minute. `steps`: whether what each order waits for is there (`steps.standing`).
    `site`: the program of the pages as they are now, for a page that was opened before a release.
    `team=1`: with what concerns the person who asks, which pages without the team never ask for."""
    site = Site.objects.select_related("active").get(pk=1)
    out = {"revision": site.revision, "today": timezone.localdate()}
    if program := _program(settings.SITE):
        out["site"] = program
    if request.GET.get("team"):
        out["tasks"] = glance(request.user)
    if site.active is None:
        return out
    return out | {"steps": steps.standing(site.active)} | _judged(site, site.active)


@cache
def _program(site: str | Path) -> str:
    """As the first page names it, and another program has another name. Read once: the server
    gives the pages it was started with (whitenoise). Empty: they are not built."""
    index = Path(site) / "index.html"
    found = index.is_file() and re.search(r'<script type="module"[^>]* src="([^"]+)"', index.read_text("utf-8"))
    return found[1] if found else ""


def _judged(site: Site, plan: Batch) -> dict[str, Any]:
    """`written`: which writing of the plan the pages read; when it is another one they read again (D018). `judging`:
    whether it was judged with the list of excluded materials as it is now (`steps.judging`); `due`, a deduction that
    was approved or undone is not in its figures yet, and that says more (D019)."""
    return {"written": plan.written, "judging": "due" if plan.due else steps.judging(plan, site.exclusions)}


@call("GET", right="read")
def data(request):
    return data_of(request)


def data_of(request: HttpRequest) -> dict[str, Any]:
    site = Site.objects.select_related("active").get(pk=1)
    batches = Batch.objects.select_related("published_by", "uploaded_by")
    # Whoever only reads hears of a plan when it is published.
    upload = batches.exclude(state=Batch.State.PUBLISHED).first() if request.user.may_publish else None
    kept = batches.filter(state=Batch.State.PUBLISHED, pk__in=kept_plans(site.active_id)).order_by("-published_at")
    found = store.not_shown([*kept, *([upload] if upload else [])])
    return {
        "revision": site.revision,
        "today": timezone.localdate(),
        "staleAfter": STALE_AFTER,
        "defaultMonths": DEFAULT_MONTHS,
        "upload": upload and _waiting(request.user, upload, site, found),
        "otherClassification": _other_classification(site) if request.user.may_publish else None,
        **(_judged(site, site.active) if site.active else {"written": 0, "judging": "ready"}),
        "judgedWith": site.active.judged if site.active else 0,
        "excluded": Material.objects.filter(batch=site.active_id, excluded=True).count(),
        **({"takenOff": off} if site.active and (off := len(deductions.told(site.active))) else {}),
        "published": [_batch(b, site, found) for b in kept],
        "working": site.worker_alive,
    }


def _is_of(user: User, upload: Batch) -> bool:
    """A preview belongs to who uploaded the files (p5): nobody else sees what is in it, publishes it or drops it."""
    return upload.uploaded_by_id == user.pk


def _waiting(user: User, upload: Batch, site: Site, found: Mapping[int, Counter]) -> dict[str, Any] | None:
    """The upload that is not published yet. Whoever did not upload it hears whose files wait and until when; one that
    could not be taken keeps nobody else from anything, so it is no news to them."""
    said = _batch(upload, site, found) | {"mine": _is_of(user, upload)}
    if not said["mine"]:
        return None if upload.state in (Batch.State.REFUSED, Batch.State.FAILED) else said | {"summary": {}}
    older = upload.state == Batch.State.READY and site.active and upload.cutoff < site.active.cutoff
    return said | {
        "files": list(upload.files.order_by("pk").values("role", "name", "rows", "kept")),
        "tooOld": _too_old(upload, site.active) if older else None,
    }


@call("POST", right="publish", most=settings.FILES_MAX * MAX_FILE + 1024 * 1024, act="uploaded")
def upload(request):
    files = request.FILES.getlist("files")
    if request._stream._pos < request._stream.limit:  # cut off: the last file would be missing, and nobody told
        raise Stop(400, "bad_request", "The files did not arrive whole. Send them again.")
    try:
        cutoff = date.fromisoformat(request.POST.get("cutoff", ""))
    except ValueError:
        raise Stop(400, "cutoff", "Choose the day the files were taken from Odoo.") from None
    speaks_of(request, f"Files of {_day(cutoff)}")
    if cutoff > timezone.localdate():
        raise Stop(400, "cutoff", "The day of the files cannot be after today.")
    if not 4 <= len(files) <= settings.FILES_MAX:
        raise Stop(400, "files", "Four files are needed, and a fifth only when the classification changed.")
    if any(f.size > MAX_FILE for f in files):
        raise Stop(400, "files", "A file is larger than 32 MB.")
    site = Site.objects.select_related("active").get(pk=1)
    digests = [hashlib.file_digest(f, "sha256").hexdigest() for f in files]
    if site.active and cutoff < site.active.cutoff:
        raise Stop(400, "cutoff", _older(site.active, cutoff, set(digests)))
    if site.active and cutoff == site.active.cutoff and _same_files(site.active, set(digests)):
        raise Stop(409, "same", "These files are the plan in use already.")
    try:
        with transaction.atomic():
            Site.objects.select_for_update().get(pk=1)  # one after the other: two at once do not fit into memory
            _seen(request)
            # An upload that was not published makes room, also one of somebody who is away: a preview blocks nobody.
            # One that is being worked out does not.
            Batch.objects.filter(state__in=Batch.DROPPABLE).delete()
            batch = Batch.objects.create(cutoff=cutoff, uploaded_by=request.user)
            for f, digest in zip(files, digests, strict=True):
                f.seek(0)
                row = SourceFile.objects.create(batch=batch, name=f.name[:255], data=b"", digest=digest)
                # Straight to the driver, as bytes. Django writes them out as letters: 300 MB of memory for 31.
                with Cursor(connection.connection) as c:
                    c.execute("update planning_sourcefile set data = %b where id = %s", (f.read(), row.pk))
            note(
                request.user.username,
                "uploaded",
                str(batch.pk),
                ref=batch.pk,
                cutoff=str(cutoff),
                files=[f.name[:255] for f in files],
            )
    except IntegrityError:
        raise Stop(409, "busy", "Another upload is being worked out. Wait until it is done.") from None
    return {"id": batch.pk}


def _seen(request: HttpRequest) -> None:
    """New files take the place of a preview of somebody else only when the page showed it. `instead`: the upload that
    it showed, blank for none; the page of the version before does not say it."""
    there = Batch.objects.filter(state=Batch.State.READY).select_related("uploaded_by").first()
    seen = request.POST.get("instead")
    if there and seen is not None and seen != str(there.pk) and not _is_of(request.user, there):
        raise Stop(
            409,
            "theirs",
            f"{there.uploaded_by.shown} uploaded files of {_day(there.cutoff)} in the meantime, and they wait to be "
            "published. Yours were not taken. Check the files once more if yours are to take their place.",
        )


def _same_files(plan: Batch, sent: set[str]) -> bool:
    """The files of this plan once more. The classification may be left out: that of the plan in use is taken then."""
    has = dict(plan.files.values_list("digest", "role"))
    return sent <= has.keys() and all(role == REFERENCE for d, role in has.items() if d not in sent)


def _classification(plan: Batch) -> str | None:
    return plan.files.filter(role=REFERENCE).values_list("digest", flat=True).first()


def _older(active: Batch, chosen: date, sent: set[str], *, waits: bool = False) -> str:
    """Why an earlier day is refused, and the way out when the day in use is the wrong one (p5): back to a plan of the
    list on the page Data, then the files with the right day. `waits`: they are uploaded already, as a preview."""
    said = (
        f"The plan in use is of {_day(active.cutoff)}. You chose {_day(chosen)}, "
        "and files of an earlier day are not published. "
    )
    kept = Batch.objects.filter(state=Batch.State.PUBLISHED, pk__in=kept_plans(active.pk))
    back = kept.filter(cutoff__lte=chosen).order_by("-published_at").first()
    if back is None:
        return said + (
            f"No other plan that is kept is old enough to go back to, so only a day from {_day(active.cutoff)} on "
            "can be published."
        )
    plan = f"the plan of {_day(back.cutoff)}, published {_day(at := timezone.localtime(back.published_at))}, {at:%H:%M}"
    # Files without a classification take the one of the plan in use, and that is the older plan by then.
    now, then = _classification(active), _classification(back)
    other = len(sent) <= 4 and now is not None and now != then
    if back.cutoff == chosen and _same_files(back, sent) and not other:
        return said + (
            f"If the day in use is wrong, use {plan}, again: it stands under “Other plans”. It was made from these "
            "very files, so nothing else has to be done."
        )
    said += f"If the day in use is wrong, first use {plan}, again: it stands under “Other plans”. "
    if not waits:
        return said + (
            "Then upload these files with the right day"
            + (", and the classification with them: that plan does not have it." if other else ".")
        )
    return said + (
        "These files are then compared once more and can be published"
        + (
            f", {'with the classification of that plan' if then else 'without a classification'}. If the one of now is "
            "right, upload the files again with it."
            if other
            else "."
        )
    )


def _too_old(preview: Batch, active: Batch) -> str:
    sent = set(preview.files.filter(kept=False).values_list("digest", flat=True))
    return _older(active, preview.cutoff, sent, waits=True)


def _day(d: date) -> str:
    """As the pages write it."""
    return f"{d.day} {d:%b %Y}"


def _other_classification(site: Site) -> date | None:
    """After going back, files without a classification take the one of the older plan, or have none. When a plan that
    was left on the way there has a newer one, the page says so: the day of that plan. Newer is what was sent last."""
    if site.active is None:
        return None
    left = []  # since the last publication
    for what, detail in plan_changes().values_list("what", "detail"):
        if what != "used_again":
            break
        left.append(detail["before"])
    has = dict(SourceFile.objects.filter(role=REFERENCE, batch__in=left).values_list("digest", "batch__cutoff"))
    sent = SourceFile.objects.filter(role=REFERENCE, kept=False, batch__state=Batch.State.PUBLISHED)
    for digest in sent.order_by("-batch__published_at").values_list("digest", flat=True):
        if digest == _classification(site.active):
            return None
        if digest in has:
            return has[digest]
    return None


def only_theirs(user: User, upload: Batch) -> None:
    if not _is_of(user, upload):
        who = upload.uploaded_by.shown
        raise Stop(
            403,
            "not_yours",
            f"{who} uploaded these files, so only {who} can publish or drop them. Files that you upload take their "
            "place.",
        )


def _locked(request: HttpRequest) -> Site:
    """The one place where the plan in use changes. Two people cannot change it at once."""
    site = Site.objects.select_for_update().get(pk=1)
    same_plan(site, body(request).get("revision"))
    return site


@call("POST", right="publish", act="published")
def publish(request, pk: int):
    """What is published is what the person saw: a fresh preview, compared with the plan in use (p5)."""
    with transaction.atomic():
        site = _locked(request)
        batch = Batch.objects.select_for_update().filter(pk=pk).first()
        if batch and batch.state in (Batch.State.WAITING, Batch.State.WORKING):
            only_theirs(request.user, batch)
            raise Stop(409, "compare", COMPARE)
        if (
            batch is None
            or batch.state != Batch.State.READY
            or not batch.ready_at
            or batch.ready_at < timezone.now() - PREVIEW_LASTS
        ):
            raise Stop(
                409,
                "gone",
                "This upload no longer waits: it was published or dropped, another one took its place, "
                "or its hour has passed. Look at what stands here now.",
            )
        only_theirs(request.user, batch)
        if site.active and batch.cutoff < site.active.cutoff:
            raise Stop(409, "cutoff", _too_old(batch, site.active))
        # The list of excluded materials may have been changed while the version before was at work.
        if batch.compared_with == site.revision and steps.judging(batch, site.exclusions) == "ready":
            batch.state, batch.published_by, batch.published_at = Batch.State.PUBLISHED, request.user, timezone.now()
            batch.save(update_fields=["state", "published_by", "published_at"])
            deductions.carry_on(site.active, batch)
            return _use(request, site, batch, "published")
        batch.state, batch.tries = Batch.State.WAITING, 0
        batch.save(update_fields=["state", "tries"])
    raise Stop(409, "compare", COMPARE)


@call("POST", right="restore", act="used_again")
def use_again(request, pk: int):
    """Goes back to a plan that was published before. Accounts and history are not touched (p5)."""
    with transaction.atomic():
        site = _locked(request)
        batch = Batch.objects.filter(pk=pk, state=Batch.State.PUBLISHED).first()
        if batch is None:
            raise Stop(404, "gone", "That plan is no longer kept.")
        if batch.pk == site.active_id:
            raise Stop(409, "same", "That plan is in use already.")
        return _use(request, site, batch, "used_again")


def _use(request: HttpRequest, site: Site, batch: Batch, what: str) -> dict[str, Any]:
    before, was = site.active_id, site.active
    site.active, site.revision = batch, site.revision + 1
    site.save(update_fields=["active", "revision"])
    jobs.compare_again()
    now = {"cutoff": str(batch.cutoff), "revision": site.revision}
    note(request.user.username, what, str(batch.pk), ref=batch.pk, before=before, **now)
    changed.tell(request.user, what, was, batch, timezone.now())
    return {"revision": site.revision}


@call("POST", right="publish", act="withdrew")
def withdraw(request, pk: int):
    """Drops an upload that was not published."""
    with transaction.atomic():
        batch = Batch.objects.select_for_update().filter(pk=pk).first()
        if batch is None or batch.state not in (*Batch.DROPPABLE, Batch.State.WAITING):
            raise Stop(409, "gone", "This upload cannot be dropped now.")
        only_theirs(request.user, batch)
        batch.delete()
    note(request.user.username, "withdrew", str(pk), ref=pk, cutoff=str(batch.cutoff))
    return {}


@call("GET", right="read")
def findings(request):
    """Of the plan in use, or of the upload that waits: that is when it is time to look (p5)."""
    if request.GET.get("upload"):
        needs(request.user, "publish")
        batch = Batch.objects.filter(
            pk=whole(request.GET["upload"], "upload", 1, 10**9), state=Batch.State.READY
        ).first()
        if batch is None:
            raise Stop(404, "gone", "This upload no longer waits.")
        only_theirs(request.user, batch)
        of = batch.pk
    else:
        of = active(request.GET.get("revision")).active_id
    rows = Finding.shown.filter(batch=of, kind=request.GET.get("kind", "")).order_by("n")
    return {
        "total": rows.count(),
        "rows": list(rows.values("n", "role", "row", "ref", "code", "detail")[:FINDINGS_SHOWN]),
    }


# ------------------------------------------------------------------ the materials


@call("GET", right="read")
@once()
def materials(request):
    site = active(request.GET.get("revision"))
    months, view = months_of(request), view_of(request.GET, site.active.cutoff)
    if view:
        return {"revision": site.revision, "months": months_from(view.first, months)} | store.period_rows(
            site.active, view
        )
    key = request.GET.get("key")
    return {
        "revision": site.revision,
        "months": months_from(site.active.cutoff, months),
        # The card over a name asks for the row of one material, on a page that never read the whole list.
        "rows": store.material_rows(site.active_id, months, None if key is None else (key,)),
    }


@call("GET", right="read")
def material(request, n: int):
    site = active(request.GET.get("revision"))
    months, view = months_of(request), view_of(request.GET, site.active.cutoff)
    detail = store.material_detail(site.active, n, months, timezone.localdate(), view)
    if detail is None:
        raise Stop(404, "gone", "This material is not in the plan.")
    return detail


@call("GET", right="read")
def material_near(request, n: int):
    """The periods of one material alone, by day too: its chart asks for them on the way into a month."""
    site = active(request.GET.get("revision"))
    view = view_of(request.GET, site.active.cutoff, days=True)
    if view is None:
        raise Stop(400, "bad_request", "“by” is half, week or day.")
    near = store.material_near(site.active, n, view)
    if near is None:
        raise Stop(404, "gone", "This material is not in the plan.")
    return {"revision": site.revision, "by": view.by, "months": near}


@call("GET", right="read")
def idle_materials(request):
    """What nobody asks for, apart from the materials and from every total of them (p17). It was found together with the
    steps, so it is asked for as they are."""
    site = with_steps(request.GET.get("revision"))
    rows = store.not_requested(site.active_id, request.GET.get("q", ""))
    return {"revision": site.revision, "total": len(rows), "rows": rows[: store.IDLE_SHOWN]}


@call("GET", right="read")
@once()
def shortages(request):
    site = active(request.GET.get("revision"))
    months = months_of(request)
    return {
        "revision": site.revision,
        "months": months_from(site.active.cutoff, months),
    } | store.shortages(site.active_id, months)


@call("POST", right="export", reads=True, act="exported")
def materials_excel(request):
    data = body(request)
    site = active(data.get("revision", -1))
    view = view_of(data, site.active.cutoff)
    if view is None:
        return _excel(request, "Material Explorer", "materials")
    cut = list(store.cut(site.active, view))
    rows, shown = chosen(data, {x.n: x for x, _ in cut}), words_of(data)
    file = materials_book(
        rows, site, view.count, shown, request.user, "Material Explorer", view, {x.n: series for x, series in cut},
        _beside(site.active, rows, None),
    )  # fmt: skip
    return handed(request, site, "Material Explorer", "materials", len(rows), shown, file)


@call("POST", right="export", reads=True, act="exported")
def shortages_excel(request):
    return _excel(request, "Shortage Analysis", "shortages")


def _beside(batch: Batch, rows: Iterable[store.Line], months: int | None) -> list[tuple[Column, Callable]]:
    """`months=None`: other periods, for which a state of before means nothing."""
    return beside.cells(batch, things.MATERIAL, rows, material_key, beside.MATERIAL_STATE, months)


def _excel(request: HttpRequest, report: str, target: str) -> HttpResponse:
    """The rows on the screen, in the order they stand there, from the same figures. Both pages give the file of
    page 20."""
    data = body(request)
    site = active(data.get("revision", -1))
    months = whole(data.get("months"), "months", 1, MAX_MONTHS)
    rows, shown = chosen(data, {x.n: x for x in store.lines(site.active_id, months)}), words_of(data)
    file = materials_book(rows, site, months, shown, request.user, report, more=_beside(site.active, rows, months))
    return handed(request, site, report, target, len(rows), shown, file)


# ------------------------------------------------------------------ the rest


@call("GET", open_to_all=True)
def health(request):
    """For the server that watches: the database answers, and the worker was seen."""
    return {
        "ok": True,
        "version": settings.VERSION,
        "worker": "ok" if Site.objects.get(pk=1).worker_alive else "silent",
    }


@call("GET", open_to_all=True)
def unknown(request, rest: str = ""):
    raise Stop(404, "unknown", "There is nothing at this address.")


@require_safe
def page(request):
    """Every address that is not the API is a page of the application."""
    index = Path(settings.SITE) / "index.html"
    if not index.is_file():
        return HttpResponse("The pages are not built.", status=503, content_type="text/plain")
    response = FileResponse(index.open("rb"), content_type="text/html; charset=utf-8")
    response["Cache-Control"] = "no-cache"
    if _listens():
        response["Permissions-Policy"] = POLICY.replace("microphone=()", "microphone=(self)")
    return response


def _listens() -> bool:
    """Whether a page may ask for the microphone. A page comes also while the database does not answer."""
    from ai.models import Setting

    try:
        return Setting.listens()
    except DatabaseError:
        return False
