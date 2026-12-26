"""The eight reports together, each held against its page on one plan (T115; C5, C46, I05): for 1, 6 and 12 months, after
materials were left out and needs were taken off, and with a filter by product, country and supplier. What one report
says beyond that has the file of its own task; what holds it against its page is written there and used here."""

import copy
from collections import Counter
from dataclasses import replace

import pytest

from engine.model import Off
from planning.reports import REPORTS
from tests.test_buying import clock  # noqa: F401
from tests.test_report_buying import held_against_procurement
from tests.test_report_projection import held_against_material_explorer
from tests.test_report_requirements import every, held_against_its_pages
from tests.test_reports import get, held_against_its_page
from tests.test_reports_all import (  # noqa: F401
    EIGHT,
    in_use,
    monthly_is_the_file_of_its_page,
    of_the_plant,
    plant_in_use,
    table,
    workbook,
)
from tests.test_server import person

pytestmark = pytest.mark.django_db
MONTHS = (1, 6, 12)
NAMED = {"group": "product", "country": "country", "supplier": "supplier"}  # the filters that I05 speaks of


@pytest.fixture
def c():
    return person()


def of_its_page(c, name, what, value, asked) -> list:
    """The keys of the rows that the page of a report has for a filter, by what the page itself says of them."""
    if name == "readiness":
        return [x["n"] for x in get(c, "orders", **asked)["rows"] if (x["group"] or "No product group") == value]
    page = get(c, "buying", **asked)
    if what == "group":  # by who asks for the material, as Shortage Analysis says it
        said = get(c, "shortages", **asked)
        mine = {i for i, x in enumerate(said["asks"]) if x["group"] == value}
        asks = {x["n"]: mine & {*x["asks"]} for x in said["rows"]}
        if name == "shortages":
            return [x["n"] for x in said["rows"] if x["actions"] and asks[x["n"]]]
        fits = [x for x in page["actions"] if asks.get(x["n"])]
    else:
        none = {"country": "Country not named", "supplier": "Unassigned" if name == "buy" else "No supplier"}[what]
        fits = [x for x in page["actions"] if (x["row"] or what == "supplier") and (x[what] or none) == value]
    action = {"buy": "purchase", "late": "late", "expedite": "expedite", "hold": "hold", "verify": "verify"}
    return [x["key"] for x in fits if name == "meeting" or x["action"] == action[name]]


def named(file) -> list[dict]:
    """The rows of a file by their heads. The small figures that no row of it has (Days Late) get no column there."""
    heads, rows, _ = file
    return [{k: v for k, v in zip(heads, x, strict=True) if v is not None} for x in rows]


def a_filter_changes_no_figure(c, asked) -> Counter:
    """Each filter by product, country and supplier: the rows are those of the page, and in the file every one of them has
    the figures that it has without the filter (I05)."""
    seen = Counter()
    for r in REPORTS:
        said = get(c, f"reports/{r.id}", **asked)
        for f in (x for x in said["filters"] if x["id"] in NAMED):
            if said["long"]:  # the server filters it
                chosen = [x["value"] if isinstance(x, dict) else x for x in said["long"]["choices"][f["id"]]][:2]
                rows = every(c, **asked)
                for value in chosen:
                    assert every(c, **asked, **{f["id"]: value}) == [x for x in rows if x[f["id"]] == value]
                    seen[NAMED[f["id"]]] += 1
                continue
            whole = named(workbook(c, r.id, asked))
            rows = table(c, r.id, **asked)
            if f["asks"]:
                has = [{said["asks"][i][f["id"]] for i in x["_"]["asks"]} for x in rows]
            else:
                has = [{x[f["id"]]} for x in rows]
            for value in sorted({v for x in has for v in x if v})[:3]:
                keys = [x["_"]["key"] for x, of in zip(rows, has, strict=True) if value in of]
                assert keys == of_its_page(c, r.id, f["id"], value, asked), (r.id, f["id"], value)
                filtered = named(workbook(c, r.id, asked, rows=keys, shown=f"{f['label']}: {value}"))
                assert filtered == [x for x, of in zip(whole, has, strict=True) if value in of]
                seen[NAMED[f["id"]]] += 1
    return seen


