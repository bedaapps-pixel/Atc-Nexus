"""From a question to its answer: the provider asks Nexus for what it needs, a few times, and then writes. What it wrote
is shown only when every figure and every name in it is one that Nexus gave (`ledger.faults`)."""

from __future__ import annotations

import hashlib
import json
import logging
from collections.abc import Mapping
from decimal import Decimal
from typing import Any

from django.db import connection, transaction
from django.db.models import F
from django.utils import timezone

from planning.models import Batch, Site
from planning.steps import standing
from planning.web import DEFAULT_MONTHS
from team import faults, my_reports
from team.my_reports import is_own
from team.rights import may

from . import money, talks
from .handbook import page_name
from .ledger import Ledger
from .models import Ask, Setting, Talk
from .offered import TOOLS, carried_out, doing
from .prompt import SYSTEM
from .provider import Away, Provider
from .query import Query, in_words
from .reply import taken_apart
from .tables import TABLES
from .tools import Desk, told_whole

log = logging.getLogger("nexus.ai")

STEPS_MOST = 10  # times the provider is asked for one answer
WRITTEN_AGAIN = 2  # times it may write an answer again that could not be shown
LAST_SAID = 2  # times it is told so; the second time nothing is looked up any more
TALK_MOST = 150_000  # letters of what was said before: then a conversation begins anew by itself

MADE_FOR = "made for"  # in what is kept of a conversation: the instructions, tools, model and list it was begun with
PLAN = ("revision", "exclusions", "active__written")  # another one of these, and the figures are others

LAST = "This was the last thing you could look up. Answer now with what you have, and say what is missing."
AGAIN = "Nexus could not show this answer. {} Write the whole answer again, with the symbols, and nothing about this."
IN_SHORT = "They want it short."
IN_DETAIL = "They want it in detail."
ON_BOARD = ("They look at My dashboard now: a chart, a table or a figure that they ask for belongs on it, and “it” or "
            "“this card” is one of its cards. A question gets an answer as always.")  # fmt: skip
NO_TITLE = "The conversation has no title yet."
EMPTY = "There were no words in it."


class Ended(Exception):
    """No answer comes of it. `why` is told to the person in the words of the page."""

    def __init__(self, why: str):
        super().__init__(why)
        self.why = why


def within_month() -> None:
    most = Setting.now().month_most
    if most is not None and money.spent_in_month() >= most:
        raise Ended("month")


def ended_by(stop: str) -> Ended:
    """Why no answer comes, from what the provider stopped at."""
    return Ended({"refusal": "declined", "max_tokens": "long"}.get(stop, "fault"))


def trouble(why: str = "") -> None:
    """Whether the provider takes questions of ours: `key` and `credit` last until it takes one again."""
    why = "" if why == "away" else why
    Setting.objects.filter(pk=1).exclude(trouble=why).update(trouble=why)


class Stopped(Exception):
    """The person stopped it."""


def answer(ask: Ask, provider: Provider) -> None:
    """Whatever happens, the question is closed afterwards, and what it cost is written down."""
    try:
        made = _asked(ask, provider)
    except Stopped:
        return
    except Ended as e:
        _close(ask, Ask.State.FAILED, why=e.why)
    except Away as e:
        trouble(e.why)
        _close(ask, Ask.State.FAILED, why=e.why)
    except Exception as e:
        if not Ask.objects.filter(pk=ask.pk).exists():
            return  # its person removed the conversation meanwhile
        log.error("a question could not be answered: %s", type(e).__name__)  # its words can hold the question
        faults.caught(e, "assistant")
        # What was said before can be the very thing that the provider does not take: the next question begins anew.
        Talk.objects.filter(pk=ask.talk_id).update(said=[], ledger={}, revision=0)
        _close(ask, Ask.State.FAILED, why="fault")
    else:
        trouble()
        _close(ask, Ask.State.DONE, answer=made)


def _close(ask: Ask, state: str, **more: Any) -> None:
    """One that was stopped meanwhile stays stopped."""
    there = Ask.objects.filter(pk=ask.pk, state=Ask.State.WORKING)
    there.update(state=state, done_at=timezone.now(), doing="", **more)


