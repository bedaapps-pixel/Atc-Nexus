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

from planning.models import SignInTry
from team import faults
from tests.test_accounts import as_is, made, new, png, sign_in
from tests.test_answers import written
from tests.test_rights import signed_in
from tests.test_server import fresh, post, publish  # noqa: F401

pytestmark = pytest.mark.django_db
FILE = Path(__file__).parents[2] / "frontend/src/made/team.ts"
MOMENT = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z")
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
    """The same whenever it is written: the moments keep their order, a minute apart, and the password is nobody's."""
    text = json.dumps(value)
    moments = {m: FIRST + timedelta(minutes=i) for i, m in enumerate(sorted({*MOMENT.findall(text)}))}
    text = MOMENT.sub(lambda m: f"{moments[m[0]]:%Y-%m-%dT%H:%M:%SZ}", text)
    text = re.sub(r'"password": "[^"]+"', '"password": "Made-Up-Word-0000"', text)
    return json.loads(re.sub(r'"photo": \d+', '"photo": 1', text))


def said(r, status=200):
    assert r.status_code == status, r.content
    return r.json() if status == 200 else {"status": status, "body": r.json()}


def asked():
    counted_anew()
    c = signed_in("ann", is_superuser=True, first_name="Ann Planner")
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
    return out


def test_t120_the_answers_the_pages_of_the_team_are_built_on_are_those_of_the_server(settings):
    settings.VERSION = "3f9c2a1"
    now = f"{HEAD}{written(settled(asked()))} satisfies TeamAnswers;\n"
    if os.environ.get("WRITE_ANSWERS"):
        FILE.write_text(now, encoding="utf-8")
    kept = FILE.read_text(encoding="utf-8") if FILE.exists() else ""
    differ = [line for line in now.splitlines() if line not in set(kept.splitlines())]
    assert now == kept, f"The answers changed. Write {FILE.name} again (see the top of this file). First: {differ[:3]}"