def test_t115_every_report_is_its_page(c):
    assert [r.name for r in REPORTS if not r.of] == EIGHT
    seen = Counter()
    for seed in (9, 21, 27, 69, 75, 87):  # materials are left out in all of them, needs taken off in four
        _, inputs = in_use(seed)
        seen["left out"] += bool(inputs.excluded)
        seen["taken off"] += bool(inputs.deductions)
        for months in MONTHS:
            asked = {"months": months}
            seen["Monthly shortages"] += monthly_is_the_file_of_its_page(c, asked)
            seen += held_against_its_page(c, months)  # MO readiness, Overdue incoming, Purchase review
            seen["Requirements"] += held_against_its_pages(c, asked)["rows"]
            seen["Projection"] += sum(held_against_material_explorer(c, asked).values())
            seen += held_against_procurement(c, asked)  # Procurement meeting, Expedite delivery, the two of p19
            seen += a_filter_changes_no_figure(c, asked)
    named = ("left out", "taken off", "Monthly shortages", "Requirements", "Projection", "buy", "late", "ready", "short",
             "expedite", "hold", "verify", *NAMED.values())  # fmt: skip
    assert min(seen[k] for k in named) >= 2, seen


def taken_off(inputs) -> tuple[Off, ...]:
    """One order in fifty is asked for again by the reservation after it, and half of that is taken off there."""
    off = []
    whole = [o for o in inputs.orders if o.start and len(o.components) > 1]
    for n, (order, twin) in enumerate(zip(whole[::50], whole[1::50], strict=False)):
        order.ref, twin.ref = f"P/MO/9{n:04d}", f"P/PCON/9{n:04d}"
        order.so_line = twin.so_line = f"S-9{n:04d}"
        order.product = twin.product = f"[FG-9{n:04d}] Made up"
        rows = zip(order.components, twin.components, strict=False)
        twin.components = [replace(a, row=b.row) for a, b in rows]
        off += [Off(a.row, b.row, b.qty / 2) for a, b in zip(order.components, twin.components, strict=False) if b.qty]
    return tuple(off)


def test_t115_every_report_is_its_page_at_the_size_of_the_plant(c, of_the_plant):  # noqa: F811
    """A year, with materials left out and needs taken off. Requirements has a row for each need there, so its materials
    are asked for by name."""
    inputs = copy.deepcopy(of_the_plant)
    off = taken_off(inputs)
    codes = sorted({(x.code, x.uom) for x in inputs.stock})
    inputs.deductions, inputs.excluded = off, frozenset(codes[::40])
    for x in inputs.stock[::9]:  # a stock report that says another total than the transfers
        x.incoming = (x.incoming or 0) + 7
    plant_in_use(inputs)
    assert off and inputs.excluded
    asked, held = {"months": 12}, Counter()
    held["Monthly shortages"] = monthly_is_the_file_of_its_page(c, asked)
    held += held_against_its_page(c, 12) + held_against_procurement(c, asked)
    held += held_against_material_explorer(c, asked, every=False)
    for m in get(c, "materials", **asked)["rows"][:: len(codes) // 6]:
        mine = [x for x in every(c, **asked, q=m["code"]) if (x["code"], x["uom"]) == (m["code"], m["uom"])]
        if None not in m["demand"]:
            assert sum(x["qty"] for x in mine) == pytest.approx(sum(m["demand"])), m["code"]
            held["Requirements"] += len(mine)
    named = ("Monthly shortages", "Requirements", "Below zero", "buy", "late", "short", "expedite", "hold", "verify")
    assert min(held[k] for k in named) >= 5, held
