"""What Ctrl and K finds on the server (T066): orders, sales lines, SEC items, purchase orders, suppliers, and what is
in stock and asked for by nobody. The materials that orders ask for are found by the page, which has them all."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping
from datetime import date
from typing import Any

from engine.rules import MAX_MONTHS, month_of, months_from, next_month
from engine.steps import supplier_key

from .buying import NOT_NAMED
from .models import Batch, Idle, Material, Order, Receipt, Wait
from .search import LEAST, typed, wanted
from .steps import LATE
from .store import not_requested
from .web import Stop, call, with_steps

SHOWN = 8  # of each kind


@call("GET", right="read")
def find(request):
    site = with_steps(request.GET.get("revision"))
    text = request.GET.get("q", "").strip()
    if len(typed(text)) < LEAST:
        raise Stop(400, "bad_request", f"A search begins with {LEAST} letters.")
    batch, fits, first = site.active, wanted(text), _exact_first(text)
    idle = not_requested(batch.pk, text)
    return {
        "revision": site.revision,
        **_orders(batch, fits, first),
        **_deliveries(batch, fits, first),
        "idle": {"total": len(idle), "rows": sorted(idle, key=lambda r: first(r["code"]))[:SHOWN]},
    }


type First = Callable[[str], tuple]


def _exact_first(text: str) -> First:
    """What begins with the text, then the others, each by its name: so the one that was typed whole is the first."""
    begins = typed(text)

    def first(name: str) -> tuple:
        said = typed(name)
        return not said.startswith(begins), said, name

    return first


def _some(found: Iterable[str], first: First) -> tuple[int, list[str]]:
    """How many there are, and those that are shown."""
    names = sorted(found, key=first)
    return len(names), names[:SHOWN]


# ------------------------------------------------------------------ orders


def _orders(batch: Batch, fits: Callable[..., bool], first: First) -> dict[str, Any]:
    refs: dict[str, str] = {}
    lines: dict[str, list[date | None]] = defaultdict(list)
    secs: dict[str, list[date | None]] = defaultdict(list)
    state: dict[str, tuple[str, str]] = {}
    for ref, start, sec, so_line, status in Order.objects.filter(batch=batch).values_list(
        "ref", "start", "sec", "so_line", "status"
    ):
        refs[ref] = ref
        state[ref] = sec, status
        lines[so_line].append(start)
        secs[sec].append(start)
    total, shown = _some((ref for ref in refs if fits(ref)), first)
    orders = {
        "total": total,
        "rows": [{"ref": ref, "sec": state[ref][0], "status": state[ref][1]} for ref in shown],
    }
    return {"orders": orders, "salesLines": _named(batch, lines, fits, first), "secs": _named(batch, secs, fits, first)}


def _named(
    batch: Batch, of: Mapping[str, list[date | None]], fits: Callable[..., bool], first: First
) -> dict[str, Any]:
    """A name that orders bear, with the period in which the list shows all of them."""
    total, shown = _some((name for name in of if name and fits(name)), first)
    rows = []
    for name in shown:
        months = [_months(batch, start) for start in of[name]]
        inside = [m for m in months if m]
        rows.append(
            {
                "name": name,
                "orders": len(inside),
                "later": len(months) - len(inside),
                "months": max(inside, default=None),
            }
        )
    return {"total": total, "rows": rows}


def _months(batch: Batch, start: date | None) -> int | None:
    """The shortest period whose list holds an order with this Start (`steps.in_period`). None: twelve months do not."""
    firsts = months_from(batch.cutoff, MAX_MONTHS)
    if start is None or start < firsts[0]:
        return 1
    return firsts.index(month_of(start)) + 1 if start < next_month(firsts[-1]) else None


# ------------------------------------------------------------------ deliveries


def _deliveries(batch: Batch, fits: Callable[..., bool], first: First) -> dict[str, Any]:
    """Purchase orders and suppliers. Procurement has a panel for a supplier who is asked for something; what the others
    bring stands at its material."""
    pos: dict[tuple[str, str], list[Receipt]] = defaultdict(list)
    suppliers: dict[str, list[Receipt]] = defaultdict(list)
    lots = Receipt.objects.filter(batch=batch).order_by("n")
    for r in lots.only("ref", "po", "supplier", "code", "uom", "counted"):
        if r.po and fits(r.po):
            pos[r.po, supplier_key(r)].append(r)
        if r.supplier and fits(r.supplier):
            suppliers[supplier_key(r)].append(r)
    orders = sorted(pos, key=lambda x: (first(x[0]), x[1]))
    keys = sorted(suppliers, key=lambda key: first(suppliers[key][0].supplier))
    shown = [pos[x] for x in orders[:SHOWN]], [suppliers[key] for key in keys[:SHOWN]]
    some = [r for found in shown for rows in found for r in rows]
    asked, places = _asked(batch, {supplier_key(r) for r in some}), _places(batch, {r.code for r in some if r.code})

    def row(rows: list[Receipt]) -> dict[str, Any]:
        key, codes = supplier_key(rows[0]), list(dict.fromkeys((r.code, r.uom) for r in rows if r.code))
        there = [m for code, uom in codes if (m := places.get((code, uom)) or places.get((code, None)))]
        there.sort(key=lambda m: not m["asked"])  # one that orders ask for has the panel that says more
        return {
            "key": key,
            "supplier": rows[0].supplier or NOT_NAMED,
            # The panel of the supplier holds only deliveries that count.
            "months": asked.get(key) if any(r.counted for r in rows) else None,
            "material": there[0] if there else None,
            "materials": len(codes),
        }

    return {
        "purchaseOrders": {"total": len(orders), "rows": [{"po": rows[0].po} | row(rows) for rows in shown[0]]},
        "suppliers": {"total": len(keys), "rows": [row(rows) for rows in shown[1]]},
    }


def _asked(batch: Batch, keys: set[str]) -> dict[str, int]:
    """By supplier: the shortest period in which Procurement asks something of them. A late delivery is in every one."""
    late = Receipt.objects.filter(LATE, batch=batch, excluded=False).only("po", "supplier", "ref")
    out = {key: 1 for r in late if (key := supplier_key(r)) in keys}
    waits = Wait.objects.filter(batch=batch, key__in=keys - out.keys(), receipt_n__isnull=False)
    waits = list(waits.values_list("key", "order_n").distinct())
    starts = Order.objects.filter(batch=batch, n__in={n for _, n in waits}).values_list("n", "start")
    months = {n: _months(batch, start) for n, start in starts}
    for key, n in waits:
        if months[n]:
            out[key] = min(months[n], out.get(key, MAX_MONTHS))
    return out


def _places(batch: Batch, codes: set[str]) -> dict[tuple[str, str | None], dict[str, Any]]:
    """Where a delivered material stands in Material Explorer, by its code and unit, and by its code alone: a delivery
    in another unit is shown at the material that has the code."""
    out: dict[tuple[str, str | None], dict[str, Any]] = {}
    for table, asked in ((Material, True), (Idle, False)):
        found = table.objects.filter(batch=batch, code__in=codes).order_by("n").values_list("code", "uom")
        for code, uom in found:
            place = {"code": code, "uom": uom, "asked": asked}
            out.setdefault((code, uom), place)
            out.setdefault((code, None), place)
    return out
