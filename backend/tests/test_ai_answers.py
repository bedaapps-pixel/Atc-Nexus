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
from tests.test_ai_makes import COUNT, KEEP, PART, REPORT
from tests.test_ai_steps import step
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
WAITS = """[[O1]] cannot start: one material is late and another is not ordered.

= Late by | [[a7]] | [[M1]], no new day
= To buy | [[a14]] | of [[M2]]

Why:
- [[M2]] ([[M2.name]]): [[a14]] are missing, and not enough of it is ordered.
- [[M1]] comes from [[S1]]. The delivery of [[a6]] is late, and its new day is not known.

**First step: ask [[S1]] for a new day of [[M1]].**

[[n1]]

Next: What if it starts a week later? | Which other orders wait for [[M1]]? | Write to [[S1]]
Title: Why [[O1]] waits"""
ARABIC = """الأمر [[O1]] مش هيقدر يبدأ: خامة متأخرة وخامة محدش طلبها.

= متأخر | [[a7]] | [[M1]] من غير ميعاد جديد
= للشراء | [[a14]] | من [[M2]]

السبب:
- [[M2]] ناقص منه [[a14]] ومحدش طلبه.
- [[M1]] جاي من [[S1]]، وميعاده [[a6]] عدّى.

**أول خطوة: كلّم [[S1]] على ميعاد جديد لـ [[M1]].**

[[n1]]

Next: لو بدأ بعد أسبوع؟ | مين تاني مستني [[M1]]؟
Title: ليه [[O1]] واقف"""
MONTHS = """[[M1]] stays below zero from the first month on.

[[c1]]

| Month | Closing |
| --- | --- |
| [[a2]] | [[a3]] |
| [[a4]] | [[a5]] |
| [[a6]] | [[a7]] |

Next: Who can deliver it? | Which orders wait for it?
Title: [[M1]] over six months"""

PAGE = """[[G1]] shows every open order: whether it can start, on which day, and who has to answer.

- The tabs are the states. **Ready Now** can start; **Uncovered Shortage** needs more than stock and open deliveries cover.
- **What holds it** names the first thing an order waits for.
- The name of an order opens its panel. Its **What to do** says how much, until when, and whom to ask.

Step by step: [[G2]]."""


SENT = """Both files are ready, with [[a1]] materials in them.

[[f1]]

And it can come every morning:

[[p1]]"""
ALERT = """Nexus can look at every new plan:

[[p1]]"""
CALL = """[[S1]] is late with [[M1]], so a call comes first.

[[p1]]

[[w1]]"""
LEAVE = """Nothing changes before you press. These orders stand otherwise without [[M1]]:

[[p1]]"""
BOARD_NOW = """**Late delivery lines by supplier** is on your dashboard. Say “make it a table” or “put it on top”, or pull \
it yourself with **Arrange**.

[[w1]]"""
LETTER = """Dear [[S1]],

[[a4]] of [[M1]] were expected on [[a6]] and have not arrived. Please confirm the new delivery date.

Thank you."""


RUNS = {
    "list": "I open the orders that [[S1]] holds and that start soon or should have started already, and take the list as Excel.",
    "letter": "I open the late deliveries in Procurement, and the message to [[S1]].",
    "exclude": "I fill in the form that excludes [[M1]]. Nothing changes until you press the button on the page.",
    "task": "I open [[O1]] and fill in the task. It is given when you press.",
}


def made(c):
    """Files, and what it lays before the person: with nothing done yet, and after the press."""
    short = calls("ask_table", **NOTHING | {"table": "materials", "columns": ["code", "name", "state", "shortage"]})
    rows = calls("ask_table", **NOTHING | {"table": "materials", "columns": ["code", "name", "state", "orders"]})
    part = PART | {"title": "What is missing", "front": True, "chart": "bars", "labels": "code", "values": ["orders"]}
    of = REPORT | {"title": "Missing materials", "files": ["excel", "pdf"], "figures": [COUNT], "parts": [part],
                   "headline": "[[k1]] materials are asked for"}  # fmt: skip
    report = ask(c, "Send me an Excel and a PDF of what is missing, and every day at seven", Made(
        rows, calls("make_report", **of), calls("propose_report", **KEEP), says(SENT)))  # fmt: skip
    alert = ask(c, "Tell me when something new runs short", Made(
        short, calls("propose_alert", title="Something new runs short", set="d1", column="shortage", op="above", value="0"),
        says(ALERT)))  # fmt: skip
    where = [{"column": "state", "op": "is", "values": ["Uncovered Shortage"]}]
    look = [calls("find", text=ORDER), calls("look_at", symbol="O1")]
    task = ask(c, f"Give me a task to call about {ORDER}, and open what nothing covers", Made(
        *look, calls("ask_table", **NOTHING | {"table": "readiness", "where": where}),
        calls("propose_task", title="Call [[S1]]", words="Ask for the new day.", person="me", about="O1", due=""),
        calls("open_page", set="d1", title="Orders that nothing covers", save=False), says(CALL)))  # fmt: skip
    letter = ask(c, f"Write to {STEEL} in English", Made(
        *look, calls("write_message", to="S1", subject="Late delivery of [[M1]]", text=LETTER),
        says("Here it is, to be copied.\n\n[[m1]]")))  # fmt: skip
    runs = carried(c, look)
    out = {"makes": {k: x["asks"][-1] for k, x in (("report", report), ("alert", alert), ("task", task))}}
    out["makes"]["message"] = letter["asks"][-1]
    out["makes"]["exclude"] = ask(c, f"Exclude {BOARD}, the workshop buys it itself", Made(
        calls("propose_exclude", materials=["M1"], why="The workshop buys it itself"), says(LEAVE)))["asks"][-1]  # fmt: skip
    put = {k: "" for k in ("card", "set", "kind", "labels", "split", "title", "slicer")}
    out["makes"]["board"] = ask(c, "Put late delivery lines by supplier on my dashboard", Made(
        calls("change_dashboard", changes=[put | {"do": "put", "ready": "late", "values": []}]), says(BOARD_NOW)),
        place={"page": "overview", "board": True})["asks"][-1]  # fmt: skip
    for x in (report, alert, task):
        r = post(c, "/api/ai/do", key=x["asks"][-1]["key"], symbol="p1", yes=x is not task)
        assert r.status_code == 200, r.json()
    out["runs"] = runs
    out["did"] = [said(c.get(f"/api/ai/talks/{x['key']}"))["asks"][-1]["did"] for x in (report, alert, task)]
    out["mine"] = said(c.get("/api/ai/mine"))
    for x in out["mine"]["regulars"]:  # a day that stands still here, and goes by for whoever runs this test
        x |= {"next": x["next"] and "2026-12-02T04:00:00Z", "making": False}
    return out


