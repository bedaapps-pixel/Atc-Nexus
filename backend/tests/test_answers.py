"""The real answers to the new pages, kept beside the pages (T059). `frontend/src/made/answers.ts` holds what the server
says of one small made-up plan; `tsc` reads it as the types of `frontend/src/api`, and `answers.test.ts` holds the
made-up plant against it. Whoever changes an answer writes the file again and sees there what the pages have to follow:

    WRITE_ANSWERS=1 python -m pytest tests/test_answers.py
"""

import json
import os
import re
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace

import pytest

from engine.model import Status
from engine.steps import Kind
from planning.models import Batch, Site
from planning.notes import CHOICES
from planning.order import MISSING, NEXT
from planning.reports import REPORTS
from tests.make import day, fixture, order_row, receipt_row, stock_row
from tests.test_orders import publish_before
from tests.test_server import fresh, person, post  # noqa: F401

pytestmark = pytest.mark.django_db
FIELDS = re.compile(r'"(\w+)": ')
FILE = Path(__file__).parents[2] / "frontend/src/made/answers.ts"
READ_ON = day(3)  # two days after the day of the files
HEAD = """/**
 * What the server really answers, of one small made-up plan. Written by backend/tests/test_answers.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_answers.py
 *
 * `satisfies` holds it against the types of the pages: a field more, a field less or another name is a fault of `tsc`.
 */
import type { Answers } from "./shape";

export const answers = """

PART = dict(kind="Semi-FG / Frame", code="STEEL")
ASKS = dict(uom="PC", category="Semi-FG / Frame")


