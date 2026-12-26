"""Who may do what (T117): every address with every kind of account, asked straight at the server and without the page
(I08); that a right is looked up at every request (R054); that whoever has an account today can do after this what they
could before, and nothing else (R057); and that a Super Admin stays (R055)."""

import io
import re
import subprocess
import sys
from pathlib import Path
from threading import Barrier, Thread
from unittest.mock import patch

import pytest
from django.core.exceptions import ImproperlyConfigured
from django.core.management import CommandError, call_command
from django.db import connection
from django.test import Client
from django.urls import get_resolver, path, resolve

from planning import views
from planning.models import Batch, Site, User
from planning.web import OPEN, asks, call, every_one_asks
from team import rights
from team.models import Grant
from team.rights import ENGINEER, GIVEN, NO, RIGHTS, SUPER_ADMIN, VIEWER, YES, may, one_super_admin_stays, rights_of
from tests.test_server import DAY, PASSWORD, account, fresh, more, person, post, publish, send, work  # noqa: F401

pytestmark = pytest.mark.django_db
BACKEND = Path(__file__).resolve().parent.parent
SIGNED_IN, PUBLISHES = "signed in", "may publish"  # the only two there were before

# Every address of the server: what it asked for before there were rights, and the right it asks for now. The same list
# stands in docs/tasks/T117, line by line.
ADDRESSES = {
    ("GET", "/api/me"): (OPEN, OPEN),
    ("GET", "/api/start"): (OPEN, OPEN),
    ("POST", "/api/sign-in"): (OPEN, OPEN),
    ("POST", "/api/sign-out"): (OPEN, OPEN),
    ("POST", "/api/password"): (SIGNED_IN, "read"),
    ("GET", "/api/revision"): (SIGNED_IN, "read"),
    ("GET", "/api/data"): (SIGNED_IN, "read"),
    ("POST", "/api/uploads"): (PUBLISHES, "publish"),
    ("POST", "/api/uploads/7/publish"): (PUBLISHES, "publish"),
    ("POST", "/api/uploads/7/withdraw"): (PUBLISHES, "publish"),
    ("GET", "/api/uploads/7/odd"): (PUBLISHES, "publish"),
    ("POST", "/api/uploads/7/odd/right"): (PUBLISHES, "publish"),
    ("POST", "/api/plans/7/use"): (PUBLISHES, "restore"),
    ("GET", "/api/findings"): (SIGNED_IN, "read"),
    ("GET", "/api/materials"): (SIGNED_IN, "read"),
    ("POST", "/api/materials.xlsx"): (SIGNED_IN, "export"),
    ("GET", "/api/materials/idle"): (SIGNED_IN, "read"),
    ("GET", "/api/materials/7"): (SIGNED_IN, "read"),
    ("GET", "/api/materials/7/near"): (SIGNED_IN, "read"),
    ("GET", "/api/shortages"): (SIGNED_IN, "read"),
    ("POST", "/api/shortages.xlsx"): (SIGNED_IN, "export"),
    ("GET", "/api/shortages/plans"): (SIGNED_IN, "read"),
    ("GET", "/api/shortages/plans/material"): (SIGNED_IN, "read"),
    ("POST", "/api/shortages/plans.xlsx"): (SIGNED_IN, "export"),
    ("POST", "/api/plan.xlsx"): (SIGNED_IN, "export"),
    ("GET", "/api/orders"): (SIGNED_IN, "read"),
    ("POST", "/api/orders.xlsx"): (SIGNED_IN, "export"),
    ("GET", "/api/orders/arrivals"): (SIGNED_IN, "read"),
    ("GET", "/api/orders/7"): (SIGNED_IN, "read"),
    ("GET", "/api/orders/7/map"): (SIGNED_IN, "read"),
    ("GET", "/api/orders/7/let-go"): (SIGNED_IN, "read"),
    ("GET", "/api/orders/7/from/8"): (SIGNED_IN, "read"),
    ("GET", "/api/orders/7/rescue"): (SIGNED_IN, "read"),
    ("GET", "/api/morning"): (SIGNED_IN, "read"),
    ("GET", "/api/likely"): (SIGNED_IN, "read"),
    ("POST", "/api/likely.xlsx"): (SIGNED_IN, "export"),
    ("GET", "/api/promises"): (SIGNED_IN, "read"),
    ("POST", "/api/promises/back"): (PUBLISHES, "reasons"),
    ("POST", "/api/notes/reasons"): (PUBLISHES, "reasons"),
    ("POST", "/api/notes/messages"): (PUBLISHES, "reasons"),
    ("GET", "/api/buying"): (SIGNED_IN, "read"),
    ("POST", "/api/buying.xlsx"): (SIGNED_IN, "export"),
    ("GET", "/api/buying/call"): (SIGNED_IN, "read"),
    ("GET", "/api/buying/supplier"): (SIGNED_IN, "read"),
    ("GET", "/api/buying/material/7"): (SIGNED_IN, "read"),
    ("GET", "/api/overview"): (SIGNED_IN, "read"),
    ("GET", "/api/overview/board"): (SIGNED_IN, "read"),
    ("GET", "/api/overview/orders"): (SIGNED_IN, "read"),
    ("GET", "/api/overview/weeks"): (SIGNED_IN, "read"),
    ("GET", "/api/overview/week"): (SIGNED_IN, "read"),
    ("GET", "/api/find"): (SIGNED_IN, "read"),
    ("GET", "/api/excluded"): (SIGNED_IN, "read"),
    ("POST", "/api/excluded"): (PUBLISHES, "leave_out"),
    ("POST", "/api/excluded.xlsx"): (SIGNED_IN, "export"),
    ("GET", "/api/excluded/find"): (PUBLISHES, "leave_out"),
    ("POST", "/api/excluded/look"): (PUBLISHES, "leave_out"),
    ("POST", "/api/excluded/back"): (PUBLISHES, "leave_out"),
    ("GET", "/api/pairs"): (SIGNED_IN, "read"),
    ("POST", "/api/pairs.xlsx"): (SIGNED_IN, "export"),
    ("GET", "/api/pairs/7/8"): (SIGNED_IN, "read"),
    ("POST", "/api/pairs/look"): (PUBLISHES, "deduct"),
    ("POST", "/api/pairs/approve"): (PUBLISHES, "deduct"),
    ("POST", "/api/pairs/both"): (PUBLISHES, "deduct"),
    ("POST", "/api/pairs/undo"): (PUBLISHES, "deduct"),
    ("GET", "/api/rules"): (SIGNED_IN, "read"),
    ("GET", "/api/reports"): (SIGNED_IN, "read"),
    ("POST", "/api/reports/buy.xlsx"): (SIGNED_IN, "export"),
    ("GET", "/api/reports/buy"): (SIGNED_IN, "read"),
    ("POST", "/api/reports/buy/over"): (SIGNED_IN, "read"),
    ("GET", "/api/my-reports"): (SIGNED_IN, "read"),
    ("POST", "/api/my-reports/undo"): (SIGNED_IN, "read"),
    ("POST", "/api/my-reports/original"): (SIGNED_IN, "read"),
    ("POST", "/api/my-reports/back"): (SIGNED_IN, "read"),
    ("POST", "/api/my-reports/as-everyone"): (SIGNED_IN, "read"),
    ("POST", "/api/my-reports/everyone/show"): (PUBLISHES, "accounts"),
    ("POST", "/api/my-reports/everyone/only-me"): (PUBLISHES, "accounts"),
    ("POST", "/api/my-reports/everyone/remove"): (PUBLISHES, "accounts"),
    ("POST", "/api/my-reports/everyone/back"): (PUBLISHES, "accounts"),
    ("GET", "/api/views"): (SIGNED_IN, "read"),
    ("POST", "/api/views"): (SIGNED_IN, "read"),
    ("POST", "/api/views/open"): (SIGNED_IN, "read"),
    ("POST", "/api/views/delete"): (SIGNED_IN, "read"),
    ("POST", "/api/views/rename"): (SIGNED_IN, "read"),
    ("GET", "/api/views/reports"): (SIGNED_IN, "read"),
    ("GET", "/api/ring"): (SIGNED_IN, "read"),
    ("POST", "/api/ring"): (SIGNED_IN, "read"),
    ("GET", "/api/dashboard"): (SIGNED_IN, "read"),
    ("POST", "/api/dashboard"): (SIGNED_IN, "read"),
    ("POST", "/api/dashboard/show"): (SIGNED_IN, "read"),
    ("POST", "/api/dashboard/look"): (SIGNED_IN, "read"),
    ("GET", "/api/dashboard/1"): (SIGNED_IN, "read"),
    # New with T118: before, only a command at the server could do this.
    ("GET", "/api/accounts"): (PUBLISHES, "accounts"),
    ("POST", "/api/accounts"): (PUBLISHES, "accounts"),
    ("POST", "/api/accounts/9999"): (PUBLISHES, "accounts"),
    ("POST", "/api/accounts/9999/password"): (PUBLISHES, "accounts"),
    ("POST", "/api/accounts/9999/close"): (PUBLISHES, "accounts"),
    ("POST", "/api/accounts/9999/open"): (PUBLISHES, "accounts"),
    ("POST", "/api/me/own"): (SIGNED_IN, "read"),
    ("GET", "/api/me/profile"): (SIGNED_IN, "read"),
    ("POST", "/api/me/profile"): (SIGNED_IN, "read"),
    ("POST", "/api/me/photo"): (SIGNED_IN, "read"),
    ("GET", "/api/people"): (SIGNED_IN, "read"),
    ("GET", "/api/people/7/photo"): (SIGNED_IN, "read"),
    ("GET", "/api/tasks"): (SIGNED_IN, "tasks"),
    ("POST", "/api/tasks"): (SIGNED_IN, "tasks"),
    ("GET", "/api/tasks/about"): (SIGNED_IN, "tasks"),
    ("GET", "/api/tasks/9999"): (SIGNED_IN, "tasks"),
    ("POST", "/api/tasks/9999/say"): (SIGNED_IN, "tasks"),
    ("POST", "/api/tasks/9999/hand"): (SIGNED_IN, "tasks"),
    ("POST", "/api/tasks/9999/done"): (SIGNED_IN, "tasks"),
    ("POST", "/api/tasks/9999/change"): (SIGNED_IN, "tasks"),
    ("GET", "/api/marks"): (SIGNED_IN, "read"),
    ("GET", "/api/following"): (SIGNED_IN, "read"),
    ("POST", "/api/follow"): (SIGNED_IN, "read"),
    ("GET", "/api/remarks"): (SIGNED_IN, "read"),
    ("POST", "/api/remarks"): (PUBLISHES, "reasons"),
    ("POST", "/api/remarks/9999/back"): (PUBLISHES, "reasons"),
    ("GET", "/api/notices"): (SIGNED_IN, "read"),
    ("POST", "/api/notices/read"): (SIGNED_IN, "read"),
    ("GET", "/api/activity"): (PUBLISHES, "activity"),
    ("POST", "/api/activity.xlsx"): (PUBLISHES, "activity"),
    ("GET", "/api/faults"): (PUBLISHES, "activity"),
    ("POST", "/api/faults"): (SIGNED_IN, "read"),
    ("POST", "/api/faults/9999/seen"): (PUBLISHES, "activity"),
    # New with the assistant.
    ("GET", "/api/ai"): (PUBLISHES, "assistant"),
    ("POST", "/api/ai/ask"): (PUBLISHES, "assistant"),
    ("POST", "/api/ai/stop"): (PUBLISHES, "assistant"),
    ("POST", "/api/ai/rate"): (PUBLISHES, "assistant"),
    ("GET", "/api/ai/talks/00000000-0000-4000-8000-000000000000"): (PUBLISHES, "assistant"),
    ("GET", "/api/ai/talks"): (PUBLISHES, "assistant"),
    ("POST", "/api/ai/talks/00000000-0000-4000-8000-000000000000/change"): (PUBLISHES, "assistant"),
    ("GET", "/api/ai/answers/00000000-0000-4000-8000-000000000000"): (PUBLISHES, "assistant"),
    ("GET", "/api/ai/answers/00000000-0000-4000-8000-000000000000/people"): (PUBLISHES, "assistant"),
    ("POST", "/api/ai/answers/00000000-0000-4000-8000-000000000000/share"): (PUBLISHES, "assistant"),
    ("POST", "/api/ai/do"): (PUBLISHES, "assistant"),
    ("POST", "/api/ai/ran"): (PUBLISHES, "assistant"),
    ("POST", "/api/ai/look"): (PUBLISHES, "assistant"),
    ("GET", "/api/ai/mine"): (PUBLISHES, "assistant"),
    ("POST", "/api/ai/regulars/9999"): (PUBLISHES, "assistant"),
    ("POST", "/api/replies"): (PUBLISHES, "assistant"),
    ("GET", "/api/replies/00000000-0000-4000-8000-000000000000"): (PUBLISHES, "assistant"),
    ("POST", "/api/replies/00000000-0000-4000-8000-000000000000/effect"): (PUBLISHES, "assistant"),
    ("POST", "/api/replies/00000000-0000-4000-8000-000000000000/keep"): (PUBLISHES, "reasons"),
    ("GET", "/api/ai/papers/00000000-0000-4000-8000-000000000000.xlsx"): (SIGNED_IN, "export"),
    ("GET", "/api/ai/papers/00000000-0000-4000-8000-000000000000.pdf"): (SIGNED_IN, "export"),
    ("GET", "/api/ai/papers/00000000-0000-4000-8000-000000000000.pptx"): (SIGNED_IN, "export"),
    ("GET", "/api/ai/settings"): (PUBLISHES, "accounts"),
    ("POST", "/api/ai/settings"): (PUBLISHES, "accounts"),
    ("POST", "/api/ai/voice"): (PUBLISHES, "accounts"),
    ("POST", "/api/ai/people/9999"): (PUBLISHES, "accounts"),
    ("GET", "/api/health"): (OPEN, OPEN),
    ("GET", "/api/anything-else"): (OPEN, OPEN),
}


