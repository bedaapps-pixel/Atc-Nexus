"""What somebody outside may send, and what it may cost: nothing fills the server, stops it or locks others out (P1, p21)."""

import errno
import gc
import io
import json

import pytest
from django.core.files import uploadedfile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from django.urls import get_resolver

from planning.models import Batch, Event, SignInTry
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
    asked = 0
    for p in get_resolver().url_patterns:
        url = "/" + str(p.pattern).replace("<int:pk>", "1").replace("<int:n>", "1")
        if url.startswith("/api/") and (r := post(c, url)).status_code != 405:
            refused(r, "form", 403)
            asked += 1
    assert asked == 27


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
    assert seen == [1] and Event.objects.filter(what="signed_in").count() == 1
