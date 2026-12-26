"""What somebody outside may send, and what it may cost: nothing fills the server, stops it or locks others out (P1, p21)."""

import errno
import gc
import io
import json
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import uuid4

import pytest
from django.core.files import uploadedfile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import CommandError, call_command
from django.db import connection
from django.test import Client
from django.urls import get_resolver
from django.utils import timezone

from planning import door, views
from planning.models import Batch, Event, SignInTry, User
from tests.test_server import DAY, PASSWORD, person, post, publish, send

pytestmark = pytest.mark.django_db
MB = 1024 * 1024
FORM = {"content_type": "multipart/form-data; boundary=edge"}


class Unread:
    """The body of a request that nobody may touch."""

    def read(self, *_):
        raise AssertionError("The request was read.")

    readline = read


def with_token(name=None, **kind) -> Client:
    """A page as it is: with the form token, and the server looks for it."""
    c = person(name, **kind) if name else Client(headers={"host": "localhost"})
    c.handler.enforce_csrf_checks = True
    c.defaults["HTTP_X_CSRFTOKEN"] = c.get("/api/me").json()["csrf"]
    return c


def large(c, url, size):
    return c.post(url, **FORM, **{"wsgi.input": Unread(), "CONTENT_LENGTH": str(size)})


def refused(r, code="bad_request", status=400):
    assert (r.status_code, r["Content-Type"], r.json()["code"]) == (status, "application/json", code), r.content[:300]
    assert r.json()["message"]


# ------------------------------------------------------------ how much, and from whom


def test_t043_nothing_large_is_read_before_it_is_known_who_sends_it():
    nobody, reader, planner = with_token(), with_token("viewer", publish=False), with_token("planner")
    new = with_token("new", must_change=True)
    for size in (1000, 100 * MB):
        refused(large(nobody, "/api/uploads", size), "sign_in", 401)
        refused(large(reader, "/api/uploads", size), "not_allowed", 403)
        refused(large(new, "/api/uploads", size), "new_password", 403)
    refused(large(planner, "/api/uploads", 5 * 32 * MB + 2 * MB), "too_large", 413)
    for url in ("/api/sign-in", "/api/sign-out", "/api/password", "/api/materials.xlsx", "/api/uploads/1/publish"):
        refused(large(planner, url, MB), "too_large", 413)
    refused(large(nobody, "/api/replies", 100 * MB), "sign_in", 401)
    refused(large(reader, "/api/replies", 100 * MB), "not_allowed", 403)
    refused(large(planner, "/api/replies", 6 * MB), "too_large", 413)
    refused(large(nobody, "/api/sign-in", 5000), "too_large", 413)
    # Only who sends files hears of files.
    said = [large(planner, url, 200 * MB).json()["message"] for url in ("/api/uploads", "/api/materials.xlsx")]
    assert ["five files" in s for s in said] == [True, False]
    refused(large(nobody, "/api/nothing", 100 * MB), "method", 405)
    assert large(nobody, "/materials", 100 * MB).status_code == 405


def test_t043_the_excel_file_of_20000_materials_can_still_be_asked_for():
    c = with_token("planner")
    asks = {"revision": 0, "months": 12, "rows": list(range(1, 20001)), "shown": "é" * 300}
    r = c.post("/api/materials.xlsx", json.dumps(asks, separators=(",", ":")), content_type="application/json")
    refused(r, "no_plan", 404)


def test_t058_the_files_of_the_new_lists_can_be_asked_for_at_the_size_of_the_plant():
    """20,000 orders; 4,000 materials in 12 months; 5,000 actions, each with the code of its material."""
    c = with_token("planner")
    for path, rows in (
        ("orders", list(range(1, 20001))),
        ("plan", [[n, i] for n in range(1, 4001) for i in range(12)]),
        ("buying", [f"purchase:{'X' * 40}{n}|KG" for n in range(5000)]),
    ):
        asks = json.dumps({"revision": 0, "months": 12, "rows": rows}, separators=(",", ":"))
        refused(c.post(f"/api/{path}.xlsx", asks, content_type="application/json"), "no_plan", 404)
        refused(large(c, f"/api/{path}.xlsx", MB), "too_large", 413)


