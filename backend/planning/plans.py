"""The shortages of the plans that are kept, beside each other (T142): what was missing in each, and whether it became
less. Every figure is the one that Shortage Analysis had in that plan. Nothing is judged here."""

from __future__ import annotations

from collections.abc import Sequence
from decimal import Decimal
from functools import lru_cache
from typing import Any, NamedTuple

from django.db import connection
from django.db.models import Count, Q
from django.utils import timezone

from engine.model import Status

from .excel import Column, chosen, known, words_of
from .jobs import plans_in_line
from .lists_excel import UNITS, UNKNOWN_IS, Cell, asked, written
from .models import Batch
from .steps import in_period, judging
from .store import number
from .web import LIST_MOST, Stop, active, call, months_of

type Key = tuple[str, str]  # a whole code with its unit

REPORT = "Shortages over the Plans"
NO_CODE = "No plan that is kept asks for this material."


class Stood(NamedTuple):
    """A material in one plan, over the whole period, as `store.Line` adds it up. None: not known, and never zero."""

    name: str
    category: str
    opening: Decimal | None
    demand: Decimal | None
    incoming: Decimal | None
    shortage: Decimal | None
    orders: int | None

    @property
    def silent(self) -> bool:
        """Nothing is missing of it, and that is known."""
        return self.shortage == 0


# Added up by the database: ten plans have some ten thousand materials with twelve months each, and `store.lines` would
# need seconds for them. It has to say the same (`test_plans`). What is not known in one month is not known of all; of
# a material of which no line can be read, neither its need nor who waits is (`Line.blind`). One with a fault for which
# nobody asks in these months is no open question (`engine.advice.advise`).
STOOD = """
    SELECT m.batch_id, m.code, m.uom, m.name, m.category, m.opening,
        CASE WHEN NOT blind THEN demand END,
        CASE WHEN dated = %(months)s THEN incoming END,
        CASE WHEN blind THEN NULL WHEN gaps = %(months)s THEN gap WHEN m.unread = 0 AND demand = 0 THEN 0 END,
        CASE WHEN NOT blind THEN waiting END
    FROM planning_material m
    CROSS JOIN LATERAL (
        SELECT m.unread > 0 AND coalesce(sum((x->>'demand')::numeric), 0) = 0 AS blind,
            sum((x->>'demand')::numeric) FILTER (WHERE place <= %(months)s) AS demand,
            count(x->>'dated') FILTER (WHERE place <= %(months)s AND x->>'credit' IS NOT NULL) AS dated,
            sum((x->>'dated')::numeric + (x->>'credit')::numeric) FILTER (WHERE place <= %(months)s) AS incoming,
            count(x->>'gap') FILTER (WHERE place <= %(months)s) AS gaps,
            sum((x->>'gap')::numeric) FILTER (WHERE place <= %(months)s) AS gap,
            sum((x->>'waiting')::int) FILTER (WHERE place <= %(months)s) AS waiting
        FROM jsonb_array_elements(m.months) WITH ORDINALITY each(x, place)
    ) these
    WHERE m.batch_id = ANY(%(plans)s) AND (%(code)s::text IS NULL OR (m.code, m.uom) = (%(code)s, %(uom)s))
        AND NOT EXISTS (SELECT 1 FROM planning_excluded e WHERE (e.code, e.uom) = (m.code, m.uom))
"""


def stood(plans: Sequence[int], months: int, key: Key | None = None) -> dict[int, dict[Key, Stood]]:
    """By plan, over as many months from the month of its own files on (R069). Without the materials that are excluded
    now, whatever the list was when a plan was made (R042). `key`: this one alone."""
    code, uom = key or (None, None)
    out: dict[int, dict[Key, Stood]] = {pk: {} for pk in plans}
    with connection.cursor() as c:
        c.execute(STOOD, {"plans": list(out), "months": months, "code": code, "uom": uom})
        for plan, code, uom, *of in c.fetchall():
            out[plan][code, uom] = Stood(*of)
    return out


def _rows(plans: Sequence[Batch], months: int, exclusions: int) -> dict[Key, dict[str, Any]]:
    return _made(tuple((p.pk, p.written) for p in plans), months, exclusions)


