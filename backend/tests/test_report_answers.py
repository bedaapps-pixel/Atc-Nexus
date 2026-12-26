"""What the server really answers when Ask AI changes the reports of a person step by step, kept beside the pages as the
other answers are (test_answers.py). Whoever changes one writes the file again:

    WRITE_ANSWERS=1 python -m pytest tests/test_report_answers.py
"""
# ruff: noqa: F811 (what a test asks for by the name of a fixture)

import json
import os
import re
from datetime import timedelta
from pathlib import Path

import pytest

from tests.make import CUTOFF, line, order, receipt, stock
from tests.test_ai import calls, is_there, says
from tests.test_ai_answers import KEY
from tests.test_ai_makes import asks, c, clock  # noqa: F401
from tests.test_ai_report_changes import change, cond
from tests.test_answers import written
from tests.test_buying import use
from tests.test_reports import get
from tests.test_server import fresh, post  # noqa: F401
from tests.test_steps import by
from tests.test_team_answers import said, settled

pytestmark = pytest.mark.django_db
FILE = Path(__file__).parents[2] / "frontend/src/made/looks.ts"
HEAD = """/**
 * What the server really answers when Ask AI changes the reports step by step. Written by
 * backend/tests/test_report_answers.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_report_answers.py
 */
import type { LookAnswers } from "./shape";

export const lookAnswers = """
TITLE = "Overdue incoming, clearer"
ASKED = (
    "On Overdue incoming: the number of late deliveries, a chart by supplier, red above 30 days, a bar on days late, the "
    "oldest first, without the origin. And take Expedite delivery off"
)


def plan_of_late_ones():
    """Seven late deliveries of three suppliers, four of them more than 30 days late."""
    of_late = [("Norrvik Steel", 48), ("Norrvik Steel", 41), ("Norrvik Steel", 12), ("Baltic Boards", 36), ("Baltic Boards", 9),
               ("Delta Fittings", 33), ("Delta Fittings", 4)]  # fmt: skip
    late = [
        by(receipt(2 + i, CUTOFF - timedelta(days=days), "BL-0010", "PC"), of) for i, (of, days) in enumerate(of_late)
    ]
    for i, x in enumerate(late, 2):  # its row in the file, whatever tests ran before
        x.row = i
    use(
        [order("P/MO/26013", CUTOFF + timedelta(days=9), line(600, "PB-0030"), line(2, "BL-0010", uom="PC"))],
        [stock(5, 0, 0, "PB-0030"), stock(0, 0, 2, "BL-0010", "PC")],
        late,
    )
    is_there()


def test_the_answers_the_reports_are_changed_on_are_those_of_the_server(c):
    plan_of_late_ones()
    x = asks(
        c, ASKED,
        calls("change_report", title=TITLE, changes=[
            change("figure", text="Late deliveries", how="count"),
            change("chart", text="Late deliveries by supplier", by="supplier", how="count", kind="lying"),
            change("colour", tone="red", where=[cond("days", "above", "30")]),
            change("bars_on", "days"),
            change("sort", "days", largest_first=True),
            change("hide", "origin"),
            change("remove", report="expedite"),
        ]),
        says("I set it up before your eyes.\n\n[[g1]]"),
    )  # fmt: skip

    def stands(own=None) -> dict:
        own = own or get(c, "my-reports")
        some = [r["key"] for r in get(c, "reports/late")["rows"]][:3]
        few = post(c, "/api/reports/late/over", revision=1, months=6, rows=some)
        return {"own": own, "late": said(c.get("/api/reports/late?revision=1&months=6&packed=1")),
                "few": said(few)}  # fmt: skip

    out = {"ask": x, "first": stands(), "after": {}}
    assert post(c, "/api/ai/ran", key=x["key"], symbol="g1", how="begun").status_code == 200
    steps = x["answer"]["places"]["g1"]["steps"]
    for n, step in enumerate(steps):
        if "report" in step:
            out["after"][str(n)] = stands(said(post(c, "/api/ai/look", key=x["key"], symbol="g1", step=n)))
    now = out["after"][str(len(steps) - 1)]["own"]["version"]
    assert post(c, "/api/ai/ran", key=x["key"], symbol="g1", how="done", steps=len(steps)).status_code == 200
    out["original"] = stands(said(post(c, "/api/my-reports/original", report="late", version=now)))
    out["again"] = stands(said(post(c, "/api/my-reports/undo", report="late", version=now + 1)))
    out["back"] = stands(said(post(c, "/api/my-reports/back", report="expedite")))
    out["undone"] = stands(said(post(c, "/api/my-reports/undo", report="late", version=now + 3)))
    out["changed"] = said(post(c, "/api/my-reports/undo", report="late", version=1), 409)
    changed = out["after"][str(max(n for n, step in enumerate(steps) if step["do"] == "look"))]
    assert out["undone"]["late"] == out["first"]["late"] and out["again"]["late"] == changed["late"]
    text = json.dumps(settled(out))
    # A figure and a chart are found by names that chance gives them.
    for n, name in enumerate(dict.fromkeys(re.findall(r"item:(\w+)", text))):
        text = text.replace(name, f"{name[0]}{n:08d}")
    keys = {k: f"00000000-0000-4000-8000-{i:012d}" for i, k in enumerate(dict.fromkeys(KEY.findall(text)))}
    now = f"{HEAD}{written(json.loads(KEY.sub(lambda m: keys[m[0]], text)))} satisfies LookAnswers;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    assert FILE.read_text(encoding="utf-8") == now, "Write the answers again: WRITE_ANSWERS=1"