def test_t043_every_change_asks_for_the_form_token():
    c = with_token("planner")
    del c.defaults["HTTP_X_CSRFTOKEN"]
    asked, patterns = 0, get_resolver().url_patterns
    for p in patterns:
        url = "/" + str(p.pattern).replace("<int:pk>", "1").replace("<int:n>", "1").replace("<uuid:key>", str(uuid4()))
        if url.startswith("/api/") and (r := post(c, url)).status_code != 405:
            refused(r, "form", 403)
            asked += 1
    assert asked == sum("POST" in getattr(p.callback, "asks", {}) for p in patterns) > 30


# ------------------------------------------------------------ nothing stays


def test_t043_a_file_that_is_cut_off_or_finds_no_room_does_not_stay(settings, tmp_path, monkeypatch):
    settings.FILE_UPLOAD_TEMP_DIR = tmp_path
    settings.FILE_UPLOAD_MAX_MEMORY_SIZE = 0
    c = with_token("planner")
    part = b'--edge\r\nContent-Disposition: form-data; name="files"; filename="%d.xlsx"\r\n%s\r\n'
    whole = b'--edge\r\nContent-Disposition: form-data; name="cutoff"\r\n\r\n' + DAY.encode() + b"\r\n"
    whole += b"".join(part % (i, b"") + b"x" * MB + b"\r\n" for i in range(4))
    gc.disable()  # what only goes when Python tidies up would stay for hours
    try:
        cut = whole + part % (5, b"") + b"x" * MB
        there = {"wsgi.input": io.BytesIO(cut), "CONTENT_LENGTH": str(len(cut) + MB)}
        refused(c.post("/api/uploads", **FORM, **there))  # four whole files, but the fifth would be missing unseen
        assert not list(tmp_path.iterdir()) and not Batch.objects.exists()

        wrong = whole + part % (5, b"Content-Transfer-Encoding: base64\r\n") + b"x" * MB + b"x=x\r\n--edge--\r\n"
        refused(c.post("/api/uploads", wrong, **FORM))
        assert not list(tmp_path.iterdir())

        write, room = uploadedfile.TemporaryUploadedFile.write, iter(range(20))

        def full(self, data):
            if next(room, None) is None:
                raise OSError(errno.ENOSPC, "No space left on device")
            return write(self, data)

        monkeypatch.setattr(uploadedfile.TemporaryUploadedFile, "write", property(lambda self: lambda d: full(self, d)))
        refused(c.post("/api/uploads", whole + b"--edge--\r\n", **FORM), "fault", 500)
        assert not list(tmp_path.iterdir())
    finally:
        gc.enable()


# ------------------------------------------------------------ what cannot be read


@pytest.mark.parametrize(
    "body",
    [
        '{"name": "a\\u0000b", "password": "x"}',
        '{"name": "\\ud800", "password": "x"}',
        '{"name": "a", "password": "\\udc00"}',
        "[" * 1000 + "]" * 1000,
        '{"name": ' + "[" * 1000 + "]" * 1000,
        '{"name": "a"',
        "\ud800".encode("utf-8", "surrogatepass").decode("latin-1"),
    ],
)
def test_t043_what_cannot_be_read_is_refused(body):
    refused(Client(headers={"host": "localhost"}).post("/api/sign-in", body, content_type="application/json"))
    assert not SignInTry.objects.exists()


def test_t043_odd_numbers_and_words_in_a_question_are_refused():
    c = person()
    publish(c)
    for months in ("Infinity", "-Infinity", "NaN", "1e400", '"\\u0000"', "[[[1]]]"):
        body = f'{{"revision": 1, "months": {months}, "rows": [1], "shown": ""}}'
        refused(c.post("/api/materials.xlsx", body, content_type="application/json"))
    for body in ("[" * 120000, '{"revision": 1' + "0" * 5000 + "}"):
        refused(c.post("/api/materials.xlsx", body, content_type="application/json"))
    for shown in ("a\0b", "\ud83d"):
        refused(post(c, "/api/materials.xlsx", revision=1, months=6, rows=[1], shown=shown))
    assert post(c, "/api/materials.xlsx", revision=1, months=6, rows=[1], shown="\\u0000 é 😀").status_code == 200
    refused(post(c, "/api/password", old=PASSWORD, new="Half-a-letter-\ud800"))
    for url in ("/api/findings?kind=a%00b", "/api/materials?revision=%00", "/api/findings?upload=%00"):
        refused(c.get(url))


