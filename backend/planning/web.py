"""What every request passes through: who may do what, one shape of answer, and the headers."""

from __future__ import annotations

import functools
import json
import logging
from collections.abc import Callable, Iterable, Iterator
from contextlib import contextmanager, nullcontext
from contextvars import ContextVar
from datetime import timedelta
from typing import Any

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured, SuspiciousOperation
from django.db import connection, transaction
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.http.multipartparser import MultiPartParserError
from django.urls import URLPattern
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect

from engine.rules import DEFAULT_MONTHS, MAX_MONTHS
from team import faults
from team.acts import ACTS
from team.acts import known as an_act
from team.rights import REFUSED, known, may

from .models import Event, SignInTry, Site, User
from .steps import standing

log = logging.getLogger("nexus.web")

SIGN_IN_WINDOW = timedelta(minutes=15)
TRIES_FOR_NAME = 5  # from one address
TRIES_FOR_ADDRESS = 20  # then each name has one
BODY_MOST = 128 * 1024  # enough for the rows of an Excel file of 20,000 materials
LIST_MOST = settings.DATA_UPLOAD_MAX_MEMORY_SIZE  # where a row is named by more than a number
ACCOUNT_WINDOW = timedelta(minutes=10)
TRIES_FOR_ACCOUNT = 10  # from everywhere together, but for browsers this person has signed in with (`door.known`)
UNREADABLE = "The request could not be read."
TOO_LARGE = "This is larger than Nexus takes: five files of 32 MB at most."
TOO_LONG = "This is more than Nexus takes at once. Make the search shorter or take off a filter, then try again."
JUDGED_SINCE = "The plan was judged again since this page was read. Look at it as it is now."
OTHER_PLAN = "The plan in use changed after this page was opened, so nothing was done. Look at the new one first."
DONE_MOST = 200  # times in an hour that one person does what is written down each time (`not_too_often`)
REFUSED_MOST = 60  # lines in an hour about what one person was refused in one act: nobody can fill the activity
OPEN = "open"  # in place of a right: whoever asks, also without a sign-in
WRITTEN = "Nexus-Written"  # the header with which a page says which writing of the plan it shows (`Batch.written`)


class Stop(Exception):
    """An answer that is not the one that was asked for. `code` is for the page, `words` for the person."""

    def __init__(self, status: int, code: str, words: str):
        super().__init__(words)
        self.status, self.body = status, {"code": code, "message": words}


def readable(text: str) -> bool:
    """The database takes no zero character, and half a letter (of a pair in UTF-16) can be written nowhere."""
    return "\0" not in text and not any("\ud800" <= c <= "\udfff" for c in text)


BETWEEN = "\x1f"  # no cell of a file can hold it, so it stands in no name
CHOSEN_MOST = 4000  # letters of one filter: the page stops before (`ROOM` in frontend/src/several.ts)


def several(said: str) -> list[str]:
    """What is chosen in one filter: one thing, or several with `BETWEEN` between them."""
    return [x for x in said.split(BETWEEN) if x]


def needs(user: User, right: str, refused: str = "") -> None:
    """Asked at every request, and never remembered (R054)."""
    if not may(user, right):
        raise Stop(403, "not_allowed", refused or REFUSED[right])


