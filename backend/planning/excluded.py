"""The list of excluded materials (R042 to R044, T084): whole codes that somebody ticked, one list for all. What
becomes of the plans after a change is the work of the worker (`jobs.fill_steps`)."""

from __future__ import annotations

import re
from collections.abc import Collection, Mapping
from typing import Any

from django.db import transaction
from django.http import HttpRequest, HttpResponse
from django.utils import timezone

from engine.hands import without
from engine.rules import DEFAULT_MONTHS

from . import jobs
from .excel import Column, about, handed, known, workbook
from .hands import named, sheet
from .models import Batch, Excluded, Finding, Idle, Material, Need, Order, Part, Site, User, Wait
from .orders import UNREAD, above, cause
from .search import typed, wanted
from .steps import judging
from .store import Line, every_line
from .web import (
    JUDGED_SINCE,
    LIST_MOST,
    OTHER_PLAN,
    UNREADABLE,
    Stop,
    active,
    body,
    call,
    note,
    one_address,
    readable,
    same_plan,
    speaks_of,
    stop_waiting,
    whole,
    with_steps,
)

type Key = tuple[str, str]  # a whole code with its unit

FOUND_MOST = 500  # shown of a search, and changed in one go
WHY_MOST = 300
NAMED = 5  # codes in a sentence
_BEGINS = re.compile(r"[^\W_]*[\W_]+|[^\W\d_]+")  # up to the first sign that is no letter and no digit; else letters


# ------------------------------------------------------------------ the list


def the_list(site: Site) -> dict[str, Any]:
    """Who excluded what, when and why, and what the plan in use says of each. `orders`: how many it would hold in the
    first months, empty when that is not known."""
    asked, idle = _known(site.active)
    rows = []
    for x in Excluded.objects.select_related("by").order_by("-at", "code", "uom"):
        line = asked.get((x.code, x.uom))
        there = "asked" if line else "idle" if (x.code, x.uom) in idle else "gone"
        rows.append(
            {
                "code": x.code,
                "uom": x.uom,
                "name": line.name if line else idle.get((x.code, x.uom), ""),
                "category": line.category if line else "",
                "why": x.why,
                "by": x.by.shown,
                "at": x.at,
                "there": there,
                "orders": line.waiting if line else 0,
            }
        )
    return {
        "version": site.exclusions,
        "months": DEFAULT_MONTHS,
        "rows": rows,
        "alike": _alike(site.active, {(x["code"], x["uom"]): x["at"] for x in rows}, {**idle, **_names(asked)}),
        "categories": sorted({x.category for x in asked.values() if x.category}, key=str.casefold),
    }


def _known(plan: Batch | None) -> tuple[dict[Key, Line], dict[Key, str]]:
    """The materials that the open orders of the plan ask for; and what is only in stock, with its name."""
    if plan is None:
        return {}, {}
    idle = Idle.objects.filter(batch=plan).order_by("n").values_list("code", "uom", "name")
    return {(x.code, x.uom): x for x in every_line(plan.pk, DEFAULT_MONTHS)}, {(c, u): name for c, u, name in idle if c}


def _names(asked: Mapping[Key, Line]) -> dict[Key, str]:
    return {key: x.name for key, x in asked.items()}


def beginning(code: str) -> str:
    """What codes of one kind have in common: `FB-` of FB-1700, `BOLT` of BOLT12. Empty: it says nothing."""
    m = _BEGINS.match(code)
    return m[0].casefold() if m and len(m[0]) > 1 and m[0] != code else ""


def _alike(plan: Batch | None, there: Mapping[Key, Any], known: Mapping[Key, str]) -> list[dict[str, str]]:
    """Codes that came with the plan in use and begin like one that was excluded before it (A48). They count: only a
    person adds to the list (R044). Without an older plan nobody can say what is new."""
    if plan is None or not there:
        return []
    begins = {b for (code, _), at in there.items() if at < plan.published_at and (b := beginning(code))}
    news = {key for key in known if key not in there and beginning(key[0]) in begins}
    older = Batch.objects.filter(state=Batch.State.PUBLISHED, published_at__lt=plan.published_at)
    if not news or not older.exists():
        return []
    for table in (Material, Idle):
        found = table.objects.filter(batch__in=older, code__in={code for code, _ in news})
        news -= set(found.values_list("code", "uom"))
    return [{"code": code, "uom": uom, "name": known[code, uom]} for code, uom in sorted(news)]


