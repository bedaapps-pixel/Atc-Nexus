"""Written twice? (R045, R046, T085 to T087): the pairs of an open MO and an open PCON that may be one need, what a
person decided about each, the look at a deduction before the yes, and the yes itself.

Nothing is taken off by itself. What is approved here is no figure yet: it marks the plan `due`, and the worker works
the plan out again (`jobs`, D019). Whose turn it is with the plan is decided by the rows `Site` and `Batch`."""

from __future__ import annotations

from collections import Counter
from collections.abc import Collection, Iterator, Mapping, Sequence
from contextlib import contextmanager
from decimal import ROUND_DOWN, Context, Decimal, InvalidOperation
from typing import Any

from django.db import transaction
from django.db.models import Q
from django.http import HttpRequest, HttpResponse
from django.utils import timezone

from engine import hands as engine_hands
from engine import pairs as engine_pairs
from engine.advice import Action, Advice, advice_of
from engine.model import ZERO, Off, Pool
from engine.pairs import Couple, NotFit, Row, Why
from engine.rules import DEFAULT_MONTHS, MAX_MONTHS, month_of, product_code
from engine.steps import Step

from . import deductions, steps
from .deductions import DUE, OFF, Both, Lines, Two, pairs_of, rows_of
from .excel import Column, about, handed, workbook
from .hands import MORE, in_turn, secs_of, sheet
from .models import Batch, Deduction, Material, Need, Pair, Site
from .search import wanted
from .store import number
from .web import (
    UNREADABLE,
    Stop,
    active,
    body,
    call,
    note,
    readable,
    same_plan,
    same_writing,
    speaks_of,
    whole,
    with_steps,
)

type Names = Mapping[tuple[str, str], str]  # of the materials, by code and unit

LOOK, BOTH = Pair.Decision.LOOK, Pair.Decision.BOTH
PROOF_MOST = 300
SMALLEST, DIGITS = Decimal("1e-20"), Context(prec=40)  # what the database keeps of a quantity

NOT_FIT = {
    Why.QUANTITY: "Type a quantity above 0.",
    Why.SAME_ROW: "A line cannot be taken off for itself.",
    Why.GONE: "This line is not one of the two orders, or it asks for no material.",
    Why.MATERIAL: "The two lines are not the same material in the same unit, and Nexus converts nothing.",
    Why.TWICE: "These two lines are there once already. Nothing is taken off twice.",
    Why.CHAIN: "One of these lines was reduced already, and the other one would lean on it. A line that is reduced "
    "cannot keep the need of another one.",
    Why.HAD: "That is more than the line has that is reduced. At most {most} can be taken off.",
    Why.KEPT: "That is more than the line has that stays. At most {most} can be taken off.",
}
NOTHING_LEFT = "None of it can be taken off any more: what these lines have was taken off for another pair."
WORKING = "This plan is being worked out again at this moment, so nothing was done. Try again in a minute."
CHANGED = "Somebody decided about this pair after this page read it, so nothing was done. Look at it as it is now."
NEVER = (
    "Nexus could not judge this plan again, so it stands as it was, and nothing can be taken off it. Upload new files."
)


# ------------------------------------------------------------------ the pairs of a plan


def _shown(lines: Lines) -> Lines:
    """Without those of excluded materials: nothing is said of them, also not that they count twice (R042)."""
    return {n: [line for line in own if not line[1].excluded] for n, own in lines.items()}


def _in_both(x: Both, lines: Lines) -> int:
    """How many materials stand in both, whatever was taken off."""
    couples = engine_pairs.side_by_side(rows_of(lines[x.order.n]), rows_of(lines[x.reservation.n]))
    return len({(c.keep.code, c.keep.uom) for c in couples})


