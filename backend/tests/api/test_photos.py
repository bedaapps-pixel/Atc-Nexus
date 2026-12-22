"""Profile photos: what is accepted, what is kept of it, who may change and see it."""

from io import BytesIO
from pathlib import Path

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts import photos
from apps.accounts.models import ProfilePhoto, User
from apps.audit.models import AuditEvent

from .conftest import make_user, signed_in

pytestmark = pytest.mark.django_db
MINE = "/api/v1/auth/me/photo"


def picture(fmt="JPEG", size=(640, 400), colour=(200, 30, 30), mode="RGB", **save):
    out = BytesIO()
    Image.new(mode, size, colour).save(out, fmt, **save)
    return SimpleUploadedFile("me", out.getvalue())


def put(client, file, url=MINE):
    return client.put(url, {"photo": file}, format="multipart")


@pytest.fixture
def eng(db):
    make_user("eng1")
    return signed_in("eng1")


def test_a_photo_becomes_a_small_square_without_hidden_details(eng):
    exif = Image.Exif()
    exif[0x010F] = "SecretPhone"
    exif[0x0112] = 6  # lying on its side
    body = put(eng, picture(exif=exif.tobytes())).json()
    response = eng.get(body["photo"])
    assert response["Content-Type"] == "image/jpeg" and response["Cache-Control"].startswith("private")
    assert b"SecretPhone" not in response.content
    with Image.open(BytesIO(response.content)) as kept:
        assert kept.size == (256, 256) and not kept.getexif()
    assert eng.get("/api/v1/auth/me").json()["photo"] == body["photo"]
    assert AuditEvent.objects.filter(action="user.photo_change", actor_name="eng1").count() == 1


@pytest.mark.parametrize("file", [
    picture("PNG", mode="RGBA", colour=(0, 0, 0, 0)), picture("WEBP"), picture("PNG", mode="P", colour=3),
    picture("PNG", mode="LA", colour=(5, 9)), picture("JPEG", mode="CMYK", colour=(1, 2, 3, 4)), picture(size=(1, 900))])
def test_the_usual_kinds_of_pictures_are_accepted(eng, file):
    assert put(eng, file).status_code == 200


def test_a_picture_is_turned_upright_and_16_bit_grey_keeps_its_shades(eng):
    lying = Image.new("RGB", (1200, 1200), "white")
    lying.paste("black", (0, 0, 1200, 600))  # dark on top; turned a quarter to the right it is dark on the right
    exif, out = Image.Exif(), BytesIO()
    exif[0x0112] = 6
    lying.save(out, "JPEG", exif=exif.tobytes())
    grey = BytesIO()
    Image.new("I;16", (300, 300), 20000).save(grey, "PNG")

    def kept(data):
        body = put(eng, SimpleUploadedFile("me", data.getvalue())).json()
        return Image.open(BytesIO(eng.get(body["photo"]).content)).convert("L")

    upright = kept(out)
    assert upright.getpixel((20, 128)) > 240 and upright.getpixel((236, 128)) < 15
    assert 70 < kept(grey).getpixel((128, 128)) < 86


def test_other_files_are_refused(eng, monkeypatch):
    whole = picture("PNG").read()
    for file in (SimpleUploadedFile("a.png", b"<svg onload=alert(1)>"), picture("GIF", mode="P", colour=1),
                 SimpleUploadedFile("a.png", whole[: len(whole) // 2])):
        response = put(eng, file)
        assert response.status_code == 422 and response.json()["code"] == "file_type"
    monkeypatch.setitem(photos.MAX_PIXELS, "JPEG", 1000)
    assert put(eng, picture()).json()["code"] == "file_too_large"
    monkeypatch.setattr(photos, "MAX_BYTES", 10)
    assert put(eng, picture()).json()["code"] == "file_too_large"
    assert put(eng, "text").status_code == 400
    assert not ProfilePhoto.objects.exists()


def test_a_new_photo_has_a_new_address_and_removal_clears_it(eng):
    first = put(eng, picture()).json()["photo"]
    second = put(eng, picture(colour=(0, 200, 0))).json()["photo"]
    assert first != second and eng.get(first).status_code == 404 and eng.get(second).status_code == 200
    assert eng.delete(MINE).json()["photo"] is None
    assert eng.get(second).status_code == 404 and not ProfilePhoto.objects.exists()
    eng.delete(MINE)  # nothing left to remove
    assert AuditEvent.objects.filter(action="user.photo_remove").count() == 1


def test_only_signed_in_people_see_photos_and_only_administrators_change_others(eng, admin_client):
    other = make_user("eng2")
    url = f"/api/v1/users/{other.pk}/photo"
    assert put(eng, picture(), url).status_code == 403
    before = User.objects.get(pk=other.pk).updated_at
    body = put(admin_client, picture(), url).json()
    assert body["id"] == other.pk and eng.get(body["photo"]).status_code == 200
    assert APIClient().get(body["photo"]).status_code == 401
    # An account form that was open before the photo changed can still be saved, and keeps the photo.
    saved = admin_client.patch(f"/api/v1/users/{other.pk}", {"position": "Planner", "expected_updated_at": before},
                               format="json")
    assert saved.status_code == 200 and saved.json()["photo"] == body["photo"]
    people = eng.get("/api/v1/tasks/people").json()["results"]
    assert {p["full_name"]: p["photo"] for p in people}["Eng2"] == body["photo"]


def test_the_vulnerable_part_of_pillow_is_not_used():
    """CI accepts CVE-2026-137940 (ImageMath) only because of this; see the audit step in ci.yml."""
    backend = Path(photos.__file__).parents[2]
    code = [f for folder in ("apps", "config", "nexus_engine") for f in (backend / folder).rglob("*.py")]
    assert code and not [f for f in code if "ImageMath" in f.read_text(encoding="utf-8")]
