"""The conversations of one person: their list, what each is called, and the answers that were shared.

A conversation is its person's alone. A shared answer is one answer, to look at, for somebody who may ask the assistant
too: what waits for a press and the files that were made stay with whoever asked for them.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable, Mapping
from typing import Any

from django.db import transaction
from django.db.models import Exists, OuterRef, Q, QuerySet
from django.http import HttpRequest
from django.utils import timezone

from planning import kept
from planning.models import User
from planning.web import UNREADABLE, Stop, body, call, not_too_often, note, readable
from team import notices
from team.accounts import photos
from team.models import Notice
from team.notices import short
from team.rights import who_may
from team.tasks import person_of

from .ledger import SYMBOL
from .makes import filled
from .models import KEPT_FOR, Ask, Share, Talk
from .query import Refused
from .reply import NEXT_LETTERS, TITLE_MOST, Reply
from .tools import Desk
from .unnamed import Unnamed

LISTED_MOST = 200
ABOUT_MOST = 40  # things of one conversation
WORDS_MOST = 20_000  # letters it is found by
SAYS_MOST = 200
SHARED_MOST = 50  # people, with one press
FIND_MOST = 100  # letters
SHOWN = ("page", "message", "step")  # of what stands under an answer; the rest belongs to whoever asked for it

GONE = "This conversation is not there any more."


# ------------------------------------------------------------------ what is written down while it goes on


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


def answered(desk: Desk, talk_id: int, reply: Reply, named: Mapping[str, Mapping[str, Any]]) -> list[str]:
    """What the answer says of its conversation, and what may be asked next in the words that a person reads. `named`:
    what stands in the place of each symbol of its title and its words."""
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
    by = [f"ask__talk__user__{x}" for x in ("username", "first_name", "last_name")]
    shares = _to(user).only("at", "ask__key", "ask__question", *by, *(["ask__answer", "ask__place"] if of else []))
    if of:
        shares = shares.filter(ask__talk__about__contains=[{"kind": kind, "id": of}])
    for word in find.split():
        shares = shares.filter(ask__question__icontains=word)
    talks, others = [*rows.defer("said", "ledger", "words")[:LISTED_MOST]], [*shares.order_by("-pk")[:LISTED_MOST]]
    unnamed = Unnamed() if talks or others else None  # most panels ask for the chats of a thing that has none
    if of:
        others = [x for x in others if _speaks_of(x.ask, {"kind": kind, "id": of})]
    # A code that they see no more finds nothing either.
    seen = [(x, unnamed.of(x.ask.question)) for x in others]
    seen = [(x, said) for x, said in seen if all(w.casefold() in said.casefold() for w in find.split())]
    return {"talks": [_row(x, unnamed) for x in talks], "shared": [_shared(x, said) for x, said in seen]}


def _to(user: User) -> QuerySet[Share]:
    """What colleagues show to this person. That of an account that is closed is shown no more, as their dashboard."""
    return Share.objects.filter(to=user, ask__talk__user__is_active=True).select_related("ask__talk__user")


def _speaks_of(ask: Ask, thing: dict[str, str]) -> bool:
    """The shared answer itself: what else its conversation speaks of is nothing for whoever got this one alone."""
    here = {k: ask.place.get(k) for k in ("kind", "id")}
    return here == thing or any(_thing(x) == thing for x in ((ask.answer or {}).get("places") or {}).values())


def _row(x: Talk, unnamed: Unnamed) -> dict[str, Any]:
    return {"key": x.key, "title": title_of(x, unnamed), "says": unnamed.of(x.says), "at": x.last_at,
            "pinned": x.pinned_at is not None, "open": x.open, "about": unnamed.things(x.about)}  # fmt: skip


def title_of(x: Talk, unnamed: Unnamed) -> str:
    """What a person typed is theirs, also when it names a material that is excluded now."""
    return unnamed.of(x.title) if x.title_by == Talk.TitleBy.ANSWER else x.title


def _shared(x: Share, question: str) -> dict[str, Any]:
    """What the conversation went on to say is not theirs, so only the question names it."""
    return {"key": x.ask.key, "title": short(question, TITLE_MOST), "by": x.ask.talk.user.shown, "at": x.at}


@call("POST", right="assistant")
def change(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    """`title`, `pinned`, or `remove`. Of two windows the later one holds: only its person changes it.

    Removed is gone for good, with its answers and whoever they were shared with. What was made from it stays, as the
    page says before the press: files, reports and alerts, tasks. So does what it cost.
    """
    data, user = body(request), request.user
    with transaction.atomic():
        kept.mine(user)  # no question comes into it meanwhile
        of = Talk.objects.select_for_update().defer("said", "ledger", "words").filter(key=key, user=user).first()
        if of is None:
            raise Stop(404, "gone", GONE)
        if data.get("remove") is True:
            _untell(Ask.objects.filter(talk=of).only("key"))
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
    places = {k: v for k, v in answer["places"].items() if "what" not in v or v["what"] in SHOWN}
    text = SYMBOL.sub(lambda m: m[0] if m[1] in places else "", answer["text"])
    return unnamed.of({**answer, "text": text, "places": places, "next": []})


def _may_get(user: User) -> list[User]:
    """Who may ask the assistant may see an answer of it, and nobody else: sharing opens it to no one."""
    others = User.objects.filter(is_active=True).exclude(pk=user.pk)
    return sorted(who_may(others, "assistant"), key=lambda u: (u.shown.casefold(), u.pk))


@call("GET", right="assistant")
def colleagues(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    user, ask = request.user, _to_share(request.user, key)
    has, pictures = {*Share.objects.filter(ask=ask).values_list("to_id", flat=True)}, photos()
    return {"people": [person_of(u, pictures) | {"has": u.pk in has} for u in _may_get(user)]}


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
        _untell([ask], but=to)
        now, new = timezone.now(), [may_get[pk] for pk in sorted({*to} - had)]
        if new:
            not_too_often(user.username, "answer_shared")
        Share.objects.bulk_create(Share(ask=ask, to=u, at=now) for u in new)
        notices.tell(new, user, notices.SHARED, now, title=short(ask.question, TITLE_MOST), ask=str(ask.key))
        if new:  # who saw it stays for good, and what was asked goes with the chat: so it does not stand here
            note(user.username, "answer_shared", to=[u.shown for u in new])
    return {}


def _untell(asks: Iterable[Ask], but: Iterable[int] = ()) -> None:
    """The words of a question stand in the notices of whoever was shown its answer, and go with it."""
    keys = [str(x.key) for x in asks]
    Notice.objects.filter(kind=notices.SHARED, detail__ask__in=keys).exclude(to__in=[*but]).delete()


@call("GET", right="assistant")
def shared(request: HttpRequest, key: uuid.UUID) -> dict[str, Any]:
    """One answer that somebody showed to this person."""
    there = _to(request.user).filter(ask__key=key).first()
    if there is None or not there.ask.answer:
        raise Stop(404, "gone", "This answer is not shared with you any more.")
    x, unnamed = there.ask, Unnamed()  # whoever reads it did not type the question
    return {"by": x.talk.user.shown, "ask": {
        "key": x.key, "question": unnamed.of(x.question), "at": x.at, "state": x.state, "doing": "",
        "answer": for_others(x.answer, unnamed), "why": "", "good": None, "did": {},
    }}  # fmt: skip


def clean_up() -> None:
    """A conversation goes as a whole, 30 days after it was last used. A pinned one stays; once it is let go it has 30
    days from then."""
    before = timezone.now() - KEPT_FOR
    old = Talk.objects.filter(last_at__lt=before, pinned_at=None).exclude(let_go_at__gte=before)
    for pk in [*old.values_list("pk", flat=True)]:
        with transaction.atomic():
            # Looked at again: a question may have come into it since.
            if of := old.select_for_update().only("pk").filter(pk=pk).first():
                _untell(Ask.objects.filter(talk=of).only("key"))
                of.delete()
