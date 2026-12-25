"""Accounts, made, changed and closed in the application (T118): each step with its line in the activity, done and
refused; two people in the same moment, a press that comes twice, and whoever asks without the page."""

import io
import json
import struct
import uuid
import zlib
from base64 import b64decode
from datetime import timedelta
from threading import Barrier, Thread
from unittest.mock import patch

import pytest
from django.contrib.sessions.models import Session
from django.core.management import CommandError, call_command
from django.db import connection
from django.test import Client
from django.utils import timezone

from planning.models import Event, SignInTry, User
from planning.web import REFUSED_MOST
from team import accounts as of_accounts
from team.models import Grant, Photo, Profile
from team.pictures import NoPicture, picture
from team.rights import may
from tests.test_rights import signed_in
from tests.test_server import PASSWORD, account, fresh, post  # noqa: F401

pytestmark = pytest.mark.django_db

# What a browser makes of a drawing of 256 by 256.
JPEG = b64decode(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeX"
    "BkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAEA"
    "AQADASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAAAAcF/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABYBAQEBAAAAAAAAAAAAAAAAAAADBf"
    "/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AMwBNkgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKmAo1gAAAAAAAAAAAAAEsATZIAAAAAAAAA"
    "AAAACpgKNYAAAAAAAAAAAAABLAE2SAAAAAAAAAAAAAAqYCjWAAAAAAAAAAAAAASwBNkgAAAAAAAAAAAAAKmAo1gAAAAAAAAAAAAAEsATZIAAAA"
    "AAAAAAAAACpgKNYAAAAAAAAAAAAABLAE2SAAAAAAAAAAAAAAqYCjWAAAAAAAAAAAAAASwBNkgAAAAAAAAAAAAAKmAo1gAAAAAAAAAAAAAEsATZ"
    "IAAAAAAAAAAAAACpgKNYAAAAAAAAAAAAABLAE2SAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//9k="
)
WEBP = b64decode(
    "UklGRlgBAABXRUJQVlA4WAoAAAAQAAAA/wAA/wAAQUxQSBoAAAABDzD/ERGCSICE/6M1m4xE9H8CSMf/6X/BDVZQOCAYAQAA0BQAnQEqAAEAAT"
    "7RaK9RqCYkIqQoAQAaCWdu4XYA+cAHqKAoAZskXLIKGyRcsgobJFy4gbCSLlkFDZIuWQUNki5uF+J7VarVarVarRF/WZcmGAsnhWMeer6frAzY"
    "pkmsk4viEeswsnnF/sox56vp+sDNimT/iDy+IR7Jzn8IHjI1+g9X0/jR5Xv+fMxVg4kEgkEgkEgj90sEGwM2SLlkFDZIuWQUNki5ZBQ2SLljcA"
    "D+/vRf9V/sC//yc0Tpk9c/rmAXd5MJ4LvJhPBd5MI+B7A44h4luNkdj3/W3oJAd9RPvw+pI/3/6qxTWi6FHv1W5fZh7qtigM+/fbB9vipVd+d1"
    "EjNMDktBPWd9pFqY2kAB+MKIIAAAAA=="
)


def png(side=256, *more, end=b""):
    def part(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))

    rows = b"".join(b"\0" + b"\0\x80\0" * side for _ in range(side))
    head = part(b"IHDR", struct.pack(">IIBBBBB", side, side, 8, 2, 0, 0, 0))
    more = b"".join(part(*m) for m in more)
    return b"\x89PNG\r\n\x1a\n" + head + more + part(b"IDAT", zlib.compress(rows)) + part(b"IEND", b"") + end


def chief(name="chief"):
    return signed_in(name, is_superuser=True, first_name=name.title())


def new(name="omar", role="viewer", given=(), key=None, **more):
    return {
        "name": name, "fullName": name.title(), "role": role, "given": [*given], "position": "", "department": "",
        "email": "", "key": str(key or uuid.uuid4()),
    } | more  # fmt: skip


