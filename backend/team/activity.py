"""The activity (T120): who did what, when, about what and with which result (R062). A Super Admin reads it, a hundred
lines at a time, and takes it as a file. Nothing here can change a line: the database refuses it (D024)."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from datetime import date, datetime, time, timedelta
from functools import reduce
from operator import or_
from typing import Any

from django.db.models import Max, Q, QuerySet
from django.http import HttpRequest, HttpResponse
from django.utils import timezone

from planning.excel import XLSX, Column, words_of, workbook
from planning.models import Event, Site, User
from planning.web import CHOSEN_MOST, UNREADABLE, Stop, body, call, note, readable, several, speaks_of, whole

from .accounts import ROLE_WORDS, ROLES, photos
from .acts import ACTS, AT_THE_SERVER, KINDS, NEXUS, UNKNOWN, WHY
from .rights import RIGHT_WORDS

PAGE = 100
FILE_MOST = 20_000  # lines in one file: with more it would not fit beside the work of others
SAID_MOST = 200
NOT_PEOPLE = {NEXUS: "Nexus itself", AT_THE_SERVER: "At the server", UNKNOWN: "An unknown name"}
WITH_WORDS = ("target", "detail__report", "detail__why")  # what a search looks at, beside who and what


# ------------------------------------------------------------------ what a line says


def _day(text: Any) -> str:
    d = date.fromisoformat(text)
    return f"{d.day} {d:%b %Y}"


def _plan(d: Mapping[str, Any]) -> str:
    parts = [f"Files of {_day(d['cutoff'])}"] if d.get("cutoff") else []
    return ", ".join([*parts, *([f"plan {d['revision']}"] if d.get("revision") else [])])


def _rows(d: Mapping[str, Any]) -> str:
    n = d.get("rows")
    return "" if n is None else f"{n:,} {'row' if n == 1 else 'rows'}"


def _rights(d: Mapping[str, Any]) -> str:
    """What is another one: the role, what was given and what was taken away."""
    was, now = d["before"], d["after"]
    role = [f"{ROLE_WORDS[ROLES.index(x['role'])]}" for x in (was, now)]
    had, has = was.get("given", []), now.get("given", [])
    said = [f"{role[0]} to {role[1]}"] if role[0] != role[1] else []
    for word, some in (("given", [r for r in has if r not in had]), ("taken away", [r for r in had if r not in has])):
        said += [f"{word}: {', '.join(RIGHT_WORDS.get(r, r) for r in some)}"] if some else []
    return "; ".join(said)


def _account(d: Mapping[str, Any]) -> str:
    names = {"fullName": "name", "position": "position", "department": "department"}
    said = [f"{word} {d[k][0] or '—'} to {d[k][1] or '—'}" for k, word in names.items() if k in d]
    return ", ".join([*said, *(["another e-mail"] if d.get("email") else [])])


def about_of(e: Event) -> str:
    """In one line, from what stands there. Of a line of a version before only what it has; never a quantity."""
    d, refused = e.detail, e.result == Event.Result.REFUSED
    said: Iterable[str] = (e.target,)
    match e.what:
        case (
            "uploaded" | "withdrew" | "published" | "used_again" | "worked_again" | "judged_again" | "taken_off_worked"
        ):
            said = (_plan(d) or (f"Upload {e.target}" if e.target.isdecimal() else e.target),)
        case "exported" if not refused:
            said = (str(d.get("report") or e.target), _rows(d), _plan(d))
        case "excluded" if not refused:
            return f"{e.target}: {d['why']}" if d.get("why") else e.target
        case "copied_message" | "promise_kept" | "promise_back":
            said = (e.target.partition(":")[2] or e.target,)
        case "taken_off" | "two_needs" | "undone" | "taken_back" if d.get("pair"):
            said = d["pair"]
        case "account_made" if not refused:
            return ", ".join([e.target, ROLE_WORDS[ROLES.index(d["role"])], *(RIGHT_WORDS[r] for r in d["given"])])
        case "rights_changed" if not refused:
            return f"{e.target}: {_rights(d)}"
        case "task_given" | "task_handed" if not refused:
            return f"{e.target}: to {d['after']}"
        case "account_changed" | "profile_changed" if not refused:
            return f"{e.target}: {_account(d)}"
    return ", ".join(x for x in said if x)


def why_of(e: Event) -> str:
    """Of what was refused. The last line of an hour that had too many says that more are not written."""
    if e.result != Event.Result.REFUSED:
        return ""
    if n := e.detail.get("problems"):
        said = f"{n} {'thing' if n == 1 else 'things'} to put right in the files"
    else:
        said = WHY.get(e.detail.get("why", ""), "it was not possible")
        said += f" ({e.detail['fault']})" if e.detail.get("fault") else ""
    return f"{said}, and more within that hour" if e.detail.get("last") else said


# ------------------------------------------------------------------ which lines


def _people() -> dict[str, dict[str, Any]]:
    """By the name they sign in with, as it stands in the lines."""
    pictures = photos()
    return {
        u.username: {"id": u.pk, "name": u.username, "fullName": u.shown, "photo": pictures.get(u.pk)}
        for u in User.objects.order_by("first_name", "username")
    }


def _who(name: str, people: Mapping[str, dict[str, Any]]) -> dict[str, Any]:
    return people.get(name) or {"id": None, "name": name, "fullName": NOT_PEOPLE.get(name, name), "photo": None}


def _of(day: Any, name: str, days: int = 0) -> datetime | None:
    """The midnight in Riyadh with which that day begins, or the one after it."""
    if not day:
        return None
    try:
        return timezone.make_aware(datetime.combine(date.fromisoformat(day) + timedelta(days=days), time.min))
    except (TypeError, ValueError, OverflowError):
        raise Stop(400, "bad_request", f"“{name}” is a day, such as 2026-12-31.") from None


def lines(asked: Mapping[str, Any], people: Mapping[str, dict[str, Any]]) -> QuerySet[Event]:
    """The newest first. `asked`: `who` by the name to sign in with, `kind`, each of them one or several, `from`, `to`,
    and words of which each has to stand somewhere in the line."""
    said = {k: asked.get(k) or "" for k in ("who", "kind", "from", "to", "q")}
    most = {"who": CHOSEN_MOST, "kind": CHOSEN_MOST}
    if not all(isinstance(x, str) and len(x) <= most.get(k, SAID_MOST) and readable(x) for k, x in said.items()):
        raise Stop(400, "bad_request", UNREADABLE)
    rows = Event.objects.order_by("-pk")
    if who := several(said["who"]):
        rows = rows.filter(who__in=who)
    if kinds := several(said["kind"]):
        if not {*kinds} <= {*KINDS}:
            raise Stop(400, "bad_request", "There is no such kind.")
        # A line of the version before says only what was done.
        rows = rows.filter(Q(kind__in=kinds) | Q(kind="", what__in=[w for w, act in ACTS.items() if act.kind in kinds]))
    if at := _of(said["from"], "from"):
        rows = rows.filter(at__gte=at)
    if at := _of(said["to"], "to", 1):
        rows = rows.filter(at__lt=at)
    for word in said["q"].casefold().split():
        who = [p["name"] for p in people.values() if word in p["fullName"].casefold()]
        who += [name for name, words in NOT_PEOPLE.items() if word in words.casefold()]
        what = [name for name, act in ACTS.items() if word in act.words.casefold()]
        fits = [Q(**{f"{of}__icontains": word}) for of in WITH_WORDS]
        if word in HELPED.casefold():
            fits.append(Q(detail__helped=True))
        rows = rows.filter(reduce(or_, fits, Q(who__in=who) | Q(who__icontains=word) | Q(what__in=what)))
    return rows


HELPED = ", with Ask AI"  # the assistant had filled in the form, or took the list as a file


def told(rows: Iterable[Event], people: Mapping[str, dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "id": e.pk,
            "at": e.at,
            "who": _who(e.who, people),
            "did": (ACTS[e.what].words if e.what in ACTS else e.what) + (HELPED if e.detail.get("helped") else ""),
            "about": about_of(e),
            "result": e.result,
            "why": why_of(e),
        }
        for e in rows
    ]


# ------------------------------------------------------------------ the addresses


@call("GET", right="activity")
def listed(request: HttpRequest) -> dict[str, Any]:
    """`before`: sent back with another `page`, so that a line that comes meanwhile moves nothing from one page to the
    next. No line ever goes, so the pages stay what they were."""
    people = _people()
    rows = lines(request.GET, people)
    page = whole(request.GET.get("page", 1), "page", 1, 10**6)
    if "before" in request.GET:
        before = whole(request.GET["before"], "before", 1, 2**63 - 1)
    else:
        before = (Event.objects.aggregate(last=Max("pk"))["last"] or 0) + 1
    rows = rows.filter(pk__lt=before)
    return {
        "total": rows.count(),
        "size": PAGE,
        "before": before,
        "rows": told(rows[(page - 1) * PAGE : page * PAGE], people),
        "people": [{"name": p["name"], "fullName": p["fullName"]} for p in people.values()]
        + [{"name": name, "fullName": words} for name, words in NOT_PEOPLE.items()],
        "kinds": [{"kind": kind, "words": words} for kind, words in KINDS.items()],
    }


COLUMNS = [
    Column("Day"), Column("Time", 8), Column("Who", 24), Column("Signs In As", 18), Column("Did What", 34),
    Column("About", 70), Column("Result", 10), Column("Why Refused", 40),
]  # fmt: skip


@call("POST", right="activity", reads=True, act="exported")
def excel(request: HttpRequest) -> HttpResponse:
    """The lines that the page is asked for, not only the hundred in sight."""
    speaks_of(request, "Activity")
    data, people = body(request), _people()
    found = lines(data, people)
    total, shown = found.count(), words_of(data) or "Everything"
    cells = []
    for x in told(found[:FILE_MOST], people):
        at = timezone.localtime(x["at"])
        name = "" if x["who"]["name"] in NOT_PEOPLE else x["who"]["name"]
        result = "Refused" if x["result"] == Event.Result.REFUSED else "Done"
        cells.append([at.date(), f"{at:%H:%M}", x["who"]["fullName"], name, x["did"], x["about"], result, x["why"]])
    now, site = timezone.localtime(), Site.objects.get(pk=1)
    notes = [
        ("Report", "Activity"),
        ("Shown", shown),
        (
            "Lines",
            f"{len(cells):,}" + (f", the newest of {total:,}. Choose days to have the others." * (total > len(cells))),
        ),
        ("Exported", f"{now:%d %b %Y %H:%M} by {request.user.shown}"),
        ("Times", "In Riyadh. Nobody can change or delete a line, and going back to an earlier plan keeps them all."),
    ]
    note(request.user.username, "exported", "activity", report="Activity", rows=len(cells), shown=shown)
    response = HttpResponse(workbook("Activity", site, COLUMNS, cells, notes), content_type=XLSX)
    response["Content-Disposition"] = f'attachment; filename="Nexus Activity {now.date()}.xlsx"'
    return response
