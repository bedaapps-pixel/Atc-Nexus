"""Learns from each published plan what became of the deliveries (approved by the owner, 25 December 2026).

A line is known by its transfer, its purchase order, its code and its unit. Two of them that are equal in all four are
told apart by their day, then by their turn. A line that is in the files no more counts as delivered: nobody can tell
it from one that was cancelled, unless the files say so themselves.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping
from datetime import date, timedelta
from statistics import median
from typing import NamedTuple

from django.db import connection, transaction

from engine.rules import OVER_STATUSES
from planning.models import Batch, Order, Receipt
from team import left_out

from .models import Learned, Line

LEARNING = 2053  # the lock of whoever learns: any number that nothing else uses
NEEDED = 10  # deliveries of a supplier before anything is said of it (the owner, 25 December 2026)
GAP_MOST = 7  # days between the last files with a line and the first without: after more nobody knows when it came
LATEST = 40  # how many of a supplier's last deliveries are looked at, so that an old habit is forgotten

type Name = tuple[str, str, str, str]


def learn() -> bool:
    """Reads one published plan that was not read yet, in the order in which they were published. True when there was
    one, so that the worker comes again at once."""
    with transaction.atomic():
        with connection.cursor() as c:
            c.execute("select pg_try_advisory_xact_lock(%s)", [LEARNING])
            if not c.fetchone()[0]:
                return False
        new = Batch.objects.filter(state=Batch.State.PUBLISHED).exclude(pk__in=Learned.objects.values("batch"))
        # Held, so that it is not swept away while it is read. The next one waits for this: one after the other.
        batch = new.select_for_update(skip_locked=True, no_key=True).order_by("published_at", "pk").first()
        if batch is None:
            return False
        last = Learned.objects.filter(passed_by=False).order_by("-cutoff", "-at").first()
        if last and batch.cutoff < last.cutoff:
            Learned.objects.create(batch=batch.pk, cutoff=batch.cutoff, passed_by=True)
            return True
        _read(batch)
        Learned.objects.create(
            batch=batch.pk, cutoff=batch.cutoff, orders_left=orders_left(last.batch, batch) if last else None
        )
        return True


def orders_left(before: int, batch: Batch) -> int | None:
    """How many orders of the plan before are not in this one. None when that plan is not kept any more."""
    if not Batch.objects.filter(pk=before).exists():
        return None
    now = Order.objects.filter(batch=batch).values("ref")
    return Order.objects.filter(batch=before).exclude(ref__in=now).values("ref").distinct().count()


def _read(batch: Batch) -> None:
    lots = list(Receipt.objects.filter(batch=batch).exclude(code="").order_by("scheduled", "n"))
    over = {name_of(r): r.status for r in lots if r.status in OVER_STATUSES}
    rows = by_name(r for r in lots if r.scheduled and r.status not in OVER_STATUSES)
    undated = Counter(name_of(r) for r in lots if not r.scheduled and r.status not in OVER_STATUSES)
    there = by_name(still_open())
    there |= by_name(_back(rows.keys() - there.keys()))  # it had left the files, and is in them again
    new, old, seen = [], [], []
    for name, found in rows.items():
        pairs, rest = same_lines(there.get(name, []), found)
        for x, r in pairs:
            if _seen(x, r, batch.cutoff):
                old.append(x)
            seen.append(x.pk)
        new += [_first(r, batch.cutoff) for r in rest]
    gone = {x.pk for lines in there.values() for x in lines} - {*seen}
    for name, lines in there.items():
        for x in lines:
            if x.pk not in gone or x.left is not None:
                continue
            if undated[name]:  # still to come: only its day is not in the files now
                undated[name] -= 1
                seen.append(x.pk)
            else:
                x.left, x.cancelled = batch.cutoff, over.get(name) == "Cancelled"
                old.append(x)
    Line.objects.bulk_create(new, batch_size=1000)
    Line.objects.filter(pk__in=seen).update(last_seen=batch.cutoff)
    # Of most lines nothing else is another one than in the files before.
    Line.objects.bulk_update(old, ["supplier", "name", "qty", "due", "moves", "left", "cancelled"], batch_size=1000)


def still_open() -> Iterable[Line]:
    return Line.objects.filter(left=None).order_by("due", "pk")


def name_of(x: Line | Receipt) -> Name:
    return x.ref, x.po, x.code, x.uom


def by_name[L: (Line, Receipt)](rows: Iterable[L]) -> dict[Name, list[L]]:
    """Those of one name stand together in the turn in which they come."""
    out: dict[Name, list[L]] = defaultdict(list)
    for x in rows:
        out[name_of(x)].append(x)
    return out


def _back(names: Iterable[Name]) -> list[Line]:
    wanted = set(names)
    gone = Line.objects.filter(ref__in={ref for ref, *_ in wanted}).exclude(left=None).order_by("due", "pk")
    return [x for x in gone if name_of(x) in wanted]


def same_lines[L: (Line, Receipt)](
    before: list[L], now: list[Receipt]
) -> tuple[list[tuple[L, Receipt]], list[Receipt]]:
    """Which line of before each row is: the one with the same day, else the next in turn. And the rows that are new."""
    left, out, rest = list(before), [], []
    for r in now:
        same = next((x for x in left if _day(x) == r.scheduled), None)
        if same:
            left.remove(same)
            out.append((same, r))
        else:
            rest.append(r)
    taken = min(len(left), len(rest))
    return [*out, *zip(left[:taken], rest[:taken], strict=True)], rest[taken:]


def _day(x: Line | Receipt) -> date | None:
    return x.due if isinstance(x, Line) else x.scheduled


def _seen(x: Line, r: Receipt, cutoff: date) -> bool:
    """True: something of it is another one than before."""
    was = x.due, x.qty, x.supplier, x.name, x.left, x.cancelled
    if x.due != r.scheduled:
        x.moves = [*x.moves, [cutoff.isoformat(), r.scheduled.isoformat()]]
    x.due, x.qty, x.supplier, x.name, x.left, x.cancelled = now = r.scheduled, r.qty, r.supplier, r.name, None, False
    return was != now


def _first(r: Receipt, cutoff: date) -> Line:
    return Line(
        ref=r.ref, po=r.po, supplier=r.supplier, code=r.code, uom=r.uom, name=r.name, qty=r.qty,
        first_seen=cutoff, last_seen=cutoff, first_due=r.scheduled, due=r.scheduled,
    )  # fmt: skip


# ------------------------------------------------------------------ what it says


class Habit(NamedTuple):
    """How late a supplier usually is. `days`: one figure for each delivery that is looked at, the earliest first."""

    days: list[int]
    usual: int | None  # None: too few of them to say


def came(last_seen: date, left: date) -> date | None:
    """The day it came: the middle between the last files with it and the first without. None when nobody can say."""
    gap = (left - last_seen).days
    return None if gap > GAP_MOST else last_seen + timedelta(days=(gap + 1) // 2)


def habits() -> Mapping[str, Habit]:
    """By supplier: the days between the first day it was promised for and the day it came. Deliveries of a material
    that is excluded by now count for nobody (R042)."""
    out = left_out.now()
    days: dict[str, list[int]] = defaultdict(list)
    there = Line.objects.filter(cancelled=False).exclude(left=None).exclude(supplier="").order_by("-left", "-pk")
    asked = there.values_list("supplier", "first_due", "last_seen", "left", "code", "uom")
    for who, first_due, last_seen, left, code, uom in asked:
        if out.delivers(code, uom):
            continue
        if len(days[who]) < LATEST and (day := came(last_seen, left)):
            days[who].append((day - first_due).days)
    return {who: Habit(sorted(d), usual(d)) for who, d in days.items() if d}


def usual(days: list[int]) -> int | None:
    """The middle one. Between two it is the later, since a day is a whole one."""
    return None if len(days) < NEEDED else -int(-median(days) // 1)
