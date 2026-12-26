"""The reports as one person had Ask AI change them (T152) or build them (T153): the set-up of each, and which they took
off their list. It is theirs alone, and nothing of it is ever deleted for good: what they took off comes back with a
press.

What is kept says how a report looks, never a figure (`ai/report_look.py` reads it and works everything out of the plan
in use). A page never sends a set-up. It says which step of an answer it has come to (`ai/report_changes.py`), or that
it wants one of the things below, and those need neither Ask AI nor its right.

One request of a person is one Undo, however many steps and reports it had (`step`). Undo looks for the last request
that touched the report it is pressed on, so it never changes another one unasked: a report of the same request that
was changed again since then stays as it is. Undo of a report that was built takes it off the list, as it was built.

For everyone (T153): a Super Admin can show a report to everybody as they have it themselves, and take one off the list
of everybody. That is no step of Ask AI, and a press of theirs each time. Whoever changed a report for themselves keeps
their own, and can take that of everyone; whoever wants a report back that is off for everyone has it back.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable, Iterable, Iterator, Mapping
from contextlib import contextmanager
from copy import deepcopy
from dataclasses import dataclass
from typing import Any

from django.db import transaction
from django.http import HttpRequest
from django.utils import timezone

from planning.kept import OWN, mine
from planning.models import User
from planning.web import UNREADABLE, Stop, body, call, not_too_often, note, speaks_of

from .accounts import version_of
from .models import MyReports, SharedReports

PAST_MOST = 5  # requests that can be taken back
BUILT_MOST = 30  # reports that a person had built and that stand in their list
EVER_MOST = 100  # with those that are off it: nothing is deleted
# In place of a set-up: the person wants the report as Nexus has it, although everybody has it in another way.
PLAIN = {"nexus": True}
ENDS = ("report_own", "report_back")  # presses that take one for everyone back
NOT_FOR_YOU = "Your account cannot change the reports of everyone. A Super Admin can."

type Look = dict[str, Any]


def is_own(report: str) -> bool:
    return bool(OWN.fullmatch(report))


# ------------------------------------------------------------------ reading


@dataclass(slots=True)
class State:
    """All that is kept of one person's reports, and what counts for everyone beside it."""

    looks: dict[str, Look]
    removed: list[str]
    kept: list[str]
    past: list[dict[str, Any]]
    version: int  # their own; 0: nothing was changed yet
    for_all: SharedReports

    @property
    def seen(self) -> int:
        """The number that a page is told. Both only grow, so a change of either makes another one of it."""
        return self.version + self.for_all.version

    def look(self, report: str) -> Look:
        """Empty: the report as Nexus has it."""
        look = self.looks.get(report) or self.for_all.looks.get(report, {})
        return {} if look == PLAIN else look

    def off(self, report: str) -> bool:
        return report in self.removed or (report in self.for_all.removed and report not in self.kept)

    def follows(self, report: str) -> bool:
        """It is set up for everyone, and this person has nothing of their own instead."""
        return report in self.for_all.looks and report not in self.looks

    @property
    def all(self) -> dict[str, Look]:
        """Every report that is not as Nexus has it, and those that were built."""
        return {k: look for k in {**self.for_all.looks, **self.looks} if (look := self.look(k))}

    @property
    def built(self) -> dict[str, Look]:
        return {k: look for k, look in self.all.items() if is_own(k)}

    @property
    def off_list(self) -> list[str]:
        there = {**self.for_all.looks, **self.looks}
        return [
            x
            for x in dict.fromkeys((*self.for_all.removed, *self.removed))
            if self.off(x) and (x in there or not is_own(x))
        ]

    # ------------------------------------------------------------- changed in place, inside `_changing`

    def keeps(self, report: str, look: Look) -> None:
        """Nothing of their own is what everyone has. To have it as Nexus does they then have to say so."""
        if look:
            self.looks[report] = look
        elif report in self.for_all.looks:
            self.looks[report] = dict(PLAIN)
        else:
            self.looks.pop(report, None)

    def puts(self, report: str, *, off: bool) -> None:
        self.removed = [x for x in self.removed if x != report]
        self.kept = [x for x in self.kept if x != report]
        if off != (report in self.for_all.removed):
            (self.removed if off else self.kept).append(report)


