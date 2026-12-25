"""The addresses of the page “Errors” (T125), and the one at which a page says that it broke. The rest: `faults.py`."""

from __future__ import annotations

from typing import Any

from django.db import transaction
from django.http import HttpRequest
from django.utils import timezone

from planning.web import Stop, body, call, one_address, whole

from . import faults
from .models import Fault

SHOWN = 500  # the newest: a line is one fault, however often it happened


def _list() -> dict[str, Any]:
    """`new`: nobody has looked at it, or it happened again since."""
    new = {*Fault.objects.filter(faults.NEW).values_list("pk", flat=True)}
    rows = [
        {
            "id": f.pk,
            "number": faults.number(f.pk),
            "place": f.place,
            "kind": f.kind,
            "version": f.version,
            "first": f.first,
            "last": f.last,
            "count": f.count,
            "new": f.pk in new,
            "seenAt": f.seen_at,
            "seenBy": f.seen_by and f.seen_by.shown,
        }
        for f in Fault.objects.select_related("seen_by").order_by("-last", "-pk")[:SHOWN]
    ]
    return {"rows": rows, "new": len(new)}


@call("GET", right="activity")
def _listed(request: HttpRequest) -> dict[str, Any]:
    return _list()


@call("POST", right="read", most=faults.FROM_A_PAGE_BYTES, too_much="A fault is told in 1 KB at most.")
def _broke(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    pk = faults.of_a_page(request.session, data.get("page"), data.get("kind"), data.get("at"))
    return {"number": pk and faults.number(pk)}


either = one_address(_listed, _broke)


@call("POST", right="activity")
def seen(request: HttpRequest, pk: int) -> dict[str, Any]:
    """`count`: how often it had happened when the page was read. Whoever did not see the last time has not looked."""
    count = whole(body(request).get("count"), "count", 1, 2**31 - 1)
    with transaction.atomic():
        fault = Fault.objects.select_for_update().filter(pk=pk).first()
        if fault is None:
            raise Stop(404, "gone", "This line is not there any more.")
        if fault.count != count:
            stop = Stop(409, "changed", "It happened again since this page was read. Look at it as it is now.")
            stop.body["list"] = _list()
            raise stop
        if fault.seen_at is None or fault.last > fault.seen_at:  # who looked first stays
            fault.seen_at, fault.seen_by = timezone.now(), request.user
            fault.save(update_fields=["seen_at", "seen_by"])
    return _list()