@lru_cache(maxsize=4)
def _made(plans: tuple[tuple[int, int], ...], months: int, exclusions: int) -> dict[Key, dict[str, Any]]:
    """Every material that was short in one of the plans, or of which one did not know it, by its code. Its name is that
    of the last plan that has it. It stays as it is until one of them is `written` again, or the list of excluded
    materials becomes another: every page and every screen that is open asks for it after a plan is published."""
    each = list(stood([pk for pk, _ in plans], months).values())
    keys = sorted({key for of in each for key, x in of.items() if not x.silent})
    out = {}
    for code, uom in keys:
        found = [of.get((code, uom)) for of in each]
        last = next(x for x in reversed(found) if x)
        out[code, uom] = {
            "code": code,
            "uom": uom,
            "name": last.name,
            "category": last.category,
            # Nobody asked for it in that plan: nothing was missing.
            "shortage": [number(x.shortage) if x else 0 for x in found],
            # Those it affects also where nothing is missing at the end: a delivery is late, or comes after the Start.
            "orders": [x.orders if x else 0 for x in found],
        }
    return out


@call("GET", right="read")
def shortages(request):
    """The plans that are kept, the one in use last, and the materials with their shortage in each."""
    site, months = active(request.GET.get("revision")), months_of(request)
    plans = list(plans_in_line(site.active_id))
    rows = list(_rows(plans, months, site.exclusions).values())
    return {
        "revision": site.revision,
        "months": months,
        "plans": [
            {
                "cutoff": p.cutoff,
                "publishedAt": p.published_at,
                "short": sum(1 for r in rows if r["shortage"][i]),
                "unknown": sum(1 for r in rows if r["shortage"][i] is None),
                # What held an order is judged with the list of excluded materials (R042). Until that is done with the
                # list of now, and in a plan that cannot be judged again, it is not known.
                "orders": _short(p, months) if (state := judging(p, site.exclusions)) == "ready" else None,
                "pending": state == "pending",
            }
            for i, p in enumerate(plans)
        ],
        "rows": rows,
    }


def _short(plan: Batch, months: int) -> dict[str, int]:
    return in_period(plan, months).aggregate(short=Count("n", filter=Q(status=Status.SHORT)), all=Count("n"))


@call("GET", right="read")
def material(request):
    """One material in each of these plans: what is missing, and out of what that came."""
    site, months = active(request.GET.get("revision")), months_of(request)
    key = request.GET.get("code", ""), request.GET.get("uom", "")
    found = [of.get(key) for of in stood([p.pk for p in plans_in_line(site.active_id)], months, key).values()]
    last = next((x for x in reversed(found) if x), None)
    if last is None:
        raise Stop(404, "unknown", NO_CODE)
    return {
        "revision": site.revision,
        "code": key[0],
        "uom": key[1],
        "name": last.name,
        "plans": [
            x
            and {
                "opening": number(x.opening),
                "demand": number(x.demand),
                "incoming": number(x.incoming),
                "shortage": number(x.shortage),
                "orders": x.orders,
            }
            for x in found
        ],
    }


# ------------------------------------------------------------------ as an Excel file

NOTES = [
    ("Scope", "Every plan that is kept and led to the one in use, the oldest first: ten at most. Each counts as many "
     "months, from the month of its own files on, so a later plan reaches further."),
    ("Shortage", "What Shortage Analysis had under “Shortage” in that plan. 0: nothing was missing, or no order of its "
     "months asked for the material."),
    ("Affected Orders", "In the plan in use: the orders of which some of it is missing, comes after the Start or has "
     "no confirmed day."),
    ("Excluded", "Materials that are excluded now are left out of all of the plans."),
    ("Adding up", UNITS),
    UNKNOWN_IS,
]  # fmt: skip


def _heads(plans: Sequence[Batch]) -> list[str]:
    """By the day of the files. Two plans of one day are told apart by when they were published."""
    days = [p.cutoff for p in plans]
    twice = {d for d in days if days.count(d) > 1}
    return [
        f"Shortage, {p.cutoff:%d %b %Y}"
        + (f", published {timezone.localtime(p.published_at):%d %b %H:%M:%S}" if p.cutoff in twice else "")
        for p in plans
    ]


@call("POST", right="export", reads=True, most=LIST_MOST, act="exported")
def excel(request):
    """The rows on the screen, in their order, each with its shortage in every plan."""
    data, site, months = asked(request, steps=False)
    plans = list(plans_in_line(site.active_id))
    rows, shown = chosen(data, _rows(plans, months, site.exclusions)), words_of(data) or "All materials that were short"

    def at(i: int):
        return lambda x: known(x["shortage"][i])

    columns: list[Cell] = [
        (Column("Material Code", 24), lambda x: x["code"]),
        (Column("Material Description", 48), lambda x: x["name"]),
        (Column("UoM", 8), lambda x: x["uom"]),
        (Column("Category", 26), lambda x: x["category"]),
        *((Column(head, 14), at(i)) for i, head in enumerate(_heads(plans))),
        (Column("Affected Orders"), lambda x: known(x["orders"][-1])),
    ]
    return written(request, site, months, REPORT, "shortages-plans", shown, columns, rows, NOTES)
