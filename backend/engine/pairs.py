"""One need that may be written twice: in an open MO and in an open PCON (R045), and what a person takes off with proof
(R046). Whoever finds pairs changes nothing by it: the calculation knows no kind of order (C2). It only gets the rows
from which something is taken off, and `check` says whether they fit."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass
from decimal import Decimal
from enum import StrEnum
from typing import NamedTuple, Protocol

from .model import ZERO, Off
from .rules import product_code


class Asks(Protocol):
    """An order of the calculation, or a stored one."""

    ref: str
    so_line: str
    product: str


def is_reservation(ref: str) -> bool | None:
    """By the reference and for this alone. None: neither an MO nor a PCON."""
    return True if "/PCON/" in ref else False if "/MO/" in ref else None


def found[Order: Asks](orders: Iterable[Order]) -> list[tuple[Order, Order]]:
    """Every open MO with every open PCON of the same sales line and the same product, in the order of the list. A blank
    sales line or a product without a code ties nothing together."""
    of: dict[tuple[str, str], tuple[list[Order], list[Order]]] = defaultdict(lambda: ([], []))
    for o in orders:
        kind, code = is_reservation(o.ref), product_code(o.product)
        if kind is not None and o.so_line.strip() and code:
            of[o.so_line, code][kind].append(o)
    return [(mo, pcon) for mos, pcons in of.values() for mo in mos for pcon in pcons]


# ------------------------------------------------------------------ side by side


class Row(NamedTuple):
    """One component line that asks. `qty` is what the file says, whatever was taken off it."""

    n: int
    code: str
    uom: str
    qty: Decimal


@dataclass(slots=True, frozen=True)
class Couple:
    """A row that would keep its quantity, one that would be reduced, and the most that can be taken off it."""

    keep: Row
    reduce: Row
    most: Decimal


def side_by_side(keep: Iterable[Row], reduce: Iterable[Row], there: Collection[Off] = ()) -> list[Couple]:
    """The materials that stand in both, by code and unit, row beside row in the order of the file. What can be taken
    off is the smaller of the two, less what `there` was taken off or is held by a row already. Together the couples
    never give more than either row has. A material of which nothing can be taken off has one couple of 0."""
    given, held = _sums(there)
    out = []
    left, right = _by_material(keep), _by_material(reduce)
    for key in (k for k in left if k in right):
        # A row that is reduced itself keeps for nobody, and one that keeps is not reduced: that would be a chain.
        keeps = [(r, ZERO if r.n in given else r.qty - held.get(r.n, ZERO)) for r in left[key]]
        gives = [(r, ZERO if r.n in held else r.qty - given.get(r.n, ZERO)) for r in right[key]]
        some = _fill(keeps, gives)
        out += some or [Couple(left[key][0], right[key][0], ZERO)]
    return out


def _fill(keeps: Sequence[tuple[Row, Decimal]], gives: Sequence[tuple[Row, Decimal]]) -> list[Couple]:
    out, i, j = [], 0, 0
    has, most = [q for _, q in keeps], [q for _, q in gives]
    while i < len(keeps) and j < len(gives):
        q = min(has[i], most[j])
        if q > 0:
            out.append(Couple(keeps[i][0], gives[j][0], q))
            has[i] -= q
            most[j] -= q
        if has[i] <= 0:
            i += 1
        else:
            j += 1
    return out


def once_more(before: Iterable[Off], couples: Sequence[Couple], rows: Mapping[int, Row]) -> list[Off] | None:
    """What was taken off in the plan before, laid on what can be taken off now: on the same two lines where they still
    stand beside each other, else on the others of its material. None: so much of it cannot be taken off any more, this
    way round. `rows`: those of the two orders, which are the same in both plans."""
    before = list(before)
    beside = {(c.keep.n, c.reduce.n): c.most for c in couples}
    if all(x.qty <= beside.get((x.keep, x.reduce), ZERO) for x in before):
        return before
    left: dict[tuple[str, str], Decimal] = defaultdict(lambda: ZERO)
    for x in before:
        left[rows[x.reduce][1:3]] += x.qty
    out = []
    for c in couples:
        if (q := min(left[c.reduce[1:3]], c.most)) > 0:
            out.append(Off(c.keep.n, c.reduce.n, q))
            left[c.reduce[1:3]] -= q
    return None if any(left.values()) else out


def still_in_both(one: Iterable[Row], other: Iterable[Row], there: Collection[Off] = ()) -> list[tuple[Row, Decimal]]:
    """Of each material that both orders still ask for, how much counts twice: the smaller of what the two have, less
    what was taken off and what is known to be one need with it. With a row of the first, in the order of the file."""
    given, held = _sums(there)
    left, right = _by_material(one), _by_material(other)
    out = []
    for key in (k for k in left if k in right):
        q = min(sum(r.qty - given.get(r.n, ZERO) - held.get(r.n, ZERO) for r in of[key]) for of in (left, right))
        if q > 0:
            out.append((left[key][0], q))
    return out


def _by_material(rows: Iterable[Row]) -> dict[tuple[str, str], list[Row]]:
    out: dict[tuple[str, str], list[Row]] = defaultdict(list)
    for r in rows:
        if r.qty > 0:
            out[r.code, r.uom].append(r)
    return dict(out)


# ------------------------------------------------------------------ what fits


class Why(StrEnum):
    """Why something cannot be taken off, the first that is true."""

    QUANTITY = "quantity"  # not above 0
    SAME_ROW = "same_row"
    GONE = "gone"  # one of the two is no row that asks for a material
    MATERIAL = "material"  # another code or another unit
    TWICE = "twice"  # the same two rows once more
    CHAIN = "chain"  # a row that is reduced keeps for another one
    HAD = "had"  # together more than the reduced row had
    KEPT = "kept"  # together more than the row that keeps has


class NotFit(Exception):
    def __init__(self, why: Why, off: Off, most: Decimal | None = None):
        super().__init__(why.value)
        self.why, self.off, self.most = why, off, most  # `most`: what could still be taken off


def check(offs: Iterable[Off], rows: Mapping[int, Row]) -> None:
    """Each of them held against those before it (R046). `rows`: every row they name that asks for a material."""
    given: dict[int, Decimal] = defaultdict(lambda: ZERO)
    held: dict[int, Decimal] = defaultdict(lambda: ZERO)
    pairs = set()
    for x in offs:
        if not (x.qty.is_finite() and x.qty > 0):
            raise NotFit(Why.QUANTITY, x)
        if x.keep == x.reduce:
            raise NotFit(Why.SAME_ROW, x)
        keep, reduce = rows.get(x.keep), rows.get(x.reduce)
        if keep is None or reduce is None:
            raise NotFit(Why.GONE, x)
        if (keep.code, keep.uom) != (reduce.code, reduce.uom):
            raise NotFit(Why.MATERIAL, x)
        if (two := frozenset((x.keep, x.reduce))) in pairs:
            raise NotFit(Why.TWICE, x)
        if x.keep in given or x.reduce in held:
            raise NotFit(Why.CHAIN, x)
        if given[x.reduce] + x.qty > reduce.qty:
            raise NotFit(Why.HAD, x, reduce.qty - given[x.reduce])
        if held[x.keep] + x.qty > keep.qty:
            raise NotFit(Why.KEPT, x, keep.qty - held[x.keep])
        pairs.add(two)
        given[x.reduce] += x.qty
        held[x.keep] += x.qty


def _sums(offs: Iterable[Off]) -> tuple[dict[int, Decimal], dict[int, Decimal]]:
    """What was taken off each row, and what each row keeps for others."""
    given: dict[int, Decimal] = defaultdict(lambda: ZERO)
    held: dict[int, Decimal] = defaultdict(lambda: ZERO)
    for x in offs:
        given[x.reduce] += x.qty
        held[x.keep] += x.qty
    return dict(given), dict(held)
