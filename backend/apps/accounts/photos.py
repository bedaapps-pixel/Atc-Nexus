"""Profile photos: whatever is uploaded becomes a small square JPEG without the hidden details of the original."""

from __future__ import annotations

import hashlib
from io import BytesIO

from django.db import transaction
from PIL import Image, ImageOps

from apps.audit.services import record
from apps.core.exceptions import BusinessRuleError

from .models import ProfilePhoto, User

SIDE = 256
MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = {"JPEG": 50_000_000, "PNG": 16_000_000, "WEBP": 16_000_000}  # only JPEG can be read reduced
FORMATS = tuple(MAX_PIXELS)


def url(user) -> str | None:
    """The address changes with the picture, so browsers can keep it."""
    return f"/api/v1/photos/{user.pk}/{user.photo_key}" if user.photo_key else None


def _small(source) -> Image.Image:
    """Reduced before anything else, so that no second full-size copy is ever in memory."""
    if source.mode.startswith("I"):  # 16 bits of grey
        source = source.point(lambda v: v * (1 / 256)).convert("L")
    elif source.mode not in ("RGB", "RGBA", "L"):
        source = source.convert("RGBA")
    small = source.reduce(max(1, min(source.size) // (SIDE * 2)))
    return ImageOps.fit(ImageOps.exif_transpose(small).convert("RGBA"), (SIDE, SIDE))


def _square(upload) -> bytes:
    if upload.size > MAX_BYTES:
        raise BusinessRuleError("The picture is larger than 10 MB.", code="file_too_large")
    try:
        with Image.open(upload, formats=FORMATS) as source:
            limit = MAX_PIXELS[source.format]
            too_large = source.width * source.height > limit  # known before anything is unpacked
            if not too_large:
                source.draft("RGB", (SIDE * 2, SIDE * 2))  # large JPEGs are read at a fraction of their size
                picture = _small(source)
    except Image.DecompressionBombError:
        too_large, limit = True, min(MAX_PIXELS.values())
    except Exception as exc:  # a damaged file can fail in any way
        raise BusinessRuleError("Choose a JPEG, PNG or WebP picture.", code="file_type") from exc
    if too_large:
        raise BusinessRuleError(f"The picture is too large. Use one of at most {limit // 1_000_000} megapixels.",
                                code="file_too_large")
    paper = Image.new("RGB", picture.size, "white")
    paper.paste(picture, mask=picture)
    out = BytesIO()
    paper.save(out, "JPEG", quality=85, optimize=True)
    return out.getvalue()


def _save_key(user: User, key: str, action: str, actor: User, request) -> None:
    # Not a change of the account itself: `updated_at` stays, so an open account form can still be saved.
    User.objects.filter(pk=user.pk).update(photo_key=key)
    user.photo_key = key
    record(action, request=request, actor=actor, target=user)


@transaction.atomic
def change(user: User, upload, *, actor: User, request=None) -> None:
    image = _square(upload)
    ProfilePhoto.objects.update_or_create(user=user, defaults={"image": image})
    _save_key(user, hashlib.sha256(image).hexdigest()[:16], "user.photo_change", actor, request)


@transaction.atomic
def remove(user: User, *, actor: User, request=None) -> None:
    if ProfilePhoto.objects.filter(user=user).delete()[0]:
        _save_key(user, "", "user.photo_remove", actor, request)
