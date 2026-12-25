"""The real answers about the team, kept beside the pages as those of the plan are (test_answers.py): the accounts, the
activity, the errors that happened. Whoever changes one writes the file again:

    WRITE_ANSWERS=1 python -m pytest tests/test_team_answers.py
"""

import json
import os
import re
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from django.apps import apps
from django.core.management.color import no_style
from django.db import connection

from planning.models import Event, SignInTry, User
from team import faults
from team.models import Task
from tests.test_accounts import as_is, made, new, png, sign_in
from tests.test_answers import written
from tests.test_rights import signed_in
from tests.test_server import fresh, post, publish  # noqa: F401

pytestmark = pytest.mark.django_db
FILE = Path(__file__).parents[2] / "frontend/src/made/team.ts"
MOMENT = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z")
FIRST = datetime(2026, 12, 21, 6, tzinfo=UTC)
HEAD = """/**
 * What the server really answers about the team. Written by backend/tests/test_team_answers.py and never by hand:
 *
 *   cd backend && WRITE_ANSWERS=1 python -m pytest tests/test_team_answers.py
 */
import type { TeamAnswers } from "./shape";

export const teamAnswers = """


def counted_anew():
    """The numbers begin at 1, whatever ran before."""
    tables = [*apps.get_app_config("team").get_models(), *apps.get_app_config("planning").get_models()]
    with connection.cursor() as c:
        for line in connection.ops.sequence_reset_sql(no_style(), tables):
            c.execute(line)


def settled(value):
    """The same whenever it is written: the moments that no test has set keep their order, a minute apart, and the password is nobody's."""
    text = json.dumps(value)
    moments = {m: FIRST + timedelta(minutes=i) for i, m in enumerate(sorted({*MOMENT.findall(text)}))}
    text = MOMENT.sub(lambda m: f"{moments[m[0]]:%Y-%m-%dT%H:%M:%SZ}", text)
    text = re.sub(r'"password": "[^"]+"', '"password": "Made-Up-Word-0000"', text)
    return json.loads(re.sub(r'"photo": \d+', '"photo": 1', text))


def said(r, status=200):
    assert r.status_code == status, r.content
    return r.json() if status == 200 else {"status": status, "body": r.json()}


def asked(clock):
    counted_anew()
    c = signed_in("ann", is_superuser=True, first_name="Ann Planner")
    # Two writes of one sign-in: whether they fall into one thousandth of a second is chance, and moves every moment after.
    User.objects.filter(username="ann").update(last_login=Event.objects.get(what="signed_in").at)
    out = {"start": said(c.get("/api/accounts"))}
    omar, _ = made(c, "omar", "engineer", fullName="Omar Planner", position="Planner")
    rana, _ = made(c, "rana", given=["export"], fullName="Rana Reader")
    faisal, _ = made(c, "faisal", "engineer", fullName="Faisal Al-Harbi", department="Supply chain")
    sami, _ = made(c, "sami", fullName="Sami Long-Gone")
    out["photo"] = said(c.post("/api/me/photo", png(), content_type="image/png"))
    out["made"] = said(post(c, "/api/accounts", **new("huda", fullName="Huda Viewer")))
    out["password"] = said(post(c, f"/api/accounts/{rana['id']}/password", version=rana["version"], key=new()["key"]))
    out["changed"] = said(post(c, f"/api/accounts/{faisal['id']}", **as_is(faisal, role="viewer", given=["export"])))
    out["closed"] = said(post(c, f"/api/accounts/{sami['id']}/close", version=sami["version"]))
    out["accounts"] = said(c.get("/api/accounts"))
    out["people"] = said(c.get("/api/people"))
    out["profile"] = said(c.get("/api/me/profile"))
    chief = next(a for a in out["accounts"]["accounts"] if a["name"] == "ann")
    out["refusals"] = {
        "last": said(post(c, f"/api/accounts/{chief['id']}/close", version=chief["version"]), 409),
        "changed": said(post(c, f"/api/accounts/{omar['id']}/close", version=omar["version"] + 1), 409),
        "taken": said(post(c, "/api/accounts", **new("omar", fullName="Another Omar")), 409),
        "email": said(post(c, "/api/accounts", **new("nora", email="no address")), 400),
    }
    publish(c)
    sign_in("omar", "not-the-password")
    SignInTry.objects.all().delete()
    post(c, "/api/activity.xlsx", kind="accounts", shown="Accounts")
    out["activity"] = said(c.get("/api/activity"))
    for _ in range(3):
        faults.keep("/api/orders · planning/views.py:120", "KeyError")
    looked = faults.keep("worker · planning/jobs.py:88", "MemoryError")
    out["seen"] = said(post(c, f"/api/faults/{looked}/seen", count=1))
    faults.keep("page /plan · index-4f2a.js:1:2048", "TypeError")
    out["faults"] = said(c.get("/api/faults"))
    out["tasks"] = tasks(c, omar["id"], chief["id"], clock)
    return out


