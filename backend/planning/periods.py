"""Half months, weeks and a range that begins later (R040, R041). A plan is stored with its twelve months; every other
cut of them is added up here when it is asked for, from the stored needs and deliveries (D017). The figures are those
of `engine.months`, and nothing is given out again."""

from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Iterable, Iterator, Mapping, Sequence
from datetime import date
from decimal import Decimal
from itertools import groupby
from operator import itemgetter
from typing import Any

from django.db import connection

from engine.model import ZERO, Fault, Need
from engine.months import Cut, Month, View, add_up, missing, put_off
from engine.rules import DEFAULT_MONTHS, MAX_MONTHS, By, month_of, months_from, next_month

from .models import Material, Receipt
from .web import Stop, whole

_MONTH = re.compile(r"(\d{4})-(\d\d)")


def view_of(asked: Mapping[str, Any], cutoff: date, *, days: bool = False) -> View | None:
    """What a page or an Excel file asks for with `from` (2027-01), `months` and `by`. None: by month from the month of
    the files on, as a plan is stored. `days`: by day too, which a list of all materials is not."""
    months = whole(asked.get("months", DEFAULT_MONTHS), "months", 1, MAX_MONTHS)
    by, start = asked.get("by") or By.MONTH, asked.get("from")
    if by not in list(By) or (by == By.DAY and not days):
        raise Stop(400, "bad_request", f"“by” is month, half{', week or day' if days else ' or week'}.")
    first = month_of(cutoff)
    if start:
        found = _MONTH.fullmatch(start) if isinstance(start, str) else None
        try:
            first = date(int(found[1]), int(found[2]), 1) if found else date.min
        except ValueError:
            first = date.min
    view = View(first, months, By(by))
    if not 0 <= view.skips(cutoff) <= MAX_MONTHS - months:
        every = months_from(cutoff, MAX_MONTHS)
        raise Stop(
            400,
            "bad_request",
            f"This plan reaches from {every[0]:%b %Y} to {every[-1]:%b %Y}. Choose months of these.",
        )
    return None if view.by == By.MONTH and not view.skips(cutoff) else view


def range_of(asked: Mapping[str, Any], cutoff: date) -> tuple[int, int]:
    """The whole months of a page that is not cut finer: how many, and how many lie between the month of the files and
    the first of them (p17). Refused as `view_of` does."""
    months = whole(asked.get("months", DEFAULT_MONTHS), "months", 1, MAX_MONTHS)
    view = view_of({"months": months, "from": asked.get("from")}, cutoff)
    return months, view.skips(cutoff) if view else 0


def firsts_of(cutoff: date, months: int, skip: int = 0) -> list[date]:
    """The first day of each month of such a range."""
    return months_from(cutoff, skip + months)[skip:]


def series(batch_id: int, cutoff: date, view: View) -> Iterator[tuple[int, list[Month]]]:
    """Every material by its `n`, in the periods of the view. One after the other, and nothing is kept: a plan has more
    than 100,000 needs, and by week more than 80,000 periods."""
    until = next_month(months_from(view.first, view.count)[-1])
    dated: dict[int, list[tuple[date, Decimal]]] = defaultdict(list)
    overdue: dict[int, Decimal] = defaultdict(Decimal)
    counted = Receipt.objects.filter(batch_id=batch_id, counted=True, material_n__isnull=False, qty__isnull=False)
    for n, late, usable, qty in counted.values_list("material_n", "overdue", "usable", "qty"):
        if late:
            overdue[n] += qty
        elif usable:
            dated[n].append((usable, qty))
    cut = Cut(cutoff, view)
    materials = Material.objects.filter(batch_id=batch_id).order_by("n").values_list("n", "opening", "fault")
    with connection.cursor() as cursor:
        cursor.execute(
            """SELECT orders.start, sum(need.qty), need.material_n FROM planning_need need
            JOIN planning_order orders ON orders.batch_id = need.batch_id AND orders.n = need.order_n
            WHERE need.batch_id = %s AND need.qty > 0 AND orders.start < %s GROUP BY 3, 1 ORDER BY 3""",
            [batch_id, until],
        )
        asked = groupby(cursor, key=itemgetter(2))
        n_of, needed = next(asked, (None, ()))
        for n, opening, fault in list(materials):
            mine = n_of == n
            every = add_up(
                cut, ((day, q) for day, q, _ in needed) if mine else (), dated[n], overdue[n], opening, _fault(fault)
            )
            yield n, cut.in_sight(every)
            if mine:
                n_of, needed = next(asked, (None, ()))


def _fault(stored: str) -> Fault | None:
    return Fault(stored) if stored else None


def of_one(
    m: Material, cutoff: date, view: View, needs: Sequence[Need], receipts: Iterable[Receipt]
) -> tuple[list[Month], list[Decimal]]:
    """One material, with what its own needs miss in each period and what they have from stock. `needs` are all that
    start before the end of the view, with what they were given."""
    cut, fault = Cut(cutoff, view), _fault(m.fault)
    counted = [r for r in receipts if r.counted]
    dated = [r for r in counted if not r.overdue and r.usable and r.scheduled]
    every = add_up(
        cut,
        ((n.start, n.qty) for n in needs),
        ((r.usable, r.qty or ZERO) for r in dated),
        sum((r.qty or ZERO for r in counted if r.overdue), ZERO),
        m.opening,
        fault,
    )
    if fault is not Fault.UNIT:
        put_off(cut, every, dated)
    if not fault:
        missing(cut, every, needs)
    used = [ZERO] * len(every)
    for need in needs:
        if (i := cut.of(need.start)) is not None:
            used[i] += need.from_stock
    return cut.in_sight(every), cut.in_sight(used)