def call(
    method: str,
    *,
    right: str | None = None,
    open_to_all: bool = False,
    new_password: bool = False,
    reads: bool = False,
    most: int = BODY_MOST,
    act: str = "",
    too_much: str = "",
    refused: str = "",
):
    """Every address of the API goes through here, and names the `right` it asks for (`team/rights.py`), or says that it
    is open. One that does neither stops the start (`every_one_asks`). `reads`: the answer is read from a plan although
    it is asked for with a POST, as a file is. `act`: what somebody does who asks for this (`team/acts.py`). When it is
    done the view writes it down (`note`); when it is refused that is written here, once nothing of it is left (R062).
    `refused`: said to whoever has not got the right, where the words of the right speak of something else.

    Who asks and how much they send comes first. Then the form token is looked for, and that reads the whole request.
    """
    if open_to_all and right is not None:
        raise ImproperlyConfigured("An address is open to all, or it asks for a right.")
    if right is not None:
        known(right)
    if act:
        an_act(act)

    def wrap(view: Callable[..., Any]):
        @csrf_protect
        def do(request: HttpRequest, *args: Any, **kwargs: Any) -> HttpResponse:
            with _one_moment(request) if reads or method == "GET" else nullcontext():
                answer = view(request, *args, **kwargs)
            return answer if isinstance(answer, HttpResponse) else JsonResponse(answer, safe=False)

        @functools.wraps(view)
        def inner(request: HttpRequest, *args: Any, **kwargs: Any) -> HttpResponse:
            helped = _helped.set(request.headers.get(HELPED) == "1")
            try:
                if request.method != method:
                    raise Stop(405, "method", "This address does not take that.")
                user = request.user
                if not open_to_all:
                    if not user.is_authenticated:
                        raise Stop(401, "sign_in", "Sign in to go on.")
                    if user.must_change and not new_password:
                        raise Stop(403, "new_password", "Choose your own password first.")
                    needs(user, inner.asks[method], refused)
                if int(request.META.get("CONTENT_LENGTH") or 0) > most:
                    raise Stop(413, "too_large", too_much or (TOO_LARGE if most > LIST_MOST else TOO_LONG))
                if not all(map(readable, request.GET.values())):
                    raise Stop(400, "bad_request", UNREADABLE)
                response = do(request, *args, **kwargs)
            except Stop as e:
                response = JsonResponse(e.body, status=e.status)
                _not_done(request, inner.act, e.body["code"], kwargs)
            except (SuspiciousOperation, MultiPartParserError, RecursionError):  # too many files, too deep, no form
                response = JsonResponse({"code": "bad_request", "message": UNREADABLE}, status=400)
            except Exception as e:
                log.exception("%s %s", request.method, request.path)
                n = faults.caught(e, request.resolver_match.route if request.resolver_match else "?")
                words = faults.told("Nexus could not do that. Try again.", n)
                response = JsonResponse({"code": "fault", "message": words}, status=500)
                _not_done(request, inner.act, "fault", kwargs, **({"fault": faults.number(n)} if n else {}))
            finally:
                _helped.reset(helped)
                for handler in request.upload_handlers:  # what came of a file that was cut off would stay in /tmp
                    handler.upload_interrupted()
            response["Cache-Control"] = "no-store"
            return response

        inner.asks = {method: OPEN if open_to_all else right}
        inner.act = act
        return inner

    return wrap


def asks(right: str, view: Callable[..., HttpResponse], act: str = "") -> Callable[..., HttpResponse]:
    """Names in `urls.py` the right of a view that names none itself, and its act."""
    if [*getattr(view, "asks", {}).values()] != [None]:
        raise ImproperlyConfigured(f"{view.__module__}.{view.__name__} is no call, or names its right itself.")
    view.asks = dict.fromkeys(view.asks, known(right))
    view.act = act and an_act(act)
    return view


def one_address(read: Callable[..., HttpResponse], write: Callable[..., HttpResponse]) -> Callable[..., HttpResponse]:
    """A GET and a POST at the same address. Each asks for its own right."""

    def either(request: HttpRequest, *args: Any, **kwargs: Any) -> HttpResponse:
        return (write if request.method == "POST" else read)(request, *args, **kwargs)

    either.asks = read.asks | write.asks
    return either


def every_one_asks(patterns: Iterable[Any], page: Callable[..., HttpResponse]) -> None:
    """Called where the addresses are listed: nothing starts with one that names no right. Only `page`, the empty
    pages of the application, stands outside."""
    for p in patterns:
        if not isinstance(p, URLPattern):
            raise ImproperlyConfigured(f"“{p.pattern}” is a list of addresses. Name each of them in nexus/urls.py.")
        if p.callback is page:
            continue
        named = getattr(p.callback, "asks", None)
        if not named or None in named.values():
            raise ImproperlyConfigured(f"“{p.pattern}” names no right (web.call), so Nexus does not start.")