# ------------------------------------------------------------------ finding


def found(plan: Batch, there: Collection[Key], text: str, category: str) -> dict[str, Any]:
    """The materials of the plan whose code begins with the text, then those that say every word of it in their code,
    name or category. Each with the orders that wait for it."""
    asked, idle = _known(plan)
    begins, fits = typed(text), wanted(text)
    rows = [
        {"code": x.code, "uom": x.uom, "name": x.name, "category": x.category, "orders": x.waiting}
        for x in asked.values()
        if (not category or x.category == category) and fits(x.code, x.name, x.category)
    ]
    if not category:
        rows += [
            {"code": code, "uom": uom, "name": name, "category": "", "orders": 0}
            for (code, uom), name in idle.items()
            if fits(code, name)
        ]
    rows.sort(key=lambda x: (not typed(x["code"]).startswith(begins), x["code"], x["uom"]))
    return {
        "total": len(rows),
        "rows": [x | {"excluded": (x["code"], x["uom"]) in there} for x in rows[:FOUND_MOST]],
    }


# ------------------------------------------------------------------ before it is saved


def judged(revision: Any) -> Site:
    """The plan in use, once it is worked out with the list as it is now: only then can be said what a change does."""
    site = with_steps(revision)
    if (stands := judging(site.active, site.exclusions)) != "ready" or site.active.due:
        stop_waiting("never" if stands == "never" else "pending")
    return site


def freed(plan: Batch, chosen: Collection[Key]) -> dict[str, Any]:
    """What becomes of the orders of the plan without these materials, whenever they start. `held`: how many wait for
    one of them now. `freed`: how many of those nothing would hold any more. `moved`: every order that would stand in
    another state, in their turn, with its state now and then; also one that only counts on a delivery of them today.
    From the kept rows, by the calculation itself (`engine.hands.without`)."""
    codes = {code for code, _ in chosen}
    asked = Material.objects.filter(batch=plan, code__in=codes).values_list("n", "code", "uom")
    materials = {n for n, *key in asked if tuple(key) in chosen}
    readable_then = _readable_then(plan, chosen, codes - {code for n, code, _ in asked if n not in materials})
    ask = set(Need.objects.filter(batch=plan, material_n__in=materials).values_list("order_n", flat=True))
    ask = above(ask | readable_then, Part.objects.filter(batch=plan).values_list("parent_n", "child_n"))
    rows = Order.objects.filter(batch=plan, n__in=ask).values_list("n", "sec", "status")
    now = {n: (sec, status) for n, sec, status in rows}
    waits = Wait.objects.filter(batch=plan, order_n__in=now).values_list("order_n", "via_n", "key", "material_n")
    waiting = {
        order
        for order, via, key, material in waits
        if material in materials or (cause(key) == "line_unread" and via in readable_then)
    }
    then = without(sheet(plan), now, chosen, readable_then)
    secs = {n: sec for n, (sec, _) in now.items()}
    return {
        "held": len(waiting),
        "freed": sum(1 for order, stand in then if order.row in waiting and not stand.waits),
        "moved": [
            named(order, secs) | {"start": order.start, "before": before, "after": stand.status}
            for order, stand in then
            if stand.status != (before := now[order.row][1])
        ],
    }


def _readable_then(plan: Batch, chosen: Collection[Key], alone: Collection[str]) -> set[int]:
    """The orders of which every line that cannot be read is of one of these. `alone`: the codes that count in no other
    unit. They tell it of a plan whose lines were written without their unit, by the version before."""
    lost: dict[str, bool] = {}
    for ref, *key in Finding.shown.filter(batch=plan, kind__in=UNREAD).values_list("ref", "code", "uom"):
        goes = key[0] in alone if key[1] is None else tuple(key) in chosen
        lost[ref] = lost.get(ref, True) and goes
    refs = [ref for ref, all_go in lost.items() if all_go]
    return set(Order.objects.filter(batch=plan, ref__in=refs).values_list("n", flat=True))