def signed_in(name, *given, **kind) -> Client:
    """Somebody of a role, with the rights that were given to them by name."""
    user = User.objects.create_user(name, password=PASSWORD, **({"must_change": False} | kind))
    Grant.objects.bulk_create(Grant(user=user, right=r) for r in given)
    c = Client(headers={"host": "localhost"})
    assert post(c, "/api/sign-in", name=name, password=PASSWORD).status_code == 200
    return c


def turned_away(c, method, url) -> str:
    """The code of a refusal of the person. Blank: the address took them, whatever it said of what was asked."""
    r = c.get(url) if method == "GET" else post(c, url)
    code = r.json()["code"] if r["Content-Type"] == "application/json" and r.status_code in (401, 403) else ""
    assert code in ("", "sign_in", "new_password", "not_allowed") or (url, code) == ("/api/sign-in", "wrong"), (url, r)
    return "" if code == "wrong" else code


ALL = tuple(RIGHTS)
PEOPLE = {
    "a Super Admin": (SUPER_ADMIN, (), dict(is_superuser=True)),
    "an Engineer": (ENGINEER, (), dict(engineer=True)),
    "an Engineer with every right by name": (ENGINEER, ALL, dict(engineer=True)),
    "a Viewer": (VIEWER, (), {}),
    "a Viewer with files": (VIEWER, ("export",), {}),
    "a Viewer with every right by name": (VIEWER, ALL, {}),
}


