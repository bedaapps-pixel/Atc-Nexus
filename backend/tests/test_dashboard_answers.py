"""What the server really answers about a dashboard, kept beside the pages as the other answers are (test_answers.py).
Whoever changes one writes the file again:

    WRITE_ANSWERS=1 python -m pytest tests/test_dashboard_answers.py
"""

import os
from pathlib import Path

import pytest
from django.contrib.auth import get_user_model

from ai.cards import DRAWN_THERE, READY
from ai.query import Query
from planning.models import Order
from tests.test_answers import written
from tests.test_dashboard_cards import clock, forget, look, own, plan_of_four  # noqa: F401
from tests.test_dashboards import card, keep, read, row, show
from tests.test_server import fresh, person, post  # noqa: F401
from tests.test_team_answers import settled

pytestmark = pytest.mark.django_db
FILE = Path(__file__).parents[2] / "frontend/src/made/shown.ts"
HEAD = """/**
 * What the server really answers about My dashboard. Written by backend/tests/test_dashboard_answers.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_dashboard_answers.py
 */
import type { DashboardAnswers } from "./shape";

export const dashboardAnswers = """
KIND = {"ready": "figure", "short": "figure", "late_lines": "figure", "starts": "stacked", "late": "lying",
        "groups": "ring", "waits": "list", "buy": "list"}  # fmt: skip


def numbered(out, accounts):
    """The accounts and the orders as 1, 2: their real numbers hang on how many tests ran before."""
    first = Order.objects.order_by("n").first().n
    for told in (x for name in ("look", "sliced", "nothing") for x in out[name]["cards"] if x.get("orders")):
        told["orders"] = [n - first + 1 for n in told["orders"]]
    there = {pk: i for i, pk in enumerate(accounts, 1)}
    for told in (*out.values(), out["changed"]["body"]["dashboard"]):
        if "shownTo" in told:
            told["shownTo"] = [there[pk] for pk in told["shownTo"]]
        for one in (*told.get("others", []), *([told["by"]] if "by" in told else [])):
            one["id"] = there[one["id"]]
    return out


def test_the_answers_the_page_is_built_on_are_those_of_the_server():
    forget()
    c, other = person(), person("omar")
    plan_of_four()
    out = {"empty": read(c)}
    asked = own(Query("late", by=("supplier",), measures=(("max", "days"),)), labels="supplier", values=["max_days"])
    rows = [row(card("a", 6), card("b", 6)), row(card("c", of="starts", kind="stacked"), high=320),
            row(card("d", of=asked, kind="bars", title="Longest wait by supplier"), high=300)]  # fmt: skip
    keep(c, rows, ["supplier", "month"])
    keep(other, rows[:1], [])
    me, them = (get_user_model().objects.get(username=x).pk for x in ("planner", "omar"))
    show(other, me)
    out["mine"] = show(c, them)
    out["theirs"] = read(c, f"/api/dashboard/{them}")
    out["changed"] = {"status": 409, "body": keep(c, rows, [], version=0, status=409)}
    out["gone"] = {"status": 404, "body": read(c, "/api/dashboard/999999", 404)}
    assert {*KIND} == {*READY}
    all_ = [*KIND.items(), *((x, "bars") for x in DRAWN_THERE), ("unheard_of", "bars")]
    out["look"] = look(c, *all_, months=6)
    out["sliced"] = look(c, *all_, months=6, slicers={"supplier": ["Vendor A"], "month": ["2026-12"]})
    out["nothing"] = look(c, *all_, months=6, slicers={"state": ["Ready Now"], "supplier": ["Vendor A"]})
    out["near"] = look(c, ("starts", "bars"), months=6, near={"from": "2026-12", "months": 2, "by": "week"})
    now = f"{HEAD}{written(settled(numbered(out, (me, them))))} satisfies DashboardAnswers;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    assert FILE.read_text(encoding="utf-8") == now, "Write the answers again: WRITE_ANSWERS=1"