def a_bit_of_everything():
    """Every state, kind, cause and origin there is, in as few orders as that takes."""

    def lot(n, when, qty, code, who="Hexley Gauges", po="PO-01", country="Germany", **more):
        row = receipt_row(f"IN/{n}", when, qty, code=code) | {"Contact": who, "Source Document": po}
        return row | {"Contact/Country": country} | more

    def needs(n, start, qty, code, **more):
        return order_row(f"P/MO/{n:05}", start, qty, code=code, so=f"S-{n}", **more)

    twin = dict(code="TWIN", so="S-20")
    orders = [
        needs(1, day(30, 11), 5, "RM-01", state="In Progress"),
        needs(2, day(20, 10), 2.5, "RM-01"),
        needs(3, day(20), 9, "HELD"),
        order_row(None, None, 4, code="BUY"),
        needs(4, day(12), 6, "OLD"),
        needs(5, day(4), 8, "SOON", product="[NO-G] Without a group"),
        order_row(None, None, 3, code="OVER"),
        needs(6, day(20), 5, "WAY") | {"Quantity To Produce": None},
        needs(7, day(20), 1, "FR-9", **ASKS),
        needs(8, day(20), 0, "RM-01"),
        needs(9, None, 5, "RM-01"),
        needs(10, day(21), None, None),
        needs(11, day(21), None, "RM-01"),
        needs(12, day(21), 5, None),
        needs(13, day(21), 5, "RM-01", uom=None),
        needs(14, day(21), 5, "RM-01", category=None),
        needs(15, day(22), 5, "DIFFER"),
        needs(16, day(22), 5, "ABSENT"),
        needs(17, day(22), 5, "RM-01", uom="M"),
        needs(18, day(22), 5, "NO-QTY"),
        needs(19, day(22), 5, "NO-HOLD"),
        order_row("P/MO/00020", day(23), 5, **twin),
        order_row("P/PCON/00020", day(23), 5, **twin),
        order_row("P/MO/first", day(24), 5, code="UNRANKED", so="S-21"),
        # Two parts below each other, held by one late delivery.
        needs(22, day(18), 1, "FR-1", **ASKS),
        order_row(
            "P/MO/00023", day(14), 1, source="P/MO/00022", product="[FR-1] Frame", **PART | dict(code="FR-2") | ASKS
        )
        | {"SO Line Serial No": "S-22"},
        order_row("P/MO/00024", day(10), 5, source="P/MO/00023", product="[FR-2] Leg", so="S-22", **PART),
        # The part starts after the order it is made for.
        needs(25, day(5), 1, "FR-3", **ASKS),
        order_row(
            "P/MO/00026", day(10), 5, source="P/MO/00025", product="[FR-3] Lid", so="S-25", **PART | dict(code="LID")
        ),
        needs(27, day(26), 1, "RM-01") | {"SO Line Serial No": "S-2X"},
        needs(28, day(26), 1, "RM-01", product="[FG-Y] Another") | {"SO Line Serial No": "S-2X"},
        needs(32, day(27), 1, "RM-01", product="[SF-1] Core", kind="Semi-FG / Core") | {"SO Line Serial No": "S-2X"},
        needs(29, day(9), 4, "NOBODY"),
        needs(30, day(9), 4, "NO-PO"),
        needs(31, day(10, 6, 2027), 4, "RM-01"),
        needs(33, day(2), 2, "BUY", product="[NO-S] Without a SEC item"),
        order_row(None, None, 2, code="EARLY"),
        order_row(None, None, 2, code="GONE"),
        # On its way and on hold too, and one of its lines cannot be read.
        needs(34, day(10), 4, "HOLD"),
        order_row(None, None, None, code="RM-01"),
        # A part without a Start, and a delivery whose day comes between the files and the day they are read.
        needs(35, day(19), 1, "FR-5", product="[NO-S] Without a SEC item", **ASKS),
        order_row("P/MO/00036", None, 5, source="P/MO/00035", product="[FR-5] Leg", so="S-35", **PART),
        needs(37, day(2), 2, "CAME"),
    ]
    receipts = [
        lot(1, day(15, 9), 6, "OLD"),
        lot(2, day(20, 11), 4, "OVER", "Dune Wire Works", "PO-02", " saudi arabia "),
        lot(3, day(9), 9, "SOON"),
        lot(4, day(10), 7, "WAY", "Dune Wire Works", "PO-03", "Saudi Arabia"),
        lot(5, day(10, 11), 5, "STEEL", "Dune Wire Works", "PO-03", "Saudi Arabia"),
        lot(6, day(8), 5, "LID", "Norrvik Steel", "PO-04", None),
        lot(7, day(25), 5, "DIFFER", "Norrvik Steel", "PO-04", None),
        lot(12, day(20), 4, "HOLD", "Norrvik Steel", "PO-04", None),
        lot(13, day(5), 3, "EARLY", "Norrvik Steel", "PO-07", None),
        lot(14, day(14, 9), 2, "GONE", "Norrvik Steel", "PO-07", None),
        lot(8, day(25, 11), 4, "NOBODY", None, "PO-05", None),
        lot(9, day(25), 4, "NO-PO", None, None, None),
        lot(11, day(2, 11), 3, "NO-HOLD", "Juniper Pallets", "PO-06", "-"),
        lot(10, day(1, 11), 3, "IDLE", "Juniper Pallets", "PO-06", "-"),
        lot(15, day(2), 2, "CAME"),
    ]
    incoming = Counter()
    for r in receipts:
        incoming[r["Operations/Product/Internal Reference"]] += r["Operations/Quantity"]
    incoming["DIFFER"] = 3
    on_hand = {"RM-01": 99, "HELD": 7, "HOLD": 5, "NO-QTY": None, "NO-HOLD": 9, "TWIN": 5, "UNRANKED": 9}
    stock = [
        stock_row(code, on_hand.get(code, 0), incoming[code]) for code in dict.fromkeys([*on_hand, "BUY", *incoming])
    ]
    hold = [stock_row("HELD", 7), stock_row("HOLD", 5), stock_row("NO-HOLD", None)]

    def named(code, sec, group):
        return {"Odoo_Category": "Finished Good", "Code": code, "SEC item": sec, "Main Product": group}

    reference = [named("FG-X", "TEST-01", "TX"), named("FG-Y", "TEST-02", "TX")]
    return fixture(orders=orders, stock=stock, hold=hold, receipts=receipts, reference=reference)


