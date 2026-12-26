"""Tasks (T121; R058 to R061): what somebody asks of one person, with two clocks and a history that stays.

A task changes no figure: nothing of the calculation is imported here, and nothing of a plan is written (D022). What it
is about goes by its own name (`says.py`), so no plan that comes or goes can reach it.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable, Collection, Mapping
from datetime import date, datetime, timedelta
from typing import Any

from django.db import transaction
from django.db.models import Q, QuerySet
from django.http import HttpRequest
from django.utils import timezone

from planning.models import User
from planning.web import (
    CHOSEN_MOST,
    UNREADABLE,
    Stop,
    body,
    call,
    note,
    one_address,
    readable,
    several,
    speaks_of,
    whole,
)

from . import left_out, notices, says
from .accounts import key_of, photos, version_of
from .models import Task, TaskLine, Turn
from .rights import may
from .turns import begin, days, end, hand_over, last_turns, receiver, wrote

PAGE = 100
VIEWS = ("mine", "team", "done")
TITLE_MOST, WORDS_MOST, KEY_MOST, SAID_MOST = 200, 4000, 400, 200
CODES_MOST = 20
LINES_MOST = 200  # tasks and comments of one person in an hour: a stolen session cannot fill what stays for ever
GONE = "There is no such task."
NOT_THERE = "The plan in use does not have what this task is about, so the task was not given."
NOT_YOURS = "Only the person who has this task can do that, or a Super Admin."
COMPLETED = "This task is completed. It stays as it is, and you can still write on it."


# ------------------------------------------------------------------ what is told of a task


def person_of(user: User, pictures: Mapping[int, int | None]) -> dict[str, Any]:
    return {"id": user.pk, "fullName": user.shown, "photo": pictures.get(user.pk)}


def _about(task: Task) -> dict[str, Any] | None:
    if not task.about_kind:
        return None
    return {"kind": task.about_kind, "key": task.about, "label": task.then.get("label") or task.about}


def _row(turn: Turn, me: User, everyone: bool, now: datetime, pictures: Mapping[int, int | None]) -> dict[str, Any]:
    """`days`: in all since it was given. `pending`: with the person who has it. Both stop when it is completed."""
    task = turn.task
    until = task.done_at or now
    return {
        "id": task.pk,
        "title": task.title,
        "about": _about(task),
        "person": person_of(turn.person, pictures),
        "pending": days(turn.since, until),
        "days": days(task.at, until),
        "due": task.due,
        "late": task.done_at is None and task.due is not None and task.due < timezone.localdate(now),
        "at": task.at,
        "by": person_of(task.by, pictures),
        "touched": task.touched_at,
        "done": task.done_at and {"at": task.done_at, "by": person_of(task.done_by, pictures)},
        "version": task.version,
        # Whether whoever asks may hand it over, complete it and change its words (R058).
        "mayDo": task.done_at is None and (everyone or turn.person_id == me.pk),
    }


def _turns(**which: Any) -> QuerySet[Turn]:
    """The last of each task. One without an end is the last of its task anyway, so nothing more is asked of it.
    None that speaks of an excluded material."""
    rows = Turn.objects.filter(until=None) if which == {"until": None} else last_turns().filter(**which)
    return left_out.shown(rows).select_related("person", "task__by", "task__done_by")


def _line(line: TaskLine, names: Mapping[int, str], pictures: Mapping[int, int | None]) -> dict[str, Any]:
    """`change`: of a handing over from whom to whom; of a change what stood there before and what then."""
    of = line.detail
    if line.kind == TaskLine.Kind.HANDED:
        of = {k: names[of[k]] for k in ("from", "to")}
    return {
        "id": line.pk,
        "kind": line.kind,
        "by": person_of(line.by, pictures),
        "at": line.at,
        "words": line.words,
        "change": of or None,
    }


def shown(pk: int, me: User) -> dict[str, Any]:
    """One task with all that was ever done to it, the oldest first."""
    turn = _turns().filter(task=pk).first()
    if turn is None:
        raise Stop(404, "gone", GONE)
    task, now, pictures = turn.task, timezone.now(), photos()
    turns = [*Turn.objects.filter(task=task).select_related("person").order_by("pk")]
    names = {t.person_id: t.person.shown for t in turns}
    lines = TaskLine.objects.filter(task=task).select_related("by").order_by("pk")
    return _row(turn, me, may(me, "tasks_all"), now, pictures) | {
        "words": task.words,
        "turns": [
            {
                "person": person_of(t.person, pictures),
                "since": t.since,
                "until": t.until,
                "days": days(t.since, t.until or now),
            }
            for t in turns
        ],
        "history": [_line(x, names, pictures) for x in lines],
        "then": {k: v for k, v in task.then.items() if k != "names"} or None,
        "now": says.of(task.about_kind, task.about, task.by) if task.about_kind and task.done_at is None else None,
    }


# ------------------------------------------------------------------ what is sent


def text_of(data: Mapping[str, Any], name: str, most: int, *, needed: str = "") -> str:
    given = data.get(name, "")
    if not isinstance(given, str) or not readable(given):
        raise Stop(400, "bad_request", UNREADABLE)
    text = given.strip()
    if len(text) > most:
        raise Stop(400, name, f"This is longer than {most:,} letters. Make it shorter.")
    if needed and not any(c.isalnum() for c in text):
        raise Stop(400, name, needed)
    return text


def _title(data: Mapping[str, Any]) -> str:
    return " ".join(text_of(data, "title", TITLE_MOST, needed="Write in a few words what is to be done.").split())


def _due(data: Mapping[str, Any]) -> date | None:
    """Wanted by: one day, or none. One that has passed is taken too, since it changes nothing by itself."""
    given = data.get("due")
    if given in (None, ""):
        return None
    try:
        day = date.fromisoformat(given)
    except (TypeError, ValueError):
        day = None
    if day is None or not 2000 <= day.year < 2100:
        raise Stop(400, "due", "“Wanted by” is a day, or stays empty.")
    return day


def _who(data: Mapping[str, Any]) -> int:
    if type(given := data.get("who")) is not int:
        raise Stop(400, "who", "Choose who is to do it.")
    return whole(given, "who", 1, 2**31 - 1)


def _what_about(data: Mapping[str, Any]) -> tuple[str, str]:
    given = data.get("about")
    if given is None:
        return "", ""
    if not isinstance(given, dict) or not isinstance(kind := given.get("kind"), str) or kind not in says.ASKED:
        raise Stop(400, "bad_request", UNREADABLE)
    return kind, text_of(given, "key", KEY_MOST)


# ------------------------------------------------------------------ writing


def _codes(data: Mapping[str, Any]) -> list[str]:
    """The materials of a step of a rescue plan, which is given as a task about its order."""
    given = data.get("names", [])
    if not isinstance(given, list) or len(given) > CODES_MOST:
        raise Stop(400, "bad_request", UNREADABLE)
    return [text_of({"name": x}, "name", KEY_MOST, needed=UNREADABLE) for x in given]


def _not_too_many(by: User) -> None:
    if TaskLine.objects.filter(by=by, at__gt=timezone.now() - timedelta(hours=1)).count() >= LINES_MOST:
        raise Stop(429, "too_many", f"{LINES_MOST} lines in an hour are the most. Try again later.")


def give(by: User, title: str, words: str, about: tuple[str, str], who: int, due: date | None, key: uuid.UUID,
         names: Collection[str] = ()) -> int:  # fmt: skip
    """One press gives one task: the second of two finds that of the first. `names`: the codes of the materials that it
    is for, where Nexus wrote it about something else, such as an order."""

    def twice() -> int | None:
        there = Task.objects.filter(key=key).first()
        if there and there.by_id != by.pk:
            raise Stop(400, "bad_request", UNREADABLE)
        return there and there.pk

    if there := twice():
        return there
    kind, of = about
    if kind == Task.About.MATERIAL:
        names = ()  # it goes with its own material alone
    then = says.of(kind, of, by) if kind else {}
    out = left_out.now()  # a plan is judged again after the list
    if (kind and (not (then and then["there"]) or out.has(kind, of))) or (names and out.codes.issuperset(names)):
        raise Stop(404, "gone", NOT_THERE)
    with transaction.atomic():
        _not_too_many(by)
        person, now = receiver(who), timezone.now()
        task, new = Task.objects.get_or_create(
            key=key,
            defaults={
                "title": title, "words": words, "about_kind": kind, "about": of, "due": due, "by": by, "at": now,
                "touched_at": now, "then": _plain(then) | ({"names": sorted({*names})} if names else {}),
            },
        )  # fmt: skip
        if new:
            begin(task, person, by, now)
            wrote(task, TaskLine.Kind.MADE, by, now)
            notices.tell([person], by, notices.GIVEN, now, task, due=notices.day(due))
            note(by.username, "task_given", task.title, ref=task.pk, after=person.shown)
    return task.pk if new else twice()


def _plain(then: Mapping[str, Any]) -> dict[str, Any]:
    """As a page would read it: a day is a text."""
    return {
        k: _plain(v) if isinstance(v, dict) else v.isoformat() if isinstance(v, date) else v for k, v in then.items()
    }


def say(by: User, pk: int, words: str, key: uuid.UUID) -> None:
    """Everybody who takes part may, also on a completed task (R058, R064). It begins no turn, and the version stays:
    whoever hands the task over at that moment is not stopped by it."""
    with transaction.atomic():
        task = _locked(pk)
        if there := TaskLine.objects.filter(key=key).first():
            if (there.task_id, there.by_id) != (pk, by.pk):
                raise Stop(400, "bad_request", UNREADABLE)
            return
        _not_too_many(by)
        now = timezone.now()
        wrote(task, TaskLine.Kind.SAID, by, now, words, key=key)
        has = last_turns().select_related("person").get(task=task).person
        notices.tell([has, task.by], by, notices.SAID, now, task, words=notices.short(words))
        task.touched_at = now
        task.save(update_fields=["touched_at"])


def _locked(pk: int) -> Task:
    task = Task.objects.select_for_update(no_key=True).filter(pk=pk).first()
    if task is None or left_out.tasks().filter(pk=pk).exists():
        raise Stop(404, "gone", GONE)
    return task


def _mine_to_do(by: User, pk: int, version: int) -> tuple[Task, Turn]:
    """The task as the page read it, held until the change is written, with whoever has it. Asked in here and not only
    before: it may have been handed over while this one waited."""
    task = _locked(pk)
    turn = last_turns().select_related("person").get(task=task)
    if task.version != version:
        last = TaskLine.objects.filter(task=task).exclude(kind=TaskLine.Kind.SAID).select_related("by").latest("pk")
        did = {"handed": "handed this task over", "done": "completed this task"}.get(last.kind, "changed this task")
        raise _with_task(
            Stop(409, "changed", f"{last.by.shown} {did} after this page read it, so nothing was done. See it now."),
            pk, by,
        )  # fmt: skip
    if turn.person_id != by.pk and not may(by, "tasks_all"):
        raise Stop(403, "not_allowed", NOT_YOURS)
    if task.done_at:
        raise _with_task(Stop(409, "done", COMPLETED), pk, by)
    return task, turn


def _with_task(stop: Stop, pk: int, me: User) -> Stop:
    """With the task as it is now, so that the page shows it and the person decides again."""
    stop.body["task"] = shown(pk, me)
    return stop


def hand(by: User, pk: int, who: int, version: int) -> None:
    with transaction.atomic():
        person = receiver(who)
        task, turn = _mine_to_do(by, pk, version)
        if turn.person_id == person.pk:
            raise Stop(409, "same_person", f"{person.shown} has this task already, so nothing was changed.")
        hand_over(task, person, by)


def complete(by: User, pk: int, version: int) -> None:
    with transaction.atomic():
        task, turn = _mine_to_do(by, pk, version)
        now = timezone.now()
        end(task, now)
        wrote(task, TaskLine.Kind.DONE, by, now)
        task.done_at, task.done_by, task.touched_at, task.version = now, by, now, task.version + 1
        task.save(update_fields=["done_at", "done_by", "touched_at", "version"])
        notices.tell([turn.person, task.by], by, notices.DONE, now, task)
        note(by.username, "task_done", task.title, ref=pk)


def change(by: User, pk: int, version: int, title: str, words: str, due: date | None) -> None:
    """What stood there before stays in the history (R064)."""
    with transaction.atomic():
        task, _ = _mine_to_do(by, pk, version)
        now = {"title": title, "words": words, "due": due}
        other = {k: [getattr(task, k), v] for k, v in now.items() if getattr(task, k) != v}
        if not other:
            return
        at = timezone.now()
        detail = {k: [x.isoformat() if isinstance(x, date) else x for x in two] for k, two in other.items()}
        wrote(task, TaskLine.Kind.CHANGED, by, at, detail=detail)
        for k in other:
            setattr(task, k, now[k])
        if other.keys() & {"title", "words"}:  # a person's own words now, and nobody knows which materials they are for
            task.then.pop("names", None)
        task.touched_at, task.version = at, task.version + 1
        task.save(update_fields=[*other, "then", "touched_at", "version"])
        note(by.username, "task_changed", title, ref=pk, changed=[*other])


# ------------------------------------------------------------------ the addresses


def _next(before: str) -> tuple[datetime, int]:
    """Where the page before ended: the moment it goes by, and the number of the turn."""
    try:
        at, pk = before.rsplit("~", 1)
        moment = datetime.fromisoformat(at)
        if moment.tzinfo is None:
            raise ValueError
        return moment, whole(pk, "before", 1, 2**63 - 1)
    except ValueError:
        raise Stop(400, "bad_request", UNREADABLE) from None


def _fits(rows: QuerySet[Turn], text: str) -> QuerySet[Turn]:
    """Each word has to stand somewhere: in the task, in what it is about, or in the name of whoever has it.
    What they sign in with is searched only where it is the name everyone sees: otherwise it would be given away letter
    by letter."""
    for word in text.split():
        rows = rows.filter(
            Q(task__title__icontains=word) | Q(task__words__icontains=word) | Q(task__about__icontains=word)
            | Q(task__then__label__icontains=word) | Q(person__first_name__icontains=word)
            | Q(person__first_name="", person__username__icontains=word)
        )  # fmt: skip
    return rows


@call("GET", right="tasks")
def listed(request: HttpRequest) -> dict[str, Any]:
    """Open ones: whoever has had one the longest first. Completed ones: the newest first. `next` is sent back as
    `before` for those that follow."""
    me, view, text = request.user, request.GET.get("view", "mine"), request.GET.get("q", "")
    who = request.GET.get("who", "")
    if view not in VIEWS or len(text) > SAID_MOST or len(who) > CHOSEN_MOST:
        raise Stop(400, "bad_request", UNREADABLE)
    everyone, now, pictures = may(me, "tasks_all"), timezone.now(), photos()
    opened, done = _turns(until=None), _turns(until__isnull=False)
    views = {"mine": opened.filter(person=me), "team": opened, "done": done}
    rows = _fits(views[view], text)
    if people := several(who):
        rows = rows.filter(person__in=[whole(x, "who", 1, 2**31 - 1) for x in people])
    total = rows.count()
    by, further = ("task__done_at", "lt") if view == "done" else ("since", "gt")
    if before := request.GET.get("before"):
        at, pk = _next(before)
        rows = rows.filter(Q(**{f"{by}__{further}": at}) | Q(**{by: at, f"pk__{further}": pk}))
    some = [*rows.order_by(*((f"-{by}", "-pk") if view == "done" else (by, "pk")))[: PAGE + 1]]
    last = some[PAGE - 1] if len(some) > PAGE else None
    return {
        "view": view,
        "total": total,
        "counts": {name: of.count() for name, of in views.items()},
        "rows": [_row(t, me, everyone, now, pictures) for t in some[:PAGE]],
        "next": last and f"{(last.task.done_at if view == 'done' else last.since).isoformat()}~{last.pk}",
    }


@call("GET", right="tasks")
def about(request: HttpRequest) -> dict[str, Any]:
    """What is open about one thing, for its panel. Nothing is asked of the plan, so it comes at once."""
    kind, key = request.GET.get("kind", ""), request.GET.get("key", "")
    if kind not in says.ASKED or not 0 < len(key) <= KEY_MOST:
        raise Stop(400, "bad_request", UNREADABLE)
    everyone, now, pictures = may(request.user, "tasks_all"), timezone.now(), photos()
    rows = _turns().filter(task__about_kind=kind, task__about=key)
    opened = rows.filter(task__done_at=None).order_by("since", "pk")
    return {
        "rows": [_row(t, request.user, everyone, now, pictures) for t in opened[:PAGE]],
        "done": rows.exclude(task__done_at=None).count(),
    }


@call("GET", right="tasks")
def one(request: HttpRequest, pk: int) -> dict[str, Any]:
    return shown(pk, request.user)


@call("POST", right="tasks", act="task_given")
def add(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    title = _title(data)
    speaks_of(request, title)
    words, due, key = text_of(data, "words", WORDS_MOST), _due(data), key_of(data)
    about, who = _what_about(data), _who(data)
    return shown(give(request.user, title, words, about, who, due, key, _codes(data)), request.user)


either = one_address(listed, add)


def _names(request: HttpRequest, pk: int) -> None:
    speaks_of(request, Task.objects.filter(pk=pk).values_list("title", flat=True).first() or "", ref=pk)


@call("POST", right="tasks")
def write(request: HttpRequest, pk: int) -> dict[str, Any]:
    data = body(request)
    say(request.user, pk, text_of(data, "words", WORDS_MOST, needed="Write something first."), key_of(data))
    return shown(pk, request.user)


def _changes(act: str, do: Callable[[User, int, dict[str, Any], int], None]) -> Callable[..., Any]:
    """An address that changes one task, for whoever has it or may do that with every task."""

    @call("POST", right="tasks", act=act)
    def view(request: HttpRequest, pk: int) -> dict[str, Any]:
        _names(request, pk)
        data = body(request)
        do(request.user, pk, data, version_of(data))
        return shown(pk, request.user)

    return view


handed = _changes("task_handed", lambda by, pk, data, version: hand(by, pk, _who(data), version))
done = _changes("task_done", lambda by, pk, data, version: complete(by, pk, version))
edited = _changes(
    "task_changed",
    lambda by, pk, data, version: change(by, pk, version, _title(data), text_of(data, "words", WORDS_MOST), _due(data)),
)