def _said(x: Both, lines: Lines, off: int) -> dict[str, Any]:
    """`look`: somebody still has to look at it. Two orders without a material in common take nothing from each other.
    `again`: what was taken off in the plan before waits to be confirmed; also of a pair that is decided, when it is of
    a material that was excluded then and is back.
    `lines`: how many lines were reduced."""
    p, same = x.kept, _in_both(x, lines)
    decision = p.decision if p else LOOK
    there = {need.n for n in x.two for need, _ in lines[n]}
    again = p is not None and any(o["reduce"] in there for o in deductions.offered(p))
    starts = [o.start for o in (x.order, x.reservation) if o.start]
    return {
        "pair": x.two,
        "soLine": x.order.so_line,
        "product": x.order.product,
        "order": x.order.ref,
        "reservation": x.reservation.ref,
        "same": same,
        "start": min(starts, default=None),
        "decision": decision,
        "work": p.work if p else "",
        "again": again,
        "look": (again or (decision == LOOK and same > 0)) and not (p and p.work == DUE),
        "lines": off,
        "by": p.by.shown if p and p.by else "",
        "at": p and p.at,
        "version": p.version if p else 0,
    }


def the_list(batch: Batch) -> list[dict[str, Any]]:
    """What still has to be looked at first, and of that what starts first."""
    pairs = pairs_of(batch)
    lines = _shown(deductions.as_in_the_files(batch, {n for x in pairs for n in x.two}))
    off = Counter(t.pair for t in deductions.told(batch, Deduction.objects.filter(batch=batch)))
    rows = [_said(x, lines, off[x.kept.pk] if x.kept else 0) for x in pairs]
    last = max((r["start"] for r in rows if r["start"]), default=None)
    rows.sort(key=lambda r: (not r["look"], r["start"] or last, r["start"] is None, r["soLine"], r["pair"]))
    return rows


def _one(batch: Batch, two: Two) -> Both:
    if found := pairs_of(batch, two):
        return found[0]
    raise Stop(404, "gone", "This pair is not in the plan.")


def detail(batch: Batch, x: Both) -> dict[str, Any]:
    """The two side by side. `reduces`: what could be taken off the one or the other, by which of the two is reduced.
    `off`: what was, with its proof, and then `still`: what counts in both all the same. `before`: what was taken off in
    the plan before, where these lines are the same; it counts for nothing until somebody approves it here (D020)."""
    lines = _shown(deductions.as_in_the_files(batch, x.two))
    names = {(m.code, m.uom): m.name for own in lines.values() for _, m in own}
    order, reservation = (rows_of(lines[n]) for n in x.two)
    there = deductions.approved(batch)
    own = Deduction.objects.filter(batch=batch, pair=x.kept).order_by("pk") if x.kept else Deduction.objects.none()
    own = deductions.told(batch, own)
    starts = {"order": x.order.start, "reservation": x.reservation.start}
    couples = {
        "reservation": engine_pairs.side_by_side(order, reservation, there),
        "order": engine_pairs.side_by_side(reservation, order, there),
    }
    said = _said(x, lines, len(own))
    still = engine_pairs.still_in_both(order, reservation, there) if said["decision"] == OFF else []
    return {
        **said,
        "starts": starts,
        "secs": {"order": x.order.sec, "reservation": x.reservation.sec},
        "reduces": {side: [_couple(c, names) for c in some] for side, some in couples.items()},
        "off": [deductions.shown(t) | {"code": t.code, "uom": t.uom, "name": names[t.code, t.uom]} for t in own],
        "still": [
            {"code": row.code, "uom": row.uom, "name": names[row.code, row.uom], "qty": number(q)} for row, q in still
        ],
        "before": _before(x, order, reservation, couples, names) if said["again"] else None,
    }


def _before(
    x: Both, order: Sequence[Row], reservation: Sequence[Row], couples: Mapping[str, Sequence[Couple]], names: Names
) -> dict[str, Any]:
    """What was taken off in the plan before, whatever can be taken off now. `put`: what to put in for the same, and
    which of the two asks for less by it. None: so much of it cannot be taken off any more."""
    again = x.kept.again
    rows, of_order = {r.n: r for r in (*order, *reservation)}, {r.n for r in order}
    seen = [o for o in deductions.offered(x.kept) if o["reduce"] in rows]
    was = [Off(o["keep"], o["reduce"], Decimal(str(o["qty"]))) for o in seen]
    said = [deductions.said_by(again, o) for o in seen]
    proofs, people, days = (list(dict.fromkeys(some)) for some in zip(*said, strict=True))
    ref = lambda n: (x.order if n in of_order else x.reservation).ref  # noqa: E731
    sides = {"order" if o.reduce in of_order else "reservation" for o in was}
    side = sides.pop() if len(sides) == 1 else None
    put = side and engine_pairs.once_more(was, couples[side], rows)
    return {
        "off": [
            {"code": r.code, "uom": r.uom, "name": names[r.code, r.uom], "qty": number(o.qty), "order": ref(o.reduce),
             "keep": ref(o.keep)}
            for o in was for r in [rows[o.reduce]]
        ],
        "put": put and {"side": side, "off": [o._asdict() | {"qty": number(o.qty)} for o in put]},
        "proof": "; ".join(proofs),
        "by": ", ".join(people),
        "at": max(days),
    }  # fmt: skip