# ------------------------------------------------------------------ changing it


def exclude(user: User, codes: Collection[Key], why: str, version: int, revision: Any, written: Any) -> None:
    """`revision` and `written`: the plan whose orders were named before the press, as it stood then. Nobody is asked
    to stand for what becomes of another one."""
    with transaction.atomic():
        site = _for_change(version)
        if site.active is None:
            raise Stop(404, "no_plan", "No plan has been published yet.")
        same_plan(site, revision)
        if whole(written, "written", 0, 10**9) != site.active.written:
            raise Stop(409, "stale", JUDGED_SINCE)
        if site.active.due:  # something written twice is taken off or given back: other orders change with it
            stop_waiting("pending")
        asked, idle = _known(site.active)
        if gone := [key for key in codes if key not in asked and key not in idle]:
            raise Stop(404, "gone", f"{_said(gone)} not in the plan in use, so nothing was changed.")
        there = set(Excluded.objects.values_list("code", "uom"))
        if twice := [key for key in codes if key in there]:
            raise Stop(400, "codes", f"{_said(twice)} excluded already, so nothing was changed.")
        now = _changed(site)
        Excluded.objects.bulk_create(
            Excluded(code=code, uom=uom, why=why, by=user, at=now, version=site.exclusions) for code, uom in codes
        )
        note(user.username, "excluded", _target(codes), codes=[list(x) for x in codes], why=why, version=version + 1)


def count_again(user: User, codes: Collection[Key], version: int) -> None:
    with transaction.atomic():
        site = _for_change(version)
        rows = {(x.code, x.uom): x for x in Excluded.objects.select_related("by")}
        if gone := [key for key in codes if key not in rows]:
            raise Stop(404, "gone", f"{_said(gone)} not on the list, so nothing was changed.")
        _changed(site)
        was = [[code, uom, x.why, x.by.username, x.at.isoformat()] for (code, uom) in codes for x in [rows[code, uom]]]
        Excluded.objects.filter(pk__in=[rows[key].pk for key in codes]).delete()
        note(user.username, "counted_again", _target(codes), codes=was, version=version + 1)


def _for_change(version: int) -> Site:
    """Held until the change is written: nobody else changes the list, and no plan is written by the one before.

    The plan is read after the lock is there. Asked for together with it, PostgreSQL gives the new row of `Site` beside
    the plans of before the wait, and so none at all where one was published meanwhile. What a person chose is of the
    plan before then, so they are told and nothing is done."""
    before = Site.objects.values_list("active_id", flat=True).get(pk=1)
    site = Site.objects.select_for_update().get(pk=1)
    if site.exclusions != version:
        raise _other(site)
    if site.active_id != before:
        raise Stop(409, "stale", OTHER_PLAN)
    return site


def _other(site: Site) -> Stop:
    stop = Stop(
        409,
        "changed",
        "Somebody changed the list after this page read it, so nothing was done. Look at it as it is now.",
    )
    stop.body["list"] = the_list(site)
    return stop


def _changed(site: Site) -> Any:
    """The state of the list grows, and the worker has to judge every kept plan again."""
    site.exclusions += 1
    site.save(update_fields=["exclusions"])
    jobs.compare_again()
    jobs.judge_again()
    return timezone.now()


def _said(codes: Collection[Key]) -> str:
    first, more = [code for code, _ in codes][:NAMED], len(codes) - NAMED
    named = ", ".join(first) + (f" and {more} more" if more > 0 else "")
    return f"{named} {'is' if len(codes) == 1 else 'are'}"


def _target(codes: Collection[Key]) -> str:
    return ", ".join(code for code, _ in codes)


# ------------------------------------------------------------------ the addresses