# ------------------------------------------------------------ the table


def test_t117_the_table_is_the_one_of_the_paper():
    text = (BACKEND.parent / "docs" / "system.md").read_text(encoding="utf-8")
    words = {"yes": YES, "if given": GIVEN, "no": NO}
    rows = re.findall(r"^\| [^|]+ \| `(\w+)` \| ([^|]+) \| ([^|]+) \| ([^|]+) \| [^|]+ \|$", text, re.M)
    paper = {right: tuple(words[w] for w in how) for right, *how in rows}
    assert len(paper) == 13 and [*RIGHTS] == [*paper] == [*rights.REFUSED]
    assert paper == RIGHTS


def test_t117_the_pages_know_the_rights_by_the_same_names():
    text = (BACKEND.parent / "frontend" / "src" / "api" / "session.ts").read_text(encoding="utf-8")
    [line] = re.findall(r"^export type Right = (.+);$", text, re.M)
    assert re.findall(r'"(\w+)"', line) == [r for r in RIGHTS if r != "rules"]  # nobody has that one


def test_t117_every_address_with_every_kind_of_account():
    """Without a plan, so that nobody changes anything: what is refused is refused before that is looked at."""
    everyone = {name: (role, given, signed_in(name, *given, **kind)) for name, (role, given, kind) in PEOPLE.items()}
    for (method, url), (_, right) in ADDRESSES.items():
        if url in ("/api/sign-in", "/api/sign-out"):
            continue
        for name, (role, given, c) in everyone.items():
            how = YES if right == OPEN else RIGHTS[right][role]
            allowed = how == YES or (how == GIVEN and right in given)
            assert turned_away(c, method, url) == ("" if allowed else "not_allowed"), (name, method, url)