def _asked(ask: Ask, provider: Provider) -> dict[str, Any]:
    talk, user = ask.talk, ask.talk.user
    site = Site.objects.select_related("active").get(pk=1)
    if site.active is None:
        raise Ended("no_plan")
    if standing(site.active) != "ready":
        raise Ended("plan")
    # The figures of another plan are no figures of this one, so nothing of before is carried on, nor when the same plan
    # was worked out anew, as after a material was excluded (R042). Nor is what was said under other instructions, as
    # after a release: the provider refuses it.
    made_for = _made_for(provider.model, site)
    same = (
        talk.revision == site.revision
        and talk.ledger.get(MADE_FOR) == made_for
        and sum(len(str(m)) for m in talk.said) < TALK_MOST
    )
    ledger = Ledger(talk.ledger if same else None)
    desk = Desk(user, site, ledger)
    messages = [*(talk.said if same else []), {"role": "user", "content": _question(ask, desk, first=not same)}]
    # What was said is thrown away with a question that failed: the next one goes on from the last answer.
    said = _said(ask, provider, desk, messages)
    reply = taken_apart(said)
    named = told_whole(desk, ledger.places(f"{reply.title}\n{reply.words}"))
    with transaction.atomic():
        there = Talk.objects.select_for_update().filter(pk=talk.pk)
        there.only("pk").get()
        if not Ask.objects.filter(pk=ask.pk, state=Ask.State.WORKING).exists():
            raise Stopped  # nothing of it is shown, so the conversation does not speak of it either
        there.update(said=messages, ledger=ledger.kept() | {MADE_FOR: made_for}, revision=site.revision)
        asks_next = talks.answered(desk, talk.pk, reply, named)
    return {
        "text": reply.words,
        "places": {symbol: named[symbol] for symbol in ledger.places(reply.words)},
        "about": [_about(ledger, x) for x in ledger.used(reply.words)],
        "plan": {"revision": site.revision, "cutoff": site.active.cutoff.isoformat()},
        "next": asks_next,
    }


def _made_for(model: str, site: Site) -> str:
    of = [model, SYSTEM, TOOLS, site.exclusions, site.active.written]
    return hashlib.sha256(json.dumps(of, sort_keys=True).encode()).hexdigest()[:16]


def _said(ask: Ask, provider: Provider, desk: Desk, messages: list[dict[str, Any]]) -> str:
    """`messages` only ever grows: the provider refuses a conversation whose past was changed."""
    again, spent, broken, told_last = 0, Decimal(0), False, 0
    for step in range(1, STEPS_MOST + 1):
        _still_open(ask, desk)
        if spent >= money.ONE_END:
            raise Ended("steps")
        if not connection.in_atomic_block:
            connection.close()  # it can take a minute, and the database has only so many places
        reply = provider.say(SYSTEM, TOOLS, messages)
        cost = money.cost(provider.model, reply.used)
        spent += cost
        money.add(desk.user, cost=cost)
        Ask.objects.filter(pk=ask.pk).update(cost=F("cost") + cost, steps=step, model=provider.model)
        if reply.stop == "schema_enforcement_failed" and not broken:
            broken = True  # nothing of it is kept, and the same question often goes well the second time
            continue
        if reply.stop not in ("tool_use", "end_turn"):
            raise ended_by(reply.stop)
        messages.append({"role": "assistant", "content": reply.content})
        if reply.stop == "tool_use":
            last = bool(told_last) or step >= STEPS_MOST - 1 - WRITTEN_AGAIN or spent >= money.ONE_MOST
            if told_last >= LAST_SAID:
                raise Ended("steps")
            told_last += last
            messages.append(
                {"role": "user", "content": _looked_up(ask, desk, reply.calls, last, open_=told_last < LAST_SAID)}
            )
            continue
        wrong = desk.ledger.faults(reply.text) if taken_apart(reply.text or "").words else [EMPTY]
        if not wrong:
            return reply.text
        again += 1
        if again > WRITTEN_AGAIN:
            raise Ended("unsure")
        messages.append({"role": "user", "content": AGAIN.format(" ".join(wrong))})
    raise Ended("steps")