@contextmanager
def _one_moment(request: HttpRequest) -> Iterator[None]:
    """Everything an answer reads is from one moment: the rows of a published plan can be written again while it is
    read (D021). And a page that shows them as they were before is told so, so that it mixes nothing."""
    outermost = not connection.in_atomic_block
    with transaction.atomic():
        if outermost:
            with connection.cursor() as c:
                c.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        if WRITTEN in request.headers:
            same_writing(request, Site.objects.values_list("active__written", flat=True).get(pk=1))
        yield


def same_writing(request: HttpRequest, written: int | None) -> None:
    """The page shows the plan as it is `written` now, or it does not say what it shows."""
    seen = request.headers.get(WRITTEN)
    if seen is not None and written is not None and whole(seen, WRITTEN, 0, 10**9) != written:
        raise Stop(409, "stale", JUDGED_SINCE)


def body(request: HttpRequest) -> dict[str, Any]:
    try:
        data = json.loads(request.body or b"{}")
        if not isinstance(data, dict) or not all(readable(v) for v in data.values() if isinstance(v, str)):
            raise ValueError
    except ValueError:
        raise Stop(400, "bad_request", UNREADABLE) from None
    return data


def whole(value: Any, name: str, least: int, most: int) -> int:
    try:
        n = int(value)
    except (TypeError, ValueError, OverflowError):  # the last one: Infinity
        n = least - 1
    if not least <= n <= most:
        raise Stop(400, "bad_request", f"“{name}” is a whole number from {least} to {most}.")
    return n


def months_of(request: HttpRequest) -> int:
    """The period a page asks for."""
    return whole(request.GET.get("months", DEFAULT_MONTHS), "months", 1, MAX_MONTHS)


def address(request: HttpRequest) -> str:
    """The visitor's address, as the proxies that are ours wrote it. What a visitor wrote themselves is not believed."""
    chain = [a.strip() for a in request.headers.get("X-Forwarded-For", "").split(",") if a.strip()]
    if settings.PROXIES and len(chain) >= settings.PROXIES:
        return chain[-settings.PROXIES][:45]
    return request.META.get("REMOTE_ADDR", "")[:45]


def counted_as(name: str) -> str:
    """The one form under which the tries for a name are counted, whoever has it and however it is written: “Ann” is
    “ann”, and “ſ” is an “s”, as for the database. Some letters become two, so it is cut to its column again."""
    return name.upper().lower()[:150]


def may_try(name: str, where: str, *, own: bool) -> None:
    """Whoever has no wrong try of their own gets in, whatever others at the same address did. And who guesses at one
    name from many places waits, but not a browser this person has used before (`own`): nobody can lock them out."""
    tries, now = SignInTry.objects, timezone.now()
    recent = tries.filter(at__gt=now - SIGN_IN_WINDOW, address=where)
    mine = recent.filter(name=name).count()
    if mine >= TRIES_FOR_NAME or (mine and recent.count() >= TRIES_FOR_ADDRESS):
        raise Stop(429, "wait", "Too many tries. Wait a quarter of an hour, then try again.")
    if not own and tries.filter(at__gt=now - ACCOUNT_WINDOW, name=name).count() >= TRIES_FOR_ACCOUNT:
        raise Stop(
            429,
            "wait",
            "Too many tries for this name. Try again later, or sign in now with a browser you have used here before.",
        )


def let_try(name: str, where: str, *, own: bool) -> None:
    """Written down before the password is looked at, so that many at once count too. The right one takes it back."""
    may_try(name, where, own=own)
    SignInTry.objects.create(name=name, address=where)


# The page sends it with a press on a form that the assistant had filled in, and with a file that it took (ai/steps.py).
# It says how the person came to it and opens nothing: they did it, with their own rights.
HELPED = "Nexus-Helped"
_helped: ContextVar[bool] = ContextVar("helped", default=False)