def test_i08_nobody_without_a_sign_in_or_with_a_temporary_password_gets_past_the_door():
    nobody, new = Client(headers={"host": "localhost"}), signed_in("new", is_superuser=True, must_change=True)
    out = signed_in("closed", is_superuser=True)
    User.objects.filter(username="closed").update(is_active=False)
    for (method, url), (_, right) in ADDRESSES.items():
        if right != OPEN:
            assert turned_away(nobody, method, url) == turned_away(out, method, url) == "sign_in", (method, url)
            assert turned_away(new, method, url) == ("" if url == "/api/password" else "new_password"), (method, url)


def test_r057_whoever_has_an_account_today_can_do_what_they_could_before_and_nothing_else():
    """The two kinds that there are, with what the step of the tables gave them (test_team_tables.py)."""
    chief, reader = person("chief"), person("reader", publish=False)
    assert {*Grant.objects.values_list("user__username", "right")} == {("reader", "export")}
    for (method, url), (before, _) in ADDRESSES.items():
        if url in ("/api/sign-in", "/api/sign-out"):
            continue
        assert turned_away(chief, method, url) == "", (method, url)
        assert turned_away(reader, method, url) == ("not_allowed" if before == PUBLISHES else ""), (method, url)


def test_t117_the_list_above_holds_every_address_there_is():
    named = {}
    for method, url in ADDRESSES:
        named.setdefault(resolve(url).route, {})[method] = ADDRESSES[method, url][1]
    there = {str(p.pattern): p.callback for p in get_resolver().url_patterns}
    assert there.pop("^.*$") is views.page  # no figure: the empty pages
    assert named == {route: view.asks for route, view in there.items()}
    for route, view in there.items():
        files = [right for right in view.asks.values() if right == "export"]
        # The file of the activity is for whoever may read it: a Super Admin, who has both.
        assert bool(files) == (route.endswith((".xlsx", ".pdf", ".pptx")) and route != "api/activity.xlsx"), route
    assert "rules" not in {right for asked in named.values() for right in asked.values()}  # R049


