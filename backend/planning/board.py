"""The two views of the first page, from the server (T129): whose answer frees the orders, and what each week brings.
Nothing is judged here. Each order stands as the plan has it, and is only placed: in the week of its Start, in the
week by which it can start, and under the answers it waits for."""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from functools import lru_cache
from typing import Any

from django.db.models import Count, QuerySet

from engine import allocate
from engine.advice import Action, Condition
from engine.model import Status
from engine.months import View
from engine.rules import By, days_of
from engine.steps import Kind

from .jobs import plans_in_line
from .models import Batch, Material, Order, Receipt, Site, Wait
from .once import once
from .orders import rows_of
from .periods import firsts_of, range_of
from .periods import series as series_of
from .steps import LATE, in_period, judging
from .store import lines, number
from .web import Stop, call, whole, with_steps

FAULTS = (Kind.CHECK, Kind.START)  # what has to be put right in the files. It frees nothing (R024)
ROWS_MOST = 60  # orders of one answer: a page asks for the next ones when somebody wants them
SHOWN = 40  # deliveries and materials of one week; `count` says how many there are
NOWHERE = -1


@dataclass(slots=True, frozen=True)
class Week:
    """A week as R040 cuts the months, or a day of a month that is looked at from near. `first` is none for the first
    one: all that is from before the others."""

    first: date | None
    last: date


def weeks_of(cutoff: date, months: int, skip: int) -> list[Week]:
    """From the week of the files on, and before it one for what is older. A range that begins later has none of that:
    its orders from before are left out (p17)."""
    every = [Week(*days) for first in firsts_of(cutoff, months, skip) for days in days_of(first, By.WEEK)]
    if skip:
        return every
    here = [w for w in every if w.last >= cutoff]
    return [Week(None, here[0].first - timedelta(days=1)), *here]


def week_in(weeks: Sequence[Week], day: date | None) -> int:
    """The first week that ends on this day or after it."""
    return next((i for i, w in enumerate(weeks) if day <= w.last), NOWHERE) if day else NOWHERE


def days_in(cutoff: date, months: int, skip: int, month: date) -> list[Week]:
    """The days of one of the months, and before them one for all that is older: also what these months begin with, so
    that what is counted from the beginning says the same on a day as in the weeks. Those before the files are older, as
    the weeks before that of the files are."""
    if month not in firsts_of(cutoff, months, skip):
        raise Stop(400, "bad_request", "“near” is one of the months that are asked for.")
    every = [Week(*days) for days in days_of(month, By.DAY) if skip or days[1] >= cutoff]
    return [Week(None, every[0].first - timedelta(days=1)), *every]


def _near(request, cutoff: date) -> date | None:
    """The month that is looked at from near, `near=2027-02`. A month is written there as it is in `from`."""
    if not (said := request.GET.get("near")):
        return None
    _, skip = range_of({"from": said, "months": 1}, cutoff)
    return firsts_of(cutoff, 1, skip)[0]


def _site(request) -> tuple[Any, int, int, list[Week]]:
    site = with_steps(request.GET.get("revision"))
    months, skip = range_of(request.GET, site.active.cutoff)
    return site, months, skip, weeks_of(site.active.cutoff, months, skip)


def _site_near(request) -> tuple[Any, int, int, list[Week], date | None]:
    """The same, or by day in the month that is looked at from near."""
    site, months, skip, weeks = _site(request)
    month = _near(request, site.active.cutoff)
    return site, months, skip, days_in(site.active.cutoff, months, skip, month) if month else weeks, month


def _said(weeks: Sequence[Week]) -> list[dict[str, date | None]]:
    return [{"first": w.first, "last": w.last} for w in weeks]


# ------------------------------------------------------------------ the orders


def _in_turn(batch: Batch, months: int, skip: int, *more: str) -> list[Any]:
    """The orders of the period as MO Readiness has them. The page lays the days of a month beside the rest of each
    order by its place alone, so both answers count them here."""
    return sorted(
        in_period(batch, months, skip).values_list("start", "ref", "n", "ready", *more, named=True), key=allocate.turn
    )


def _place(o: Any, spans: Sequence[Week], cutoff: date) -> tuple[int, int]:
    """Where its Start stands, and the end by which it can start. A Start after them all is one more than the last."""
    after = o.start and o.start > spans[-1].last
    # Nothing is there before the day on which it is known.
    ready = 0 if o.ready and o.ready <= cutoff else week_in(spans, o.ready)
    return len(spans) if after else week_in(spans, o.start), ready


