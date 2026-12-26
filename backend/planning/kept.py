"""Kept views (T088, R047): how somebody set a page up, under a name. A view holds columns, order, filters, groups and
periods, never rows and never a plan, so it always opens on the plan in use. It belongs to one person: for everybody
else it is not there. Whether its columns and suppliers are still there is seen by the page that opens it
(`fitted` in frontend/src/kept.ts), since a page knows its columns and the plan it shows."""

from __future__ import annotations

import json
import re
from collections.abc import Iterable, Mapping
from typing import Any

from django.db import transaction
from django.db.models import Max, Q
from django.http import HttpRequest
from django.utils import timezone

from .models import Event, KeptView, User
from .reports import REPORTS
from .search import fold
from .web import CHOSEN_MOST, UNREADABLE, Stop, body, call, one_address, readable, whole

NAME_MOST = 60  # letters
VIEWS_MOST = 30  # of one person on one page
STATE_MOST = 40_000  # letters: a year by week has some fifty columns
SAID_MOST = 300  # of a search, of a filter of the table and of the name of a column
_ID_MOST = 40  # of the name of a column
# A report that somebody had built (`ai/report_new.py`): its id, and the page of it.
OWN_ID = "own-"
OWN = re.compile(rf"{OWN_ID}[0-9a-f]{{8}}")
_OWN_PAGE = f"report-{OWN_ID}"

# What a view may hold of the address of each page: its filters, groups and periods. Neither the row that is open nor
# the plan. The page has the same list (`PAGES` in frontend/src/kept.ts); a test holds the two together.
PAGES: dict[str, tuple[str, ...]] = {
    "materials": ("view", "q", "category", "do", "mark", "by", "from", "months", "show"),
    "plan": ("q", "mark", "months"),
    "orders": (
        "view",
        "q",
        "start",
        "held",
        "kind",
        "group",
        "odoo",
        "material",
        "alone",
        "unconfirmed",
        "mark",
        "months",
        "show",
    ),
    "shortages": ("q", "category", "group", "sec", "action", "mark", "months"),
    "procurement": ("view", "q", "action", "origin", "country", "supplier", "material", "months"),
    **{
        f"report-{r.id}": ("q", "months", "by", *(("end",) if r.ends else ()), *(f.id for f in r.filters))
        for r in REPORTS
    },
}


# ------------------------------------------------------------------ reading


def _views(user: User, pages: Iterable[str], *, own: bool = False) -> dict[str, list[dict[str, Any]]]:
    """By page, also those that have none: a page that opens knows then that it opens as it is. `own`: those of the
    reports that they had built, too, where they keep any."""
    out: dict[str, list[dict[str, Any]]] = {page: [] for page in pages}
    these = Q(page__in=out) | Q(page__startswith=_OWN_PAGE) if own else Q(page__in=out)
    rows = KeptView.objects.filter(these, user=user)
    for x in rows.values("page", "id", "name", "state", "opens", "version", "at"):
        out.setdefault(x.pop("page"), []).append(x)
    return {page: sorted(some, key=lambda x: (fold(x["name"]), x["id"])) for page, some in out.items()}


def views_of(user: User, page: str) -> list[dict[str, Any]]:
    return _views(user, (page,))[page]


def of_every_page(user: User) -> dict[str, list[dict[str, Any]]]:
    return _views(user, PAGES, own=True)


# ------------------------------------------------------------------ writing


def mine(user: User) -> None:
    """Whoever works in two windows writes in one after the other: a name stays unique, one view at most opens a page,
    and nothing that a person keeps is lost. Held until the change is written."""
    User.objects.select_for_update(no_key=True).get(pk=user.pk)


def _stop(user: User, page: str, status: int, code: str, words: str) -> Stop:
    """With the views as they are now, so that the page shows them and the person decides again."""
    stop = Stop(status, code, words)
    stop.body["views"] = views_of(user, page)
    return stop


def _same(name: str) -> str:
    return " ".join(fold(name).split())