def _codes(given: Any) -> list[Key]:
    if isinstance(given, list) and len(given) > FOUND_MOST:
        raise Stop(400, "codes", f"{len(given):,} materials are too many: {FOUND_MOST} at once at most.")
    if not isinstance(given, list) or not all(
        isinstance(x, dict) and all(isinstance(x.get(of), str) and readable(x[of]) for of in ("code", "uom"))
        for x in given
    ):
        raise Stop(400, "bad_request", UNREADABLE)
    codes = [(x["code"], x["uom"]) for x in given]
    if not codes or len(set(codes)) != len(codes) or not all(code for code, _ in codes):
        raise Stop(400, "codes", "Choose the materials, each of them once.")
    return codes


def _version(data: Mapping[str, Any]) -> int:
    if type(given := data.get("version")) is not int:
        raise Stop(400, "bad_request", UNREADABLE)
    return whole(given, "version", 0, 10**9)


def _site() -> Site:
    return Site.objects.select_related("active").get(pk=1)


@call("GET", right="read")
def listed(request: HttpRequest) -> dict[str, Any]:
    return the_list(_site())


@call("GET", right="leave_out")
def find(request: HttpRequest) -> dict[str, Any]:
    text, category = request.GET.get("text", ""), request.GET.get("category", "")
    if not typed(text) and not category:
        raise Stop(400, "text", "Type the beginning of a code, or choose a category.")
    there = set(Excluded.objects.values_list("code", "uom"))
    return found(active().active, there, text, category)


@call("POST", right="leave_out", reads=True, most=LIST_MOST)
def look(request: HttpRequest) -> dict[str, Any]:
    codes = _codes(body(request).get("codes"))
    return freed(judged(None).active, set(codes))


@call("POST", right="leave_out", most=LIST_MOST, act="excluded")
def add(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    codes, why = _codes(data.get("codes")), data.get("why")
    speaks_of(request, _target(codes))
    if not isinstance(why, str) or not (why := " ".join(why.split())) or len(why) > WHY_MOST:
        raise Stop(400, "why", f"Say why, in {WHY_MOST} letters at most.")
    exclude(request.user, codes, why, _version(data), data.get("revision"), data.get("written"))
    return the_list(_site())


@call("POST", right="leave_out", most=LIST_MOST, act="counted_again")
def back(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    codes = _codes(data.get("codes"))
    speaks_of(request, _target(codes))
    count_again(request.user, codes, _version(data))
    return the_list(_site())


either = one_address(listed, add)


NOTES = [
    ("Scope", "One list for all, of whole codes. A new code is never added by itself."),
    ("Orders It Would Hold", "The orders of the period that would wait for it if it counted. “unknown” is not 0: "
     "something about the material has to be put right first."),
    ("In the Plan", "Whether open orders ask for it, or it is only in stock, or the files of this plan do not have "
     "it."),
]  # fmt: skip
THERE = {"asked": "Asked for", "idle": "Only in stock", "gone": "Not in the files"}


@call("POST", right="export", reads=True, act="exported")
def excel(request: HttpRequest) -> HttpResponse:
    data = body(request)
    site = active(data.get("revision", -1))
    text = data.get("text", "")
    if not isinstance(text, str) or not readable(text) or len(text) > WHY_MOST:
        raise Stop(400, "bad_request", UNREADABLE)
    fits = wanted(text)
    rows = [x for x in the_list(site)["rows"] if fits(x["code"], x["name"], x["why"], x["by"])]
    columns = [
        Column("Material Code", 24), Column("Material Description", 48), Column("UoM", 8), Column("Why", 48),
        Column("Excluded Since"), Column("By", 18), Column("Orders It Would Hold"), Column("In the Plan", 18),
    ]  # fmt: skip
    cells = [
        [x["code"], x["name"], x["uom"], x["why"], timezone.localtime(x["at"]).date(), x["by"], known(x["orders"]),
         THERE[x["there"]]]
        for x in rows
    ]  # fmt: skip
    report, shown = "Excluded Materials", f"“{text.strip()}”" if text.strip() else "All"
    file = workbook(
        report, site, columns, cells, [*about(report, site, DEFAULT_MONTHS, shown, len(rows), request.user), *NOTES]
    )
    return handed(request, site, report, "excluded", len(rows), shown, file)