def _couple(c: Couple, names: Names) -> dict[str, Any]:
    return {
        "code": c.keep.code,
        "uom": c.keep.uom,
        "name": names[c.keep.code, c.keep.uom],
        "keep": c.keep.n,
        "reduce": c.reduce.n,
        "keeps": number(c.keep.qty),
        "has": number(c.reduce.qty),
        "most": number(c.most),
    }


# ------------------------------------------------------------------ what is asked for


def _two(data: Mapping[str, Any]) -> Two:
    given = data.get("pair")
    if not isinstance(given, list) or len(given) != 2:
        raise Stop(400, "bad_request", UNREADABLE)
    order, reservation = (whole(n, "pair", 1, 10**9) if type(n) is int else _unreadable() for n in given)
    return order, reservation


def _unreadable() -> int:
    raise Stop(400, "bad_request", UNREADABLE)


def _asked(data: Mapping[str, Any]) -> list[Off]:
    given = data.get("off")
    if not isinstance(given, list) or not all(isinstance(x, dict) for x in given):
        raise Stop(400, "bad_request", UNREADABLE)
    if not given:
        raise Stop(400, "off", "Say of at least one material how much is written twice.")
    out = []
    for x in given:
        keep, reduce, qty = x.get("keep"), x.get("reduce"), x.get("qty")
        if type(keep) is not int or type(reduce) is not int or type(qty) not in (int, float, str):
            raise Stop(400, "bad_request", UNREADABLE)
        try:
            out.append(Off(keep, reduce, Decimal(str(qty))))
        except InvalidOperation:
            raise Stop(400, "bad_request", UNREADABLE) from None
    return out


def fitted(batch: Batch, x: Both, asked: Sequence[Off]) -> tuple[list[Off], set[tuple[str, str]]]:
    """What is asked for as it would be kept, held against the rows of the files and everything that was approved before
    (R046); and the materials it touches. All that can be taken off is known here to its last digit, and the page knows
    it as it is written there, a little more or less: both are the same quantity."""
    there = deductions.approved(batch)
    named = {n for off in (*there, *asked) for n in off[:2]}
    needs = Need.objects.filter(Q(qty__gt=0) | Q(off__gt=0), batch=batch, n__in=named & _small(named))
    order_of = {need.n: (need.order_n, need.material_n, need.qty + need.off) for need in needs}
    materials = {
        m.n: m for m in Material.objects.filter(batch=batch, n__in={m for _, m, _ in order_of.values()}).defer("months")
    }
    rows = {n: Row(n, materials[m].code, materials[m].uom, q) for n, (_, m, q) in order_of.items()}
    shown = {n for n, (_, m, _) in order_of.items() if not materials[m].excluded}  # no page offers another one
    out: list[Off] = []
    for i, off in enumerate(asked):
        try:
            two = [order_of[n][0] for n in off[:2] if n in shown]
            if off.keep != off.reduce and sorted(two) != sorted(x.two):
                raise NotFit(Why.GONE, off)
            qty = _as_kept(off, [*there, *out], rows)
            engine_pairs.check([*there, *out, off._replace(qty=qty)], rows)
        except NotFit as e:
            raise _does_not_fit(e, i, rows) from None
        out.append(off._replace(qty=qty))
    return out, {(rows[off.reduce].code, rows[off.reduce].uom) for off in out}


def _small(rows: Collection[int]) -> set[int]:
    """The database refuses a number that no row can have."""
    return {n for n in rows if 0 < n < 2**31}


