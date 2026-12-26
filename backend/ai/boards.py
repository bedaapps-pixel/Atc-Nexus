"""My dashboard by words (T132): what stands on it, and one change after the other. It is the person's own page, so what
they ask for happens at once, and Undo on the page takes it back, also later (`team/dashboards.py`). Each new card is
worked out here first, as the page will do it, so that none is put there that cannot be shown."""

from __future__ import annotations

import uuid
from collections.abc import Callable, Mapping, Sequence
from dataclasses import replace
from typing import Any

from planning.periods import DEFAULT_MONTHS
from planning.web import Stop
from team import dashboards
from team.notices import short

from .cards import DRAWN_THERE, READY, Look
from .makes import state_of, title_of
from .names import of_card
from .query import Query, Refused, in_words, table_of
from .tools import CHARTS, SPLIT, Desk, a_list, a_text, a_tool, an_object, set_of
from .unnamed import Unnamed

MOST = 6  # changes of one call
SAID_WHERE, SAID_VALUES, SAID_LETTERS = 6, 5, 60  # of what a card asks, as the provider hears of it
PARTS_MOST = 12  # of a ring
# What a ready card shows. Its title on the page stands in frontend/src/words/dashboard.ts.
ARE = {
    "ready": "Ready Now, a figure with its course over the last plans", "short": "Uncovered Shortage, a figure",
    "late_lines": "Late delivery lines, a figure", "starts": "Orders by the month they start, each in its state",
    "late": "Late delivery lines by supplier", "groups": "Orders by product group",
    "answers": "What one answer would free", "todo": "Materials by what to do",
    "below": "Materials below zero, week by week", "critical": "The ten critical materials",
    "flow": "Who frees the orders, from their Start to whoever has to answer",
    "waits": "What the orders wait for, a list", "buy": "Materials to buy, a list",
}  # fmt: skip
# How each is drawn when nothing is said, and as what else it can be drawn (`kindsOf` in frontend/src/cards.ts).
FIRST = {"ready": "figure", "short": "figure", "late_lines": "figure", "starts": "stacked", "late": "lying",
         "groups": "ring", "answers": "lying", "todo": "bars", "below": "area", "critical": "table", "flow": "flow",
         "waits": "list", "buy": "list"}  # fmt: skip
# Those that the page works out itself say here what they hold, as `DRAWN` there does. How many answers there are is not
# known here, so a ring of them is left to the page.
_PLAIN: dict[str, Any] = {"labels": [""], "labelKind": "text", "series": [{"values": [1]}]}
HOLDS = {"answers": _PLAIN, "todo": _PLAIN, "critical": _PLAIN,
         "below": _PLAIN | {"labelKind": "date"}}  # fmt: skip
SLICES = {"supplier": "Supplier", "group": "Product group", "state": "State", "month": "Month of Start"}


def _sort_of(kind: str) -> str:
    """What asks the same can be drawn otherwise: a chart as every other chart, or as a table of its points."""
    return kind if kind in ("figure", "list", "flow") else "chart"


def my_dashboard(desk: Desk, given: Mapping[str, Any]) -> str:
    cards, unnamed = _cards(desk), Unnamed()
    if not cards:
        return "Nothing stands on their dashboard yet. Put a card on it with change_dashboard."
    lines = [f"- {c['id']}: {_said(desk, unnamed.of(c))}; drawn as {c['kind']}" for c in cards]
    slicers = ", ".join(dashboards.of(desk.user)["slicers"]) or "none"
    return "\n".join(["The cards, in their order, each by its id:", *lines, f"Slicers over all of them: {slicers}."])


ANOTHER = "a card of another version, which cannot be worked out any more"


def _said(desk: Desk, card: Mapping[str, Any]) -> str:
    """A card is kept for months, and may have come from a colleague: what it is filtered by goes out as symbols also
    when no plan has it any more, and no more of its words than tell which card it is."""
    what, more = card["of"], ""
    if isinstance(what, str):
        says = ARE.get(what, ANOTHER)
    elif not dashboards.asks(what):
        says = ANOTHER
    else:
        query = Query.of(what["query"])
        fields = table_of(query).by_id
        desk.learnt.append(of_card((h, v) for f, _, values in query.where if (h := fields[f].hides) for v in values))
        where = tuple(
            (f, op, tuple(v if fields[f].hides else short(v, SAID_LETTERS) for v in values[:SAID_VALUES]))
            for f, op, values in query.where[:SAID_WHERE]
        )
        if len(query.where) > SAID_WHERE or any(len(values) > SAID_VALUES for *_, values in query.where):
            more = ", and more than that"
        says = in_words(replace(query, where=where)) + more
    return desk.ledger.text(desk.known(f"“{card['title']}”, {says}" if card["title"] else says))