def test_t043_more_than_twenty_files_are_refused_like_the_rest():
    c = with_token("planner")
    refused(send(c, {str(i): b"x" for i in range(21)}))
    refused(c.post("/api/uploads", b"no form at all", content_type="multipart/form-data"))


def test_t043_a_file_with_an_odd_name_is_taken():
    c = person()
    files = [SimpleUploadedFile("x.xlsx", bytes([i])) for i in range(4)]
    files[0]._name = "a\0b&#0;\ud83d.xlsx".encode("utf-8", "replace").decode()
    assert c.post("/api/uploads", {"cutoff": DAY, "files": files}).status_code == 200


# ------------------------------------------------------------ the wrong passwords of others


def sign_in(name, password="no"):
    return post(Client(headers={"host": "localhost"}), "/api/sign-in", name=name, password=password).json()


def test_t043_wrong_passwords_of_others_lock_nobody_out():
    person("ann")
    person("omar")
    for i in range(30):
        assert sign_in(f"guess-{i}")["code"] == "wrong"
    assert sign_in("ann", PASSWORD)["user"], "ann had no wrong try of her own"
    # Who guesses goes on more slowly: one try for each name in a quarter of an hour, no longer five.
    assert sign_in("omar")["code"] == "wrong"
    assert sign_in("omar", PASSWORD)["code"] == sign_in("guess-3")["code"] == "wait"
    assert SignInTry.objects.count() == 31  # what is refused is not counted


def test_t043_the_right_password_takes_only_ones_own_tries_back():
    c = person("ann")
    for _ in range(4):
        sign_in("ann")
        sign_in("omar")
    assert post(c, "/api/password", old="no", new="x").json()["code"] == "old"
    assert post(c, "/api/password", old=PASSWORD, new="short").json()["code"] == "wait"
    SignInTry.objects.filter(name="ann").first().delete()
    assert post(c, "/api/password", old=PASSWORD, new="short").json()["code"] == "new"
    assert set(SignInTry.objects.values_list("name", flat=True)) == {"omar"}


def test_t043_many_tries_at_once_count_too(monkeypatch):
    """The try is written down before the password is looked at, which takes a third of a second."""
    person("ann")
    seen = []
    monkeypatch.setattr("planning.views.authenticate", lambda *a, **k: seen.append(SignInTry.objects.count()))
    sign_in("ann")
    assert seen == [1] and Event.objects.filter(what="signed_in", result="done").count() == 1


# ------------------------------------------------------------ one name, from many places


def at(where, name="ann", password="no", browser=None):
    """Somebody at the address `where` signs in, with a `browser` of theirs or with a new one."""
    c = browser or Client(headers={"host": "localhost"})
    body = json.dumps({"name": name, "password": password})
    return c.post("/api/sign-in", body, content_type="application/json", headers={"X-Forwarded-For": where})


def signed_in_before(name="ann"):
    c = person(name)
    post(c, "/api/sign-out")
    return c


@pytest.mark.parametrize("name", ["ann", "nobody"])  # who has no account is told the same
def test_l012_tries_from_many_places_count_together(name):
    person("ann")
    for i in range(10):
        assert at(f"10.0.0.{i}", name).status_code == 401
    refused(at("10.0.1.1", name, PASSWORD), "wait", 429)
    assert SignInTry.objects.count() == 10  # what is refused is not counted, so the wait does not grow
    assert at("10.0.1.1", "omar").status_code == 401, "another name has nothing to do with it"
    SignInTry.objects.update(at=timezone.now() - timedelta(minutes=9))
    refused(at("10.0.1.1", name, PASSWORD), "wait", 429)
    SignInTry.objects.update(at=timezone.now() - timedelta(minutes=11))
    assert at("10.0.1.1", name, PASSWORD).status_code == (200 if name == "ann" else 401)


