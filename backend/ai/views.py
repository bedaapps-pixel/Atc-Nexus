"""The addresses of the assistant. The application itself only writes a question down and reads its answer: whoever
answers it is another container (`management/commands/assist.py`), and only that one has the key."""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.http import HttpRequest
from django.utils import timezone

from planning.models import Site, User
from planning.web import UNREADABLE, Stop, body, call, note, one_address, readable, speaks_of
from team import notices
from team.accounts import ROLES, changing, photos, profile_of, touched
from team.models import Grant
from team.rights import GIVEN, RIGHTS, may, rights_of, role

from . import money
from .models import Ask, Setting, Spent, Talk

QUESTION_MOST = 2000  # letters
GOES_ON = timedelta(hours=8)  # so long the panel opens with the last conversation
SHOWN_MOST = 30  # questions of one conversation
KINDS = ("order", "material", "supplier")

CLOSED = {
    "off": "The assistant is not available just now. Everything else in Nexus works.",
    "month": "The assistant has reached its limit for this month. It is back on the first of the next one.",
    "day": "You have reached your limit for today. The assistant is back tomorrow.",
    "no_plan": "There is no plan yet, so there is nothing to ask about.",
}
OTHER = "Somebody else changed these settings meanwhile. Look at them as they are now."


def why_closed(user: User) -> str:
    setting = Setting.now()
    if not setting.there:
        return "off"
    if Site.objects.values_list("active", flat=True).get(pk=1) is None:
        return "no_plan"
    return money.closed(user, setting)


# ------------------------------------------------------------------ a conversation


@call("GET", right="assistant")
def state(request: HttpRequest) -> dict[str, Any]:
    """What the panel opens with."""
    why = why_closed(request.user)
    since = timezone.now() - GOES_ON
    last = Ask.objects.filter(talk__user=request.user, at__gt=since).order_by("-pk").select_related("talk").first()
    return {"why": why, "words": CLOSED.get(why, ""), "talk": _talk(last.talk) if last else None}


