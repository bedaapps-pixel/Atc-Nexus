"""The reports as one person had Ask AI change them (T152): the set-up of each, and which they took off their list. It
is theirs alone, and nothing of it is ever deleted for good: what they took off comes back with a press.

What is kept says how a report looks, never a figure (`ai/report_look.py` reads it and works everything out of the plan
in use). A page never sends a set-up. It says which step of an answer it has come to (`ai/report_changes.py`), or that
it wants one of the three things below, and those need neither Ask AI nor its right.

One request of a person is one Undo, however many steps and reports it had (`step`). Undo looks for the last request
that touched the report it is pressed on, so it never changes another one unasked: a report of the same request that
was changed again since then stays as it is.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable, Iterable, Iterator, Mapping
from contextlib import contextmanager
from copy import deepcopy
from typing import Any

from django.db import transaction
from django.http import HttpRequest
from django.utils import timezone

from planning.kept import mine
from planning.models import User
from planning.web import UNREADABLE, Stop, body, call

from .accounts import version_of
from .models import MyReports

PAST_MOST = 5  # requests that can be taken back

type Look = dict[str, Any]
type State = dict[str, Any]


# ------------------------------------------------------------------ reading


def of(user: User) -> State:
    """`version` 0: nothing was changed yet."""
    there = MyReports.objects.filter(user=user).values("looks", "removed", "version", "past").first()
    return there or {"looks": {}, "removed": [], "version": 0, "past": []}


def look_of(user: User, report: str) -> Look:
    """Empty: the report as Nexus has it."""
    looks = MyReports.objects.filter(user=user).values_list("looks", flat=True).first() or {}
    return looks.get(report, {})


def _stands(now: Mapping[str, Any], report: str) -> dict[str, Any]:
    return {"look": now["looks"].get(report, {}), "removed": report in now["removed"]}


def _back(now: Mapping[str, Any], report: str) -> dict[str, Any] | None:
    """The last request that touched this report and that Undo would still take back."""
    stands = _stands(now, report)
    for x in reversed(now["past"]):
        if any(stands[part] != was for part, was in x["of"].get(report, {}).items()):
            return x
    return None


def own(user: User) -> dict[str, Any]:
    """For the page. `undo`: by the report what Undo would take back, and `by` the answer that did it. `gone`: what the
    last request took off the list, as long as it is off."""
    from ai.unnamed import Unnamed  # an excluded material is nowhere (R042), also where a title of before has it

    now = of(user)
    last = now["past"][-1]["of"] if now["past"] else {}
    touched = dict.fromkeys(x for past in now["past"] for x in past["of"])
    backs = {k: x for k in touched if (x := _back(now, k))}
    said = {
        "names": {k: x["name"] for k, x in now["looks"].items() if x.get("name")},
        "lines": {k: x["line"] for k, x in now["looks"].items() if x.get("line")},
        "undo": {k: x["title"] for k, x in backs.items()},
    }
    return Unnamed().of(said) | {
        "version": now["version"],
        "by": {k: x["step"] for k, x in backs.items() if " " in x["step"]},  # `Original` is of no answer
        "changed": sorted(now["looks"]),
        "removed": now["removed"],
        "gone": [k for k, was in last.items() if k in now["removed"] and was.get("removed") is False],
    }


# ------------------------------------------------------------------ writing


def meanwhile(user: User) -> Stop:
    """The answer to a window that has not heard of a change: how things stand, so that it shows them."""
    stop = Stop(409, "changed", "Your reports were changed in another window, so nothing was done. You see them as "
                "they are now.")  # fmt: skip
    stop.body["mine"] = own(user)
    return stop


@contextmanager
def _changing(user: User, reports: Iterable[str], step: str, title: str, version: int | None = None) -> Iterator[State]:
    """All of it as it is now, to be changed in place for these reports and written at the end. `step`: changes with
    the same one are taken back together. `version`: the one that the page had read."""
    with transaction.atomic():
        mine(user)
        now = of(user)
        if version is not None and version != now["version"]:
            raise meanwhile(user)
        reports = [*reports]
        before = {x: deepcopy(_stands(now, x)) for x in reports}
        yield now
        now["looks"] = {k: x for k, x in now["looks"].items() if x}
        changed = {}
        for x, was in before.items():
            if other := {part: y for part, y in was.items() if y != _stands(now, x)[part]}:
                changed[x] = other
        if not changed:
            return
        if step:
            _remember(now, changed, step, title)
        said = {k: now[k] for k in ("looks", "removed", "past")} | {"version": now["version"] + 1, "at": timezone.now()}
        MyReports.objects.update_or_create(user=user, defaults=said)


def _remember(now: State, was: Mapping[str, Any], step: str, title: str) -> None:
    """What stood there before a request, which can come in several steps: its first says it, for the set-up and for the
    place in the list apart. Undo leaves alone what the request did not touch. Where something else came between them,
    what follows is a request of its own."""
    past = now["past"]
    for report, before in was.items():
        at = next((i for i in range(len(past) - 1, -1, -1) if past[i]["step"] == step), None)
        if at is None or any(report in x["of"] for x in past[at + 1 :]):
            past.append({"step": step, "title": title, "of": {}})
            at = len(past) - 1
        past[at]["of"][report] = before | past[at]["of"].get(report, {})
    now["past"] = past[-PAST_MOST:]


def change(user: User, report: str, how: Callable[[Look], Look], step: str, title: str) -> None:
    with _changing(user, [report], step, title) as now:
        now["looks"][report] = how(deepcopy(now["looks"].get(report, {})))


def remove(user: User, report: str, step: str, title: str) -> None:
    with _changing(user, [report], step, title) as now:
        now["removed"] = [x for x in now["removed"] if x != report] + [report]


def bring_back(user: User, report: str, step: str = "", title: str = "") -> None:
    with _changing(user, [report], step, title) as now:
        now["removed"] = [x for x in now["removed"] if x != report]


def original(user: User, report: str, version: int) -> None:
    """As Nexus has it. Undo brings the changes back."""
    with _changing(user, [report], uuid.uuid4().hex, "Original", version) as now:
        now["looks"].pop(report, None)


def undo(user: User, report: str, version: int) -> None:
    now = of(user)
    last = _back(now, report)
    if last is None and version == now["version"]:
        raise Stop(409, "nothing", "There is nothing left to undo here.")
    with _changing(user, last["of"] if last else [], "", "", version) as now:
        at = next(i for i in range(len(now["past"]) - 1, -1, -1) if now["past"][i] == last)
        later = {x for past in now["past"][at + 1 :] for x in past["of"]} - {report}
        for x, was in last["of"].items():
            if x in later:
                continue
            if "look" in was:
                now["looks"][x] = was["look"]
            if "removed" in was:
                now["removed"] = [y for y in now["removed"] if y != x] + ([x] if was["removed"] else [])
        now["past"][at]["of"] = {x: was for x, was in last["of"].items() if x in later}
        for past in now["past"][at + 1 :]:  # what Undo passed over, since it would have changed nothing
            past["of"].pop(report, None)
        now["past"] = [x for x in now["past"] if x["of"]]


# ------------------------------------------------------------------ the addresses


def _named(data: Mapping[str, Any]) -> str:
    from planning.reports import REPORTS  # it asks here how somebody changed it

    report = data.get("report")
    if report not in [r.id for r in REPORTS]:
        raise Stop(400, "bad_request", UNREADABLE)
    return report


@call("POST", right="read")
def take_back(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    undo(request.user, _named(data), version_of(data))
    return own(request.user)


@call("POST", right="read")
def as_nexus_has_it(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    original(request.user, _named(data), version_of(data))
    return own(request.user)


@call("POST", right="read")
def put_back(request: HttpRequest) -> dict[str, Any]:
    """Whatever else was changed meanwhile, a report that is wanted back comes back."""
    bring_back(request.user, _named(body(request)))
    return own(request.user)
