"""The addresses of the assistant. The application itself only writes a question down and reads its answer: whoever
answers it is another container (`management/commands/assist.py`), and only that one has the key."""

from __future__ import annotations

import uuid
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from django.db import IntegrityError, transaction
from django.db.models import F, Sum
from django.http import HttpRequest, HttpResponse
from django.utils import timezone
from django.utils.http import content_disposition_header

from planning import kept
from planning.excel import XLSX
from planning.models import Site, User
from planning.web import UNREADABLE, Stop, body, call, note, one_address, readable, speaks_of, whole
from team import my_reports
from team.accounts import GONE, ROLES, changing, key_of, photos, profile_of, rights_changed, touched
from team.models import Grant
from team.rights import GIVEN, RIGHTS, YES, may, rights_of, role

from . import makes, money, regular, report_changes, steps, talks
from .models import Ask, Paper, Regular, Setting, Spent, Talk
from .papers import FILES, file_name
from .unnamed import Unnamed

QUESTION_MOST = 2000  # letters
GOES_ON = timedelta(hours=8)  # so long the panel opens with the last conversation
OPEN_MOST = 2  # questions of one person at once, each in a conversation of its own: three are answered at a time
SHOWN_MOST = 30  # questions of one conversation
PAPERS_SHOWN = 100
KINDS = ("order", "material", "supplier")
LARGE = ("talk__said", "talk__ledger")  # what went to the provider: no page shows it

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
    last = (
        Ask.objects.filter(talk__user=request.user, at__gt=since)
        .order_by("-pk")
        .select_related("talk")
        .defer(*LARGE)
        .first()
    )
    return {"why": why, "words": CLOSED.get(why, ""), "voice": Setting.now().voice,
            "talk": _talk(last.talk) if last else None}  # fmt: skip