# ------------------------------------------------------------------ one change


def _put(desk: Desk, x: Mapping[str, Any]) -> str:
    ready = x["ready"]
    if ready and ready not in ARE:
        raise Refused(f"There is no ready card “{ready}”. There are: {', '.join(ARE)}.")
    kind = x["kind"] or (FIRST[ready] if ready else "")
    if ready and _sort_of(kind) != _sort_of(FIRST[ready]):
        raise Refused(f"This ready card is a {_sort_of(FIRST[ready])}. For another one ask a table and put that set.")
    title = title_of(desk, x["title"]) if x["title"] or not ready else ""  # a ready one has its own on the page
    asked: Any = ready or _asked(desk, x)
    there = next((c for c in _cards(desk) if c["of"] == asked and _sort_of(c["kind"]) == _sort_of(kind)), None)
    if there:
        raise Refused(f"This card stands there already, with the id {there['id']}. It can be drawn otherwise or moved.")
    kind = _shows(desk, asked, kind)
    return f"{title or ARE[ready]} is on it now, with the id {dashboards.add(desk.user, asked, kind, title, x['step'])}"


def _asked(desk: Desk, x: Mapping[str, Any]) -> dict[str, Any]:
    query = set_of(desk, x["set"])
    return {"query": query.kept(), "labels": x["labels"], "values": [*x["values"]], "split": x["split"]}


def _shows(desk: Desk, asked: Any, kind: str) -> str:
    """How it is drawn: as asked, or without a word on it as the page would. Refused in words when it cannot be, such as
    a figure that is three numbers."""
    if kind == "flow":
        return kind
    if isinstance(asked, str) and asked in HOLDS:
        there = kinds_of(HOLDS[asked])
    else:
        said = Look(desk, DEFAULT_MONTHS, "", {}, True, DEFAULT_MONTHS).card(asked, kind or "bars")
        if "refused" in said:
            raise Refused(said["refused"])
        there = kinds_of(said["chart"]) if "chart" in said else [kind or "bars"]
    return drawn_as(kind, there)


def drawn_as(kind: str, there: Sequence[str]) -> str:
    if kind == "bars" and "stacked" in there:
        kind = "stacked"  # the parts of a bar stand on each other
    if kind and kind not in there:
        raise Refused(f"What is in it cannot be drawn as {kind}. It can be: {', '.join(there)}.")
    return kind or there[0]


def kinds_of(chart: Mapping[str, Any]) -> list[str]:
    """As the page offers them (`kindsOf` in frontend/src/cards.ts); it draws the first where another one is asked. Both
    are held against tests/drawn_as.json."""
    values = [v for s in chart["series"] for v in s["values"]]
    above = all(v is None or v >= 0 for v in values)
    if len(chart["series"]) > 1 or chart.get("parts"):
        return ["stacked" if chart.get("parts") and above else "bars", "line", "table"]
    in_time = chart["labelKind"] in ("date", "month")
    ring = chart.get("whole") and above and any(values) and len(chart["labels"]) <= PARTS_MOST
    return ["bars", "lying", *(["line"] if in_time else []), *(["area"] if in_time and above else []),
            *(["ring"] if ring else []), "table"]  # fmt: skip


def _cards(desk: Desk) -> list[dict[str, Any]]:
    return [c for r in dashboards.of(desk.user)["rows"] for c in r["cards"]]


def _is(desk: Desk, x: Mapping[str, Any]) -> dict[str, Any]:
    there = next((c for c in _cards(desk) if c["id"] == x["card"]), None)
    if there is None:
        raise Refused(f"There is no card “{x['card']}” on it. my_dashboard gives their ids.")
    return there


def _take_off(desk: Desk, x: Mapping[str, Any]) -> str:
    dashboards.take_off(desk.user, _is(desk, x)["id"], x["step"])
    return "The card is taken off"


def _draw_as(desk: Desk, x: Mapping[str, Any]) -> str:
    card = _is(desk, x)
    if not x["kind"] or _sort_of(x["kind"]) != _sort_of(card["kind"]):
        raise Refused("A chart becomes another chart or a table, never a figure, a list or the flow. For that put "
                      "another card there, and take this one off.")  # fmt: skip
    kind = _shows(desk, card["of"], x["kind"])
    dashboards.change(desk.user, card["id"], {"kind": kind}, x["step"])
    return f"It is drawn as {kind} now"


def _ask_other(desk: Desk, x: Mapping[str, Any]) -> str:
    card, asked = _is(desk, x), _asked(desk, x)
    kind = _shows(desk, asked, x["kind"] or card["kind"])
    title = title_of(desk, x["title"])
    dashboards.change(desk.user, card["id"], {"of": asked, "kind": kind, "title": title}, x["step"])
    return f"The card shows {title} now"