# ------------------------------------------------------------ an address that names none


def test_t117_an_address_without_a_right_or_with_an_unknown_one_stops_the_start():
    def view(request):
        return {}

    def start(callback):
        every_one_asks([path("api/x", callback)], page=views.page)

    for wrong in (call("GET")(view), view, lambda r: None):
        with pytest.raises(ImproperlyConfigured, match="names no right"):
            start(wrong)
    with pytest.raises(ImproperlyConfigured, match="Name each of them"):
        every_one_asks([get_resolver()], page=views.page)
    for wrong in (
        lambda: call("GET", right="raed"),
        lambda: call("GET", right="read", open_to_all=True),
        lambda: asks("raed", call("GET")(view)),
        lambda: asks("read", call("GET", right="publish")(view)),  # it has one: nothing takes its place
        lambda: asks("read", view),
    ):
        with pytest.raises(ImproperlyConfigured):
            wrong()
    for right in (call("GET", right="read")(view), call("GET", open_to_all=True)(view), asks("read", call("GET")(view))):  # fmt: skip
        start(right)


def test_t117_a_view_that_names_none_refuses_all_the_same(rf):
    request = rf.get("/")
    request.user = User(username="chief", is_superuser=True, must_change=False)
    r = call("GET")(lambda request: {"figure": 1})(request)
    assert r.status_code == 500 and b"figure" not in r.content