def of(user: User) -> State:
    there = MyReports.objects.filter(user=user).values("looks", "removed", "kept", "past", "version").first()
    there = there or {"looks": {}, "removed": [], "kept": [], "past": [], "version": 0}
    now = State(**there, for_all=SharedReports.objects.first() or SharedReports())
    # Whoever took a report as everyone has it, and it was taken back from everyone since: theirs is off the list.
    for report, was in ((k, was) for x in reversed(now.past) for k, was in x["of"].items() if is_own(k)):
        if was.get("look") and report not in now.looks and report not in now.for_all.looks:
            now.looks[report] = was["look"]
            now.puts(report, off=True)
    return now


def look_of(user: User, report: str) -> Look:
    """The same as `of(user).look(report)`, for every page of a report: without reading all the others."""
    look = MyReports.objects.filter(user=user).values_list(f"looks__{report}", flat=True).first()
    look = look or SharedReports.objects.values_list(f"looks__{report}", flat=True).first()
    if not look and is_own(report):
        return of(user).look(report)
    return {} if not look or look == PLAIN else look


def told_as(report: str, for_all: SharedReports | None = None) -> str:
    """What a report is called where others read it, such as in Activity: as everyone has it. What somebody calls it for
    themselves is theirs alone."""
    from planning.reports import REPORTS

    for_all = for_all or SharedReports.objects.first() or SharedReports()
    nexus = next((r.name for r in REPORTS if r.id == report), "A report of their own")
    return for_all.looks.get(report, {}).get("name") or nexus


def _stands(now: State, report: str) -> dict[str, Any]:
    return {"look": now.looks.get(report, {}), "removed": now.off(report)}


def _back(now: State, report: str) -> dict[str, Any] | None:
    """The last request that touched this report and that Undo would still take back."""
    stands = _stands(now, report)
    for x in reversed(now.past):
        if any(part in stands and stands[part] != was for part, was in x["of"].get(report, {}).items()):
            return x
    return None


def own(user: User, now: State | None = None) -> dict[str, Any]:
    """For the page. `undo`: by the report what Undo would take back, and `by` the answer that did it. `gone`: what the
    last request took off the list, as long as it is off. `built`: the reports that this person or, for everyone, a
    Super Admin had built, the newest of their own first. `everyone`: whose press set a report up for everyone, and
    whether this person has one of their own in its place."""
    from ai.report_new import head_of  # they ask here how somebody changed a report
    from ai.unnamed import Unnamed  # an excluded material is nowhere (R042), also where a title of before has it

    now, unnamed = now or of(user), Unnamed()
    looks = now.all
    last = now.past[-1]["of"] if now.past else {}
    touched = dict.fromkeys(x for past in now.past for x in past["of"])
    backs = {k: x for k in touched if (x := _back(now, k))}
    off = now.off_list
    said = {
        "names": {k: x["name"] for k, x in looks.items() if x.get("name")},
        "lines": {k: x["line"] for k, x in looks.items() if x.get("line")},
        "undo": {k: x["title"] for k, x in backs.items()},
    }
    built = now.built
    turn = [*reversed([k for k in now.looks if k in built]), *(k for k in built if k not in now.looks)]
    return unnamed.of(said) | {
        "version": now.seen,
        "by": {k: x["step"] for k, x in backs.items() if " " in x["step"]},  # `Original` is of no answer
        "changed": sorted(k for k in looks if k in now.looks and k not in built),
        "removed": off,
        "gone": [k for k, was in last.items() if k in off and was.get("removed") is False],
        "built": [head_of(k, built[k], unnamed) | {"own": k in now.looks} for k in turn],
        "everyone": _everyone(now),
        "offAll": now.for_all.removed,
    }


def _everyone(now: State) -> dict[str, dict[str, Any]]:
    who = now.for_all.who
    names = {u.pk: u.shown for u in User.objects.filter(pk__in={x["by"] for x in who.values()})}
    return {k: {"who": names.get(x["by"], ""), "at": x["at"], "own": not now.follows(k)} for k, x in who.items()}


