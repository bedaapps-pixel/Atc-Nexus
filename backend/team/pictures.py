"""Whether what was sent is one small picture and nothing else (T118). Only the parts that draw it are kept: where and
with what it was taken goes, and so does whatever a program could hide in a comment. No picture is opened here."""

from __future__ import annotations

import struct
import zlib
from collections.abc import Iterator

SIDE = 256  # the browser cuts it to this before it is sent
PHOTO_MOST = 100 * 1024

_PNG = b"\x89PNG\r\n\x1a\n"
_PNG_DRAWS = {b"IHDR", b"PLTE", b"tRNS", b"IDAT", b"IEND"}
_WEBP_DRAWS = {b"VP8X", b"VP8 ", b"VP8L", b"ALPH"}


class NoPicture(ValueError):
    """It is not one, or not only one, or of another size."""


def picture(data: bytes) -> tuple[str, bytes]:
    """Its kind, by its first bytes and never by what the browser calls it, and its bytes."""
    try:
        if data.startswith(_PNG):
            return "png", _png(data)
        if data.startswith(b"\xff\xd8\xff"):
            return "jpeg", _jpeg(data)
        if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
            return "webp", _webp(data)
    except (struct.error, IndexError):  # it ends in the middle of a part
        pass
    raise NoPicture


def _fits(width: int, height: int) -> None:
    if (width, height) != (SIDE, SIDE):
        raise NoPicture


def _png(data: bytes) -> bytes:
    kept, at, name = [_PNG], len(_PNG), b""
    while name != b"IEND":
        (size,), name = struct.unpack_from(">I", data, at), data[at + 4 : at + 8]
        part = data[at : at + 12 + size]
        if len(part) != 12 + size or zlib.crc32(part[4:-4]) != struct.unpack(">I", part[-4:])[0]:
            raise NoPicture
        if (at == len(_PNG)) != (name == b"IHDR"):  # it stands first, and once
            raise NoPicture
        if name == b"IHDR":
            _fits(*struct.unpack_from(">II", part, 8))
        if name in _PNG_DRAWS:
            kept.append(part)
        elif not name[:1].islower():  # a capital: without this part it could not be drawn
            raise NoPicture
        at += len(part)
    if at != len(data) or not any(p[4:8] == b"IDAT" for p in kept[1:]):
        raise NoPicture
    return b"".join(kept)


def _jpeg(data: bytes) -> bytes:
    kept, at, sized = [data[:2]], 2, False
    while True:
        if data[at] != 0xFF:
            raise NoPicture
        mark = data[at + 1]
        if mark == 0xD9:  # its end, and nothing after it
            if at + 2 != len(data) or not sized or not any(p[1] == 0xDA for p in kept):
                raise NoPicture
            return b"".join([*kept, data[at:]])
        (size,) = struct.unpack_from(">H", data, at + 2)
        end = at + 2 + size
        if size < 2 or end > len(data):
            raise NoPicture
        if mark in (0xC0, 0xC1, 0xC2):
            if sized:
                raise NoPicture
            height, width = struct.unpack_from(">HH", data, at + 5)
            _fits(width, height)
            sized = True
        if mark == 0xDA:  # the drawing itself goes on until a mark that is none of its own
            while data[end] != 0xFF or data[end + 1] == 0 or 0xD0 <= data[end + 1] <= 0xD7:
                end += 1
        # The tables, the sizes, the drawing, and what says that it is a JPEG; no comment, and not where it was taken.
        if mark in (0xC0, 0xC1, 0xC2, 0xC4, 0xDA, 0xDB, 0xDD, 0xE0):
            kept.append(data[at:end])
        elif not (0xE1 <= mark <= 0xEF or mark == 0xFE):
            raise NoPicture
        at = end


def _parts(data: bytes) -> Iterator[tuple[bytes, bytes]]:
    at = 12
    while at < len(data):
        name, (size,) = data[at : at + 4], struct.unpack_from("<I", data, at + 4)
        end = at + 8 + size
        if end > len(data):
            raise NoPicture
        yield name, data[at + 8 : end]
        at = end + size % 2


def _webp(data: bytes) -> bytes:
    if struct.unpack_from("<I", data, 4)[0] + 8 != len(data):
        raise NoPicture
    kept, drawn = [], 0
    for name, part in _parts(data):
        if name == b"VP8X":
            _fits(1 + int.from_bytes(part[4:7], "little"), 1 + int.from_bytes(part[7:10], "little"))
            part = bytes([part[0] & 0x10]) + part[1:]  # only that it may be seen through: the other parts it names go
        elif name == b"VP8L":
            if part[0] != 0x2F:
                raise NoPicture
            bits = int.from_bytes(part[1:5], "little")
            _fits(1 + (bits & 0x3FFF), 1 + (bits >> 14 & 0x3FFF))
        elif name == b"VP8 ":
            if part[3:6] != b"\x9d\x01\x2a":
                raise NoPicture
            width, height = struct.unpack_from("<HH", part, 6)
            _fits(width & 0x3FFF, height & 0x3FFF)
        elif name in (b"ANIM", b"ANMF"):
            raise NoPicture
        drawn += name in (b"VP8 ", b"VP8L")
        if name in _WEBP_DRAWS:
            kept.append(name + struct.pack("<I", len(part)) + part + b"\0" * (len(part) % 2))
    if drawn != 1:
        raise NoPicture
    all_of_it = b"WEBP" + b"".join(kept)
    return b"RIFF" + struct.pack("<I", len(all_of_it)) + all_of_it
