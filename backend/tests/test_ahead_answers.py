"""What the server really answers of the parts that look ahead, kept beside the pages (test_answers.py). The type of each
answer is held against it there. Whoever changes one writes the file again:

    WRITE_ANSWERS=1 python -m pytest tests/test_ahead_answers.py
"""

import json
import os
from itertools import count
from pathlib import Path

import pytest
from django.utils import timezone

from ai.models import Setting
from planning.models import Event, Order
from tests import make, test_likely, test_odd, test_rescue
from tests.make import CUTOFF, line, order, stock
from tests.test_ai_answers import KEY
from tests.test_answers import written
from tests.test_buying import use
from tests.test_replies import GOOD, SUPPLIER, Reads, a_plan, read, rows
from tests.test_rights import signed_in
from tests.test_server import fresh, post  # noqa: F401
from tests.test_team_answers import counted_anew, said, settled

pytestmark = pytest.mark.django_db
FILE = Path(__file__).parents[2] / "frontend/src/made/ahead.ts"
HEAD = """/**
 * What the server really answers of the parts that look ahead. Written by backend/tests/test_ahead_answers.py and never
 * by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_ahead_answers.py
 */
import type { AheadAnswers } from "./shape";

export const aheadAnswers = """


def asked(monkeypatch):
    counted_anew()
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)
    monkeypatch.setattr(make, "_row", count(1001))  # whatever ran, or was counted on loading, before
    c = signed_in("ann", is_superuser=True, first_name="Ann Planner")
    out = {}

    first = a_plan()
    out["morning"] = {"first": said(c.get("/api/morning"))}
    Setting.now()
    Setting.objects.update(has_key=True, seen_at=timezone.now())
    x = read(c, Reads(*GOOD))
    path = f"/api/replies/{x['key']}"
    out["reply"] = {"read": x, "effect": said(post(c, f"{path}/effect", revision=1, rows=rows(x)))}
    out["reply"]["kept"] = said(post(c, f"{path}/keep", revision=1, rows=rows(x)))
    out["promises"] = said(c.get("/api/promises", {"supplier": f"supplier:{SUPPLIER}"}))

    hard = test_rescue.a_hard_one()
    Event.objects.create(who="ann", what="published", detail={"before": first.pk})
    out["morning"]["then"] = said(c.get("/api/morning"))
    of = Order.objects.filter(batch=hard).order_by("n")
    out["rescue"] = {o.ref: said(c.get(f"/api/orders/{o.n}/rescue")) for o in of}

    test_likely.past(test_likely.SLOW, *([-1, 0, 3, 9, 10, 10, 10, 12, 20, 41]))
    test_likely.past(test_likely.NEW, 2, 5)
    test_likely.plan(test_likely.lot(5), test_likely.lot(6, test_likely.BOARD, "IN/2", test_likely.NEW))
    out["likely"] = said(c.get("/api/likely"))

    use(test_odd.ORDERS, test_odd.STOCKS, test_odd.COMES)
    orders = [  # rows of their own: those of `test_odd` were counted when it was loaded
        order("MO/1", test_odd.on(20), line(9000, test_odd.STEEL)),
        order("MO/2", test_odd.on(30), line(200, test_odd.STEEL), line(4, test_odd.BOARD)),
    ]
    new = test_odd.waits(orders, [stock(5000, code=test_odd.STEEL), stock(0, code=test_odd.BOARD)])
    path = f"/api/uploads/{new.pk}/odd"
    first = said(c.get(path))
    out["odd"] = {"found": first, "right": said(post(c, f"{path}/right", key=first["rows"][0]["key"], right=True))}
    return out


def test_the_answers_these_parts_are_built_on_are_those_of_the_server(monkeypatch):
    text = json.dumps(settled(asked(monkeypatch)))
    keys = {k: f"00000000-0000-4000-8000-{i:012d}" for i, k in enumerate(dict.fromkeys(KEY.findall(text)))}
    now = f"{HEAD}{written(json.loads(KEY.sub(lambda m: keys[m[0]], text)))} satisfies AheadAnswers;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    assert FILE.read_text(encoding="utf-8") == now, "Write the answers again: WRITE_ANSWERS=1"