def _still_open(ask: Ask, desk: Desk) -> None:
    """Asked again before every step: somebody can stop it, take the right away, or reach the limit meanwhile."""
    if not Ask.objects.filter(pk=ask.pk, state=Ask.State.WORKING).exists():
        raise Stopped
    desk.user.refresh_from_db()
    if not desk.user.is_active or not may(desk.user, "assistant"):
        raise Ended("not_allowed")
    within_month()
    if Site.objects.values_list(*PLAN).get(pk=1) != (desk.site.revision, desk.site.exclusions, desk.batch.written):
        raise Ended("plan")


def _looked_up(ask: Ask, desk: Desk, calls: list[dict[str, Any]], last: bool, *, open_: bool) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for call in calls:
        Ask.objects.filter(pk=ask.pk).update(doing=doing(call["name"], call["input"]))
        said, refused = carried_out(desk, call["name"], call["input"]) if open_ else (LAST, True)
        out.append({"type": "tool_result", "tool_use_id": call["id"], "content": said, "is_error": refused})
    return [*out, {"type": "text", "text": LAST}] if last else out


# ------------------------------------------------------------------ what stands around the question


def _question(ask: Ask, desk: Desk, *, first: bool) -> str:
    batch: Batch = desk.batch
    # A conversation can go on after midnight. What was said before is never changed, so the day is said each time.
    around = [f"Today is {desk.today:%A} {desk.today}.", *([f"The files are of {batch.cutoff}."] if first else [])]
    if page := page_name(ask.place.get("page", "")) or _own_report(desk, ask.place.get("page", "")):
        around.append(f"The person is on the page {page}.")
    if thing := _thing(desk, ask.place):
        around.append(f"{thing} is open there: “this” means it.")
    if ask.place.get("board"):
        around.append(ON_BOARD)
    around.append(IN_DETAIL if ask.detailed else IN_SHORT)
    if ask.talk.title_by == Talk.TitleBy.QUESTION:
        around.append(NO_TITLE)
    said = desk.known(ask.question)
    desk.ledger.typed.append(said)
    return f"{' '.join(around)}\n\n{said}".strip()


def _own_report(desk: Desk, page: str) -> str:
    """The page of a report that somebody had built: by its id, and its name as it may go out."""
    name = page.removeprefix("reports/")
    look = my_reports.look_of(desk.user, name) if is_own(name) else {}
    if not look:
        return ""
    desk.learns(look.get("names", ()))
    return f"Reports, on the report {name} that was built with you, “{desk.known(look['name'])}”"


def _thing(desk: Desk, place: Mapping[str, Any]) -> str:
    kind, key = place.get("kind"), str(place.get("id") or "")
    if not key:
        return ""
    if kind == "order":
        return desk.ledger.name("O", key)
    if kind == "material":
        code, _, uom = key.rpartition("|")
        return desk.ledger.name("M", code or key, uom=uom if code else "")
    if kind == "supplier":
        of, _, name = key.partition(":")
        letter = {"supplier": "S", "po": "P", "transfer": "T"}.get(of)
        return desk.ledger.name(letter, name) if letter and name else ""
    return ""


def _about(ledger: Ledger, symbol: str) -> dict[str, Any]:
    """Where the figures come from: the panel of an order, or a page with its rows in words and what a link needs."""
    if order := ledger.names.get(symbol):
        return {
            "table": "order",
            "page": page_name("orders"),
            "shown": order["label"],
            "months": DEFAULT_MONTHS,
            "start": "",
        }
    kept = ledger.sets[symbol]
    if "what_if" in kept:
        shown = "; ".join(kept["what_if"])
        return {"table": "what_if", "page": "What if", "shown": shown, "months": DEFAULT_MONTHS, "start": ""}
    query = Query.of(kept)
    table = TABLES[query.table]
    return {
        "table": table.id, "page": table.page, "shown": in_words(query), "months": query.months, "start": query.start,
    }  # fmt: skip