@call("GET", right="read")
@once("plans")
def board(request):
    """Every order of the period as a few numbers, the earliest Start first and those without one last, so that a page
    can count them by whatever is chosen on it. A plan has some ten thousand: their names are asked for apart."""
    site, months, skip, weeks = _site(request)
    batch = site.active
    found = _in_turn(batch, months, skip, "status", "group")
    held, faults, dates, answers = _waits(batch, {o.n for o in found}, months, skip)
    at = {key: i for i, key in enumerate(answers)}
    groups = sorted({o.group for o in found}, key=lambda g: (not g, g))
    states = list(Status)
    sets: dict[tuple[int, ...], int] = {(): 0}
    rows = [
        (
            o.n,
            *_place(o, weeks, batch.cutoff),
            states.index(o.status),
            groups.index(o.group),
            sets.setdefault(tuple(sorted(at[key] for key in held[o.n])), len(sets)),
            int(o.n in faults),
            int(o.status == Status.DATA and o.n in dates),
        )
        for o in found
    ]
    # Asked before the plans are: one that is judged in between is then asked for once more, and never forgotten.
    pending = not skip and any(state == "pending" for _, state in _line(batch, site.exclusions))
    names = ("n", "week", "ready", "state", "group", "waits", "fault", "unconfirmed")
    columns = {name: [row[i] for row in rows] for i, name in enumerate(names)}
    return {
        "revision": site.revision,
        "cutoff": batch.cutoff,
        "weeks": _said(weeks),
        "states": states,
        "groups": groups,
        "answers": list(answers.values()),
        "sets": list(sets),
        "orders": columns,
        # The first so many: their Start is not after the day of the files.
        "passed": sum(1 for o in found if o.start and o.start <= batch.cutoff),
        "plans": [] if skip else plans_ready(batch, months),
        # Some of them are being judged again, and stand here in a moment.
        "pending": pending,
    }


def _waits(
    batch: Batch, orders: Collection[int], months: int, skip: int
) -> tuple[dict[int, set[str]], set[int], set[int], dict[str, Any]]:
    """By order whom it waits for; the orders with a fault, which is no answer of anybody (R024); those that wait for a
    new date; and who can answer, by key."""
    held: dict[int, set[str]] = defaultdict(set)
    faults, dates, kinds, who = set(), set(), defaultdict(set), {}
    rows = Wait.objects.filter(batch=batch).values_list("order_n", "key", "kind", "supplier", "material_n")
    for n, key, kind, supplier, material_n in rows:
        if n not in orders:
            continue
        if kind in FAULTS:
            faults.add(n)
            continue
        held[n].add(key)
        kinds[key].add(kind)
        who[key] = supplier, material_n if kind == Kind.BUY else None
        if kind == Kind.CONFIRM:
            dates.add(n)
    named = Material.objects.filter(batch=batch, n__in={n for _, n in who.values() if n is not None})
    # Whom a part holds waits for it also when the part starts in no month of these: then Procurement has no row of it.
    here = {x.n for x in lines(batch.pk, months, skip) if Action.BUY in dict(x.advice.actions)}
    materials = {
        n: {"code": code, "uom": uom, "name": name, "here": n in here}
        for n, code, uom, name in named.values_list("n", "code", "uom", "name")
    }
    answers = {
        key: {"key": key, "kinds": sorted(kinds[key]), "supplier": supplier, "material": materials.get(n)}
        for key, (supplier, n) in sorted(who.items())
    }
    return held, faults, dates, answers


def _line(batch: Batch, exclusions: int) -> list[tuple[Batch, str]]:
    """The plans that are kept, the one in use last, and whether each was judged with the list of now. The others are
    held against that one: nothing, when it was not."""
    line = [(x, judging(x, exclusions)) for x in plans_in_line(batch.pk)]
    return line if line and line[-1][1] == "ready" else []


def plans_ready(batch: Batch, months: int) -> list[dict[str, Any]]:
    """Ready Now of the plans that are kept, by product group: the one in use last, and of each as many months from
    its own day on (R069). Without those that were judged with another list of excluded materials than the one of now:
    an order that waits for such a material alone would be ready in one plan and not in the other."""
    out = []
    for x, state in _line(batch, Site.objects.get().exclusions):
        if state != "ready":
            continue
        ready = in_period(x, months).filter(status=Status.READY).values_list("group").annotate(Count("n"))
        out.append({"cutoff": x.cutoff, "ready": dict(ready)})
    return out


@call("GET", right="read")
def named(request):
    """Some orders by their `n`, as MO Readiness lists them: `n=7,12`. In the order in which they are asked for."""
    site = with_steps(request.GET.get("revision"))
    asked = [whole(n, "n", 0, 10**9) for n in request.GET.get("n", "").split(",") if n]
    if len(asked) > ROWS_MOST:
        raise Stop(400, "bad_request", f"Ask for {ROWS_MOST} orders at most.")
    rows = {r["n"]: r for r in rows_of(site.active, Order.objects.filter(batch=site.active, n__in=asked))}
    return {"revision": site.revision, "rows": [rows[n] for n in asked if n in rows]}


# ------------------------------------------------------------------ what comes, and what runs out


