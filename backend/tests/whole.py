"""Everything that is said of a plan, on every page and in every Excel file: to hold two versions against each other, or
one plan before and after something that must not change it."""

import hashlib
import io
import json
import random
from dataclasses import replace
from itertools import count, pairwise

import openpyxl

from engine.workbooks import Upload, read_batch
from planning.models import Site
from tools.sample import plant, write

BY_NATURE = ("Exported", "Published")  # a moment, and not the plan


def twins(seed, make):
    """A made-up plan in which orders and reservations share sales lines, products and materials. Its rows are counted
    from 2, as in a file, whatever was made before."""
    r = random.Random(f"twins {seed}")
    inputs = make(random.Random(seed))
    refs = {}
    for i, o in enumerate(inputs.orders, start=1):
        refs[o.ref] = f"P/{r.choice(['MO', 'PCON'])}/{i:05d}"
    for o in inputs.orders:
        o.ref, o.source, o.so_line = refs[o.ref], refs.get(o.source, o.source), r.choice(["S-1", "S-2", ""])
        if o.category.startswith("Finished"):
            o.product = r.choice(["[FG-A] Transformer", "[FG-B] Transformer"])
    whole = [o for o in inputs.orders if o.category.startswith("Finished")]
    for a, b in pairwise(whole):  # a copy of what the one before asks for, or of half of it
        if a.start and b.start and r.random() < 0.7:
            b.so_line, b.product = a.so_line, a.product
            b.components = [
                replace(c, qty=c.qty / r.choice([1, 2])) for c in a.components if c.category.startswith("Raw")
            ]
    row = count(2)
    for x in (*inputs.orders, *inputs.stock, *inputs.receipts):
        x.row = next(row)
    for o in inputs.orders:
        for c in o.components:
            c.row = next(row)
    return inputs


def said(c, *, months=6, every=True) -> dict:
    """By address, the whole answer of the plan in use. `every`: the panel of every order and material as well."""

    def get(path, **asked):
        r = c.get(f"/api/{path}", asked)
        return r.json() if r.status_code == 200 else [r.status_code, r.json()]

    out = {path: get(path, months=months) for path in ("materials", "shortages", "orders", "buying", "overview")}
    out |= {"idle": get("materials/idle"), "weeks": get("materials", months=2, by="week"), "find": get("find", q="rm")}
    materials, orders = out["materials"]["rows"], out["orders"]["rows"]
    if every:
        out |= {f"materials/{x['n']}": get(f"materials/{x['n']}", months=months) for x in materials}
        out |= {f"orders/{x['n']}": get(f"orders/{x['n']}") for x in orders}
        out |= {f"orders/{x['n']}/let-go": get(f"orders/{x['n']}/let-go") for x in orders}
        out |= {f"buying/material/{x['n']}": get(f"buying/material/{x['n']}", months=months) for x in materials}
        for x in out["buying"]["calls"]:
            out[x["key"]] = get("buying/supplier", key=x["key"], months=months)
    return out | files(c, out, months)


def files(c, out, months) -> dict:
    """The cells and the notes of every Excel file."""
    materials = [x["n"] for x in out["materials"]["rows"]]
    asked = {
        "materials": {"rows": materials},
        "shortages": {"rows": [x["n"] for x in out["shortages"]["rows"]]},
        "plan": {"rows": [[n, i] for n in materials for i in range(months)]},
        "orders": {"rows": [x["n"] for x in out["orders"]["rows"]]},
        "buying": {"rows": [x["key"] for x in out["buying"]["actions"]]},
    }
    return {f"{path}.xlsx": sheets(c, path, months=months, **more) for path, more in asked.items()}


def sheets(c, path, **more) -> list:
    data = {"revision": Site.objects.get().revision} | more
    r = c.post(f"/api/{path}.xlsx", json.dumps(data), content_type="application/json")
    assert r.status_code == 200, r.content[:300]
    book = openpyxl.load_workbook(io.BytesIO(r.content))
    data, notes = ([[x.value for x in row] for row in book[name].iter_rows()] for name in ("Data", "Report Notes"))
    return [data, [x for x in notes if x[0] not in BY_NATURE]]


def summed(*what) -> str:
    """One short sum of it all."""
    return hashlib.sha256(json.dumps(what, default=str, sort_keys=True).encode()).hexdigest()[:16]


def plant_with_twins(folder, day):
    """The sample of the size of the plant, in which every ninth order is a reservation of the order before it, and asks
    for some of the same."""
    write(folder, day, plant())
    inputs = read_batch([Upload(f.name, f.read_bytes()) for f in sorted(folder.iterdir())], day).inputs
    for i, o in enumerate(inputs.orders):
        if i % 9 == 8 and o.start:
            like = inputs.orders[i - 1]
            o.ref, o.so_line, o.product = o.ref.replace("/MO/", "/PCON/"), like.so_line, like.product
            for c, of in zip(o.components[::2], like.components, strict=False):
                c.code, c.name, c.uom, c.qty = of.code, of.name, of.uom, of.qty
    return inputs