def marks(c):
    return [m for name, m in c.cookies.items() if name.startswith(door.COOKIE) and m.value]


def test_l012_two_people_at_one_computer_are_both_known():
    shared = signed_in_before()
    person("omar")
    assert at("10.0.9.9", "omar", PASSWORD, browser=shared).status_code == 200
    post(shared, "/api/sign-out")
    for i in range(10):
        at(f"10.0.0.{i}", "ann")
        at(f"10.0.1.{i}", "omar")
    for name in ("ann", "omar"):
        assert at("10.0.9.9", name, PASSWORD, browser=shared).status_code == 200


def test_l012_the_marks_of_one_browser_do_not_grow_without_end():
    shared = Client(headers={"host": "localhost"})
    for i in range(12):
        person(f"p{i}")
        assert at("10.0.9.9", f"p{i}", PASSWORD, browser=shared).status_code == 200
    assert len(marks(shared)) == door.PEOPLE

    # A browser sends them in the order they came. Those that go are the first, and what looks like one is let alone.
    names = [f"{door.COOKIE}{i:012x}" for i in range(12)]
    head = "; ".join(f"{n}=x" for n in ["nexus_browser_a b", *names])
    c = Client(headers={"host": "localhost", "cookie": head})
    assert at("10.0.9.9", "p1", PASSWORD, browser=c).status_code == 200
    gone = {n: m for n, m in c.cookies.items() if n.startswith(door.COOKIE) and not m.value}
    assert list(gone) == names[:3] and {m["path"] for m in gone.values()} == {"/api/"}


def test_l012_nobody_locks_a_person_out_of_their_own_browser():
    own = signed_in_before()
    for i in range(10):
        at(f"10.0.0.{i}")
    refused(at("10.0.9.9", password=PASSWORD), "wait", 429)
    assert at("10.0.9.9", password=PASSWORD, browser=own).status_code == 200


def test_l012_a_known_browser_has_five_tries_and_no_more():
    own = signed_in_before()
    for i in range(5):
        assert at(f"10.0.0.{i}", browser=own).status_code == 401
    refused(at("10.0.0.9", password=PASSWORD, browser=own), "wait", 429)


def test_l012_a_browser_is_known_for_one_person_and_one_password():
    own = signed_in_before()
    person("omar")
    for i in range(10):
        at(f"10.0.0.{i}", "omar")
        at(f"10.0.1.{i}", "ann")
    refused(at("10.0.9.9", "omar", PASSWORD, browser=own), "wait", 429)  # the browser of ann
    (cookie,) = marks(own)
    made_up = Client(headers={"host": "localhost"})
    made_up.cookies[cookie.key] = ("1" if cookie.value[0] == "0" else "0") + cookie.value[1:]
    refused(at("10.0.9.9", password=PASSWORD, browser=made_up), "wait", 429)

    ann = User.objects.get(username="ann")
    ann.set_password("Another-good-one")
    ann.save()
    refused(at("10.0.9.9", password="Another-good-one", browser=own), "wait", 429)


def test_l012_who_changes_the_password_stays_known():
    c = person("ann")
    assert post(c, "/api/password", old=PASSWORD, new="Another-good-one").status_code == 200
    post(c, "/api/sign-out")
    for i in range(10):
        at(f"10.0.0.{i}")
    assert at("10.0.9.9", password="Another-good-one", browser=c).status_code == 200


def test_l012_a_signed_in_person_can_change_the_password_whoever_tries_their_name():
    c = person("ann")
    for i in range(10):
        at(f"10.0.0.{i}")
    assert post(c, "/api/password", old=PASSWORD, new="Another-good-one").status_code == 200