# ------------------------------------------------------------------ writing


def meanwhile(user: User) -> Stop:
    """The answer to a window that has not heard of a change: how things stand, so that it shows them."""
    stop = Stop(409, "changed", "Your reports were changed in another window, or for everyone, so nothing was done. "
                "You see them as they are now.")  # fmt: skip
    stop.body["mine"] = own(user)
    return stop


@contextmanager
def _changing(user: User, reports: Iterable[str], step: str, title: str, version: int | None = None) -> Iterator[State]:
    """All of it as it is now, to be changed in place for these reports and written at the end. `step`: changes with
    the same one are taken back together. `version`: the one that the page had read."""
    with transaction.atomic():
        mine(user)
        now = of(user)
        if version is not None and version != now.seen:
            raise meanwhile(user)
        before = {x: _before(now, x) for x in reports}
        was = deepcopy(_theirs(now))
        yield now
        changed = {}
        for x, stood in before.items():
            stands = _stands(now, x)
            if other := {part: y for part, y in stood.items() if y != stands.get(part)}:
                changed[x] = other
        if step and changed:
            _remember(now, changed, step, title)
        if (said := _theirs(now)) != was:
            _write(user, said, now.version)


def _theirs(now: State) -> dict[str, Any]:
    return {k: getattr(now, k) for k in ("looks", "removed", "kept", "past")}


def _write(user: User, said: dict[str, Any], version: int) -> None:
    MyReports.objects.update_or_create(user=user, defaults=said | {"version": version + 1, "at": timezone.now()})


def _before(now: State, report: str) -> dict[str, Any]:
    """Of a report that is not there yet: as if it were off the list. So nothing that was built is lost with Undo."""
    if is_own(report) and not now.look(report):
        return {"removed": True, "built": True}
    return deepcopy(_stands(now, report))


def _remember(now: State, was: Mapping[str, Any], step: str, title: str) -> None:
    """What stood there before a request, which can come in several steps: its first says it, for the set-up and for the
    place in the list apart. Undo leaves alone what the request did not touch. Where something else came between them,
    what follows is a request of its own."""
    past = now.past
    for report, before in was.items():
        at = next((i for i in range(len(past) - 1, -1, -1) if past[i]["step"] == step), None)
        if at is None or any(report in x["of"] for x in past[at + 1 :]):
            past.append({"step": step, "title": title, "of": {}})
            at = len(past) - 1
        first = past[at]["of"].get(report, {})
        past[at]["of"][report] = first if first.get("built") else before | first
    now.past = past[-PAST_MOST:]


def change(user: User, report: str, how: Callable[[Look], Look], step: str, title: str) -> None:
    with _changing(user, [report], step, title) as now:
        if is_own(report) and not now.look(report):
            raise Stop(404, "gone", "This report is not there any more.")
        now.keeps(report, how(deepcopy(now.look(report))))


def build(user: User, report: str, how: Callable[[Look], Look], step: str, title: str) -> None:
    """A new one, which stands in the list from then on, or one that was built and now asks something else."""
    with _changing(user, [report], step, title) as now:
        if said := no_room(now, report, off=BUILT_MOST):  # the list was looked at when it was laid down
            raise Stop(409, "full", said)
        now.keeps(report, how(deepcopy(now.look(report))))
        now.puts(report, off=False)


def no_room(now: State, report: str, *, more: int = 0, off: int = 0) -> str:
    """Why this one cannot be built. Empty: it can. `more`: reports that the same request builds before it, `off`: and
    those that it takes off the list."""
    theirs = {k for k in now.looks if is_own(k)}
    on = {k for k in theirs - {report} if not now.off(k)}
    if report not in theirs and len(theirs) + more >= EVER_MOST:
        return (f"They had {EVER_MOST} reports built, with those that are off their list, and that is the most. One "
                "that they do not need can be built anew as the one they want.")  # fmt: skip
    if len(on) + more - off >= BUILT_MOST:
        return f"A list holds {BUILT_MOST} reports of one's own at most. Take one off first: it is not deleted."
    return ""


def remove(user: User, report: str, step: str, title: str) -> None:
    with _changing(user, [report], step, title) as now:
        now.puts(report, off=True)