def made(c, *a, **k):
    r = post(c, "/api/accounts", **new(*a, **k))
    assert r.status_code == 200, r.content
    return r.json()["account"], r.json()["password"]


def as_is(a, **more):
    """What the page sends when only `more` was changed."""
    return {k: a[k] for k in ("version", "role", "given", "fullName", "position", "department", "email")} | more


def lines(*what):
    """Who, whom and with which result; of a refusal also why."""
    rows = Event.objects.filter(what__in=what).order_by("pk")
    return [(e.who, e.what, e.target, e.result, *([e.detail["why"]] if e.result == "refused" else [])) for e in rows]


def refused(r, status, code):
    assert (r.status_code, r.json()["code"]) == (status, code), r.content
    return r.json()


def sign_in(name, password):
    c = Client(headers={"host": "localhost"})
    return c, post(c, "/api/sign-in", name=name, password=password)


def at_once(*does):
    """Each in a connection of its own, all let go in the same moment."""
    said, go = [None] * len(does), Barrier(len(does))

    def one(i, do):
        try:
            go.wait(10)
            said[i] = do()
        finally:
            connection.close()

    threads = [Thread(target=one, args=x) for x in enumerate(does)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(60)
    return said


# ------------------------------------------------------------ making one


def test_t118_a_new_account_signs_in_once_with_its_temporary_password_and_chooses_its_own():
    c = chief()
    a, password = made(c, "omar", "engineer", fullName="  Omar   Planner ", position="Planner", department="Planning")
    assert (a["name"], a["fullName"], a["role"], a["given"]) == ("omar", "Omar Planner", "engineer", [])
    assert (a["state"], a["lastSignIn"], a["position"], a["version"]) == ("waits", None, "Planner", 1)
    o, r = sign_in("omar", password)
    assert r.status_code == 200 and r.json()["user"]["mustChange"]
    refused(o.get("/api/people"), 403, "new_password")
    assert post(o, "/api/password", old=password, new="One-of-my-own-31").status_code == 200
    assert o.get("/api/people").status_code == 200
    [row] = [x for x in c.get("/api/accounts").json()["accounts"] if x["name"] == "omar"]
    assert row["state"] == "open" and row["lastSignIn"]
    assert lines("account_made") == [("chief", "account_made", "Omar Planner", "done")]
    e = Event.objects.get(what="account_made")
    assert (e.kind, e.ref, e.detail) == ("accounts", str(a["id"]), {"name": "omar", "role": "engineer", "given": []})


def test_r057_a_new_account_takes_no_files_until_it_is_given_that_by_name():
    c = chief()
    a, _ = made(c, "lena")
    assert Grant.objects.count() == 0 and a["given"] == []
    b, _ = made(c, "sami", given=["export"])
    [g] = Grant.objects.all()
    assert (g.user_id, g.right, g.by.username) == (b["id"], "export", "chief") and b["given"] == ["export"]


@pytest.mark.parametrize(
    ("wrong", "code"),
    [
        (dict(name=""), "name"),
        (dict(name="two words"), "name"),
        (dict(name="nexus"), "name"),  # what the worker does stands under that name
        (dict(name="..."), "name"),
        (dict(name="x" * 61), "name"),
        (dict(name=7), "name"),
        (dict(fullName=" "), "fullName"),
        (dict(fullName="x" * 101), "fullName"),
        (dict(position=["x"]), "bad_request"),
        (dict(email="not an address"), "email"),
        (dict(role="owner"), "bad_request"),
        (dict(given=["publish"]), "given"),  # a Viewer can never have it (R053)
        (dict(given=["read"]), "given"),  # that comes with the role
        (dict(given=["of-a-later-version"]), "given"),
        (dict(given="export"), "bad_request"),
        (dict(role="super_admin", given=["export"]), "given"),
        (dict(key="x"), "bad_request"),
        (dict(key=None), "bad_request"),
    ],
)
def test_t118_what_cannot_be_an_account_is_refused_and_nobody_is_there(wrong, code):
    c = chief()
    refused(post(c, "/api/accounts", **(new() | wrong)), 400, code)
    assert User.objects.count() == 1 and not Grant.objects.exists()
    [line] = lines("account_made")
    assert line[3:] == ("refused", code)


def test_t118_the_same_name_is_not_taken_twice_however_it_is_written():
    c = chief()
    made(c, "omar")
    said = refused(post(c, "/api/accounts", **new("OMAR", fullName="Another")), 409, "name")
    assert "“omar”" in said["message"] and User.objects.count() == 2
    assert User.objects.get(username="omar").first_name == "Omar"


def test_t118_one_press_sent_twice_makes_one_account_and_tells_the_same_password():
    c, key = chief(), uuid.uuid4()
    a, password = made(c, "omar", key=key)
    b, again = made(c, "omar", key=key)
    assert (a, password) == (b, again) and User.objects.count() == 2 and len(lines("account_made")) == 1
    assert sign_in("omar", password)[1].status_code == 200
    # Another press is another person who wants that name, and once it has its own password nobody is told one.
    refused(post(c, "/api/accounts", **new("omar")), 409, "name")
    User.objects.filter(username="omar").update(must_change=False)
    refused(post(c, "/api/accounts", **new("omar", key=key)), 409, "name")


@pytest.mark.django_db(transaction=True)
def test_t118_one_press_that_arrives_twice_in_the_same_moment_makes_one_account():
    c, data = chief(), new("omar", given=["export"])
    other = Client(headers={"host": "localhost"})
    other.cookies = c.cookies
    two = at_once(lambda: post(c, "/api/accounts", **data), lambda: post(other, "/api/accounts", **data))
    assert [r.status_code for r in two] == [200, 200], [r.content for r in two]
    assert two[0].json() == two[1].json() and User.objects.count() == 2
    assert Grant.objects.count() == 1 and len(lines("account_made")) == 1


def test_t118_thirty_accounts_and_passwords_in_an_hour_are_the_most(monkeypatch):
    monkeypatch.setattr(of_accounts, "MADE_MOST", 2)
    c = chief()
    a, _ = made(c, "omar")
    r = post(c, f"/api/accounts/{a['id']}/password", version=a["version"], key=str(uuid.uuid4()))
    assert r.status_code == 200
    refused(post(c, "/api/accounts", **new("lena")), 429, "too_many")
    refused(post(c, f"/api/accounts/{a['id']}/password", version=2, key=str(uuid.uuid4())), 429, "too_many")
    assert post(chief("second"), "/api/accounts", **new("lena")).status_code == 200  # somebody else has their own
    assert User.objects.count() == 4


# ------------------------------------------------------------ changing one


def test_t118_role_and_rights_are_written_down_as_they_were_and_as_they_are():
    c = chief()
    a, _ = made(c, "omar", given=["export"])
    r = post(c, f"/api/accounts/{a['id']}", **as_is(a, role="engineer", given=[], department="Planning"))
    b = r.json()["account"]
    assert (b["role"], b["given"], b["department"], b["version"]) == ("engineer", [], "Planning", 2)
    assert not Grant.objects.exists() and User.objects.get(username="omar").engineer
    e, f = Event.objects.filter(what__in=("rights_changed", "account_changed")).order_by("pk")
    assert (e.what, e.detail) == ("account_changed", {"name": "omar", "department": ["", "Planning"]})
    before, after = {"role": "viewer", "given": ["export"]}, {"role": "engineer", "given": []}
    assert (f.what, f.kind, f.detail) == (
        "rights_changed",
        "rights",
        {"name": "omar", "before": before, "after": after},
    )
    r = post(c, f"/api/accounts/{a['id']}", **as_is(b, email="o@example.org"))
    assert Event.objects.latest("pk").detail == {"name": "omar", "email": True}  # that it is another, and not which


def test_t118_two_people_change_one_account_and_the_second_sees_what_the_first_did():
    one, two = chief("ann"), chief("ben")
    a, _ = made(one, "omar")
    assert post(one, f"/api/accounts/{a['id']}", **as_is(a, given=["export"])).status_code == 200
    said = refused(post(two, f"/api/accounts/{a['id']}", **as_is(a, role="engineer")), 409, "changed")
    assert said["account"]["given"] == ["export"] and said["account"]["version"] == 2
    assert User.objects.get(username="omar").engineer is False
    assert lines("rights_changed")[-1] == ("ben", "rights_changed", "Omar", "refused", "changed")
    refused(post(two, "/api/accounts/9999", **as_is(a)), 404, "gone")


@pytest.mark.django_db(transaction=True)
def test_t118_two_people_change_one_account_in_the_same_moment_and_one_of_them_is_told():
    one, two = chief("ann"), chief("ben")
    a, _ = made(one, "omar")
    said = at_once(
        lambda: post(one, f"/api/accounts/{a['id']}", **as_is(a, given=["export"])),
        lambda: post(two, f"/api/accounts/{a['id']}", **as_is(a, role="engineer")),
    )
    assert sorted(r.status_code for r in said) == [200, 409]
    assert Profile.objects.get(user=a["id"]).version == 2 and len(lines("rights_changed")) == 2


def test_r054_a_lowered_role_and_a_new_password_end_the_sessions_and_a_right_ends_with_the_next_press():
    c = chief()
    a, first = made(c, "omar", "engineer")
    User.objects.filter(pk=a["id"]).update(must_change=False)
    o = sign_in("omar", first)[0]
    mine = Session.objects.count()
    b = post(c, f"/api/accounts/{a['id']}", **as_is(a, role="viewer", given=["export"])).json()["account"]
    refused(o.get("/api/people"), 401, "sign_in")
    assert Session.objects.count() == mine - 1 and c.get("/api/accounts").status_code == 200  # nobody else's

    o = sign_in("omar", first)[0]
    d = post(c, f"/api/accounts/{a['id']}", **as_is(b, given=[])).json()["account"]
    assert o.get("/api/me").json()["rights"] == ["read", "tasks"]  # still signed in
    r = post(c, f"/api/accounts/{a['id']}/password", version=d["version"], key=str(uuid.uuid4())).json()
    refused(o.get("/api/people"), 401, "sign_in")
    assert r["password"] != first and r["account"]["state"] == "waits"
    assert sign_in("omar", first)[1].status_code == 401
    o, again = sign_in("omar", r["password"])
    assert again.json()["user"]["mustChange"]


def test_t118_a_new_password_forgets_the_tries_and_the_browsers_and_is_told_once():
    c, key = chief(), str(uuid.uuid4())
    a, first = made(c, "omar")
    o = sign_in("omar", first)[0]
    for _ in range(3):
        SignInTry.objects.create(name="omar", address="203.0.113.9")
    url = f"/api/accounts/{a['id']}/password"
    r = post(c, url, version=1, key=key).json()
    assert not SignInTry.objects.exists() and r["account"]["version"] == 2
    assert post(c, url, version=1, key=key).json() == r  # the second of two presses
    assert len(lines("password_given")) == 1
    refused(post(c, url, version=1, key=str(uuid.uuid4())), 409, "changed")
    from planning import door

    request = o.get("/api/me").wsgi_request
    assert not door.known(request, User.objects.get(username="omar"))
    refused(post(c, "/api/accounts/9999/password", version=1, key=key), 404, "gone")


def test_t118_ones_own_password_is_changed_with_the_one_that_one_has():
    c = chief()
    me = User.objects.get()
    refused(post(c, f"/api/accounts/{me.pk}/password", version=0, key=str(uuid.uuid4())), 400, "own")
    assert lines("password_given") == [("chief", "password_given", "Chief", "refused", "own")]
    assert c.get("/api/accounts").status_code == 200


# ------------------------------------------------------------ closing one


def test_r056_closed_is_signed_out_at_once_and_the_name_stays():
    c = chief()
    a, password = made(c, "omar", given=["export"])
    o = sign_in("omar", password)[0]
    b = post(c, f"/api/accounts/{a['id']}/close", version=a["version"]).json()["account"]
    assert b["state"] == "closed" and o.get("/api/me").json()["user"] is None
    assert sign_in("omar", password)[1].status_code == 401
    assert [p["fullName"] for p in c.get("/api/people").json()["people"]] == ["Chief"]
    assert "Omar" in [x["fullName"] for x in c.get("/api/accounts").json()["accounts"]]
    refused(post(c, f"/api/accounts/{a['id']}/close", version=b["version"]), 409, "closed")
    refused(post(c, f"/api/accounts/{a['id']}/password", version=b["version"], key=str(uuid.uuid4())), 409, "closed")

    d = post(c, f"/api/accounts/{a['id']}/open", version=b["version"]).json()["account"]
    assert d["state"] == "waits" and d["given"] == ["export"]
    assert o.get("/api/me").json()["user"] is None  # a session of before does not come back
    assert sign_in("omar", password)[1].status_code == 200
    refused(post(c, f"/api/accounts/{a['id']}/open", version=d["version"]), 409, "open")
    assert lines("account_closed", "account_opened") == [
        ("chief", "account_closed", "Omar", "done"),
        ("chief", "account_closed", "Omar", "refused", "closed"),
        ("chief", "account_opened", "Omar", "done"),
        ("chief", "account_opened", "Omar", "refused", "open"),
    ]


def test_r055_the_last_super_admin_is_neither_closed_nor_lowered_and_the_page_knows_it_before():
    c = chief()
    [me] = c.get("/api/accounts").json()["accounts"]
    assert me["last"] is True and me["version"] == 0
    refused(post(c, f"/api/accounts/{me['id']}/close", version=0), 409, "last")
    refused(post(c, f"/api/accounts/{me['id']}", **as_is(me, role="viewer", fullName="Else")), 409, "last")
    assert User.objects.get().first_name == "Chief" and User.objects.get().is_superuser  # nothing of it happened
    assert c.get("/api/accounts").status_code == 200
    assert lines("account_closed", "rights_changed") == [
        ("chief", "account_closed", "Chief", "refused", "last"),
        ("chief", "rights_changed", "Chief", "refused", "last"),
    ]
    made(c, "omar", "super_admin")
    assert {x["last"] for x in c.get("/api/accounts").json()["accounts"]} == {False}


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("how", ["close", "lower"])
def test_r055_two_super_admins_who_close_or_lower_each_other_at_once_leave_one(how):
    a, b = chief("ann"), chief("ben")
    of = {x["name"]: x for x in a.get("/api/accounts").json()["accounts"]}

    def do(c, whom):
        url = f"/api/accounts/{of[whom]['id']}"
        if how == "close":
            return lambda: post(c, f"{url}/close", version=0)
        return lambda: post(c, url, **as_is(of[whom], role="viewer"))

    said = at_once(do(a, "ben"), do(b, "ann"))
    assert sorted(r.status_code for r in said)[0] == 200, [r.content for r in said]
    assert sorted(r.status_code for r in said)[1] in (401, 403)  # who was closed or lowered does nothing any more
    assert User.objects.filter(is_active=True, is_superuser=True).count() == 1


# ------------------------------------------------------------ by whom, and what is told


def test_i08_whoever_is_no_super_admin_is_refused_at_every_address_and_that_is_written_down():
    c = chief()
    a, _ = made(c, "omar")
    for role, kind in (("engineer", dict(engineer=True)), ("viewer", {})):
        o = signed_in(role, **kind)
        said = "Your account cannot change accounts."
        assert refused(o.get("/api/accounts"), 403, "not_allowed")["message"] == said
        refused(post(o, "/api/accounts", **new("mine", "super_admin")), 403, "not_allowed")
        for end in ("", "/password", "/close", "/open"):
            refused(post(o, f"/api/accounts/{a['id']}{end}", **as_is(a, role="super_admin")), 403, "not_allowed")
        rows = Event.objects.filter(who=role, result="refused").order_by("pk")
        assert [(e.what, e.ref, e.detail["why"]) for e in rows] == [
            ("asked", "", "not_allowed"), ("account_made", "", "not_allowed"),
            *((w, str(a["id"]), "not_allowed") for w in ("account_changed", "password_given", "account_closed", "account_opened")),
        ]  # fmt: skip
        assert rows[0].target == "accounts"
    assert User.objects.filter(is_superuser=True).count() == 1


def test_t118_no_answer_and_no_line_holds_a_password_or_its_digest():
    c = chief()
    a, first = made(c, "omar")
    second = post(c, f"/api/accounts/{a['id']}/password", version=1, key=str(uuid.uuid4())).json()["password"]
    o = sign_in("omar", second)[0]
    post(o, "/api/password", old=second, new="One-of-my-own-31")
    sign_in("omar", "A-wrong-one-3131")
    said = "".join(
        x.get(url).content.decode()
        for x, urls in ((c, ("/api/accounts", "/api/people", "/api/me/profile", "/api/me")), (o, ("/api/people", "/api/me/profile")))
        for url in urls
    )  # fmt: skip
    kept = json.dumps([*Event.objects.values("who", "what", "target", "detail", "ref")])
    digests = [*User.objects.values_list("password", flat=True)]
    for secret in (first, second, "One-of-my-own-31", "A-wrong-one-3131", PASSWORD, *digests, "pbkdf2"):
        assert secret not in said and secret not in kept
    assert "omar" not in c.get("/api/people").content.decode()  # nor whose name signs in, for everybody


def test_t118_the_page_is_told_the_table_of_rights():
    rows = {r["right"]: r for r in chief().get("/api/accounts").json()["rights"]}
    assert len(rows) == 12 and rows["export"] == {
        "right": "export", "words": "Take Excel files", "super_admin": "yes", "engineer": "yes", "viewer": "given"
    }  # fmt: skip


def test_r062_a_flood_of_refusals_ends_with_a_line_that_says_so():
    o = signed_in("omar")
    for _ in range(REFUSED_MOST + 5):
        refused(post(o, "/api/accounts/7/close", version=1), 403, "not_allowed")
    rows = Event.objects.filter(who="omar", what="account_closed").order_by("pk")
    assert rows.count() == REFUSED_MOST and [e.detail.get("last") for e in rows][-2:] == [None, True]
    refused(post(o, "/api/accounts/7/open", version=1), 403, "not_allowed")
    assert Event.objects.filter(who="omar", what="account_opened").count() == 1  # it hides nothing else


# ------------------------------------------------------------ oneself


def test_t118_everybody_says_of_themselves_what_they_like_and_nothing_else():
    o = signed_in("omar", "export")
    was = o.get("/api/me/profile").json()
    assert (was["name"], was["role"], was["given"], was["version"]) == ("omar", "viewer", ["export"], 0)
    sent = dict(version=0, fullName="Omar Planner", position="Planner", department="", email="", role="super_admin")
    now = post(o, "/api/me/profile", **sent).json()
    assert (now["fullName"], now["position"], now["role"], now["version"]) == ("Omar Planner", "Planner", "viewer", 1)
    assert o.get("/api/me").json()["user"]["fullName"] == "Omar Planner"
    said = refused(post(o, "/api/me/profile", **sent | {"position": "Else"}), 409, "changed")  # another window
    assert said["profile"]["position"] == "Planner"
    assert post(o, "/api/me/profile", **sent | {"version": 1}).json()["version"] == 1  # nothing is another
    refused(post(o, "/api/me/profile", **sent | {"version": 1, "email": "x"}), 400, "email")
    assert lines("profile_changed") == [
        ("omar", "profile_changed", "Omar Planner", "done"),
        ("omar", "profile_changed", "Omar Planner", "refused", "changed"),
        ("omar", "profile_changed", "Omar Planner", "refused", "email"),
    ]


def photo(c, data):
    return c.post("/api/me/photo", data, content_type="application/octet-stream")


@pytest.mark.parametrize(
    ("data", "kind"), [(png(), "png"), (JPEG, "jpeg"), (WEBP, "webp")], ids=["png", "jpeg", "webp"]
)
def test_t118_a_photo_is_given_out_as_a_picture_and_only_to_who_is_signed_in(data, kind):
    c, other = signed_in("omar"), signed_in("lena")
    me = User.objects.get(username="omar").pk
    stamp = photo(c, data).json()["photo"]
    assert stamp and c.get("/api/me/profile").json()["photo"] == stamp
    assert {p["id"]: p["photo"] for p in other.get("/api/people").json()["people"]}[me] == stamp
    r = other.get(f"/api/people/{me}/photo")
    assert (r["Content-Type"], r.content) == (f"image/{kind}", data)
    assert r["X-Content-Type-Options"] == "nosniff" and "sandbox" in r["Content-Security-Policy"]
    refused(Client(headers={"host": "localhost"}).get(f"/api/people/{me}/photo"), 401, "sign_in")
    assert photo(c, b"").json() == {"photo": None} and not Photo.objects.exists()
    refused(other.get(f"/api/people/{me}/photo"), 404, "gone")
    assert [e.detail["taken_away"] for e in Event.objects.filter(what="photo_changed")] == [False, True]


SCRIPT = b"<script>alert(1)</script>"


@pytest.mark.parametrize(
    "data",
    [
        png(end=SCRIPT),
        JPEG + SCRIPT,
        WEBP + SCRIPT,
        SCRIPT,
        b"\x89PNG\r\n\x1a\n" + SCRIPT,
        b"\xff\xd8\xff" + SCRIPT,
        b"RIFF\x20\0\0\0WEBP" + SCRIPT,
        b"GIF89a" + b"\0" * 50,
        b'<svg xmlns="http://www.w3.org/2000/svg"/>',
        png(255),
        png()[:-9],
        JPEG[:-2],
        JPEG[:300],
        WEBP[:-4],
        png(256, (b"IHDR", struct.pack(">IIBBBBB", 256, 256, 8, 2, 0, 0, 0))),
    ],
)
def test_t118_what_is_no_picture_or_not_only_one_is_refused_with_words(data):
    c = signed_in("omar")
    assert "256 by 256" in refused(photo(c, data), 400, "photo")["message"]
    assert not Photo.objects.exists()
    assert lines("photo_changed") == [("omar", "photo_changed", "omar", "refused", "photo")]


def test_t118_a_photo_that_is_too_large_is_refused_with_words():
    c = signed_in("omar")
    for much in (100 * 1024 + 1, 300_000):
        assert (
            refused(photo(c, b"\xff\xd8\xff" + b"x" * much), 413, "too_large")["message"]
            == "A photo has 100 KB at most."
        )


def test_t118_of_a_photo_only_what_draws_it_is_kept():
    """Where it was taken, and whatever stands in a comment, goes."""
    place = b"Exif\0\0 24.7, 46.7" + SCRIPT
    taken = JPEG[:2] + b"\xff\xe1" + struct.pack(">H", len(place) + 2) + place + JPEG[2:]
    assert picture(taken) == ("jpeg", JPEG)
    assert picture(png(256, (b"tEXt", b"Comment\0" + SCRIPT))) == ("png", png())
    more = b"EXIF" + struct.pack("<I", len(place)) + place + b"\0" * (len(place) % 2)
    size = struct.pack("<I", len(WEBP) - 8 + len(more))
    assert picture(b"RIFF" + size + WEBP[8:] + more) == ("webp", WEBP)
    with pytest.raises(NoPicture):
        picture(b"")


# ------------------------------------------------------------ at the server


def test_t118_what_is_done_at_the_server_stands_in_the_activity_too():
    who, _ = account("ann", "--super-admin", "--full-name", "Ann Planner")
    account("ann", password="Another-Word-2031")
    call_command("account", "ann", "--let-in", stdout=io.StringIO())
    with pytest.raises(CommandError, match="last Super Admin"):
        call_command("account", "ann", "--close")
    with pytest.raises(CommandError, match="last Super Admin"):
        account("ann", "--may-not-publish", password="A-Third-Word-2032")
    account("ben", "--super-admin")
    call_command("account", "ann", "--close", stdout=io.StringIO())
    account("ann", "--may-not-publish", password="A-Third-Word-2032")
    server = "at the server"
    assert lines(*of_accounts_acts()) == [
        (server, "account_made", "Ann Planner", "done"),
        (server, "password_given", "Ann Planner", "done"),
        (server, "let_in", "Ann Planner", "done"),
        (server, "account_closed", "Ann Planner", "refused", "last"),
        (server, "rights_changed", "Ann Planner", "refused", "last"),
        (server, "account_made", "ben", "done"),
        (server, "account_closed", "Ann Planner", "done"),
        (server, "password_given", "Ann Planner", "done"),
        (server, "rights_changed", "Ann Planner", "done"),
        (server, "account_opened", "Ann Planner", "done"),
    ]
    assert "Word" not in json.dumps([*Event.objects.values("target", "detail")])
    assert Profile.objects.get(user=who).version == 4  # a page that read it before is told


def of_accounts_acts():
    from team.acts import ACTS

    return [name for name, act in ACTS.items() if act.kind in ("accounts", "rights")]


def test_t118_a_session_that_ran_out_troubles_nobody():
    c = chief()
    a, password = made(c, "omar")
    sign_in("omar", password)
    Session.objects.update(expire_date=timezone.now() - timedelta(hours=1))
    Session.objects.create(
        session_key="spoilt", session_data="nothing", expire_date=timezone.now() + timedelta(hours=1)
    )
    of_accounts.sign_out_everywhere(User.objects.get(pk=a["id"]))
    assert Session.objects.filter(session_key="spoilt").exists()


def test_r057_who_may_publish_at_the_server_becomes_no_super_admin():
    account("ann", "--super-admin")
    ben, said = account("ben", "--may-publish")
    assert (ben.is_superuser, ben.engineer, may(ben, "publish"), may(ben, "accounts")) == (False, True, True, False)
    assert "uploads and publishes" in said
    account("ben", "--may-publish", password="Another-Word-2031")  # twice is the same as once
    assert Grant.objects.filter(user=ben, right="publish").count() == 1
    ann, said = account("ann", "--may-publish", password="Another-Word-2031")
    assert ann.is_superuser and not ann.engineer and "everything" in said  # who may do more loses nothing by it
    ben, _ = account("ben", "--may-not-publish", password="A-Third-Word-2032")
    assert ben.engineer and not may(ben, "publish")
    detail = Event.objects.filter(what="rights_changed").values_list("detail", flat=True).last()
    assert (detail["before"], detail["after"]) == (
        {"role": "engineer", "given": ["publish"]},
        {"role": "engineer", "given": []},
    )


def test_r053_a_super_admin_of_the_server_has_no_rows_that_count_again_later():
    account("ann", "--super-admin")
    ben, _ = account("ben", "--may-publish")
    Grant.objects.create(user=ben, right="deduct")
    account("ben", "--super-admin", password="Another-Word-2031")
    assert not Grant.objects.filter(user=ben).exists()


def test_r054_a_new_password_from_a_super_admin_is_not_written_over_by_the_old_one():
    """Both in the same second: the password that was checked is not the one of now, so nothing is changed."""
    account("ann", "--super-admin")
    c = Client()
    assert post(c, "/api/sign-in", name="ann", password="A-First-Word-2030").status_code == 200
    real = User.check_password

    def slowly(user, word):
        right = real(user, word)
        other = User.objects.get(username="ann")
        other.set_password("Given-By-Another-2031")
        other.save(update_fields=["password"])
        return right

    with patch.object(User, "check_password", slowly):
        r = post(c, "/api/password", old="A-First-Word-2030", new="One-Of-My-Own-2032")
    assert (r.status_code, r.json()["code"]) == (409, "changed")
    assert real(User.objects.get(username="ann"), "Given-By-Another-2031")
    assert not Event.objects.filter(what="changed_password", result="done").exists()