def asked(monkeypatch):
    """One of each answer, as the pages ask for them."""
    monkeypatch.setattr("django.utils.timezone.localdate", lambda: READ_ON)
    monkeypatch.setattr("planning.notes.timezone", SimpleNamespace(now=lambda: datetime(2026, 12, 3, 7, 5, tzinfo=UTC)))
    monkeypatch.setattr("planning.overview.SHOWN", 99)  # all its rows and not ten, so that every action is among them
    c = person()
    publish_before(c, a_bit_of_everything())  # so that what only an older plan can say is there too

    def get(url, status=200):
        r = c.get(url)
        assert r.status_code == status, (url, r.content[:300])
        return r.json()

    def refused(r):
        assert r.status_code >= 400
        return {"status": r.status_code, "body": r.json()}

    plan = "revision=1&months=6"
    reasons = {}
    for choice in CHOICES:
        version = len(reasons)
        one = {
            "orders": [{"ref": "P/MO/00001", "version": version}],
            "choice": choice,
            "words": "Paint" * (choice == "other"),
        }
        reasons[choice] = post(c, "/api/notes/reasons", **one).json()["notes"]
    post(c, "/api/notes/reasons", orders=[{"ref": "P/MO/00002", "version": 0}], choice="waits", words="The tank")
    earlier = get(f"/api/shortages/plans?{plan}")
    earlier["plans"] = [p | {"publishedAt": "2026-12-01T06:05:00Z"} for p in earlier["plans"]]  # it is that of the test
    copied = post(c, "/api/notes/messages", supplier="supplier:Hexley Gauges", version=0).json()["notes"]

    orders, buying = get(f"/api/orders?{plan}"), get(f"/api/buying?{plan}")
    first, *_ = buying["calls"]
    out = {
        "orders": orders,
        "order": [get(f"/api/orders/{r['n']}?revision=1") for r in orders["rows"]],
        "arrivals": get("/api/orders/arrivals?revision=1"),
        # What the drawing of an order has beside its panel.
        "map": [
            {k: v for k, v in get(f"/api/orders/{r['n']}/map?revision=1").items() if k in ("gives", "ties")}
            for r in orders["rows"]
        ],
        "buying": buying,
        "supplier": {x["key"]: get(f"/api/buying/supplier?key={x['key']}&{plan}") for x in buying["calls"]},
        "toBuy": {
            f"{x['code']}|{x['uom']}": get(f"/api/buying/material/{x['n']}?{plan}")
            for x in buying["actions"]
            if x["action"] == "purchase"
        },
        "overview": get(f"/api/overview?{plan}"),
        "board": get(f"/api/overview/board?{plan}"),
        "weeks": (weeks := get(f"/api/overview/weeks?{plan}")),
        "week": [get(f"/api/overview/week?{plan}&at={i}") for i in range(len(weeks["weeks"]))],
        "earlierPlans": earlier,
        "overPlans": get(f"/api/shortages/plans/material?{plan}&code=BUY&uom=KG"),
        "days": get(f"/api/overview/weeks?{plan}&near=2027-01"),
        "day": [get(f"/api/overview/week?{plan}&near=2027-01&at={i}") for i in (0, 8, 31)],
        "rules": get("/api/rules"),
        "reports": get(f"/api/reports?{plan}"),
        "report": {r.id: get(f"/api/reports/{r.id}?{plan}&packed=1") for r in REPORTS},
        "holdAt": {end: get(f"/api/reports/hold?{plan}&end={end}&packed=1") for end in ("2027-01",)},
        "reasons": reasons,
        "copied": copied,
    }
    two = [{"ref": ref, "version": 0} for ref in ("P/MO/00001", "P/MO/00003")]
    reader = person("reader", publish=False)
    refusals = {
        "changed": refused(post(c, "/api/notes/reasons", orders=two, choice="waits")),
        "changedMark": refused(post(c, "/api/notes/messages", supplier=first["key"], version=9)),
        "goneReason": refused(post(c, "/api/notes/reasons", orders=[{"ref": "P/MO/0", "version": 0}], choice="waits")),
        "goneMark": refused(post(c, "/api/notes/messages", supplier="supplier:Nobody", version=0)),
        "goneOrder": refused(c.get("/api/orders/9999?revision=1")),
        "goneSupplier": refused(c.get("/api/buying/supplier?revision=1&key=x")),
        "goneToBuy": refused(c.get("/api/buying/material/9999?revision=1")),
        "not_allowed": refused(post(reader, "/api/notes/reasons", orders=two, choice="waits")),
        "stale": refused(c.get("/api/orders?revision=0")),
    }
    for rules, code in ((-1, "steps_never"), (0, "steps_pending")):
        Batch.objects.filter(pk=Site.objects.get().active_id).update(rules=rules)
        refusals[code] = refused(c.get("/api/orders?revision=1"))
    return out | {"refusals": refusals}