def bring_back(user: User, report: str, step: str = "", title: str = "") -> None:
    with _changing(user, [report], step, title) as now:
        now.puts(report, off=False)


def original(user: User, report: str, version: int) -> None:
    """As Nexus has it. Undo brings the changes back."""
    if is_own(report):
        raise Stop(409, "nothing", "This report was built with Ask AI, so Nexus has none in its place.")
    with _changing(user, [report], uuid.uuid4().hex, "Original", version) as now:
        now.keeps(report, {})


def as_everyone(user: User, report: str, version: int) -> None:
    """As it is set up for everyone, now and when that changes. Undo brings their own back."""
    with _changing(user, [report], uuid.uuid4().hex, "As everyone has it", version) as now:
        if report not in now.for_all.looks:
            raise Stop(409, "nothing", "It is not set up for everyone any more.")
        now.looks.pop(report, None)


def undo(user: User, report: str, version: int) -> None:
    now = of(user)
    last = _back(now, report)
    if last is None and version == now.seen:
        raise Stop(409, "nothing", "There is nothing left to undo here.")
    with _changing(user, last["of"] if last else [], "", "", version) as now:
        at = next(i for i in range(len(now.past) - 1, -1, -1) if now.past[i] == last)
        later = {x for past in now.past[at + 1 :] for x in past["of"]} - {report}
        for x, was in last["of"].items():
            if x in later:
                continue
            if was.get("look"):
                now.looks[x] = was["look"]
            elif "look" in was and is_own(x) and x not in now.for_all.looks:
                now.puts(x, off=True)  # it was that of everyone, which is gone: theirs is the last there is
            elif "look" in was:
                now.looks.pop(x, None)
            if "removed" in was:
                now.puts(x, off=was["removed"])
        now.past[at]["of"] = {x: was for x, was in last["of"].items() if x in later}
        _forgets(now, report, at + 1)  # what Undo passed over, since it would have changed nothing


def _forgets(now: State, report: str, since: int = 0) -> None:
    for past in now.past[since:]:
        past["of"].pop(report, None)
    now.past = [x for x in now.past if x["of"]]


# ------------------------------------------------------------------ for everyone


@contextmanager
def _for_everyone(user: User, report: str, act: str, version: int) -> Iterator[State]:
    """One press of a Super Admin: what counts for everyone and their own reports, both as they are now. Undo is of
    their own reports alone, so of this one nothing is left there that would bring back what was before the press."""
    with _changing(user, [report], "", "", version) as now:
        SharedReports.objects.get_or_create(pk=1)
        now.for_all = SharedReports.objects.select_for_update(no_key=True).get(pk=1)
        if version != now.seen:  # another Super Admin was quicker
            raise meanwhile(user)
        shows = act == "report_shown"  # under the name that it has from now on
        name = (shows and now.look(report).get("name")) or told_as(report, now.for_all)
        if act not in ENDS:  # to take it back stays open
            not_too_often(user.username, act)
        _forgets(now, report)
        yield now
        now.for_all.version += 1
        now.for_all.save()
        note(user.username, act, name, ref=report)


@contextmanager
def _and_author(user: User, report: str) -> Iterator[User | None]:
    """Whoever showed it to everyone, when that was somebody else. Both are held before the one row of everyone, and
    always in one order, or two presses would wait for each other."""
    with transaction.atomic():
        by = of(user).for_all.who.get(report, {}).get("by")
        both = User.objects.select_for_update(no_key=True).filter(pk__in={user.pk, by} - {None}).order_by("pk")
        yield {u.pk: u for u in both if u.pk != user.pk}.get(by)


