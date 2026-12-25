"""Answers that are worked out once (D040). What a list shows is the same for everybody until the plan is written again,
so it is worked out, written out and compressed for the first who asks, and handed to the others as it is.

Nothing here decides how long an answer is good: it is kept under everything it was worked out from, and with another
plan, another writing of it, another day or another reason it is simply another answer. What a view reads besides the
rows of its plan it names (`BESIDE`). One that reads anything else is answered all the same and never kept, so whoever
adds a table to a view cannot make it say something old; a test says so before that.
"""

from __future__ import annotations

import functools
import hashlib
import logging
import re
from collections import OrderedDict
from collections.abc import Callable, Hashable
from threading import Lock
from types import SimpleNamespace
from typing import Any

import brotli
from django.apps import apps
from django.db import connection
from django.db.models import Count, Sum
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.utils import timezone
from django.utils.cache import get_conditional_response

from .models import BATCH_TABLES, Batch, Deduction, Event, Note, Pair, Site, User

log = logging.getLogger("nexus.once")

ROOM = 12 * 1024 * 1024  # bytes of finished answers in each of the two processes: some eighty lists of a whole plant
MOST = 500  # answers, also when they are small
QUALITY = 5  # of brotli: a fifth smaller than gzip, in the same time

type Beside = tuple[set[str], Callable[[Site], Hashable]]


def _tables(*models: Any) -> set[str]:
    return {m._meta.db_table for m in models}


def _of_plan(site: Site) -> Hashable:
    """The plan in use as it is written now, and the state of all that is worked out with it later."""
    a = site.active
    return a and (a.pk, a.written, a.judged, a.rules, a.due, a.state)


# What an answer may read besides the rows of the plan in use, and how it is seen that it changed.
BESIDE: dict[str, Beside] = {
    # Never deleted, and each change of one adds one to its version.
    "notes": (_tables(Note), lambda _: tuple(Note.objects.aggregate(Count("pk"), Sum("version")).values())),
    "names": (
        _tables(User),
        lambda _: tuple(User.objects.order_by("pk").values_list("username", "first_name", "last_name")),
    ),
    "twice": (
        _tables(Deduction, Pair),
        lambda site: (
            tuple(Deduction.objects.filter(batch=site.active_id).order_by("pk").values_list("pk", "qty", "at")),
            tuple(
                Pair.objects.filter(batch=site.active_id)
                .order_by("pk")
                .values_list("pk", "decision", "work", "version")
            ),
        ),
    ),
    # Whichever line says that another plan was in use, `Site.revision` grew with it.
    "plans": (
        _tables(Event),
        lambda _: tuple(
            # Those before it are judged again after an exclusion, or cannot be: `steps.judging`.
            Batch.objects.filter(state=Batch.State.PUBLISHED)
            .order_by("pk")
            .values_list("pk", "written", "judged", "rules", "due")
        ),
    ),
}
OF_PLAN = _tables(Site, Batch, *BATCH_TABLES)


class Answer:
    """The bytes of one answer. `mark` is made of them, so two that are alike have the same one."""

    __slots__ = ("mark", "small")

    def __init__(self, whole: bytes):
        self.mark = f'"{hashlib.sha256(whole).hexdigest()[:32]}"'
        self.small = brotli.compress(whole, quality=QUALITY)


_kept: OrderedDict[str, Answer] = OrderedDict()
_places = Lock()
_turns = [Lock() for _ in range(64)]  # one for each answer, near enough


def forget() -> None:
    with _places:
        _kept.clear()


def _find(key: str) -> Answer | None:
    with _places:
        if found := _kept.get(key):
            _kept.move_to_end(key)
        return found


def _keep(key: str, answer: Answer) -> None:
    """The one that nobody asked for the longest makes room."""
    with _places:
        _kept[key] = answer
        while len(_kept) > MOST or (len(_kept) > 1 and sum(len(a.small) for a in _kept.values()) > ROOM):
            _kept.popitem(last=False)


class _Reads:
    """Every word that was said to the database while an answer was worked out: the names of the tables are among
    them."""

    def __init__(self) -> None:
        self.tables: set[str] = set()

    def __call__(self, execute, sql, params, many, context):
        self.tables.update(re.findall(r"\w+", str(sql)))
        return execute(sql, params, many, context)


def once(*beside: str):
    """For a view that only reads the plan. It gets what is asked in the address and nothing of who asks, for what it
    says goes to everybody. Stands under `call`, so the right is asked for each time, and the key and the answer are of
    one moment."""
    allowed = OF_PLAN.union(*(BESIDE[name][0] for name in beside))

    def wrap(view: Callable[..., Any]):
        def work(key: str, request: HttpRequest, *args: Any, **kwargs: Any) -> Answer:
            reads = _Reads()
            with connection.execute_wrapper(reads):
                said = view(SimpleNamespace(GET=request.GET), *args, **kwargs)
            answer = Answer(JsonResponse(said, safe=False).content)
            every = _tables(*apps.get_models(include_auto_created=True))
            if other := (reads.tables & every) - allowed:
                log.error("%s reads %s and does not say so: not kept", view.__name__, ", ".join(sorted(other)))
            else:
                _keep(key, answer)
            return answer

        @functools.wraps(view)
        def inner(request: HttpRequest, *args: Any, **kwargs: Any) -> HttpResponse:
            site = Site.objects.select_related("active").get(pk=1)
            asked = tuple(sorted((k, *v) for k, v in request.GET.lists()))
            of = (
                *(view.__module__, view.__name__, args, tuple(sorted(kwargs.items())), asked),
                *(site.revision, site.exclusions, timezone.localdate(), _of_plan(site)),
                *(BESIDE[name][1](site) for name in beside),
            )
            key = hashlib.sha256(repr(of).encode()).hexdigest()  # the names of all accounts are in it, so it is short
            found = _find(key)
            if found is None:
                # After a new plan all windows ask at once. The first one works it out, and the others wait for it.
                with _turns[int(key[:8], 16) % len(_turns)]:
                    found = _find(key) or work(key, request, *args, **kwargs)
            return _handed(request, found)

        inner.beside = beside
        return inner

    return wrap


def _handed(request: HttpRequest, answer: Answer) -> HttpResponse:
    """Whoever has this very answer already hears that it still holds. Whoever does not read brotli gets it whole, and
    the middleware makes it small as every other."""
    if _reads_brotli(request.headers.get("Accept-Encoding", "")):
        response = HttpResponse(answer.small, content_type="application/json")
        response["Content-Encoding"] = "br"
        response["Vary"] = "Accept-Encoding"
    else:
        response = HttpResponse(brotli.decompress(answer.small), content_type="application/json")
    response["ETag"] = answer.mark
    return get_conditional_response(request, etag=answer.mark, response=response)


def _reads_brotli(said: str) -> bool:
    for one in said.lower().split(","):
        name, _, how = one.partition(";")
        if name.strip() == "br":
            return not re.fullmatch(r"\s*q=0(\.0*)?\s*", how)
    return False