def seen(a):
    """Every name that stands in them, so that the pages have a word for each and none too many."""
    checks = [x["check"] for d in a["order"] for x in (*d["todo"], *d["lines"]) if x["check"]]
    rows = a["orders"]["rows"]
    deliveries = [x for s in a["supplier"].values() for x in s["deliveries"]]

    def names(of):
        return dict.fromkeys(sorted(set(of) - {""}), True)

    return {
        "state": names(r["status"] for r in rows),
        "why": names(r["why"] for r in rows),
        "secFrom": names(r["secFrom"] for r in rows),
        "kind": names(h["kind"] for r in rows for h in r["held"]),
        "cause": names(x["cause"] for x in checks),
        "file": names(x["file"] for x in checks),
        "origin": names(x["origin"] for x in a["buying"]["calls"]),
        "delivery": names(x["kind"] for x in deliveries),
    }


def written(value, indent=0):
    """TypeScript. A row stands in one line, and what fits in one, so that a change shows as the lines it changes."""
    if isinstance(value, float) and value.is_integer():
        value = int(value)  # as a browser reads it
    if not isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    named = isinstance(value, dict)
    items = [f"{json.dumps(k)}: {written(v, indent + 2)}" for k, v in value.items()] if named else [
        written(v, indent + 2) for v in value
    ]  # fmt: skip
    left, right = "{}" if named else "[]"
    line = f"{left}{', '.join(items)}{right}"
    plain = not any(isinstance(v, (dict, list)) and v for v in (value.values() if named else value))
    if plain or (len(line) + indent <= 180 and "\n" not in line):
        return line
    pad = "\n" + " " * (indent + 2)
    return f"{left}{pad}{f',{pad}'.join(items)},\n{' ' * indent}{right}"


def test_t059_the_answers_the_pages_are_built_on_are_those_of_the_server(monkeypatch):
    a = asked(monkeypatch)
    names = seen(a)
    # Nothing that the server can say is left out of the plan above.
    assert set(names["state"]) == set(Status) and set(names["kind"]) == set(Kind)
    assert set(names["cause"]) == {*NEXT, *MISSING}
    assert any(t["come"] for d in a["order"] for t in d["todo"]) and any(
        d["partOf"] and d["noStart"] for d in a["order"]
    )
    assert "step" not in FIELDS.findall(json.dumps([a["orders"], a["order"]]))
    now = f"{HEAD}{written(a | {'seen': names})} satisfies Answers;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    kept = FILE.read_text(encoding="utf-8") if FILE.exists() else ""
    differ = [line for line in now.splitlines() if line not in set(kept.splitlines())]
    assert now == kept, f"The answers changed. Write {FILE.name} again (see the top of this file). First: {differ[:3]}"