@call("GET", right="assistant")
def talk(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    return _talk(_mine(request.user, key))


def _mine(user: User, key: uuid.UUID) -> Talk:
    """That of somebody else is said not to be there."""
    if there := Talk.objects.filter(key=key, user=user).first():
        return there
    raise Stop(404, "gone", "This conversation is not there any more.")


def _talk(of: Talk) -> dict[str, Any]:
    asks = [*of.asks.order_by("-pk")[:SHOWN_MOST]][::-1]
    return {"key": of.key, "asks": [_ask(x) for x in asks]}


def _ask(x: Ask) -> dict[str, Any]:
    return {
        "key": x.key, "question": x.question, "at": x.at, "state": x.state, "doing": x.doing, "answer": x.answer,
        "why": x.why, "good": x.good,
    }  # fmt: skip


@call("POST", right="assistant")
def ask(request: HttpRequest) -> dict[str, Any]:
    data, user = body(request), request.user
    question = data.get("question")
    if not isinstance(question, str) or not question.strip():
        raise Stop(400, "question", "Write a question first.")
    if len(question) > QUESTION_MOST:
        raise Stop(400, "question", f"A question has {QUESTION_MOST:,} letters at most. Make it shorter.")
    key, place = _key(data, "key"), _place(data.get("place"))
    if there := Ask.objects.filter(key=key, talk__user=user).select_related("talk").first():
        return _talk(there.talk)  # the second press of the same question
    if why := why_closed(user):
        raise Stop(409, why, CLOSED[why])
    try:
        with transaction.atomic():
            User.objects.select_for_update(no_key=True).get(pk=user.pk)  # two at once are asked one after the other
            if Ask.objects.filter(talk__user=user, state__in=Ask.OPEN).exists():
                raise Stop(409, "busy", "Your last question is still being answered.")
            of = _mine(user, _key(data, "talk")) if data.get("talk") else Talk.objects.create(user=user)
            Ask.objects.create(talk=of, key=key, question=question.strip(), place=place)
            money.add(user, asks=1)
    except IntegrityError:  # the key of a question of somebody else
        raise Stop(400, "bad_request", UNREADABLE) from None
    return _talk(of)


def _key(data: Mapping[str, Any], name: str) -> uuid.UUID:
    try:
        return uuid.UUID(data.get(name))
    except (TypeError, ValueError, AttributeError):
        raise Stop(400, "bad_request", UNREADABLE) from None


def _place(given: Any) -> dict[str, str]:
    """The page, and the thing that is open there. It is only a hint, so what cannot be read is left out."""
    if not isinstance(given, dict):
        return {}
    said = {k: v for k in ("page", "kind", "id") if isinstance(v := given.get(k), str) and readable(v) and len(v) < 400}
    if said.get("kind") not in KINDS:
        said.pop("kind", None)
        said.pop("id", None)
    return said


@call("POST", right="assistant")
def stop(request: HttpRequest) -> dict[str, Any]:
    """What it has cost until then is spent. An answer that arrives all the same is not shown."""
    x = _of_mine(request)
    Ask.objects.filter(pk=x.pk, state__in=Ask.OPEN).update(
        state=Ask.State.STOPPED, done_at=timezone.now(), doing=""
    )  # fmt: skip
    return _talk(x.talk)


@call("POST", right="assistant")
def rate(request: HttpRequest) -> dict[str, Any]:
    x, good = _of_mine(request), body(request).get("good")
    if good is not None and not isinstance(good, bool):
        raise Stop(400, "bad_request", UNREADABLE)
    Ask.objects.filter(pk=x.pk, state=Ask.State.DONE).update(good=good)
    return _talk(x.talk)


def _of_mine(request: HttpRequest) -> Ask:
    x = Ask.objects.filter(key=_key(body(request), "key"), talk__user=request.user).select_related("talk").first()
    if x is None:
        raise Stop(404, "gone", "This question is not there any more.")
    return x


# ------------------------------------------------------------------ its settings, for a Super Admin


@call("GET", right="accounts")
def settings(request: HttpRequest) -> dict[str, Any]:
    return _settings()


def _settings() -> dict[str, Any]:
    of, day = Setting.now(), money.today()
    used = {
        x["user"]: x
        for x in Spent.objects.filter(day__year=day.year, day__month=day.month)
        .values("user")
        .annotate(cost=Sum("cost"), asks=Sum("asks"))
    }
    given = {*Grant.objects.filter(right="assistant").values_list("user", flat=True)}
    pictures = photos()
    people = sorted(User.objects.filter(is_active=True), key=lambda u: (role(u), u.shown.casefold(), u.pk))
    asks = sum(x["asks"] for x in used.values())
    return {
        "version": of.version,
        "month": money.month_of_settings(of) | {"asks": asks, "first": day.replace(day=1)},
        "day": of.day_most,
        "there": of.there,
        "trouble": of.trouble if of.has_key else "none",
        "rated": {
            "good": Ask.objects.filter(good=True).count(),
            "wrong": Ask.objects.filter(good=False).count(),
        },
        "people": [
            {
                "id": u.pk, "fullName": u.shown, "photo": pictures.get(u.pk), "role": ROLES[role(u)],
                "on": how != GIVEN or u.pk in given,
                "byRole": how != GIVEN,  # it comes with the role, so there is nothing to switch
                "files": "export" in rights_of(u),
                "asks": used.get(u.pk, {}).get("asks", 0),
                "cost": float(round(used.get(u.pk, {}).get("cost", 0), 2)),
            }
            for u in people
            for how in (RIGHTS["assistant"][role(u)],)
        ],
    }  # fmt: skip


@call("POST", right="accounts", act="ai_changed")
def set_limits(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    speaks_of(request, "Ask AI")
    month, day = _dollars(data.get("month")), _asks(data.get("day"))
    with changing(request.user):
        of = Setting.objects.select_for_update().get(pk=Setting.now().pk)
        if data.get("version") != of.version:
            raise Stop(409, "changed", OTHER)
        before = [None if of.month_most is None else float(of.month_most), of.day_most]
        after = [None if month is None else float(month), day]
        if before != after:
            of.month_most, of.day_most, of.version = month, day, of.version + 1
            of.save(update_fields=["month_most", "day_most", "version"])
            note(request.user.username, "ai_changed", "Ask AI", month=[before[0], after[0]], day=[before[1], after[1]])
    return _settings()


either = one_address(settings, set_limits)


def _dollars(given: Any) -> Decimal | None:
    """None: no limit. 0 closes it for everybody."""
    if given is None:
        return None
    try:
        most = Decimal(str(given)) if not isinstance(given, bool) else None
    except InvalidOperation:
        most = None
    if most is None or not most.is_finite() or not 0 <= most <= 100_000:
        raise Stop(400, "month", "The limit of the month is an amount from 0 to 100,000 dollars, or none.")
    return round(most, 2)


def _asks(given: Any) -> int | None:
    if given is None:
        return None
    if type(given) is not int or not 1 <= given <= 1000:
        raise Stop(400, "day", "The limit of a day is a number of questions from 1 to 1,000, or none.")
    return given


@call("POST", right="accounts", act="rights_changed")
def switch(request: HttpRequest, pk: int) -> dict[str, Any]:
    """Opens the assistant for one person, or closes it. It is the right of the panel of the account, by itself."""
    on, by = body(request).get("on"), request.user
    if not isinstance(on, bool):
        raise Stop(400, "bad_request", UNREADABLE)
    with changing(by):
        user = User.objects.select_for_update(no_key=True).filter(pk=pk).first()
        if user is None:
            raise Stop(404, "gone", "There is no such account.")
        speaks_of(request, user.shown, ref=pk)
        if RIGHTS["assistant"][role(user)] != GIVEN:
            raise Stop(409, "given", "It comes with this role, so it cannot be switched here.")
        if may(user, "assistant") != on:
            before = _given(user)
            if on:
                Grant.objects.create(user=user, right="assistant", by=by)
            else:
                Grant.objects.filter(user=user, right="assistant").delete()
            touched(profile_of(user))  # a panel of this account that is open elsewhere reads it again
            after = _given(user)
            note(by.username, "rights_changed", user.shown, ref=pk, name=user.username, before=before, after=after)
            notices.tell([user], by, notices.RIGHTS, timezone.now(), **after)
    return _settings()


def _given(user: User) -> dict[str, Any]:
    of = role(user)
    return {"role": ROLES[of], "given": [r for r in rights_of(user) if RIGHTS[r][of] == GIVEN]}
