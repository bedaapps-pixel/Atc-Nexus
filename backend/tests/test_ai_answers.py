"""What the server really answers about the assistant, kept beside the pages as the other answers are (test_answers.py).
The words of the provider are made up; every figure, name and link in them is put there by Nexus. Whoever changes one
writes the file again:

    WRITE_ANSWERS=1 python -m pytest tests/test_ai_answers.py
"""

import json
import os
import re
from datetime import timedelta
from pathlib import Path

import pytest
from django.utils import timezone

from ai.asker import answer
from ai.management.commands.assist import take
from ai.models import Ask, Setting, Spent
from ai.provider import Away
from planning.models import User
from team.models import Grant
from tests.make import CUTOFF, line, order, receipt, stock
from tests.test_ai import NOTHING, Made, ask, calls, is_there, says
from tests.test_answers import written
from tests.test_buying import use
from tests.test_rights import signed_in
from tests.test_server import fresh, post  # noqa: F401
from tests.test_steps import by
from tests.test_team_answers import counted_anew, said, settled

pytestmark = pytest.mark.django_db
FILE = Path(__file__).parents[2] / "frontend/src/made/ai.ts"
HEAD = """/**
 * What the server really answers about the assistant. Written by backend/tests/test_ai_answers.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_ai_answers.py
 */
import type { AiAnswers } from "./shape";

export const aiAnswers = """
KEY = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

ORDER, STEEL, BOARD = "P/MO/26013", "Norrvik Steel", "PB-0030"
# What the provider writes, with the symbols that the tools gave it (`Made.sent` shows them).
WAITS = """It waits for two things, and no single answer frees it.

- [[M2]] ([[M2.name]]): [[a14]] are missing, and nobody has ordered them.
- [[M1]] comes from [[S1]]. The delivery of [[a6]] is [[a7]] late, and its new day is not known.

**Buy [[M2]] first**, to have it by [[a9]]."""
ARABIC = """الأمر [[O1]] مستني حاجتين:

- [[M2]] ناقص منه [[a14]] ومحدش طلبه.
- [[M1]] جاي من [[S1]]، وميعاده [[a6]] عدّى.

**ابدأ بشراء [[M2]].**"""
MONTHS = """[[M1]] stays below zero from the first month on.

[[c1]]"""


def asked(monkeypatch):
    counted_anew()
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)
    c = signed_in("ann", is_superuser=True, first_name="Ann Planner")
    for name, full, role in (("omar", "Omar Planner", {"engineer": True}), ("rana", "Rana Reader", {})):
        User.objects.create_user(name, first_name=full, **role)
    Grant.objects.create(user=User.objects.get(username="omar"), right="assistant")
    use(
        [
            order(ORDER, CUTOFF + timedelta(days=9), line(600, BOARD), line(2, "BL-0010", uom="PC")),
            order("P/MO/26016", CUTOFF + timedelta(days=50), line(80, BOARD)),
        ],
        [stock(5, 0, 0, BOARD), stock(0, 0, 2, "BL-0010", "PC")],
        [by(receipt(2, CUTOFF - timedelta(days=20), "BL-0010", "PC"), STEEL)],
    )
    is_there()
    out = {"opening": said(c.get("/api/ai"))}
    look = [calls("find", text=ORDER), calls("look_at", symbol="O1")]
    months = NOTHING | {"table": "projection", "columns": ["month", "closing"],
                        "where": [{"column": "code", "op": "is", "values": ["M1"]}]}  # fmt: skip
    draw = {"set": "d1", "title": "Balance at the end of each month", "kind": "bars", "labels": "month"}
    out["answers"] = [
        ask(c, f"Why does {ORDER} wait?", Made(*look, says(WAITS)))["asks"][0],
        ask(c, f"ليه الأمر {ORDER} واقف؟", Made(*look, says(ARABIC)))["asks"][0],
        ask(
            c,
            f"How does {BOARD} look over the next months?",
            Made(calls("ask_table", **months), calls("draw", **draw, values=["closing"]), says(MONTHS)),
        )["asks"][0],
    ]
    out["waiting"] = ask(c, "What needs me today?")
    waits = Ask.objects.get(state="waiting")
    answer(take(), Made(Away("away")))
    out["failed"] = said(c.get(f"/api/ai/talks/{waits.talk.key}"))
    out["settings"] = said(c.get("/api/ai/settings"))
    out["changed"] = said(post(c, "/api/ai/settings", version=9, month=80, day=20), 409)
    Spent.objects.update(asks=20)
    out["day"] = said(c.get("/api/ai"))
    Setting.objects.update(seen_at=timezone.now() - timedelta(hours=1))
    out["off"] = said(c.get("/api/ai"))
    return out


def test_the_answers_the_panel_is_built_on_are_those_of_the_server(monkeypatch):
    out = asked(monkeypatch)
    assert all(x["state"] == "done" for x in out["answers"]), out["answers"]
    text = json.dumps(settled(out))
    keys = {k: f"00000000-0000-4000-8000-{i:012d}" for i, k in enumerate(dict.fromkeys(KEY.findall(text)))}
    now = f"{HEAD}{written(json.loads(KEY.sub(lambda m: keys[m[0]], text)))} satisfies AiAnswers;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    assert FILE.read_text(encoding="utf-8") == now, "Write the answers again: WRITE_ANSWERS=1"