def keep(user: User, page: str, name: str, state: dict[str, Any], version: int) -> None:
    """A new view (`version` 0), or the one of this name as it is set up now. `version`: the one the page had read."""
    with transaction.atomic():
        mine(user)
        rows = list(KeptView.objects.filter(user=user, page=page))
        there = next((x for x in rows if _same(x.name) == _same(name)), None)
        if there is None and version:
            raise _stop(user, page, 404, "gone", f"“{name}” is not there any more: it was deleted in another window.")
        if there is None:
            if len(rows) >= VIEWS_MOST:
                raise _stop(user, page, 400, "too_many", f"A page keeps {VIEWS_MOST} views at most. Delete one first.")
            KeptView.objects.create(user=user, page=page, name=name, state=state)
            return
        if not version:
            raise _stop(user, page, 409, "changed", f"There is a view “{there.name}” already. Choose another name.")
        _read(user, there, version)
        there.state, there.version, there.at = state, version + 1, timezone.now()
        there.save(update_fields=["state", "version", "at"])


def _read(user: User, view: KeptView, version: int) -> None:
    if view.version != version:
        words = f"“{view.name}” was changed in another window, so nothing was done. You see it as it is now."
        raise _stop(user, view.page, 409, "changed", words)


def _one(user: User, page: str | None, pk: int, version: int) -> KeptView:
    """The view of this person as they read it. That of somebody else is not there."""
    found = KeptView.objects.filter(user=user, pk=pk, **({"page": page} if page else {})).first()
    if found is None:
        words = "This view is not there any more: it was deleted in another window."
        raise _stop(user, page, 404, "gone", words) if page else Stop(404, "gone", words)
    _read(user, found, version)
    return found


def opens(user: User, page: str, pk: int | None, version: int) -> None:
    """The page opens with this view from now on, or with none."""
    with transaction.atomic():
        mine(user)
        chosen = _one(user, page, pk, version) if pk is not None else None
        for x in KeptView.objects.filter(user=user, page=page, opens=True):
            x.opens, x.version = False, x.version + 1
            x.save(update_fields=["opens", "version"])
        if chosen:
            KeptView.objects.filter(pk=chosen.pk).update(opens=True, version=chosen.version + 1)


def rename(user: User, pk: int, name: str, version: int) -> str:
    with transaction.atomic():
        mine(user)
        view = _one(user, None, pk, version)
        others = KeptView.objects.filter(user=user, page=view.page).exclude(pk=pk)
        if there := next((x for x in others if _same(x.name) == _same(name)), None):
            words = f"There is a view “{there.name}” already. Choose another name."
            raise _stop(user, view.page, 409, "changed", words)
        view.name, view.version = name, version + 1
        view.save(update_fields=["name", "version"])
    return view.page


def delete(user: User, pk: int, version: int) -> str:
    with transaction.atomic():
        mine(user)
        view = _one(user, None, pk, version)
        view.delete()
    return view.page


# ------------------------------------------------------------------ what is sent


def _is_said(x: Any, most: int = SAID_MOST) -> bool:
    return isinstance(x, str) and len(x) <= most and readable(x)


def _is_id(x: Any) -> bool:
    return _is_said(x, _ID_MOST) and bool(x)


def _is_sort(x: Any) -> bool:
    return isinstance(x, dict) and x.keys() == {"id", "desc"} and _is_id(x["id"]) and type(x["desc"]) is bool


# How a table is set up: what each part is, and what one entry of it has to be.
TABLE = {
    "sort": (list, _is_sort),
    "order": (list, _is_id),
    "filters": (dict, lambda x: isinstance(x, list) and all(map(_is_said, x))),
    "hidden": (dict, lambda x: type(x) is bool),
    "widths": (dict, lambda x: type(x) is int and 0 < x < 10_000),
}