@call("GET", right="assistant")
def talk(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    return _talk(_mine(request.user, key))


def _mine(user: User, key: uuid.UUID) -> Talk:
    """That of somebody else is said not to be there."""
    if there := Talk.objects.filter(key=key, user=user).defer("said", "ledger").first():  # both are large
        return there
    raise Stop(404, "gone", "This conversation is not there any more.")


def _talk(of: Talk) -> dict[str, Any]:
    asks = [*of.asks.order_by("-pk")[:SHOWN_MOST]][::-1]
    unnamed = Unnamed(but="\n".join(x.question for x in asks))
    return {
        "key": of.key, "title": talks.title_of(of, unnamed),
        "asks": [_ask(x, unnamed) for x in asks],
    }  # fmt: skip


def _ask(x: Ask, unnamed: Unnamed) -> dict[str, Any]:
    return {
        "key": x.key, "question": x.question, "at": x.at, "state": x.state, "doing": x.doing,
        "answer": _shown(x, unnamed), "why": x.why, "good": x.good, "did": x.did,
    }  # fmt: skip


def _shown(x: Ask, unnamed: Unnamed) -> dict[str, Any] | None:
    """What a proposal would do stays here (`makes.carry_out`): the page has it in words."""
    if not x.answer:
        return x.answer
    places = {k: {n: v for n, v in p.items() if n != "give"} for k, p in x.answer["places"].items()}
    return unnamed.of(x.answer | {"places": places, "next": unnamed.questions(x.answer.get("next", []))})


@call("POST", right="assistant")
def ask(request: HttpRequest) -> dict[str, Any]:
    data, user = body(request), request.user
    question = data.get("question")
    if not isinstance(question, str) or not question.strip():
        raise Stop(400, "question", "Write a question first.")
    if len(question) > QUESTION_MOST:
        raise Stop(400, "question", f"A question has {QUESTION_MOST:,} letters at most. Make it shorter.")
    key, place = key_of(data, "key"), _place(data.get("place"))
    if there := Ask.objects.filter(key=key, talk__user=user).select_related("talk").defer(*LARGE).first():
        return _talk(there.talk)  # the second press of the same question
    if why := why_closed(user):
        raise Stop(409, why, CLOSED[why])
    try:
        with transaction.atomic():
            kept.mine(user)  # two at once are asked one after the other
            of = _mine(user, key_of(data, "talk")) if data.get("talk") else Talk.objects.create(user=user)
            open_ = [*Ask.objects.filter(talk__user=user, state__in=Ask.OPEN).values_list("talk", flat=True)]
            if of.pk in open_:
                raise Stop(409, "busy", "Your last question is still being answered.")
            if len(open_) >= OPEN_MOST:
                raise Stop(409, "busy", "Two of your chats are still being answered. Wait for one, or stop it.")
            Ask.objects.create(
                talk=of, key=key, question=question.strip(), place=place, detailed=data.get("detailed") is True
            )
            of = talks.asked(of, question, place)
            money.add(user, asks=1)
    except IntegrityError:  # the key of a question of somebody else
        raise Stop(400, "bad_request", UNREADABLE) from None
    return _talk(of)


def _place(given: Any) -> dict[str, Any]:
    """The page, and the thing that is open there; `board`: they look at their own dashboard. It is only a hint, so what
    cannot be read is left out."""
    if not isinstance(given, dict):
        return {}
    said = {k: v for k in ("page", "kind", "id") if isinstance(v := given.get(k), str) and readable(v) and len(v) < 400}
    if said.get("kind") not in KINDS:
        said.pop("kind", None)
        said.pop("id", None)
    return said | ({"board": True} if given.get("board") is True else {})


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


@call("POST", right="assistant")
def do(request: HttpRequest) -> dict[str, Any]:
    """The press under a proposal: `yes` carries it out, else it is laid aside. What it is stands here and not in what
    the page sends."""
    x, data = _of_mine(request), body(request)
    symbol, yes = data.get("symbol"), data.get("yes")
    if not isinstance(symbol, str) or not isinstance(yes, bool):
        raise Stop(400, "bad_request", UNREADABLE)
    makes.carry_out(request.user, x, symbol, yes)
    return _talk(x.talk)


@call("POST", right="assistant")
def ran(request: HttpRequest) -> dict[str, Any]:
    """The page says that it begins to carry out the steps of an answer, and how far it came."""
    x, data = _of_mine(request), body(request)
    symbol, how, again = data.get("symbol"), data.get("how"), data.get("again", False)
    if not isinstance(symbol, str) or how not in steps.RAN or not isinstance(again, bool):
        raise Stop(400, "bad_request", UNREADABLE)
    steps.ran(x, symbol, how, whole(data.get("steps", 0), "steps", 0, 100), again)
    return _talk(x.talk)


@call("POST", right="assistant")
def look(request: HttpRequest) -> dict[str, Any]:
    """The page has come to a step that changes the reports of this person. What the step does stands here and not in
    what the page sends. Gives their reports as they are then."""
    x, data = _of_mine(request), body(request)
    symbol = data.get("symbol")
    if not isinstance(symbol, str):
        raise Stop(400, "bad_request", UNREADABLE)
    report_changes.carry_out(request.user, x, symbol, whole(data.get("step"), "step", 0, 100))
    return my_reports.own(request.user)


def _of_mine(request: HttpRequest) -> Ask:
    x = (
        Ask.objects.filter(key=key_of(body(request), "key"), talk__user=request.user)
        .select_related("talk")
        .defer(*LARGE)
        .first()
    )
    if x is None:
        raise Stop(404, "gone", "This question is not there any more.")
    return x


# ------------------------------------------------------------------ files, and what comes by itself


@call("GET", right="assistant")
def mine(request: HttpRequest) -> dict[str, Any]:
    """The reports and alerts of this person, and the files that were made for them."""
    return _mine_all(request.user)


def _mine_all(user: User) -> dict[str, Any]:
    regulars, unnamed = Regular.objects.filter(user=user).order_by("-pk"), Unnamed()
    papers = (
        Paper.objects.filter(user=user)
        .order_by("-pk")
        .values("key", "title", "at", "cutoff", "rows", files=F("recipe__files"))
    )
    return {
        "there": Setting.now().seen,
        "regulars": [unnamed.of(regular.said_of(x)) for x in regulars],
        "papers": [unnamed.of(x | {"files": [of for of in FILES if of in x["files"]]}) for x in papers[:PAPERS_SHOWN]],
    }


@call("POST", right="assistant")
def change_regular(request: HttpRequest, pk: int) -> dict[str, Any]:
    """`on`, `days` with `hour`, `asked`, `now`, or `remove`."""
    data, user = body(request), request.user
    if type(version := data.get("version")) is not int:
        raise Stop(400, "bad_request", UNREADABLE)
    if data.get("remove") is True:
        regular.remove(user, pk, version)
    elif data.get("now") is True:
        regular.soon(user, pk, version)
    elif isinstance(data.get("on"), bool):
        regular.change(user, pk, version, on=data["on"])
    else:
        try:
            days, hour = regular.when_of(data.get("days"), data.get("hour"))
        except ValueError as e:
            raise Stop(400, "bad_request", str(e)) from None
        regular.change(user, pk, version, days=days, hour=hour, asked=data.get("asked") is True and not days)
    return _mine_all(user)


def _paper(request: HttpRequest, key: uuid.UUID, of: str, kind: str, end: str) -> HttpResponse:
    """Only to the person for whom it was made; and that it was taken stays written down, as of every other file."""
    there = Paper.objects.filter(key=key, user=request.user).exclude(**{of: None}).defer(*{*FILES} - {of}).first()
    if there is None:
        raise Stop(404, "gone", "This file is not there any more. They are kept for 30 days.")
    told = {"report": there.title, "revision": there.revision, "rows": there.rows, "shown": "Made by Ask AI"}
    note(request.user.username, "exported", "assistant", **told)
    response = HttpResponse(bytes(getattr(there, of)), content_type=kind)
    response["Content-Disposition"] = content_disposition_header(True, f"{file_name(there)}.{end}")
    return response


@call("GET", right="export", act="exported")
def paper_excel(request: HttpRequest, key: uuid.UUID) -> HttpResponse:
    return _paper(request, key, "excel", XLSX, "xlsx")


@call("GET", right="export", act="exported")
def paper_pdf(request: HttpRequest, key: uuid.UUID) -> HttpResponse:
    return _paper(request, key, "pdf", "application/pdf", "pdf")


SLIDES = "application/vnd.openxmlformats-officedocument.presentationml.presentation"


@call("GET", right="export", act="exported")
def paper_powerpoint(request: HttpRequest, key: uuid.UUID) -> HttpResponse:
    return _paper(request, key, "powerpoint", SLIDES, "pptx")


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
    given = {*Grant.objects.filter(right__in=("assistant", "export")).values_list("user", "right")}

    def has(u: User, right: str) -> bool:
        how = RIGHTS[right][role(u)]
        return how == YES or (how == GIVEN and (u.pk, right) in given)

    pictures = photos()
    people = sorted(User.objects.filter(is_active=True), key=lambda u: (role(u), u.shown.casefold(), u.pk))
    asks = sum(x["asks"] for x in used.values())
    return {
        "version": of.version,
        "month": money.month_of_settings(of) | {"asks": asks},
        "day": of.day_most,
        "voice": of.voice,
        "there": of.there,
        "trouble": of.trouble if of.has_key else "none",
        "rated": {
            "good": Ask.objects.filter(good=True).count(),
            "wrong": Ask.objects.filter(good=False).count(),
        },
        "people": [
            {
                "id": u.pk, "fullName": u.shown, "photo": pictures.get(u.pk), "role": ROLES[role(u)],
                "on": has(u, "assistant"),
                "byRole": RIGHTS["assistant"][role(u)] != GIVEN,  # so there is nothing to switch
                "files": has(u, "export"),
                "asks": used.get(u.pk, {}).get("asks", 0),
                "cost": float(round(used.get(u.pk, {}).get("cost", 0), 2)),
            }
            for u in people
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


@call("POST", right="accounts", act="ai_voice")
def set_voice(request: HttpRequest) -> dict[str, Any]:
    """Opens speaking for everybody who may ask, or closes it."""
    on = body(request).get("on")
    if not isinstance(on, bool):
        raise Stop(400, "bad_request", UNREADABLE)
    speaks_of(request, "Ask AI")
    with changing(request.user):
        of = Setting.objects.select_for_update().get(pk=Setting.now().pk)
        if of.voice != on:  # the limits stand in a form of their own, so their version stays
            of.voice = on
            of.save(update_fields=["voice"])
            note(request.user.username, "ai_voice", "Ask AI", on=on)
    return _settings()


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
            raise Stop(404, "gone", GONE)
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
            rights_changed(by, user, before, _given(user))
    return _settings()


def _given(user: User) -> dict[str, Any]:
    of = role(user)
    return {"role": ROLES[of], "given": [r for r in rights_of(user) if RIGHTS[r][of] == GIVEN]}