def _as_kept(off: Off, there: Sequence[Off], rows: Mapping[int, Row]) -> Decimal:
    if not (off.qty.is_finite() and off.qty > 0):
        return ZERO
    try:
        engine_pairs.check([*there, off._replace(qty=MORE)], rows)
    except NotFit as e:
        if e.most and number(off.qty) == number(e.most):
            return e.most
        if e.most and off.qty < e.most:
            return off.qty.quantize(SMALLEST, ROUND_DOWN, DIGITS)
    return min(off.qty, MORE)


def _does_not_fit(e: NotFit, at: int, rows: Mapping[int, Row]) -> Stop:
    """`at`: which of the lines that were sent."""
    unit = rows[e.off.reduce].uom if e.off.reduce in rows else ""
    # To the last digit: “at most 0.12” would be wrong of 0.117.
    left = f"{Decimal(repr(number(e.most))).normalize():,f} {unit}".strip() if e.most else ""
    stop = Stop(400, e.why.value, NOTHING_LEFT if e.most == 0 else NOT_FIT[e.why].format(most=left))
    stop.body["row"] = at
    return stop


def _can_be_worked_out(site: Site, batch: Batch) -> None:
    """Nothing is asked of a plan that is on its way to other figures, or that cannot get any."""
    if batch.due or (stands := steps.judging(batch, site.exclusions)) == "pending":
        raise Stop(409, "working", WORKING)
    if stands == "never":
        raise Stop(409, "never", NEVER)


# ------------------------------------------------------------------ the look before


def what_changes(batch: Batch, x: Both, off: Collection[Off], materials: Collection[tuple[str, str]]) -> dict[str, Any]:
    """What the plan says of these materials and of every order now, and what it will say when this is taken off, by the
    calculation itself (`engine.hands.take_off`). Over the months that every page opens with, and over more when one of
    the two starts later."""
    a = engine_hands.take_off(sheet(batch), off, sorted(materials), x.two)
    now, then = a.before, a.after
    months = _months(batch, x)
    others = [c for c in a.changes if c.order.row not in x.two]
    return {
        "months": months,
        "materials": [
            {
                "code": p.code,
                "uom": p.uom,
                "name": p.name,
                "before": _figures(p, batch, months),
                "after": _figures(q, batch, months),
            }
            for p, q in zip(now, then, strict=True)
        ],
        "orders": in_turn(a.changes, secs_of(batch)),
        "ready": sum(1 for c in others if c.before.waits and c.after.step is Step.READY),
        "worse": sum(1 for c in others if _worse(c)),
    }


def _worse(c: engine_hands.Change) -> bool:
    """It could start on a day, and now later or on no day that is known."""
    return c.before.ready is not None and (c.after.ready is None or c.after.ready > c.before.ready)


def _months(batch: Batch, x: Both) -> int:
    last = max((month_of(o.start) for o in (x.order, x.reservation) if o.start), default=batch.cutoff)
    ahead = (last.year - batch.cutoff.year) * 12 + last.month - batch.cutoff.month + 1
    return min(max(ahead, DEFAULT_MONTHS), MAX_MONTHS)


def _figures(p: Pool, batch: Batch, months: int) -> dict[str, float | None]:
    """The need of the months, what to buy for them, what is late or comes too late for them, and the last balance; as
    the rows of the Material Explorer have them. Empty: nobody knows."""
    a = advice_of(p, batch.cutoff, months)
    demand = [m.demand for m in a.months]
    known = not (p.fault or (p.unread and not any(demand)))
    return {
        "need": number(sum(demand)) if known and None not in demand else None,
        "buy": _of(a, Action.BUY, known and not a.disputed),
        "advance": _of(a, Action.ADVANCE, known and not a.disputed),
        "late": _of(a, Action.CONFIRM, known),
        "balance": number(a.months[-1].closing) if known else None,
    }


def _of(a: Advice, action: Action, known: bool) -> float | None:
    return number(dict(a.actions).get(action) or ZERO) if known else None


# ------------------------------------------------------------------ deciding