def line(
    who: str, what: str, target: str = "", *, ref: Any = "", result: str = Event.Result.DONE, **detail: Any
) -> Event:
    """One line of the activity, not written yet. `ref`: the number of what it speaks of, such as an account or a plan.
    It is never changed afterwards (D024), so whoever writes it knows all of it. Never in it: a password, a session,
    what a file holds, the words of a comment."""
    act = ACTS[what]
    if _helped.get():
        detail["helped"] = True
    return Event(
        who=who[:150], what=what, kind=act.kind, target=target[:200], ref=str(ref), result=result, detail=detail
    )


def note(who: str, what: str, target: str = "", **more: Any) -> None:
    line(who, what, target, **more).save(force_insert=True)


def not_too_often(who: str, what: str) -> None:
    """What somebody does stands in the activity for good: a stolen session cannot fill it."""
    since = timezone.now() - timedelta(hours=1)
    if Event.objects.filter(at__gt=since, who=who, what=what).count() >= DONE_MOST:
        raise Stop(429, "too_many", f"{DONE_MOST} times in an hour are the most. Try again later.")


def speaks_of(request: HttpRequest, target: str = "", *, ref: Any = "", what: str = "") -> None:
    """Said by a view before it looks at anything else: what the line of a refusal is about. `what`, where one address
    stands for several acts."""
    request.spoken = {"target": target, "ref": ref} | ({"what": what} if what else {})


def not_done(who: str, what: str, why: str, target: str = "", *, ref: Any = "", **more: Any) -> None:
    """What was refused stands in the activity too (R062): `why` is the code of the refusal and never its words. The
    last line of an hour that has too many says that more are not written. Whatever happens here, the person gets their
    answer."""
    try:
        with transaction.atomic():
            since = timezone.now() - timedelta(hours=1)
            there = Event.objects.filter(at__gt=since, who=who, what=what, result=Event.Result.REFUSED).count()
            if there < REFUSED_MOST:
                last = {"last": True} if there == REFUSED_MOST - 1 else {}
                note(who, what, target, ref=ref, result=Event.Result.REFUSED, why=why, **last, **more)
    except Exception:
        log.exception("a refusal could not be written down")


def _not_done(request: HttpRequest, act: str, why: str, at: dict[str, Any], **more: Any) -> None:
    """Of an address that stands for an act; and of every other one, when somebody asked for what they may not do."""
    if (act or why == "not_allowed") and request.user.is_authenticated:
        said = {"what": act or "asked", "target": request.path.removeprefix("/api/"), "ref": at.get("pk", "")}
        not_done(request.user.username, why=why, **said | getattr(request, "spoken", {}) | more)


def same_plan(site: Site, revision: Any) -> None:
    """A page that was opened on another plan is told so, and nothing is mixed (p5)."""
    if whole(revision, "revision", 0, 10**9) != site.revision:
        raise Stop(409, "stale", OTHER_PLAN)


def active(revision: Any = None) -> Site:
    """The plan in use."""
    site = Site.objects.select_related("active").get(pk=1)
    if revision is not None:
        same_plan(site, revision)
    if site.active is None:
        raise Stop(404, "no_plan", "No plan has been published yet.")
    return site


def with_steps(revision: Any) -> Site:
    """The plan in use, when it is known what its orders wait for. Else the page is told why there is nothing yet."""
    site = active(revision)
    stop_waiting(standing(site.active))
    return site


def stop_waiting(stands: str) -> None:
    """The page asks again by itself when it is `pending`."""
    if stands == "pending":
        raise Stop(409, "steps_pending", "Nexus is working out what each order waits for. It takes a minute or two.")
    if stands == "never":
        raise Stop(
            409,
            "steps_never",
            "What the orders of this plan wait for could not be worked out from its files. Upload new files.",
        )


def csrf_failed(request: HttpRequest, reason: str = "") -> JsonResponse:
    return JsonResponse({"code": "form", "message": "This page is out of date. Open it again."}, status=403)


CSP = (
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; "
    "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
)


POLICY = "camera=(), microphone=(), geolocation=()"  # the page alone opens the microphone, once speaking is open


class Headers:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]):
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        response = self.get_response(request)
        response.headers.setdefault("Content-Security-Policy", CSP)
        response.headers.setdefault("Permissions-Policy", POLICY)
        return response