@pytest.mark.parametrize("start", ["import nexus.wsgi", "from django.core.management import call_command; call_command('migrate', skip_checks=False)"])  # fmt: skip
def test_t117_the_server_itself_does_not_start_with_one(start):
    """Where gunicorn begins, and in the step before a release, in a program of their own."""
    code = f"import os, django; django.setup(); from planning import views; {{}}; {start}"
    env = {
        "NEXUS_DEBUG": "1",
        "DJANGO_SETTINGS_MODULE": "nexus.settings",
        "POSTGRES_DB": connection.settings_dict["NAME"],
    }

    def runs(spoilt):
        return subprocess.run([sys.executable, "-c", code.format(spoilt)], cwd=BACKEND, env=env, capture_output=True, text=True)  # fmt: skip

    r = runs("views.data.asks = {'GET': None}")
    assert r.returncode and "“api/data” names no right" in r.stderr, r.stderr[-500:]
    if "wsgi" in start:
        assert not (r := runs("pass")).returncode, r.stderr[-500:]


# ------------------------------------------------------------ at every request (R054)


def test_r054_a_right_that_is_taken_away_ends_with_the_next_press_and_the_answer_says_so():
    publish(person("chief"))
    c = signed_in("reader", "export")
    take = dict(revision=1, months=6, rows=[1], shown="")
    assert post(c, "/api/shortages.xlsx", **take).status_code == 200
    Grant.objects.all().delete()
    r = post(c, "/api/shortages.xlsx", **take)
    assert (r.status_code, r.json()) == (403, {"code": "not_allowed", "message": "Your account cannot take Excel files."})  # fmt: skip
    assert c.get("/api/me").json()["rights"] == ["read", "tasks"] and c.get("/api/data").status_code == 200
    Grant.objects.create(user=User.objects.get(username="reader"), right="export")
    assert post(c, "/api/shortages.xlsx", **take).status_code == 200


def test_r054_a_role_that_is_lowered_counts_at_once_in_a_session_that_is_open():
    c = person("chief")
    first = publish(c)
    publish(c, more(9))
    assert post(c, f"/api/plans/{first.pk}/use", revision=2).status_code == 200
    for role in dict(engineer=True), dict(engineer=False):
        User.objects.update(is_superuser=False, **role)
        assert post(c, f"/api/plans/{first.pk}/use", revision=3).json()["message"] == rights.REFUSED["restore"]
        assert send(c, more(3)).json()["message"] == rights.REFUSED["publish"]
        assert c.get("/api/findings?upload=1").json()["message"] == rights.REFUSED["publish"]
        assert c.get("/api/data").json()["upload"] is None
        assert c.get("/api/me").json()["user"]["mayPublish"] is False
    assert Batch.objects.count() == 2 and Site.objects.get().revision == 3


def test_r066_an_engineer_writes_reasons_and_publishes_when_it_was_given_and_a_viewer_never_does():
    plain, chosen = signed_in("plain", engineer=True), signed_in("chosen", "publish", engineer=True)
    viewer = signed_in("viewer", "publish")
    for c, writes, uploads in ((plain, True, False), (chosen, True, True), (viewer, False, False)):
        assert (turned_away(c, "POST", "/api/notes/reasons") == "") is writes
        assert (turned_away(c, "POST", "/api/uploads") == "") is uploads
        assert c.get("/api/me").json()["user"]["mayPublish"] is uploads
    batch = publish(chosen)
    assert batch.uploaded_by.username == "chosen" and Site.objects.get().active_id == batch.pk
    assert turned_away(chosen, "POST", f"/api/plans/{batch.pk}/use") == "not_allowed"  # another right


# ------------------------------------------------------------ what the page is told


@pytest.mark.parametrize(
    ("kind", "given", "told"),
    [
        (dict(is_superuser=True), (), [r for r in RIGHTS if r != "rules"]),
        (dict(engineer=True), ("publish",), ["read", "tasks", "export", "reasons", "publish"]),
        ({}, ("export", "publish", "of-a-later-version"), ["read", "tasks", "export"]),
        ({}, (), ["read", "tasks"]),
    ],
    ids=["a Super Admin", "an Engineer", "a Viewer of today", "a new Viewer"],
)
def test_t117_the_page_is_told_what_this_person_may_do(kind, given, told):
    c = signed_in("ann", *given, **kind)
    assert c.get("/api/me").json()["rights"] == told
    user = User.objects.get()
    assert [r for r in RIGHTS if may(user, r)] == told == rights_of(user)
    User.objects.update(is_active=False)
    assert c.get("/api/me").json()["rights"] == [] == Client().get("/api/me").json()["rights"]
    with pytest.raises(ImproperlyConfigured):
        may(user, "raed")