@contextmanager
def _deciding(request: HttpRequest, data: Mapping[str, Any]) -> Iterator[tuple[Site, Batch, Both]]:
    """The plan and the pair as they are, held until the decision is written. `Site` first, as everywhere: nobody
    publishes, changes the list or writes a plan meanwhile. The worker holds the row of the plan and then wants `Site`,
    so that row is not waited for."""
    two, version = _two(data), data.get("version")
    if type(version) is not int:
        raise Stop(400, "bad_request", UNREADABLE)
    with transaction.atomic():
        site = Site.objects.select_for_update().get(pk=1)
        same_plan(site, data.get("revision"))
        if site.active_id is None:
            raise Stop(404, "no_plan", "No plan has been published yet.")
        batch = Batch.objects.select_for_update(skip_locked=True, no_key=True).filter(pk=site.active_id).first()
        if batch is None:
            raise Stop(409, "working", WORKING)
        same_writing(request, batch.written)
        x = _one(batch, two)
        speaks_of(request, f"{x.order.ref}, {x.reservation.ref}", ref=batch.pk)
        if (x.kept.version if x.kept else 0) != version:
            stop = Stop(409, "changed", CHANGED)
            stop.body["pair"] = detail(batch, x)
            raise stop
        yield site, batch, x


def _write(
    batch: Batch, x: Both, request: HttpRequest, what: str, told: Mapping[str, Any] | None = None, **now: Any
) -> Pair:
    """What was decided, by whom and when. It is also written down for good, with what else is `told` of it: the pair
    goes with its plan."""
    p = x.kept or Pair(
        batch=batch,
        so_line=x.order.so_line,
        product=product_code(x.order.product),
        order_ref=x.order.ref,
        reservation_ref=x.reservation.ref,
        version=0,
    )
    for name, value in now.items():
        setattr(p, name, value)
    p.by, p.at, p.version = request.user, timezone.now(), p.version + 1
    p.save()
    x.kept = p
    two = [p.order_ref, p.reservation_ref]
    note(request.user.username, what, str(batch.pk), ref=batch.pk, pair=two, **(told or {}))
    return p


BLANK = "\u115f\u1160\u3164\uffa0"  # letters by their class, with nothing to see: they fill a place in Korean


def says_something(text: str) -> bool:
    """At least one letter or figure that can be seen, in whatever script. A sign without width says nothing."""
    return any(c.isalnum() and c not in BLANK for c in text)


def _proof(data: Mapping[str, Any]) -> str:
    given = data.get("proof")
    if not isinstance(given, str) or not says_something(proof := " ".join(given.split())):
        raise Stop(400, "proof", "Say how you know that it is one need. Without that nothing is taken off.")
    if len(proof) > PROOF_MOST:
        raise Stop(400, "proof", f"Say how you know it in {PROOF_MOST} letters at most.")
    return proof


# ------------------------------------------------------------------ the addresses


@call("GET", right="read")
def listed(request: HttpRequest) -> dict[str, Any]:
    site = active(request.GET.get("revision"))
    rows = the_list(site.active)
    return {"revision": site.revision, "toLook": sum(r["look"] for r in rows), "rows": rows}


@call("GET", right="read")
def one(request: HttpRequest, order: int, reservation: int) -> dict[str, Any]:
    site = active(request.GET.get("revision"))
    return detail(site.active, _one(site.active, (order, reservation)))