def show_everyone(user: User, report: str, version: int) -> None:
    """The report as this person has it, for everybody who has none of their own. They follow it themselves now. The
    one that somebody else showed before it is theirs alone again."""
    with _and_author(user, report) as author, _for_everyone(user, report, "report_shown", version) as now:
        look = now.looks.get(report)
        if not look or look == PLAIN:
            raise Stop(409, "nothing", "Everyone sees it like this already.")
        if author and (before := now.for_all.looks.get(report)):
            theirs = of(author)
            if theirs.looks.get(report) == PLAIN:  # they chose that, and Undo has what they had shown
                _remember(theirs, {report: {"look": before}}, uuid.uuid4().hex, "For everyone")
            theirs.looks.setdefault(report, before)
            _write(author, _theirs(theirs), theirs.version)
        now.for_all.looks[report] = look
        now.for_all.who[report] = {"by": user.pk, "at": timezone.now().isoformat()}
        now.for_all.removed = [x for x in now.for_all.removed if x != report]
        now.looks.pop(report)
        now.puts(report, off=False)


def only_me(user: User, report: str, version: int) -> None:
    """Taken back from everyone. Whoever pressed keeps it as their own, and so does whoever showed it."""
    with _and_author(user, report) as author:
        theirs = author and of(author)  # while it is there: afterwards one that they had before would come back
        with _for_everyone(user, report, "report_own", version) as now:
            look = now.for_all.looks.pop(report, None)
            if look is None:
                raise Stop(409, "nothing", "It is not set up for everyone any more.")
            now.for_all.who.pop(report, None)
            _has_again(now, report, look)
            if is_own(report):  # nobody else has it, so there is no list left that it could be off
                now.for_all.removed = [x for x in now.for_all.removed if x != report]
        if author and theirs:
            _has_again(theirs, report, look)
            _write(author, _theirs(theirs), theirs.version)


def _has_again(now: State, report: str, look: Look) -> None:
    if now.looks.get(report) == PLAIN:  # as Nexus has it, which they chose; Undo brings the other one back
        now.looks.pop(report)
        _remember(now, {report: {"look": look}}, uuid.uuid4().hex, "Only me")
    else:
        now.looks.setdefault(report, look)


def off_for_everyone(user: User, report: str, version: int) -> None:
    with _for_everyone(user, report, "report_off", version) as now:
        if is_own(report) and report not in now.for_all.looks:
            raise Stop(409, "nothing", "Nobody else has this report.")
        if report in now.for_all.removed:
            raise Stop(409, "nothing", "It is off the list for everyone already.")
        now.for_all.removed = [*now.for_all.removed, report]
        now.puts(report, off=True)


def back_for_everyone(user: User, report: str, version: int) -> None:
    with _for_everyone(user, report, "report_back", version) as now:
        if report not in now.for_all.removed:
            raise Stop(409, "nothing", "It is on the list of everyone already.")
        now.for_all.removed = [x for x in now.for_all.removed if x != report]
        now.puts(report, off=False)


# ------------------------------------------------------------------ the addresses


def _named(request: HttpRequest) -> str:
    """One of Nexus, or one that was built and that this person has."""
    from planning.reports import REPORTS  # it asks here how somebody changed it

    report = body(request).get("report")
    if isinstance(report, str) and is_own(report):
        if not of(request.user).look(report):
            raise Stop(404, "gone", "This report is not there any more.")
        return report
    if report not in [r.id for r in REPORTS]:
        raise Stop(400, "bad_request", UNREADABLE)
    return report


def _presses(does: Callable[[User, str, int], None], act: str = "") -> Callable[..., Any]:
    """An address of one press on a report. With an `act` it is one that counts for everyone."""

    @call("POST", right="accounts" if act else "read", act=act, refused=NOT_FOR_YOU if act else "")
    def pressed(request: HttpRequest) -> dict[str, Any]:
        report = _named(request)
        if act:
            speaks_of(request, told_as(report), ref=report)
        does(request.user, report, version_of(body(request)))
        return own(request.user)

    return pressed


take_back = _presses(undo)
as_nexus_has_it = _presses(original)
as_everyone_has_it = _presses(as_everyone)
show_all = _presses(show_everyone, "report_shown")
own_again = _presses(only_me, "report_own")
off_all = _presses(off_for_everyone, "report_off")
back_all = _presses(back_for_everyone, "report_back")


@call("POST", right="read")
def put_back(request: HttpRequest) -> dict[str, Any]:
    """Whatever else was changed meanwhile, a report that is wanted back comes back."""
    bring_back(request.user, _named(request))
    return own(request.user)
