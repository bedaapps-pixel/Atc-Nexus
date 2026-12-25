"""Faults of Nexus itself (T125, R065): the person gets a number, and a Super Admin finds under it where it was, what
kind of fault, and how often. One fault is one line that counts up.

What a fault says is never kept, nor what was asked or typed: it can name a material, a person or a password. The place
in the program and the name of the kind are enough to find it.
"""

from __future__ import annotations

import logging
import re
import time
from datetime import timedelta
from pathlib import Path
from traceback import walk_tb
from typing import Any

from django.conf import settings
from django.db import connection, transaction
from django.db.models import F, Q
from django.utils import timezone

from .models import Fault

log = logging.getLogger("nexus.faults")
OURS = Path(settings.BASE_DIR)
FROM_A_PAGE_MOST = 10  # in an hour, from one session
FROM_A_PAGE_BYTES = 1024
KEPT_FOR = 365  # days after it last happened
NEW = Q(seen_at=None) | Q(last__gt=F("seen_at"))  # nobody looked, or it happened again since


def number(pk: int) -> str:
    return f"E-{pk}"


def place(e: BaseException) -> str:
    """The last line of ours that it went through: whatever lies below is a library that was asked by it."""
    last = "outside the program"
    for frame, line in walk_tb(e.__traceback__):
        file = Path(frame.f_code.co_filename)
        if file.is_relative_to(OURS):
            last = f"{file.relative_to(OURS).as_posix()}:{line}"
    return last


def keep(where: str, kind: str) -> int | None:
    """Counts it, and says its number. Whatever happens in here, whoever calls goes on: then there is no number."""
    one = {"place": where[:200], "kind": kind[:100], "version": settings.VERSION[:64]}
    try:
        with transaction.atomic(), connection.cursor() as c:
            c.execute("set local lock_timeout = '2s'")
            for _ in range(2):  # the second time only when somebody else wrote the first line of it at this moment
                now = timezone.now()
                there = Fault.objects.filter(**one)
                if there.update(count=F("count") + 1, last=now):
                    return there.values_list("pk", flat=True).get()
                Fault.objects.bulk_create([Fault(**one, first=now, last=now, count=0)], ignore_conflicts=True)
    except Exception:
        log.exception("a fault could not be written down")
    return None


def caught(e: BaseException, where: str) -> int | None:
    """`where`: the address by its pattern, or the worker."""
    return keep(f"{where} · {place(e)}", type(e).__name__)


def told(words: str, pk: int | None) -> str:
    """What the person reads, with the number a Super Admin finds it under."""
    return words if pk is None else f"{words} If it happens again, tell a Super Admin this number: {number(pk)}."


def clean_up() -> None:
    Fault.objects.filter(last__lt=timezone.now() - timedelta(days=KEPT_FOR)).delete()


# ------------------------------------------------------------------ what a page sends in

PAGE = re.compile(r"(/[a-z]{1,20}){1,3}|/")
KIND = re.compile(r"[A-Z][A-Za-z]{2,40}")
AT = re.compile(r"[\w.-]{1,80}\.(js|tsx?):\d{1,7}:\d{1,7}")


def of_a_page(session: Any, page: Any, kind: Any, at: Any) -> int | None:
    """The page by its address without what was chosen there, the name of the fault, and the file of ours with line and
    column. Anything of another shape is left out and not kept. None: too many already."""
    now = time.time()
    lately = [t for t in session.get("faults", []) if t > now - 3600]
    if len(lately) >= FROM_A_PAGE_MOST:
        return None
    session["faults"] = [*lately, now]

    def said(x: Any, shape: re.Pattern[str], otherwise: str) -> str:
        return x if isinstance(x, str) and shape.fullmatch(x) else otherwise

    where = f"page {said(page, PAGE, '?')} · {said(at, AT, 'place not known')}"
    return keep(where, said(kind, KIND, "Error"))