def test_l012_a_browser_is_known_for_half_a_year(monkeypatch):
    own, now = signed_in_before(), time.time()
    for i in range(10):
        at(f"10.0.0.{i}")
    monkeypatch.setattr("django.core.signing.time.time", lambda: now + 181 * 86400)
    refused(at("10.0.9.9", password=PASSWORD, browser=own), "wait", 429)
    monkeypatch.setattr("django.core.signing.time.time", lambda: now + 179 * 86400)
    assert at("10.0.9.9", password=PASSWORD, browser=own).status_code == 200


def test_l012_the_server_can_let_a_new_browser_in():
    person("ann")
    for i in range(10):
        at(f"10.0.0.{i}")
        at(f"10.0.0.{i}", "omar")
    refused(at("10.0.9.9", password=PASSWORD), "wait", 429)
    call_command("account", "ANN", "--let-in", stdout=io.StringIO())
    assert at("10.0.9.9", password=PASSWORD).status_code == 200
    assert SignInTry.objects.filter(name="omar").count() == 10
    with pytest.raises(CommandError):
        call_command("account", "ann", "--let-in", "--may-not-publish")
    User.objects.update(is_active=False)
    for wrong in (("nobody", "--let-in"), ("ann", "--let-in")):
        with pytest.raises(CommandError):
            call_command("account", *wrong)
    assert User.objects.get(username="ann").may_publish


def test_l012_who_gets_a_new_password_can_use_it_at_once(monkeypatch):
    person("ann")
    for i in range(10):
        at(f"10.0.0.{i}")
    monkeypatch.setattr("sys.stdin", io.StringIO("A-First-Word-2030\n"))
    call_command("account", "ann", stdout=io.StringIO())
    assert at("10.0.9.9", password="A-First-Word-2030").status_code == 200


@pytest.mark.parametrize("stored", ["sam", "Sam"])
def test_l012_an_unusual_letter_does_not_tell_who_has_an_account(stored):
    person(stored)
    for name in ("sam", "sue"):
        for _ in range(5):
            assert at("10.0.0.1", name.replace("s", "ſ")).status_code == 401
        refused(at("10.0.0.1", name), "wait", 429)


def test_l012_a_name_is_counted_in_one_form_everywhere(monkeypatch):
    """The sign of Kelvin is a “k” for the database, and “Kim” is stored with a capital."""
    c = person("Kim")
    for name in ("kim", "kai"):
        for _ in range(5):
            assert at("10.0.0.1", name.replace("k", "\u212a")).status_code == 401
        refused(at("10.0.0.1", name), "wait", 429)
    away = {"X-Forwarded-For": "10.0.0.1"}
    body = json.dumps({"old": PASSWORD, "new": "Another-good-one"})
    refused(c.post("/api/password", body, content_type="application/json", headers=away), "wait", 429)

    call_command("account", "kim", "--let-in", stdout=io.StringIO())
    assert set(SignInTry.objects.values_list("name", flat=True)) == {"kai"}
    at("10.0.0.1", "KIM")
    assert at("10.0.0.1", "kIM", PASSWORD).status_code == 200  # and the right one takes the wrong one back
    assert set(SignInTry.objects.values_list("name", flat=True)) == {"kai"}
    at("10.0.0.1", "KIM")
    monkeypatch.setattr("sys.stdin", io.StringIO("A-First-Word-2030\n"))
    call_command("account", "Kim", stdout=io.StringIO())
    assert set(SignInTry.objects.values_list("name", flat=True)) == {"kai"}


@pytest.mark.parametrize("letter", ["ß", "ΐ", "İ", "x"])
def test_l012_a_name_that_grows_with_its_small_letters_is_refused_like_the_rest(letter):
    assert at("10.0.0.1", letter * 200).status_code == 401


def test_l012_the_mark_of_a_browser_signs_nobody_in_and_names_nobody(settings):
    own = signed_in_before()
    (mark,) = marks(own)
    assert mark["httponly"] and not mark["secure"] and mark["samesite"] == "Strict" and mark["path"] == "/api/"
    assert "ann" not in mark.value and own.get("/api/me").json()["user"] is None
    settings.SESSION_COOKIE_SECURE = True  # as on the server
    at("10.0.0.1", password=PASSWORD, browser=own)
    assert marks(own)[0]["secure"]
    wrong = Client(headers={"host": "localhost"})
    at("10.0.0.1", browser=wrong)
    assert not marks(wrong)