# ------------------------------------------------------------ a Super Admin stays (R055)


def test_r055_the_last_open_super_admin_is_neither_closed_nor_lowered_at_the_server():
    account("ann", "--super-admin")
    was = User.objects.values().get()
    with pytest.raises(CommandError, match="last Super Admin"):
        call_command("account", "ann", "--close")
    with pytest.raises(CommandError, match="last Super Admin"):
        account("ann", "--may-not-publish", password="Another-Word-2031")
    assert User.objects.values().get() == was  # nor is the password another one
    account("ben", "--super-admin")
    call_command("account", "ben", "--close")
    with pytest.raises(CommandError, match="last Super Admin"):  # one who is closed does not count
        call_command("account", "ann", "--close")
    account("ben")  # a new password opens it again, and ben is a Super Admin as before
    call_command("account", "ann", "--close")
    assert [*User.objects.filter(is_active=True, is_superuser=True).values_list("username", flat=True)] == ["ben"]


def test_r055_where_there_is_no_super_admin_yet_an_account_can_be_made_and_closed():
    account("sara")
    call_command("account", "sara", "--close")
    assert not User.objects.get().is_active


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("how", ["--close", "--may-not-publish"])
def test_r055_two_who_close_or_lower_each_other_in_the_same_moment_leave_one(how):
    """Two connections, each with its own account. Without the lock both see the other one and both go."""
    account("ann", "--super-admin")
    account("ben", "--super-admin")
    said, both, real = [], Barrier(2), User.save

    def save(user, **more_):  # both have looked by now, or one of them waits for the lock
        real(user, **more_)
        try:
            both.wait(0.5)
        except Exception:  # the other one waits, as it should
            both.reset()

    def go(name):
        try:
            call_command("account", name, how, stdout=io.StringIO())
            said.append("done")
        except CommandError as e:
            said.append(str(e))
        finally:
            connection.close()

    with patch.object(User, "save", save), patch("sys.stdin.readline", lambda: "A-Second-Word-2031\n"):
        two = [Thread(target=go, args=(name,)) for name in ("ann", "ben")]
        for t in two:
            t.start()
        for t in two:
            t.join(20)
    assert sorted(said)[1] == "done" and "last Super Admin" in sorted(said)[0], said
    assert User.objects.filter(is_active=True, is_superuser=True).count() == 1


def test_r055_whoever_writes_in_here_is_undone_with_it():
    a = User.objects.create(username="ann", is_superuser=True)

    class Last(Exception):
        pass

    with pytest.raises(Last), one_super_admin_stays(Last()):
        User.objects.filter(pk=a.pk).update(is_superuser=False, engineer=True)
        Grant.objects.create(user=a, right="export")
    assert may(User.objects.get(), "accounts") and not Grant.objects.exists()


def test_t117_a_new_password_at_the_server_gives_back_no_right_that_was_taken_meanwhile():
    account("ann", "--super-admin")
    account("ben", "--super-admin")
    real = sys.stdin

    class Slow(io.StringIO):
        def readline(self, *_):  # somebody types the password, and meanwhile the role is lowered
            User.objects.filter(username="ben").update(is_superuser=False)
            return "Another-Word-2031\n"

    try:
        sys.stdin = Slow()
        call_command("account", "ben", stdout=io.StringIO())
    finally:
        sys.stdin = real
    assert User.objects.get(username="ben").is_superuser is False


def test_t117_the_server_says_of_an_account_what_it_may():
    account("keeper", "--super-admin")
    new, said = account("sara")
    assert "only reads, without Excel files" in said  # a new Viewer: files only by name
    Grant.objects.create(user=new, right="export")
    assert "reads and takes Excel files" in account("sara", password="Another-Word-2031")[1]
