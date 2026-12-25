"""The conversations of one person: their list, what each is called, and the answers that were shared.

A conversation is its person's alone. A shared answer is one answer, to look at, for somebody who may ask the assistant
too: what waits for a press and the files that were made stay with whoever asked for them.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable, Mapping
from typing import Any

from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.http import HttpRequest
from django.utils import timezone

from planning.models import User
from planning.web import UNREADABLE, Stop, body, call, note, readable
from team import notices
from team.accounts import photos
from team.rights import may

from .ledger import SYMBOL
from .makes import filled
from .models import KEPT_FOR, Ask, Share, Talk
from .query import Refused
from .reply import NEXT_LETTERS, TITLE_MOST, Reply
from .tools import Desk, told_whole
from .unnamed import Unnamed

LISTED_MOST = 200
ABOUT_MOST = 40  # things of one conversation
WORDS_MOST = 20_000  # letters it is found by
SAYS_MOST = 200
SHARED_MOST = 50  # people, with one press
FIND_MOST = 100  # letters
HIDDEN = ("paper", "proposal", "run")  # what stands under an answer and belongs to whoever asked

GONE = "This conversation is not there any more."


# ------------------------------------------------------------------ what is written down while it goes on


def short(said: str, most: int) -> str:
    said = " ".join(said.split())
    return said if len(said) <= most else f"{said[: most - 1].rstrip()}…"


def asked(of: Talk, question: str, place: Mapping[str, str]) -> Talk:
    """With every question. The caller holds the transaction."""
    of = Talk.objects.select_for_update().defer("said", "ledger").get(pk=of.pk)
    of.last_at = timezone.now()
    of.title = of.title or short(question, TITLE_MOST)
    if place.get("id"):
        of.about = _with(of.about, [{"kind": place["kind"], "id": place["id"]}])
    of.words = _found_by(of.words, [question, place.get("id", "")])
    of.save(update_fields=["last_at", "title", "about", "words"])
    return of


def answered(desk: Desk, talk_id: int, reply: Reply) -> list[str]:
    """What the answer says of its conversation, and what may be asked next in the words that a person reads."""
    named = told_whole(desk, desk.ledger.places(f"{reply.title}\n{reply.words}"))
    names = [x for x in named.values() if "label" in x]
    first = next((x for x in reply.words.split("\n") if x.strip()), "")
    title = _filled(desk, reply.title)
    # The things that its name or its first line speak of. What stands further down is only mentioned.
    things = [x for x in (_thing(named[symbol]) for symbol in desk.ledger.places(f"{reply.title} {first}")) if x]
    with transaction.atomic():
        of = Talk.objects.select_for_update().defer("said", "ledger").get(pk=talk_id)
        if title and of.title_by == Talk.TitleBy.QUESTION:
            of.title, of.title_by = short(title, TITLE_MOST), Talk.TitleBy.ANSWER
        of.says = short(_filled(desk, first), SAYS_MOST)
        of.about = _with(of.about, things)
        of.words = _found_by(of.words, [title, *(x["label"] for x in names), *(x.get("name", "") for x in names)])
        of.save(update_fields=["title", "title_by", "says", "about", "words"])
    return [x for x in (_filled(desk, x) for x in reply.next) if x and len(x) <= NEXT_LETTERS]


def _filled(desk: Desk, said: str) -> str:
    """Empty when it cannot be said in words alone: then the page goes without it."""
    try:
        return " ".join(filled(desk, said).split())
    except Refused:
        return ""


def _thing(put: Mapping[str, Any]) -> dict[str, str] | None:
    """As the pages name it (`Ask.place`)."""
    label = put.get("label")
    match put.get("kind"):
        case "order":
            return {"kind": "order", "id": label}
        case "material" if put.get("uom"):
            return {"kind": "material", "id": f"{label}|{put['uom']}"}
        case "supplier":
            return {"kind": "supplier", "id": f"supplier:{label}"}
    return None


def _with(there: list[dict[str, str]], more: Iterable[dict[str, str]]) -> list[dict[str, str]]:
    return (there + [x for x in more if x not in there])[:ABOUT_MOST]


def _found_by(there: str, more: Iterable[str]) -> str:
    """Each once. The oldest go first when there is too much."""
    lines = dict.fromkeys(there.split("\n"))
    for x in more:
        line = " ".join(x.split())
        lines.pop(line, None)
        lines[line] = None
    return "\n".join(x for x in lines if x)[-WORDS_MOST:]


# ------------------------------------------------------------------ the list


@call("GET", right="assistant")
def listed(request: HttpRequest) -> dict[str, Any]:
    """`find`: words that it is found by, all of them. `kind` with `id`: only those about this thing."""
    user, find = request.user, request.GET.get("find", "")
    kind, of = request.GET.get("kind", ""), request.GET.get("id", "")
    if not all(readable(x) for x in (find, kind, of)) or len(find) > FIND_MOST:
        raise Stop(400, "bad_request", UNREADABLE)
    mine = Talk.objects.filter(user=user).filter(Exists(Ask.objects.filter(talk=OuterRef("pk"))))
    if of:
        mine = mine.filter(about__contains=[{"kind": kind, "id": of}])
    for word in find.split():
        mine = mine.filter(Q(title__icontains=word) | Q(words__icontains=word))
    open_ = Ask.objects.filter(talk=OuterRef("pk"), state__in=Ask.OPEN)
    # Pinned ones first, so that none of them falls behind the end of the list.
    rows = mine.annotate(open=Exists(open_)).order_by("pinned_at", "-last_at", "-pk")
    heavy = ("ask__talk__said", "ask__talk__ledger")
    shares = Share.objects.filter(to=user).select_related("ask__talk__user").defer(*heavy)
    if of:
        shares = shares.filter(ask__talk__about__contains=[{"kind": kind, "id": of}])
    for word in find.split():
        shares = shares.filter(Q(ask__talk__title__icontains=word) | Q(ask__question__icontains=word))
    unnamed = Unnamed()
    return {
        "talks": [_row(x, unnamed) for x in rows.defer("said", "ledger", "words")[:LISTED_MOST]],
        "shared": [_shared(x) for x in shares.order_by("-pk")[:LISTED_MOST]],
    }


def _row(x: Talk, unnamed: Unnamed) -> dict[str, Any]:
    return {"key": x.key, "title": title_of(x, unnamed), "says": unnamed.of(x.says), "at": x.last_at,
            "pinned": x.pinned_at is not None, "open": x.open, "about": unnamed.things(x.about)}  # fmt: skip


def title_of(x: Talk, unnamed: Unnamed) -> str:
    """What a person typed is theirs, also when it names a material that is excluded now."""
    return unnamed.of(x.title) if x.title_by == Talk.TitleBy.ANSWER else x.title


def _shared(x: Share) -> dict[str, Any]:
    """What the conversation went on to say is not theirs, so only the question names it."""
    return {"key": x.ask.key, "title": short(x.ask.question, TITLE_MOST), "by": x.ask.talk.user.shown, "at": x.at}


@call("POST", right="assistant")
def change(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    """`title`, `pinned`, or `remove`. Of two windows the later one holds: only its person changes it.

    Removed is gone for good, with its answers and whoever they were shared with. What was made from it stays, as the
    page says before the press: files, reports and alerts, tasks. So does what it cost.
    """
    data, user = body(request), request.user
    with transaction.atomic():
        User.objects.select_for_update(no_key=True).get(pk=user.pk)  # no question comes into it meanwhile
        of = Talk.objects.select_for_update().defer("said", "ledger", "words").filter(key=key, user=user).first()
        if of is None:
            raise Stop(404, "gone", GONE)
        if data.get("remove") is True:
            of.delete()
        elif isinstance(pinned := data.get("pinned"), bool):
            now = timezone.now()
            if pinned != (of.pinned_at is not None):
                of.pinned_at, of.let_go_at = (now, None) if pinned else (None, now)
                of.save(update_fields=["pinned_at", "let_go_at"])
        elif isinstance(title := data.get("title"), str) and readable(title) and title.strip():
            if len(title := " ".join(title.split())) > TITLE_MOST:
                raise Stop(400, "title", f"A name has {TITLE_MOST} letters at most.")
            of.title, of.title_by = title, Talk.TitleBy.PERSON
            of.save(update_fields=["title", "title_by"])
        else:
            raise Stop(400, "bad_request", UNREADABLE)
    return {"key": key}


# ------------------------------------------------------------------ an answer for a colleague


def for_others(answer: Mapping[str, Any], unnamed: Unnamed) -> dict[str, Any]:
    """The answer as somebody else sees it."""
    places = {k: v for k, v in answer["places"].items() if v.get("what") not in HIDDEN}
    text = SYMBOL.sub(lambda m: m[0] if m[1] in places else "", answer["text"])
    return unnamed.of({**answer, "text": text, "places": places, "next": []})


def _may_get(user: User) -> list[User]:
    """Who may ask the assistant may see an answer of it, and nobody else: sharing opens it to no one."""
    others = User.objects.filter(is_active=True).exclude(pk=user.pk)
    return sorted((u for u in others if may(u, "assistant")), key=lambda u: (u.shown.casefold(), u.pk))


@call("GET", right="assistant")
def colleagues(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    return _who_has(request.user, _to_share(request.user, key))


def _who_has(user: User, ask: Ask) -> dict[str, Any]:
    has, pictures = {*Share.objects.filter(ask=ask).values_list("to_id", flat=True)}, photos()
    return {
        "people": [
            {"id": u.pk, "fullName": u.shown, "photo": pictures.get(u.pk), "has": u.pk in has} for u in _may_get(user)
        ]
    }


def _to_share(user: User, key: uuid.UUID) -> Ask:
    there = Ask.objects.filter(key=key, talk__user=user, state=Ask.State.DONE).first()
    if there is None:
        raise Stop(404, "gone", "This answer is not there any more.")
    return there


@call("POST", right="assistant", act="answer_shared")
def share(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    """`to`: everybody who has it from now on. Who is not named any more does not see it any more."""
    to, user = body(request).get("to"), request.user
    if not isinstance(to, list) or len(to) > SHARED_MOST or not all(type(x) is int for x in to):
        raise Stop(400, "bad_request", UNREADABLE)
    with transaction.atomic():
        ask = Ask.objects.select_for_update().get(pk=_to_share(user, key).pk)  # two windows after each other
        may_get = {u.pk: u for u in _may_get(user)}
        if {*to} - {*may_get}:
            raise Stop(409, "not_open", "The assistant is not open for one of them any more. Look again.")
        had = {*Share.objects.filter(ask=ask).values_list("to_id", flat=True)}
        Share.objects.filter(ask=ask).exclude(to__in=to).delete()
        now, new = timezone.now(), [may_get[pk] for pk in sorted({*to} - had)]
        Share.objects.bulk_create(Share(ask=ask, to=u, at=now) for u in new)
        title = short(ask.question, TITLE_MOST)
        notices.tell(new, user, notices.SHARED, now, title=title, ask=str(ask.key))
        if new:
            note(user.username, "answer_shared", title, to=[u.shown for u in new])
    return _who_has(user, ask)


@call("GET", right="assistant")
def shared(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    """One answer that somebody showed to this person."""
    there = Share.objects.filter(ask__key=key, to=request.user).select_related("ask__talk__user").first()
    if there is None or not there.ask.answer:
        raise Stop(404, "gone", "This answer is not shared with you any more.")
    x = there.ask
    return {"by": x.talk.user.shown, "ask": {
        "key": x.key, "question": x.question, "at": x.at, "state": x.state, "doing": "",
        "answer": for_others(x.answer, Unnamed(but=x.question)), "why": "", "good": None, "did": {},
    }}  # fmt: skip


def clean_up() -> None:
    """The words go after 30 days. A pinned conversation stays whole; once it is let go it has 30 days from then."""
    before = timezone.now() - KEPT_FOR
    kept = Q(talk__pinned_at__isnull=False) | Q(talk__let_go_at__gte=before)
    Ask.objects.filter(at__lt=before).exclude(kept).delete()
    Talk.objects.filter(at__lt=before, asks=None).delete()