def _rename(desk: Desk, x: Mapping[str, Any]) -> str:
    title = title_of(desk, x["title"])
    dashboards.change(desk.user, _is(desk, x)["id"], {"title": title}, x["step"])
    return f"It is called {title} now"


def _move(desk: Desk, x: Mapping[str, Any]) -> str:
    dashboards.move(desk.user, _is(desk, x)["id"], x["do"] == "to_top", x["step"])
    return "It stands in a row of its own at the top now" if x["do"] == "to_top" else "It stands at the end now"


def _slicer(desk: Desk, x: Mapping[str, Any]) -> str:
    if x["slicer"] not in SLICES:
        raise Refused(f"There is no slicer “{x['slicer']}”. There are: {', '.join(SLICES)}.")
    on = x["do"] == "slicer_on"
    dashboards.slicer(desk.user, x["slicer"], on, x["step"])
    return f"The slicer {SLICES[x['slicer']]} is {'over all cards' if on else 'taken off'} now"


DOES: dict[str, Callable[[Desk, Mapping[str, Any]], str]] = {
    "put": _put, "take_off": _take_off, "draw_as": _draw_as, "ask_other": _ask_other, "rename": _rename,
    "to_top": _move, "to_end": _move, "slicer_on": _slicer, "slicer_off": _slicer,
}  # fmt: skip


def change_dashboard(desk: Desk, given: Mapping[str, Any]) -> str:
    """One after the other. What was done before one that is refused stays, and the provider is told of both."""
    changes = given["changes"]
    if not 1 <= len(changes) <= MOST:
        raise Refused(f"One to {MOST} changes at once.")
    done: list[str] = []
    step = uuid.uuid4().hex[:12]  # Undo takes them back together
    for x in changes:
        if x["do"] not in DOES:
            raise Refused(f"There is no change “{x['do']}”. There are: {', '.join(DOES)}.")
        try:
            done.append(DOES[x["do"]](desk, {**x, "step": step}))
        except (Refused, Stop) as e:
            why = str(e) if isinstance(e, Refused) else e.body["message"]
            before = f"Done before it: {'; '.join(done)}. Do not do that again. " if done else ""
            raise Refused(f"{before}{x['do']}: {why}") from None
    state = state_of({"view": "mine"})
    page = {"what": "page", "title": "My dashboard", "page": "overview", "state": state, "left": []}
    symbol = desk.ledger.show("w", page)
    seen = " They show it to others, who see this too: say that as well." if dashboards.seen_by(desk.user) else ""
    return (f"{desk.ledger.text(desk.known('; '.join(done)))}. This is done, on their own page.{seen} Say it in one "
            f"sentence, with [[{symbol}]], which opens the page, on a line of its own.")  # fmt: skip


TOOLS = [
    a_tool("my_dashboard", "What stands on the dashboard that this person made for themselves, the view My dashboard "
           "of Overview: its cards with their ids, and its slicers. Look before you change a card that is there."),
    a_tool("change_dashboard", f"Changes My dashboard, the person's own page, at once: one to {MOST} changes, one "
           "after the other. Only when they ask for something on their dashboard. A card always follows the plan in "
           "use and the months of the page.",
           changes=a_list("In their order", an_object(
               do=a_text("put: a new card, one of the ready ones or your own. take_off. draw_as: another kind of "
                         "chart, or a table. ask_other: the card shows another set. rename. to_top and to_end: its "
                         "place. slicer_on, slicer_off: a choice over all cards", enum=[*DOES]),
               card=a_text("The id of a card that is there. Empty for put and for slicers"),
               ready=a_text("put: a ready card, before you build one of your own: "
                            f"{'; '.join(f'{k} = {v}' for k, v in ARE.items())}. Else empty"),
               set=a_text("put without a ready card, and ask_other: the set it shows, such as d1. Else empty"),
               kind=a_text("How it is drawn. figure: one number. list: the rows of a set with exactly its columns, for "
                           "a table of orders or materials; the person can filter it. table: a chart as a small table. "
                           "lying: bars that lie, for names. Empty: as it is, or as usual",
                           enum=["", "figure", "list", "bars", "lying", *(k for k in CHARTS if k != "bars"), "area",
                                 "ring", "table"]),
               labels=a_text("Of a chart, the column whose values stand along the axis. Else empty"),
               values=a_list("Of a chart one to four columns of numbers, of a figure one. Else nothing"),
               split=a_text(SPLIT),
               title=a_text("In a few words of English, without figures. Empty for a ready card, and where it stays"),
               slicer=a_text("For slicer_on and slicer_off. Else empty", enum=["", *SLICES])))),
]  # fmt: skip
assert {*ARE} == {*READY, *DRAWN_THERE}
DO = {"my_dashboard": my_dashboard, "change_dashboard": change_dashboard}