def carried(c, look):
    """What it carries out on the pages: a list with its file, a message, and two forms that wait for the press."""
    ask_for = {
        "list": (f"Open the orders that {STEEL} holds and that start within 30 days, and take them as Excel", [
            step("open", "orders"), step("filter", "held_by", "S1"), step("filter", "start", "soon"),
            step("sort", "start", "up"), step("excel")]),
        "letter": (f"Open the message to {STEEL}", [
            step("open", "procurement"), step("filter", "action", "late"), step("open", "S1")]),
        "exclude": (f"Exclude {BOARD}, the customer supplies it", [step("exclude", "M1", words="Supplied by the customer")]),
        "task": (f"Give me a task about {ORDER}", [
            step("open", "O1"), step("task", "O1", "Call [[S1]]", words="Ask for the new day.", person="me")]),
    }  # fmt: skip
    title = {
        "list": "Orders held by [[S1]]",
        "letter": "Message to [[S1]]",
        "exclude": "Exclude [[M1]]",
        "task": "Task about [[O1]]",
    }
    return {
        k: ask(c, question, Made(*look, calls("do_steps", title=title[k], steps=steps), says(f"{RUNS[k]}\n\n[[g1]]")))[
            "asks"
        ][-1]
        for k, (question, steps) in ask_for.items()
    }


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
        ask(
            c,
            "What is this page for?",
            Made(calls("explain", page="MO Readiness", task="See why an order cannot start", words=[]), says(PAGE)),
            place={"page": "orders"},
        )["asks"][0],
    ]
    first = out["answers"][0]["key"]
    out |= {"list": said(c.get("/api/ai/talks"))} | made(c)
    out["people"] = said(c.get(f"/api/ai/answers/{first}/people"))
    out["waiting"] = ask(c, "What needs me today?")
    waits = Ask.objects.get(state="waiting")
    answer(take(), Made(Away("away")))
    out["failed"] = said(c.get(f"/api/ai/talks/{waits.talk.key}"))
    out["settings"] = said(c.get("/api/ai/settings"))
    out["changed"] = said(post(c, "/api/ai/settings", version=9, month=80, day=20), 409)
    mona = signed_in("mona", "assistant", engineer=True, first_name="Mona Farid")
    look = [calls("find", text=STEEL), calls("look_at", symbol="S1")]
    theirs = ask(mona, f"Who waits for {STEEL}?", Made(*look, says("One order waits for [[S1]].")))["asks"][0]["key"]
    said(post(mona, f"/api/ai/answers/{theirs}/share", to=[User.objects.get(username="ann").pk]))
    out["shared"] = {"rows": said(c.get("/api/ai/talks"))["shared"], "one": said(c.get(f"/api/ai/answers/{theirs}"))}
    Spent.objects.update(asks=20)
    out["day"] = said(c.get("/api/ai"))
    Setting.objects.update(seen_at=timezone.now() - timedelta(hours=1))
    out["off"] = said(c.get("/api/ai"))
    return out


def test_the_answers_the_panel_is_built_on_are_those_of_the_server(monkeypatch):
    out = asked(monkeypatch)
    for x in (*out["answers"], *out["makes"].values(), *out["runs"].values()):
        assert x["state"] == "done", x
    text = json.dumps(settled(out))
    keys = {k: f"00000000-0000-4000-8000-{i:012d}" for i, k in enumerate(dict.fromkeys(KEY.findall(text)))}
    now = f"{HEAD}{written(json.loads(KEY.sub(lambda m: keys[m[0]], text)))} satisfies AiAnswers;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    assert FILE.read_text(encoding="utf-8") == now, "Write the answers again: WRITE_ANSWERS=1"