@call("POST", right="deduct", reads=True)
def look(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    two, asked = _two(data), _asked(data)
    site = with_steps(data.get("revision", -1))
    batch = site.active
    _can_be_worked_out(site, batch)
    x = _one(batch, two)
    return what_changes(batch, x, *fitted(batch, x, asked))


@call("POST", right="deduct", act="taken_off")
def approve(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    asked, proof = _asked(data), _proof(data)
    with _deciding(request, data) as (site, batch, x):
        _can_be_worked_out(site, batch)
        if x.kept and x.kept.decision != LOOK:
            raise Stop(409, "decided", "This pair is decided already. Undo that first.")
        off, _ = fitted(batch, x, asked)
        if x.kept and x.kept.again:
            x.kept.again = deductions.unseen(batch, x.kept.again)
        told = {"off": [[*map(str, o)] for o in off], "proof": proof}
        p = _write(batch, x, request, "taken_off", told, decision=OFF, work=DUE)
        Deduction.objects.bulk_create(
            Deduction(batch=batch, pair=p, keep_n=o.keep, reduce_n=o.reduce, qty=o.qty, proof=proof, by=p.by, at=p.at)
            for o in off
        )
        _again(batch)
        return detail(batch, x)


@call("POST", right="deduct", act="two_needs")
def both(request: HttpRequest) -> dict[str, Any]:
    """Two real needs. No figure changes: they count in full as before."""
    with _deciding(request, body(request)) as (_, batch, x):
        if x.kept and (x.kept.decision != LOOK or x.kept.work == DUE):
            raise Stop(409, "decided", "This pair is decided already. Undo that first.")
        if x.kept and x.kept.again:
            x.kept.again = deductions.unseen(batch, x.kept.again)
        _write(batch, x, request, "two_needs", decision=BOTH, work="")
        return detail(batch, x)


@call("POST", right="deduct", act="undone")
def undo(request: HttpRequest) -> dict[str, Any]:
    """Nobody has decided any more. What was taken off counts again as soon as the plan is worked out without it: until
    then its rows stay, since the figures still are without it."""
    with _deciding(request, body(request)) as (site, batch, x):
        if x.kept is None or x.kept.decision == LOOK:
            raise Stop(409, "decided", "Nothing was decided about this pair, so there is nothing to undo.")
        if x.kept.decision == BOTH:
            _write(batch, x, request, "undone", decision=LOOK)
        else:
            _can_be_worked_out(site, batch)
            _write(batch, x, request, "undone", decision=LOOK, work=DUE, again=deductions.kept_unseen(batch, x.kept))
            _again(batch)
        return detail(batch, x)


def _again(batch: Batch) -> None:
    batch.due, batch.begun = True, 0
    batch.save(update_fields=["due", "begun"])


# ------------------------------------------------------------------ as a file


DECIDED = {
    "due": "Being worked out", "off": "Taken off once", "both": "Two real needs", "again": "Confirm again",
    "none": "Nothing in both", "look": "To look at",
}  # fmt: skip
NOTES = [
    ("Scope", "Each open order (MO) with each open reservation (PCON) of the same sales line and the same product. "
     "They may be one need, written twice."),
    ("Both count", "Until a person shows with proof that they are one need, both count in full, in every figure."),
    ("Same Materials", "How many materials stand in both."),
]  # fmt: skip


def decided(row: Mapping[str, Any]) -> str:
    """The one word for where a pair stands, as the page has it."""
    if row["work"] == DUE:
        return "due"
    if row["again"]:
        return "again"
    if row["decision"] != LOOK:
        return row["decision"]
    return "look" if row["same"] else "none"


@call("POST", right="export", reads=True, act="exported")
def excel(request: HttpRequest) -> HttpResponse:
    data = body(request)
    site = active(data.get("revision", -1))
    text = data.get("text", "")
    if not isinstance(text, str) or not readable(text) or len(text) > PROOF_MOST:
        raise Stop(400, "bad_request", UNREADABLE)
    fits = wanted(text)
    rows = [r for r in the_list(site.active) if fits(r["soLine"], r["product"], r["order"], r["reservation"])]
    kept = deductions.told(site.active, Deduction.objects.filter(batch=site.active).order_by("-pk"))
    proofs = {t.pair: t.proof for t in kept}
    of = {x.two: proofs.get(x.kept.pk, "") for x in pairs_of(site.active) if x.kept}
    columns = [
        Column("Sales Line", 18), Column("Product", 44), Column("Order", 20), Column("Reservation", 20),
        Column("Same Materials"), Column("First Start"), Column("Decided", 20), Column("Lines Reduced"),
        Column("By", 18), Column("On"), Column("Proof", 60),
    ]  # fmt: skip
    cells = [
        [r["soLine"], r["product"], r["order"], r["reservation"], r["same"], r["start"], DECIDED[decided(r)],
         r["lines"] or None, r["by"], r["at"] and timezone.localtime(r["at"]).date(), of.get(r["pair"], "")]
        for r in rows
    ]  # fmt: skip
    report, shown = "Written Twice", f"“{text.strip()}”" if text.strip() else "All"
    file = workbook(
        report, site, columns, cells, [*about(report, site, DEFAULT_MONTHS, shown, len(rows), request.user), *NOTES]
    )
    return handed(request, site, report, "pairs", len(rows), shown, file)