def _is_state(page: str, state: Any) -> bool:
    """`at`: what was chosen, by its name in the address of the page. `table`: how its table was set up. `heads`: what
    its columns were called, for the day one of them is gone. Anything else is refused, rows and a plan first."""
    if not isinstance(state, dict) or state.keys() != {"at", "table", "heads"}:
        return False
    at, table, heads = state["at"], state["table"], state["heads"]
    if not all(isinstance(x, dict) for x in (at, table, heads)) or table.keys() != TABLE.keys():
        return False
    for of, (kind, fits) in TABLE.items():
        part = table[of]
        if type(part) is not kind or not all(map(fits, part.values() if kind is dict else part)):
            return False
        if kind is dict and not all(map(_is_id, part)):
            return False
    return (
        # The filters of a report that was built are its own columns.
        (at.keys() <= set(PAGES[page]) if page in PAGES else all(map(_is_id, at)))
        and all(_is_said(x, SAID_MOST if name == "q" else CHOSEN_MOST) and x for name, x in at.items())
        and all(_is_id(k) and _is_said(x) for k, x in heads.items())
        and len(json.dumps(state, ensure_ascii=False)) <= STATE_MOST
    )


def _is_own(page: str) -> bool:
    return page.startswith(_OWN_PAGE) and bool(OWN.fullmatch(page.removeprefix("report-")))


def _page(given: Any) -> str:
    if not isinstance(given, str) or not (given in PAGES or _is_own(given)):
        raise Stop(400, "bad_request", "There is no such page.")
    return given


def _name(given: Any) -> str:
    if not isinstance(given, str) or not (name := " ".join(given.split())) or len(name) > NAME_MOST:
        raise Stop(400, "name", f"Give the view a name of {NAME_MOST} letters at most.")
    return name


def _number(data: Mapping[str, Any], name: str, least: int) -> int:
    if type(given := data.get(name)) is not int:
        raise Stop(400, "bad_request", UNREADABLE)
    return whole(given, name, least, 2**31 - 1)


# ------------------------------------------------------------------ the addresses


# They are personal: whoever may look keeps their own, and nobody sees those of others (R047).
@call("GET", right="read")
def _list(request: HttpRequest) -> dict[str, Any]:
    return {"views": views_of(request.user, _page(request.GET.get("page")))}


@call("POST", right="read")
def _keep(request: HttpRequest) -> dict[str, Any]:
    from team.my_reports import look_of  # they ask here whose turn it is

    data = body(request)
    page, name = _page(data.get("page")), _name(data.get("name"))
    if _is_own(page) and not look_of(request.user, page.removeprefix("report-")):  # or there would be pages without end
        raise Stop(404, "gone", "This report is not there any more.")
    if not _is_state(page, data.get("state")):
        raise Stop(400, "bad_request", "This view could not be read, so it was not kept.")
    keep(request.user, page, name, data["state"], _number(data, "version", 0))
    return {"views": views_of(request.user, page)}


either = one_address(_list, _keep)


@call("POST", right="read")
def open_with(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    page = _page(data.get("page"))
    pk = None if data.get("id") in (None, "") else _number(data, "id", 1)
    opens(request.user, page, pk, _number(data, "version", 1) if pk is not None else 0)
    return {"views": views_of(request.user, page)}


@call("POST", right="read")
def call_it(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    page = rename(request.user, _number(data, "id", 1), _name(data.get("name")), _number(data, "version", 1))
    return {"views": views_of(request.user, page)}


@call("GET", right="read")
def of_reports(request: HttpRequest) -> dict[str, Any]:
    """For the list of the reports: the kept views of each of them, and when this person took its file last (T114)."""
    mine = _views(request.user, [f"report-{r.id}" for r in REPORTS], own=True)
    files = Event.objects.filter(who=request.user.username, what="exported")
    files = files.filter(Q(target__in=mine) | Q(target__startswith=_OWN_PAGE))
    taken = dict(files.values_list("target").annotate(at=Max("at")))
    return {"views": mine, "taken": taken}


@call("POST", right="read")
def remove(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    page = delete(request.user, _number(data, "id", 1), _number(data, "version", 1))
    return {"views": views_of(request.user, page)}
