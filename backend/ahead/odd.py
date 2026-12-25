"""“What looks odd”: files that wait to be published, held against the plan in use (approved by the owner, 25 December
2026). It says that a figure is odd and never that it is wrong: a person looks, and nothing here keeps a plan from being
published."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Mapping
from datetime import date
from decimal import Decimal
from functools import lru_cache
from statistics import median
from typing import Any

from django.db import transaction
from django.http import HttpRequest

from engine.rules import OVER_STATUSES
from planning.models import Batch, Idle, Material, Need, Order, Receipt, Site, Take
from planning.store import number
from planning.views import only_theirs
from planning.web import Stop, body, call, note, speaks_of

from .history import Name as Named
from .history import by_name, orders_left, same_lines
from .models import Learned, Right

TIMES = 5  # so many times as much, or that part of it
MOVED = 180  # days
LEFT = 2  # so many times as many orders as usual are gone
KNOWN = 5  # files before, until anybody can say what is usual
SHOWN = 200
GONE = "This upload no longer waits: it was published or dropped, or another one took its place."

type Name = tuple[str, str]  # the code and the unit


@call("GET", right="publish")
def odd(request: HttpRequest, pk: int) -> dict[str, Any]:
    return _told(_waiting(request, pk))


@call("POST", right="publish", act="odd_right")
def right(request: HttpRequest, pk: int) -> dict[str, Any]:
    """“It is right”, or no longer. It stands with the plan for as long as that is kept."""
    said = body(request)
    key, yes = said.get("key"), said.get("right")
    if not isinstance(key, str) or not isinstance(yes, bool):
        raise Stop(400, "bad_request", "The request could not be read.")
    with transaction.atomic():
        batch = _waiting(request, pk, lock=True)
        row = next((x for x in _found_in(batch) if x["key"] == key), None)
        if row is None:
            raise Stop(409, "gone", "This is not odd any more. Look at what stands here now.")
        what = row["code"] or row["ref"] or "Orders that left the file"
        speaks_of(request, what, ref=pk)
        if yes:
            done = Right.objects.get_or_create(batch=batch, key=key, defaults={"by": request.user})[1]
        else:
            done = Right.objects.filter(batch=batch, key=key).delete()[0]
        if done:
            note(request.user.username, "odd_right", what, ref=pk, kind=row["kind"], right=yes)
    return _told(batch)


def _waiting(request: HttpRequest, pk: int, *, lock: bool = False) -> Batch:
    """The upload that waits. Nobody but who uploaded it sees what is in it."""
    batches = Batch.objects.select_for_update(of=("self",)) if lock else Batch.objects
    batch = batches.select_related("uploaded_by").filter(pk=pk, state=Batch.State.READY).first()
    if batch is None:
        raise Stop(404, "gone", GONE)
    only_theirs(request.user, batch)
    return batch


def _told(batch: Batch) -> dict[str, Any]:
    found = _found_in(batch)
    said = {x.key: {"by": x.by.shown, "at": x.at} for x in Right.objects.filter(batch=batch).select_related("by")}
    return {"total": len(found), "rows": [x | {"right": said.get(x["key"])} for x in found[:SHOWN]],
            "learning": _learning(batch)}  # fmt: skip


def _learning(batch: Batch) -> dict[str, int] | None:
    """While nobody can say how many orders usually leave, how many did is said without a judgement."""
    if (now := _in_use(batch)) is None or (seen := len(_left_before())) >= KNOWN:
        return None
    left = orders_left(now.pk, batch)
    return {"left": left, "seen": seen, "needed": KNOWN} if left else None


def _in_use(batch: Batch) -> Batch | None:
    now = Site.objects.select_related("active").get(pk=1).active
    return None if now is None or batch.cutoff < now.cutoff else now


def _found_in(batch: Batch) -> list[dict[str, Any]]:
    if (now := _in_use(batch)) is None:
        return []
    # What holds the most orders comes first. What is usual can be known a moment later, so it is not kept in memory.
    out = [*_found(now.pk, now.written, batch.pk, batch.written), *_left(now.pk, batch)]
    return sorted(out, key=lambda x: (-x["orders"], x["code"], x["key"]))


@lru_cache(maxsize=4)
def _found(before: int, _before_written: int, now: int, _now_written: int) -> list[dict[str, Any]]:
    """The two writings belong to the key: a plan can be judged again."""
    was, new = _Files(before), _Files(now)
    return [*_units(was, new), *_stock(was, new), *_needs(was, new), *_moved(was, new)]


class _Files:
    """What the files of one plan say of its materials. One that is excluded is not looked at."""

    def __init__(self, pk: int):
        materials = Material.objects.filter(batch=pk)
        out = {(x["code"], x["uom"]) for t in (Material, Idle) for x in t.objects.filter(batch=pk, excluded=True)
               .values("code", "uom")}  # fmt: skip
        self.pk, self.out = pk, out
        self.names: dict[Name, str] = {}
        self.stock: dict[str, tuple[str, Decimal]] = {}  # by code: a file of the stock counts each one in one unit
        for t in (Idle, Material):
            for code, uom, name, qty in t.objects.filter(batch=pk).values_list("code", "uom", "name", "on_hand"):
                self.names[code, uom] = name
                if qty is not None and (code, uom) not in out:
                    self.stock[code] = uom, qty
        of = {n: (code, uom) for n, code, uom in materials.values_list("n", "code", "uom")}
        refs = dict(Order.objects.filter(batch=pk).values_list("n", "ref"))
        self.needs: dict[Name, dict[str, Decimal]] = defaultdict(dict)  # by material and order
        self.rows: dict[tuple[Name, str], int] = {}
        asked = Need.objects.filter(batch=pk).order_by("n").values_list("n", "material_n", "order_n", "qty", "off")
        for n, material, order, qty, off in asked:
            name, ref = of[material], refs[order]
            if name not in out and qty + off > 0:
                self.needs[name][ref] = self.needs[name].get(ref, Decimal(0)) + qty + off
                self.rows.setdefault((name, ref), n)
        self.asked_in: dict[str, set[str]] = defaultdict(set)
        for code, uom in self.needs:
            self.asked_in[code].add(uom)

    def orders(self, code: str) -> int:
        """How many orders ask for it, in whatever unit."""
        return len({ref for uom in self.asked_in.get(code, ()) for ref in self.needs[code, uom]})


def _row(kind: str, material: Name, of: _Files | None, was: Any, now: Any, **more: Any) -> dict[str, Any]:
    code, uom = material
    return {
        "key": " ".join([kind, code, uom, more.get("ref", "")]).strip(), "kind": kind, "code": code, "uom": uom,
        "name": of.names.get(material, "") if of else "", "file": "", "row": None, "ref": "", "po": "", "times": None,
        "was": number(was) if isinstance(was, Decimal) else was, "perhaps": "", "wasUom": uom,
        "now": number(now) if isinstance(now, Decimal) else now, "orders": of.orders(code) if of else 0,
    } | more  # fmt: skip


def far(was: Decimal, now: Decimal) -> bool:
    return was > 0 and now > 0 and (now >= was * TIMES or was >= now * TIMES)


def _of_ratio(was: Decimal, now: Decimal) -> dict[str, Any]:
    """`perhaps`: ten or a hundred times is a digit, a thousand times another unit. Within two in a hundred."""
    ratio = max(was, now) / min(was, now)
    near = next((x for x in (10, 100, 1000) if abs(ratio / x - 1) <= Decimal("0.02")), 0)
    perhaps = {0: "", 1000: "unit"}.get(near, "digit" if now > was else "digit_less")
    return {"times": float(round(now / was, 6)), "perhaps": perhaps}


def _stock(was: _Files, new: _Files) -> Iterable[dict[str, Any]]:
    for code, (uom, before) in was.stock.items():
        if (code, uom) in new.out or before <= 0:
            continue
        there = new.stock.get(code)
        if there and there[0] != uom:
            continue  # said with the units
        now = there[1] if there else Decimal(0)  # not in the file any more: as good as none
        if now <= 0:
            if new.orders(code):
                yield _row("zero", (code, uom), new, before, now, file="stock", perhaps="used" if there else "missing")
        elif far(before, now):
            yield _row("stock", (code, uom), new, before, now, file="stock", **_of_ratio(before, now))


def _needs(was: _Files, new: _Files) -> Iterable[dict[str, Any]]:
    """All that is asked for of a material, with the one order that is most of the change, when there is one: only then
    can it be a digit. Where only one order asks for so much more or less of it, that order."""
    for name, now in new.needs.items():
        before = was.needs.get(name)
        if not before:
            continue
        a, b = sum(before.values()), sum(now.values())
        if far(a, b):
            ref = _most_of_it(before, now)
            of = _of_ratio(a, b) | {"perhaps": _why(before, now, ref), "ref": ref, "row": new.rows.get((name, ref))}
            yield _row("need", name, new, a, b, file="orders", **of)
            continue
        for ref in now.keys() & before.keys():
            if far(before[ref], now[ref]):
                yield _row("one_need", name, new, before[ref], now[ref], file="orders", ref=ref, orders=1,
                           row=new.rows[name, ref], **_of_ratio(before[ref], now[ref]))  # fmt: skip


def _most_of_it(before: Mapping[str, Decimal], now: Mapping[str, Decimal]) -> str:
    """The order that is more than half of the change, also one that is gone. Empty: it is not one alone."""
    more = {ref: now.get(ref, Decimal(0)) - before.get(ref, Decimal(0)) for ref in now.keys() | before.keys()}
    ref, all_ = max(more, key=lambda ref: (abs(more[ref]), ref)), sum(more.values())
    return ref if more[ref] * all_ > 0 and abs(more[ref]) * 2 > abs(all_) else ""


def _why(before: Mapping[str, Decimal], now: Mapping[str, Decimal], ref: str) -> str:
    if ref and ref not in now:
        return "finished"
    if ref and ref not in before:
        return "new_order"
    if ref:
        return _of_ratio(before[ref], now[ref])["perhaps"] or "changed"
    a, b = sum(before.values()), sum(now.values())
    if now.keys() == before.keys():
        return _of_ratio(a, b)["perhaps"] or "all_changed"
    return "new_orders" if b > a else "orders_done"


def _units(was: _Files, new: _Files) -> Iterable[dict[str, Any]]:
    """Each file by itself: where one of them changes its unit, the stock and the needs do not meet any more."""
    for code, (uom, _) in was.stock.items():
        now = new.stock.get(code)
        if now and now[0] != uom:
            yield _unit(new, code, uom, now[0], "stock")
    for code, before in was.asked_in.items():
        now = new.asked_in.get(code, set())
        if now and not now & before:
            yield _unit(new, code, min(before), min(now), "orders")


def _unit(new: _Files, code: str, was: str, now: str, file: str) -> dict[str, Any]:
    row = _row("unit", (code, now), new, was, now, file=file, wasUom=was, perhaps="converted")
    return row | {"key": f"unit {file} {code}"}


def _moved(was: _Files, new: _Files) -> Iterable[dict[str, Any]]:
    """The same line of the same transfer, as the history of the deliveries knows it again."""
    old, now = _lines(was.pk), _lines(new.pk)
    waits = _waiting_for(new.pk)
    for name in old.keys() & now.keys():
        pairs, _ = same_lines(old[name], now[name])
        for x, r in pairs:
            days = (r.scheduled - x.scheduled).days
            if abs(days) > MOVED:
                more = {"row": r.n, "ref": r.ref, "po": r.po, "name": r.name, "orders": waits.get(r.n, 0)}
                more |= {"times": days, "perhaps": _of_days(x.scheduled, r.scheduled), "key": f"moved {r.n}"}
                yield _row("moved", (r.code, r.uom), None, x.scheduled, r.scheduled, file="receipts", **more)


def _lines(pk: int) -> Mapping[Named, list[Receipt]]:
    rows = Receipt.objects.filter(batch=pk, excluded=False).exclude(code="").exclude(scheduled=None)
    return by_name(rows.exclude(status__in=OVER_STATUSES).order_by("scheduled", "n"))


def _waiting_for(pk: int) -> Mapping[int, int]:
    """By the row of a delivery: how many orders count on it."""
    orders = dict(Need.objects.filter(batch=pk).values_list("n", "order_n"))
    out: dict[int, set[int]] = defaultdict(set)
    for receipt, need in Take.objects.filter(batch=pk).values_list("receipt_n", "need_n"):
        out[receipt].add(orders[need])
    return {n: len(of) for n, of in out.items()}


def _of_days(was: date, now: date) -> str:
    if (was.month, was.day) == (now.month, now.day):
        return "year"
    return "swapped" if (was.year, was.month, was.day) == (now.year, now.day, now.month) else ""


def _left_before() -> list[int]:
    """How many orders left from one plan to the next, the last twenty times."""
    past = Learned.objects.exclude(orders_left=None).order_by("-cutoff", "-at").values_list("orders_left", flat=True)
    return [*past[:20]]


def _left(before: int, batch: Batch) -> Iterable[dict[str, Any]]:
    """More than twice as many orders are gone as usually from one plan to the next. One is always usual."""
    left, past = orders_left(before, batch), _left_before()
    if left is None or len(past) < KNOWN:
        return
    usual = max(1, int(median(past)))
    if left > usual * LEFT:
        yield _row("left", ("", ""), None, usual, left, file="orders", orders=left, perhaps="filter", key="left")