def tasks(c, omar, ann, clock):
    """One about each kind of thing, one about nothing; handed over, written on, changed, completed; and what is
    refused. The clock is set, so that the days are what they are."""

    def give(title, who, about=None, **more):
        about = about and dict(zip(("kind", "key"), about, strict=True))
        press = {"words": "", "due": None, "key": new()["key"]} | more
        return said(post(c, "/api/tasks", title=title, who=who, about=about, **press))

    def do(t, what, **more):
        return said(post(c, f"/api/tasks/{t['id']}/{what}", version=t["version"], **more))

    clock.set(10)
    order = give("Why does it wait?", omar, ("order", "P/MO/00002"), words="Ask the supplier.", due="2026-12-24")
    clock.set(11)
    order = do(order, "change", title="Why does it still wait?", words="Ask the supplier once more.", due="2026-12-28")
    clock.set(13)
    order = do(order, "hand", who=ann)
    clock.set(14)
    order = do(order, "say", words="They send it on Sunday.", key=new()["key"])
    clock.set(15)
    give("Count it in the store", omar, ("material", "RM-01|KG"))
    clock.set(16)
    give("Ask for a day", ann, ("supplier", "supplier:Test Vendor"))
    give("Has it left?", ann, ("delivery", "TEST/IN/01|RM-01|KG"), due="2026-12-18")
    give("Read it with the store", ann, ("report", "readiness"))
    plain = give("Order new labels", ann)
    clock.set(19)
    plain = do(plain, "done")
    clock.set(21)
    # As for an order that is not in the plan of today.
    Task.objects.filter(pk=order["id"]).update(about="P/MO/00001")
    gone = said(c.get(f"/api/tasks/{order['id']}"))
    Task.objects.filter(pk=order["id"]).update(about="P/MO/00002")
    old = order | {"version": 1}
    return {
        "mine": said(c.get("/api/tasks", {"view": "mine"})),
        "team": said(c.get("/api/tasks", {"view": "team"})),
        "done": said(c.get("/api/tasks", {"view": "done"})),
        "about": said(c.get("/api/tasks/about", {"kind": "order", "key": "P/MO/00002"})),
        "one": [said(c.get(f"/api/tasks/{pk}")) for pk in Task.objects.order_by("pk").values_list("pk", flat=True)],
        "gone": gone,
        "completed": plain,
        "refusals": {
            "changed": said(post(c, f"/api/tasks/{old['id']}/hand", version=1, who=omar), 409),
            "done": said(post(c, f"/api/tasks/{plain['id']}/done", version=plain["version"]), 409),
            "same_person": said(post(c, f"/api/tasks/{order['id']}/hand", version=order["version"], who=ann), 409),
            "handTo": said(post(c, f"/api/accounts/{omar}/close", version=1), 409),
        },
    }


def test_t120_the_answers_the_pages_of_the_team_are_built_on_are_those_of_the_server(settings, clock):
    settings.VERSION = "3f9c2a1"
    now = f"{HEAD}{written(settled(asked(clock)))} satisfies TeamAnswers;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    kept = FILE.read_text(encoding="utf-8") if FILE.exists() else ""
    differ = [line for line in now.splitlines() if line not in set(kept.splitlines())]
    assert now == kept, f"The answers changed. Write {FILE.name} again (see the top of this file). First: {differ[:3]}"