# ------------------------------------------------------------ one password at a time


@pytest.mark.django_db(transaction=True)
def test_l012_strangers_wait_for_each_other_and_not_the_known(monkeypatch):
    own = signed_in_before()
    looking, most, seen, go = [], [], threading.Lock(), threading.Event()
    real = views.authenticate

    def slow(request, username, password):
        with seen:
            looking.append(username)
            most.append(len(looking))
        go.wait(10)
        with seen:
            looking.remove(username)
        return real(request, username=username, password=password)

    monkeypatch.setattr(views, "authenticate", slow)

    def alone(i):
        try:
            return at(f"10.0.0.{i}", f"guess-{i}").json()["code"]
        finally:
            connection.close()

    with ThreadPoolExecutor(12) as pool:
        strangers = [pool.submit(alone, i) for i in range(12)]
        deadline = time.monotonic() + 5
        while sum(s.done() for s in strangers) < 4 and time.monotonic() < deadline:
            time.sleep(0.02)
        told = [s.result() for s in strangers if s.done()]
        assert told == ["busy"] * 4 and len(looking) == 1  # eight have room, one is looked at
        monkeypatch.setattr(views, "authenticate", real)
        assert at("10.0.9.9", password=PASSWORD, browser=own).status_code == 200
        go.set()
        assert sorted(s.result() for s in strangers) == ["busy"] * 4 + ["wrong"] * 8
    assert max(most) == 1
    assert SignInTry.objects.count() == 8  # who was sent away has not tried


@pytest.fixture
def held():
    """Somebody else has the turn, and does not end."""
    others = []

    def hold(own):
        other = connection.copy()
        others.append(other)
        with other.cursor() as c:
            c.execute("select pg_advisory_lock(%s)", [door._turn[own]])

    yield hold
    for other in others:
        other.close()


@pytest.mark.django_db(transaction=True)
def test_l012_who_waits_too_long_is_told(monkeypatch, held):
    c = person("ann")
    monkeypatch.setattr(door, "WAIT_AT_MOST", 1)
    held(False)
    for i in range(3):
        refused(at(f"10.0.0.{i}", password=PASSWORD), "busy", 503)
    assert not SignInTry.objects.exists() and door._waiting == {True: [], False: []}
    SignInTry.objects.bulk_create(SignInTry(name="omar", address="10.0.0.9") for _ in range(5))
    refused(at("10.0.0.9", "omar"), "wait", 429)  # who has to wait anyway takes nobody's turn
    # A signed-in person does not stand in that line, and waits in the other.
    assert post(c, "/api/password", old=PASSWORD, new="Another-good-one").status_code == 200
    held(True)
    refused(post(c, "/api/password", old="Another-good-one", new="A-third-good-one"), "busy", 503)


@pytest.mark.django_db(transaction=True)
def test_l012_one_person_does_not_take_the_places_of_all(monkeypatch, held):
    ann, omar = signed_in_before(), signed_in_before("omar")
    monkeypatch.setattr(door, "WAIT_AT_MOST", 2)
    held(True)

    def alone(name, browser):
        try:
            t = time.monotonic()
            refused(at("10.0.0.1", name, PASSWORD, browser=browser), "busy", 503)
            return time.monotonic() - t > 1
        finally:
            connection.close()

    with ThreadPoolExecutor(20) as pool:
        crowd = [pool.submit(alone, "ann", ann) for _ in range(18)]
        time.sleep(0.5)
        assert alone("omar", omar), "omar had a place to wait"
        assert sum(c.result() for c in crowd) == door.ROOM_FOR_ONE


@pytest.mark.django_db(transaction=True)
def test_l012_many_at_once_get_no_more_tries_than_one_after_the_other():
    person("ann")

    def alone(_):
        try:
            return at("10.0.0.1").json()["code"]
        finally:
            connection.close()

    with ThreadPoolExecutor(8) as pool:
        assert sorted(pool.map(alone, range(8))) == ["wait"] * 3 + ["wrong"] * 5