@call("GET", right="read")
@once()
def weeks(request):
    """How many deliveries come in each week, and how many materials are below zero at its end. A delivery that is late
    has no week (R040). With `near` by day, and then also where each order of the board stands among the days."""
    site, months, skip, every, month = _site_near(request)
    batch = site.active
    below = _below(batch, months, skip, month)
    came: Counter[int] = Counter()
    for day, count in _dated(batch, every).values_list("usable").annotate(Count("n")).order_by():
        came[week_in(every, day)] += count
    return {
        "revision": site.revision,
        "weeks": _said(every),
        "deliveries": [came[i] for i in range(len(every))],
        "late": Receipt.shown.filter(LATE, batch=batch).count(),
        "below": [len(below[w]) if w in below else None for w in every],
        # Not below zero at the end of the week before. None: nothing is known of one.
        "fresh": [None if (new := _fresh(below, w)) is None else len(new) for w in every],
    } | ({"orders": _placed(batch, months, skip, every)} if month else {})


def _placed(batch: Batch, months: int, skip: int, days: Sequence[Week]) -> dict[str, list[int]]:
    """Of each order of the board, in its turn there: the day of its Start and the one by which it can start."""
    places = [_place(o, days, batch.cutoff) for o in _in_turn(batch, months, skip)]
    return {"week": [week for week, _ in places], "ready": [ready for _, ready in places]}


@call("GET", right="read")
@once()
def week(request):
    """What is behind the figures of one week: `at`, counted from 0."""
    site, months, skip, every, month = _site_near(request)
    batch = site.active
    this = every[whole(request.GET.get("at"), "at", 0, len(every) - 1)]
    of = _below(batch, months, skip, month)
    short, fresh = of.get(this, {}), _fresh(of, this) or frozenset()
    come = sorted(_dated(batch, [this]), key=lambda x: (x.usable, x.code, x.uom, x.n))
    known = {x.n: x for x in lines(batch.pk, months, skip) if x.n in short}
    under = sorted(known.values(), key=lambda x: (x.n not in fresh, -(x.waiting or 0), x.code, x.uom))
    return {
        "revision": site.revision,
        "deliveries": {
            "count": len(come),
            "rows": [
                {"n": x.n, "code": x.code, "uom": x.uom, "name": x.name, "supplier": x.supplier, "usable": x.usable}
                | {"qty": number(x.qty), "asked": x.material_n is not None}
                for x in come[:SHOWN]
            ],
        },
        "below": {
            "count": len(under),
            "rows": [
                {"code": x.code, "uom": x.uom, "name": x.name, "closing": number(short[x.n]), "fresh": x.n in fresh}
                for x in under[:SHOWN]
            ],
        },
    }


def _dated(batch: Batch, every: Sequence[Week]) -> QuerySet[Receipt]:
    """The deliveries that can be used in one of these weeks, which follow each other. A line of 0 brings nothing."""
    first = every[0].first or date.min
    counted = Receipt.shown.filter(batch=batch, counted=True, overdue=False)
    return counted.filter(usable__gte=first, usable__lte=every[-1].last).exclude(qty=0)


Below = dict[Week, dict[int, Any]]


def _below(batch: Batch, months: int, skip: int, month: date | None = None) -> Below:
    """By week, or by day in `month`: the materials that Material Explorer says run short in these months and that are
    below zero at the end of the week there, with their balance."""
    return _balances(batch.pk, months, skip, batch.written, month)


@lru_cache(maxsize=8)  # by week, and the months that somebody steps through
def _balances(batch_id: int, months: int, skip: int, written: int, month: date | None) -> Below:
    """The rows of a plan stay as they are until it is `written` again. By week it takes seconds to add them up."""
    batch = Batch.objects.get(pk=batch_id)
    view = View(month, 1, By.DAY) if month else View(firsts_of(batch.cutoff, months, skip)[0], months, By.WEEK)
    # Whether it runs short is judged by all months that are asked for, however near one of them is looked at.
    by_n = {x.n: x for x in lines(batch_id, months, skip)}
    out: Below = {}
    for n, series in series_of(batch_id, batch.cutoff, view):
        if (line := by_n.get(n)) is None:
            continue  # it is excluded (R042)
        short = Condition.SHORT in line.advice.conditions and not line.blind
        # What a later month begins with, so that its first day too says what is new on it. The month of the files has
        # no day before its first: what is late from older months counts on that one, and is no news of it.
        if month and month > batch.cutoff:
            here = out.setdefault(Week(None, month - timedelta(days=1)), {})
            if short and (before := series[0].before) is not None and before < 0:
                here[n] = before
        for m in series:
            if m.last is None:
                continue
            here = out.setdefault(Week(m.first, m.last), {})
            if short and m.closing is not None and m.closing < 0:
                here[line.n] = m.closing
    return out


def _fresh(below: Below, this: Week) -> set[int] | None:
    before = next((w for w in below if this.first and w.last == this.first - timedelta(days=1)), None)
    return None if before is None or this not in below else below[this].keys() - below[before].keys()
