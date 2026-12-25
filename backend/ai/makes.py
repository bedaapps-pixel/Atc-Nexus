"""What the provider can lay before the person. Files are made at once (`reports.py`): they are theirs alone, and change
nothing. Everything that would change something in Nexus is a proposal: it stands under the answer, and is carried out
only by the press of the person (`carry_out`), from what was kept here and never from what a page sends back.

Nothing here publishes, deletes, touches an account, writes to Odoo or sends anything out of Nexus. What leaves a
material out of Nexus deletes nothing: it can be brought back, here or in Settings.
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping, Sequence
from dataclasses import replace
from datetime import date
from typing import Any

from django.db import transaction
from django.utils import timezone

from planning import excluded, kept
from planning.lists_excel import NO_GROUP, STATE
from planning.models import Excluded, Idle, Material, Site, User
from planning.reports import REPORTS
from planning.web import Stop, needs
from team import tasks
from team.rights import may

from . import papers, regular
from .ledger import SYMBOL, Ledger
from .models import Ask, Regular, Talk
from .names import ARABIC, hidden
from .papers import number
from .query import Query, Refused, in_words, number_of, run
from .tables import NAMELESS, TABLES
from .tools import Desk, in_english, set_of, told_whole
from .unnamed import LISTS

DAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
TITLE_MOST, MESSAGE_MOST = 90, 3000
LEFT_MOST = 20  # materials that are excluded or brought back in one go
ORDERS_NAMED = 12  # of each state, on the card; Settings names them all
NO_FILES = "This person may not take files out of Nexus. A Super Admin can open that for them. Answer in words instead."
WAITS = "{} is laid before the person. Put [[{}]] on a line of its own, and say that nothing happens until they press."


# ------------------------------------------------------------------ words with figures in them


def filled(desk: Desk, said: str) -> str:
    """The words as a person reads them outside a page: in a file, a task or a message."""
    if wrong := desk.ledger.faults(said):
        raise Refused(" ".join(wrong))
    places = told_whole(desk, desk.ledger.places(said))
    if any("what" in x or "series" in x for x in places.values()):
        raise Refused("A chart, a file or a proposal cannot stand inside these words.")
    arabic = ARABIC.search(said)

    def put(m: Any) -> str:
        x = places[m[1]]
        if "label" in x:
            text = x.get("name") or x["label"] if m[2] else x["label"]
        elif x["kind"] in ("date", "month"):
            text = papers.shown(date.fromisoformat(x["value"]), x["kind"])
        else:
            value = number(x["value"]) if isinstance(x["value"], (int, float)) else str(x["value"] or "not known")
            text = f"{value}{'' if x['unit'] == '%' else ' '}{x['unit']}".strip()
            text += papers.left_out(x.get("without", 0))
        return f"\u2066{text}\u2069" if arabic else text  # it reads from left to right inside Arabic

    return SYMBOL.sub(put, said).replace("**", "")


def line_of(desk: Desk, said: str) -> str:
    """Words for a page: in English, in one line, with the names that a person reads."""
    return " ".join(filled(desk, in_english(said)).split())


def title_of(desk: Desk, said: str) -> str:
    title = line_of(desk, said)
    if not title or len(title) > TITLE_MOST:
        raise Refused(f"A title has 1 to {TITLE_MOST} letters.")
    return title


# ------------------------------------------------------------------ proposals


def lay(desk: Desk, act: str, title: str, says: Sequence[tuple[str, str]], give: Mapping[str, Any]) -> str:
    symbol = desk.ledger.show("p", {
        "what": "proposal", "act": act, "title": title, "says": [{"field": k, "after": v} for k, v in says if v],
        # `laid`: this very laying down, so that the same one said twice is told from an equal one of another day.
        "give": {**give, "laid": uuid.uuid4().hex},
    })  # fmt: skip
    return WAITS.format(symbol, symbol)


def when_in_words(days: Sequence[int], hour: str, asked: bool = False) -> str:
    if asked:
        return "Only when you ask for it"
    if not days:
        return "After every new plan"
    if len(days) == 7:
        return f"Every day at {hour}"
    return f"{', '.join(DAYS[d].capitalize() for d in days)} at {hour}"


def propose_alert(desk: Desk, given: Mapping[str, Any]) -> str:
    query, column = set_of(desk, given["set"]), given["column"]
    recipe = {"query": query.kept(), "column": column, "op": "", "value": "", "head": ""}
    if column:
        found = desk.ask(query)
        at = found.at(column)
        if at is None or found.columns[at].kind != "number":
            raise Refused(f"“{column}” is no column of numbers of this set.")
        try:
            edge = number_of(given["value"]) if given["op"] in regular.COMPARES else None
        except ValueError:
            edge = None
        if edge is None:
            raise Refused("An alert on a column needs above or below, and a number.")
        recipe |= {"op": given["op"], "value": str(edge), "head": found.columns[at].head}
    regular.fitting(desk, recipe)  # refused now, with the reason, and not on the day it looks
    title = title_of(desk, given["title"])
    says = [("Tells you of", regular.condition_in_words(recipe)), ("Looks", "After every new plan"),
            ("Tells", "What has changed, each time" if TABLES[query.table].compares else
             "Only what was not there the time before")]  # fmt: skip
    return lay(desk, "alert", title, says, {"recipe": recipe})


def propose_task(desk: Desk, given: Mapping[str, Any]) -> str:
    return lay(desk, "task", *task_of(desk, given))


def task_of(desk: Desk, given: Mapping[str, Any]) -> tuple[str, list[tuple[str, str]], dict[str, Any]]:
    """What a task is called, what the person reads of it, and what is given."""
    if not may(desk.user, "tasks"):
        raise Refused("This person may not take part in tasks.")
    title, words = title_of(desk, given["title"]), filled(desk, in_english(given["words"])).strip()
    if given["person"] in ("me", ""):
        who = desk.user
    else:
        named = desk.ledger.named(given["person"])
        some = [u for u in User.objects.filter(is_active=True) if named and u.shown == named["label"]]
        if named is None or named["kind"] != "person" or len(some) != 1:
            raise Refused("It is not clear who that is. Ask the person for the full name as Nexus shows it.")
        who = some[0]
    kind, key, label = _about(desk, given["about"])
    try:
        due = date.fromisoformat(given["due"]).isoformat() if given["due"] else ""
    except ValueError:
        raise Refused("“due” is a day such as 2026-12-31, or empty.") from None
    says = [("For", f"{who.shown}{' (you)' if who.pk == desk.user.pk else ''}"), ("About", label),
            ("Wanted by", papers.shown(date.fromisoformat(due), "date") if due else ""), ("Words", words)]  # fmt: skip
    # The materials that it names: once all of them are excluded the task is nowhere, as one about a material (R042).
    # That one goes with its own material alone, whatever others its words name.
    hidden(f"{title}\n{words}", desk.names, seen := Ledger())
    codes = {x["label"] for x in seen.names.values() if x["kind"] == "material" and not x.get("part")}
    names = [] if kind == "material" else sorted(codes)
    return (
        title,
        says,
        {"title": title, "words": words, "about": [kind, key], "who": who.pk, "due": due, "names": names},
    )


def _about(desk: Desk, symbol: str) -> tuple[str, str, str]:
    if not symbol:
        return "", "", ""
    there = desk.ledger.named(symbol)
    if there is None:
        raise Refused(f"“{symbol}” is no symbol that was given.")
    kind, label = there["kind"], there["label"]
    if kind == "order":
        return "order", label, label
    if kind == "material":
        whole = told_whole(desk, {"x": there})["x"]
        if not whole.get("uom"):
            raise Refused("This material is counted in two units, so a task cannot be about it. Name it in the words.")
        return "material", f"{label}|{whole['uom']}", label
    if kind in ("supplier", "po", "transfer"):
        return "supplier", f"{kind}:{label}", label
    raise Refused("A task is about an order, a material, a supplier, a purchase order or a transfer, or about none.")


def propose_exclude(desk: Desk, given: Mapping[str, Any]) -> str:
    """The whole code, in every unit it has. The orders are named before the press, as in Settings."""
    _may_leave_out(desk)
    codes, there = _codes(desk, given["materials"]), {}
    for table in (Material, Idle):
        rows = table.shown.filter(batch=desk.batch, code__in=codes).order_by("n")
        there |= {(code, uom): name for code, uom, name in rows.values_list("code", "uom", "name") if code}
    if {code for code, _ in there} != {*codes}:
        raise Refused("One of these materials is not in the plan in use. Use find first.")
    why = line_of(desk, given["why"])
    if not why:
        raise Refused("The list keeps a reason. Ask the person for it in one short question.")
    if len(why) > excluded.WHY_MOST:
        raise Refused(f"A reason has {excluded.WHY_MOST} letters at most.")
    try:
        site = excluded.judged(str(desk.site.revision))
    except Stop as e:
        raise Refused(f"This cannot be laid before them just now. {e}") from None
    then = excluded.freed(site.active, {*there})
    says = [*_materials(there), *_moved(then["moved"])]
    if stay := then["held"] - then["freed"]:
        says.append(("Stay held", f"{stay:,} {'order' if stay == 1 else 'orders'}, by something else"))
    says += [("For everybody", "Gone from every page, report, file and count"), ("Why", why)]
    give = {"codes": [*there], "why": why, "version": site.exclusions, "revision": site.revision}
    return lay(desk, "exclude", _of(there), says, give | {"written": site.active.written})


def propose_count_again(desk: Desk, given: Mapping[str, Any]) -> str:
    """No page names them, so they are asked for by the code that the person typed."""
    _may_leave_out(desk)
    codes = _codes(desk, given["materials"])
    version = Site.objects.values_list("exclusions", flat=True).get(pk=1)
    rows = [*Excluded.objects.filter(code__in=codes).select_related("by").order_by("code", "uom")]
    if {x.code for x in rows} != {*codes}:
        raise Refused("One of these is not on the list of excluded materials, so there is nothing to bring back.")
    names = {(x.code, x.uom): "" for x in rows}
    for table in (Material, Idle):
        found = table.objects.filter(batch=desk.batch, code__in=codes).values_list("code", "uom", "name")
        names |= {(code, uom): name for code, uom, name in found if (code, uom) in names}
    said = dict.fromkeys(f"{x.by.shown}, {papers.shown(timezone.localdate(x.at), 'date')}: {x.why}" for x in rows)
    says = [*_materials(names), ("Excluded by", "; ".join(said)),
            ("For everybody", "Back on every page, in every report, file and count")]  # fmt: skip
    return lay(desk, "count_again", _of(names), says, {"codes": [*names], "version": version})


def _may_leave_out(desk: Desk) -> None:
    if not may(desk.user, "leave_out"):
        raise Refused(
            "This person may not change which materials are excluded. A Super Admin can give them that right."
        )


def _codes(desk: Desk, symbols: Sequence[str]) -> list[str]:
    if not 1 <= len(symbols) <= LEFT_MOST:
        raise Refused(f"One to {LEFT_MOST} materials at a time. More are chosen in Settings, Excluded materials.")
    out = []
    for symbol in symbols:
        there = desk.ledger.named(symbol)
        if there is None or there["kind"] != "material" or there.get("part"):
            raise Refused(f"“{symbol}” is no symbol of a material. Use find first.")
        out.append(there["label"])
    return [*dict.fromkeys(out)]


def _of(there: Mapping[tuple[str, str], str]) -> str:
    codes = [*dict.fromkeys(code for code, _ in there)]
    return codes[0] if len(codes) == 1 else f"{len(codes)} materials"


def _materials(there: Mapping[tuple[str, str], str]) -> list[tuple[str, str]]:
    said = "; ".join(", ".join(x for x in (code, name, uom) if x) for (code, uom), name in there.items())
    return [("Material" if len(there) == 1 else "Materials", said)]


def _moved(moved: Sequence[Mapping[str, Any]]) -> list[tuple[str, str]]:
    """The orders that would stand in another state, by that state."""
    if not moved:
        return [("Orders", "None changes its state")]
    out = []
    for state, words in STATE.items():
        refs = [x["ref"] for x in moved if x["after"] == state]
        if refs:
            more = f" and {len(refs) - ORDERS_NAMED:,} more" if len(refs) > ORDERS_NAMED else ""
            out.append((f"Become {words}", f"{len(refs):,}: {', '.join(refs[:ORDERS_NAMED])}{more}"))
    return out


def state_of(at: Mapping[str, str], sort: Sequence[Mapping[str, Any]] = ()) -> dict[str, Any]:
    """A page as it opens, as a kept view has it (`planning/kept.py`)."""
    table = {"sort": [*sort], "order": [], "filters": {}, "hidden": {}, "widths": {}}
    return {"at": {**at}, "table": table, "heads": {}}


def open_page(desk: Desk, given: Mapping[str, Any]) -> str:
    """A page of Nexus with the filters of a set. What a page cannot filter by is said, and never passed over."""
    query = set_of(desk, given["set"])
    page, at, left = page_of(desk, query)
    shown = {f.id for f in TABLES[query.table].fields}
    sorts = query.sort in shown and page.startswith("report-")
    state = state_of(at, [{"id": query.sort, "desc": query.down}] if sorts else [])
    title, save = title_of(desk, given["title"]), given["save"]
    symbol = desk.ledger.show("w", {"what": "page", "title": title, "page": page, "state": state, "left": left})
    said = f"{symbol} opens the page. Put [[{symbol}]] on a line of its own."
    if left:
        said += " The page cannot filter by all of it, and the person reads what it leaves out: say that it shows more."
    if save:
        says = [("Page", TABLES[query.table].page), ("Shows", _at_in_words(at))]
        said += " " + lay(desk, "view", title, says, {"page": page, "state": state})
    return said


NONE_THERE = "-"  # in an address: those without a product group or a SEC item
_PAGES = {"changed_orders": "orders", "changed_materials": "materials", "materials": "materials",
          "suppliers": "procurement", "waits": "orders"}  # fmt: skip


def page_of(desk: Desk, query: Query) -> tuple[str, dict[str, str], list[str]]:
    table = TABLES[query.table]
    page, at, left = _PAGES.get(query.table) or f"report-{query.table}", {}, []
    report = next((r for r in REPORTS if r.id == query.table), None)
    filters = {f.id for f in report.filters} if report else {"category"} if page == "materials" else set()
    for name, op, values in query.where:
        f = table.by_id[name]
        one = len(values) == 1 and values[0]
        if query.table.startswith("changed_"):
            left.append(in_words(Query(query.table, where=((name, op, values),))))
        elif query.table == "waits" and op == "is" and one and (there := _of_wait(desk, query, name, one)):
            at |= there
        elif op == "is" and one and name in filters and (value := _as_there(desk, query, name, one)):
            at[name] = value
        elif one and "q" not in at and ((op == "is" and f.hides and one not in NAMELESS) or op == "contains"):
            at["q"] = one
        else:
            left.append(in_words(Query(query.table, where=((name, op, values),))))
    if page in ("orders", "materials"):
        at.setdefault("view", "all")
    if report and len(query.by) == 1 and query.by[0] in {g.id for g in report.groups}:
        at["by"] = query.by[0]
    if query.start:
        at["months"] = f"{query.start}.{query.months}"
    elif query.months != Query("x").months:
        at["months"] = str(query.months)
    if query.limit:
        left.append(f"the first {query.limit}")
    return page, at, left


def _of_wait(desk: Desk, query: Query, name: str, said: str) -> dict[str, str]:
    """MO Readiness has a filter for some of what stands beside a thing that an order waits for."""
    value = _as_there(desk, query, name, said) if name in ("supplier", "group", "state") else ""
    if name == "state":
        view = next((state for state, words in STATE.items() if words == value), "")
        return {"view": view} if view else {}
    if not value or value in NAMELESS:
        return {}
    if name == "supplier":
        return {"held": f"supplier:{value}"}
    return {"group": NONE_THERE if value == NO_GROUP else value}


def _as_there(desk: Desk, query: Query, name: str, said: str) -> str:
    """The page compares letter by letter, and the provider may have written it otherwise."""
    one = Query(query.table, where=((name, "is", (said,)),), show=(name,), limit=1, months=query.months)
    rows = run(replace(one, start=query.start), desk.source(query)).rows
    return rows[0][0] if rows and isinstance(rows[0][0], str) else ""


def _at_in_words(at: Mapping[str, str]) -> str:
    return ", ".join(v for k, v in at.items() if k not in ("view", "months", "by")) or "Every row"


def write_message(desk: Desk, given: Mapping[str, Any]) -> str:
    """Words for a supplier, to be copied. Nexus sends nothing."""
    text = filled(desk, given["text"])
    if not text.strip() or len(text) > MESSAGE_MOST:
        raise Refused(f"A message has 1 to {MESSAGE_MOST:,} letters.")
    to = desk.ledger.named(given["to"]) if given["to"] else None
    symbol = desk.ledger.show("m", {
        "what": "message", "title": filled(desk, given["subject"]), "to": to["label"] if to else "",
        # What goes to somebody else is plain text: no signs that only turn a line.
        "text": text.replace("\u2066", "").replace("\u2069", ""),
    })  # fmt: skip
    return (f"{symbol} is written. Put [[{symbol}]] on a line of its own. Nexus does not send it: the person copies "
            "it. Do not repeat its words.")  # fmt: skip


# ------------------------------------------------------------------ the press of the person


def carry_out(user: User, ask: Ask, symbol: str, yes: bool) -> None:
    """Once: a second press finds what became of the first, also under another answer that lays the same before them
    again."""
    with transaction.atomic():
        _persons(user, ask, symbol)
        ask, put = held(ask, symbol, "proposal", "This proposal is not there any more.")
        if symbol in ask.did:
            return
        if (done := _done_before(ask, symbol, put)) is None:
            done = _ACTS[put["act"]](user, put, uuid.uuid5(ask.key, symbol)) if yes else {"no": True}
        became(ask, symbol, done)


def _persons(user: User, ask: Ask, symbol: str) -> None:
    """Whoever presses, before the conversation as everywhere, and whoever is given the task: always in one order, so
    that two who give each other one at the same moment do not wait for each other."""
    put = (((ask.answer or {}).get("places") or {}).get(symbol)) or {}
    to = (put.get("give") or {}).get("who") if put.get("act") == "task" else None
    who = {user.pk, *([to] if isinstance(to, int) else [])}
    list(User.objects.select_for_update(no_key=True).filter(pk__in=who).order_by("pk").values_list("pk"))


def held(ask: Ask, symbol: str, what: str, gone: str) -> tuple[Ask, dict[str, Any]]:
    """The question as it is by now, and what its answer shows under this symbol. Nobody else writes into the
    conversation until the transaction is over."""
    Talk.objects.select_for_update(no_key=True).only("pk").filter(pk=ask.talk_id).first()
    there = Ask.objects.select_for_update().filter(pk=ask.pk).first()  # none: removed in another window
    put = (((there and there.answer) or {}).get("places") or {}).get(symbol)
    if not there or not put or put.get("what") != what:
        raise Stop(404, "gone", gone)
    return there, put


def became(ask: Ask, symbol: str, done: Mapping[str, Any]) -> None:
    now = timezone.now().isoformat(timespec="milliseconds").replace("+00:00", "Z")  # as other moments go out
    ask.did = ask.did | {symbol: {"at": now} | done}
    ask.save(update_fields=["did"])


def _done_before(ask: Ask, symbol: str, put: Mapping[str, Any]) -> dict[str, Any] | None:
    """What became of the very same proposal under another answer of this conversation. One that was laid aside there
    can still be wanted here; and an equal one that was laid down anew is another one (`laid`). The list of excluded
    materials can have been changed back since: there the version that the proposal was made for says it."""
    if put["act"] in LISTS:
        return None
    others = Ask.objects.filter(talk=ask.talk_id, did__has_key=symbol).exclude(pk=ask.pk)
    for did, places in others.values_list("did", "answer__places"):
        if (places or {}).get(symbol) == put and not did[symbol].get("no"):
            return did[symbol]
    return None


def _task(user: User, put: Mapping[str, Any], key: uuid.UUID) -> dict[str, Any]:
    needs(user, "tasks")
    of = put["give"]
    due = date.fromisoformat(of["due"]) if of["due"] else None
    kind, about = of["about"]
    return {"task": tasks.give(user, of["title"], of["words"], (kind, about), of["who"], due, key,
                               of.get("names", ()))}  # fmt: skip


def _report(user: User, put: Mapping[str, Any], key: uuid.UUID) -> dict[str, Any]:
    needs(user, "export")
    of = put["give"]
    made = regular.make(user, key, Regular.Kind.REPORT, put["title"], of["recipe"], of["days"], of["hour"], of["asked"])
    return {"regular": made.pk}


def _alert(user: User, put: Mapping[str, Any], key: uuid.UUID) -> dict[str, Any]:
    try:
        made = regular.make(user, key, Regular.Kind.ALERT, put["title"], put["give"]["recipe"], [], "")
    except Refused:  # what is there today cannot be read just now, so what is new later could not be told
        raise Stop(409, "busy", "Nexus is still working out this plan. Press again in a minute.") from None
    return {"regular": made.pk}


def _view(user: User, put: Mapping[str, Any], key: uuid.UUID) -> dict[str, Any]:
    of = put["give"]
    name = put["title"][: kept.NAME_MOST].strip()
    kept.keep(user, of["page"], name, of["state"], 0)
    return {"view": name}


def _exclude(user: User, put: Mapping[str, Any], key: uuid.UUID) -> dict[str, Any]:
    """Another plan, or a change of the list since it was laid before them, is refused: other orders may move then."""
    needs(user, "leave_out")
    of = put["give"]
    codes = [(code, uom) for code, uom in of["codes"]]
    excluded.exclude(user, codes, of["why"], of["version"], of["revision"], of["written"])
    return {"list": len(codes)}


def _count_again(user: User, put: Mapping[str, Any], key: uuid.UUID) -> dict[str, Any]:
    needs(user, "leave_out")
    of = put["give"]
    codes = [(code, uom) for code, uom in of["codes"]]
    excluded.count_again(user, codes, of["version"])
    return {"list": len(codes)}


_ACTS = {
    "task": _task, "report": _report, "alert": _alert, "view": _view, "exclude": _exclude, "count_again": _count_again,
}  # fmt: skip
