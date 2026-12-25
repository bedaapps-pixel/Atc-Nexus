"""What the provider can have made, or lay before the person. A file is made at once: it is theirs alone, and changes
nothing. Everything that would change something in Nexus is a proposal: it stands under the answer, and is carried out
only by the press of the person (`carry_out`), from what was kept here and never from what a page sends back.

Nothing here publishes, deletes, touches an account, writes to Odoo or sends anything out of Nexus.
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping, Sequence
from dataclasses import replace
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from django.db import transaction
from django.utils import timezone

from planning import kept
from planning.models import User
from planning.reports import REPORTS
from planning.web import Stop, needs
from team import tasks
from team.rights import may

from . import papers, regular
from .ledger import SYMBOL
from .models import Ask, Regular
from .papers import number
from .query import Query, Refused, in_words, run
from .tables import NAMELESS, TABLES
from .tools import Desk, chart_of, in_english, told_whole

DAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
MESSAGE_MOST = 3000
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
    arabic = papers.ARABIC.search(said)

    def put(m: Any) -> str:
        x = places[m[1]]
        if "label" in x:
            text = x.get("name") or x["label"] if m[2] else x["label"]
        elif x["kind"] in ("date", "month"):
            text = papers.shown(date.fromisoformat(x["value"]), x["kind"])
        else:
            value = number(x["value"]) if isinstance(x["value"], (int, float)) else str(x["value"] or "not known")
            text = f"{value}{'' if x['unit'] == '%' else ' '}{x['unit']}".strip()
        return f"\u2066{text}\u2069" if arabic else text  # it reads from left to right inside Arabic

    return SYMBOL.sub(put, said).replace("**", "")


def _set(desk: Desk, symbol: str) -> Query:
    there = desk.ledger.sets.get(symbol.strip().strip("[]"))
    if there is None or "table" not in there:
        raise Refused(f"There is no set “{symbol}”. Ask a table first.")
    return Query.of({k: v for k, v in there.items() if k != "revision"})


def _title(desk: Desk, said: str) -> str:
    title = " ".join(filled(desk, in_english(said)).split())
    if not title or len(title) > papers.TITLE_MOST:
        raise Refused(f"A title has 1 to {papers.TITLE_MOST} letters.")
    return title


# ------------------------------------------------------------------ files


def _recipe(desk: Desk, given: Mapping[str, Any]) -> dict[str, Any]:
    if not may(desk.user, "export"):
        raise Refused(NO_FILES)
    parts = []
    for x in given["parts"]:
        query, chart = _set(desk, x["set"]), None
        if x["chart"] != "none":
            chart = {k: x[k] for k in ("labels", "values")} | {"title": _title(desk, x["title"]), "kind": x["chart"]}
            chart_of(desk, query, chart)  # refused now, with the reason, and not in the file
        parts.append({"title": _title(desk, x["title"]), "query": query.kept(), "chart": chart})
    return papers.recipe_of(_title(desk, given["title"]), given["files"], parts)


def make_report(desk: Desk, given: Mapping[str, Any]) -> str:
    recipe, words = _recipe(desk, given), filled(desk, in_english(given["words"]))
    if len(words) > papers.WORDS_MOST:
        raise Refused(f"The words of a file have {papers.WORDS_MOST:,} letters at most.")
    paper = papers.make(desk.site, desk.user, recipe, words, desk)
    symbol = desk.ledger.show("f", {
        "what": "paper", "paper": str(paper.key), "title": recipe["title"], "files": recipe["files"],
        "rows": paper.rows, "parts": [x["title"] for x in recipe["parts"]],
    })  # fmt: skip
    return f"{symbol} is made. Put [[{symbol}]] on a line of its own: the person takes the file there."


# ------------------------------------------------------------------ proposals


def _lay(desk: Desk, act: str, title: str, says: Sequence[tuple[str, str]], give: Mapping[str, Any]) -> str:
    symbol = desk.ledger.show("p", {
        "what": "proposal", "act": act, "title": title, "says": [{"field": k, "after": v} for k, v in says if v],
        "give": dict(give),
    })  # fmt: skip
    return WAITS.format(symbol, symbol)


def propose_report(desk: Desk, given: Mapping[str, Any]) -> str:
    recipe = _recipe(desk, given)
    days, hour = _when(given)
    says = [("Files", " and ".join({"excel": "Excel", "pdf": "PDF"}[x] for x in recipe["files"])),
            ("In it", ", ".join(x["title"] for x in recipe["parts"])), ("When", when_in_words(days, hour)),
            ("Arrives", "In your notices in Nexus")]  # fmt: skip
    return _lay(desk, "report", recipe["title"], says, {"recipe": recipe, "days": days, "hour": hour})


def _when(given: Mapping[str, Any]) -> tuple[list[int], str]:
    days = [*range(7)] if "every_day" in given["days"] else [DAYS.index(d) for d in given["days"] if d in DAYS]
    try:
        days, at = regular.when_of(days, given["hour"])
    except ValueError as e:
        raise Refused(str(e)) from None
    return days, f"{at:%H:%M}" if at else ""


def when_in_words(days: Sequence[int], hour: str) -> str:
    if not days:
        return "After every new plan"
    if len(days) == 7:
        return f"Every day at {hour}"
    return f"{', '.join(DAYS[d].capitalize() for d in days)} at {hour}"


def propose_alert(desk: Desk, given: Mapping[str, Any]) -> str:
    query, column = _set(desk, given["set"]), given["column"]
    recipe = {"query": query.kept(), "column": column, "op": "", "value": "", "head": ""}
    if column:
        found = desk.ask(query)
        at = next((c for c in found.columns if c.id == column), None)
        if at is None or at.kind != "number":
            raise Refused(f"“{column}” is no column of numbers of this set.")
        try:
            edge = Decimal(given["value"].replace(",", ""))
        except InvalidOperation:
            edge = Decimal("NaN")
        if given["op"] not in regular.COMPARES or not edge.is_finite():
            raise Refused("An alert on a column needs above or below, and a number.")
        recipe |= {"op": given["op"], "value": str(edge), "head": at.head}
    title = _title(desk, given["title"])
    says = [("Tells you of", regular.condition_in_words(recipe)), ("Looks", "After every new plan"),
            ("Tells", "Only what was not there the time before")]  # fmt: skip
    return _lay(desk, "alert", title, says, {"recipe": recipe})


def propose_task(desk: Desk, given: Mapping[str, Any]) -> str:
    if not may(desk.user, "tasks"):
        raise Refused("This person may not take part in tasks.")
    title, words = _title(desk, given["title"]), filled(desk, in_english(given["words"]))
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
    give = {"title": title, "words": words, "about": [kind, key], "who": who.pk, "due": due}
    return _lay(desk, "task", title, says, give)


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


def open_page(desk: Desk, given: Mapping[str, Any]) -> str:
    """A page of Nexus with the filters of a set. What a page cannot filter by is said, and never passed over."""
    query = _set(desk, given["set"])
    page, at, left = _page_of(desk, query)
    table = {"sort": [], "order": [], "filters": {}, "hidden": {}, "widths": {}}
    shown = {f.id for f in TABLES[query.table].fields}
    if query.sort in shown and page.startswith("report-"):
        table["sort"] = [{"id": query.sort, "desc": query.down}]
    state = {"at": at, "table": table, "heads": {}}
    title, save = _title(desk, given["title"]), given["save"]
    symbol = desk.ledger.show("w", {"what": "page", "title": title, "page": page, "state": state, "left": left})
    said = f"{symbol} opens the page. Put [[{symbol}]] on a line of its own."
    if left:
        said += " The page cannot filter by all of it, and the person reads what it leaves out: say that it shows more."
    if save:
        says = [("Page", TABLES[query.table].page), ("Shows", _at_in_words(at))]
        said += " " + _lay(desk, "view", title, says, {"page": page, "state": state})
    return said


_PAGES = {"changed_orders": "orders", "changed_materials": "materials", "materials": "materials"}


def _page_of(desk: Desk, query: Query) -> tuple[str, dict[str, str], list[str]]:
    table = TABLES[query.table]
    page, at, left = _PAGES.get(query.table) or f"report-{query.table}", {}, []
    report = next((r for r in REPORTS if r.id == query.table), None)
    filters = {f.id for f in report.filters} if report else {"category"} if page == "materials" else set()
    for name, op, values in query.where:
        f = table.by_id[name]
        one = len(values) == 1 and values[0]
        if query.table.startswith("changed_"):
            left.append(in_words(Query(query.table, where=((name, op, values),))))
        elif op == "is" and one and name in filters and (value := _as_there(desk, query, name, one)):
            at[name] = value
        elif one and "q" not in at and ((op == "is" and f.hides and one not in NAMELESS) or op == "contains"):
            at["q"] = one
        else:
            left.append(in_words(Query(query.table, where=((name, op, values),))))
    if page in ("orders", "materials"):
        at["view"] = "all"
    if report and len(query.by) == 1 and query.by[0] in {g.id for g in report.groups}:
        at["by"] = query.by[0]
    if query.start:
        at["months"] = f"{query.start}.{query.months}"
    elif query.months != Query("x").months:
        at["months"] = str(query.months)
    if query.limit:
        left.append(f"the first {query.limit}")
    return page, at, left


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
    """Once: a second press finds what became of the first."""
    with transaction.atomic():
        ask = Ask.objects.select_for_update().get(pk=ask.pk)
        put = ((ask.answer or {}).get("places") or {}).get(symbol)
        if not put or put.get("what") != "proposal":
            raise Stop(404, "gone", "This proposal is not there any more.")
        if symbol in ask.did:
            return
        done = _ACTS[put["act"]](user, put, uuid.uuid5(ask.key, symbol)) if yes else {"no": True}
        at = timezone.now().isoformat(timespec="milliseconds").replace("+00:00", "Z")  # as every other moment goes out
        ask.did = ask.did | {symbol: done | {"at": at}}
        ask.save(update_fields=["did"])


def _task(user: User, put: Mapping[str, Any], key: uuid.UUID) -> dict[str, Any]:
    needs(user, "tasks")
    of = put["give"]
    due = date.fromisoformat(of["due"]) if of["due"] else None
    kind, about = of["about"]
    return {"task": tasks.give(user, of["title"], of["words"], (kind, about), of["who"], due, key)}


def _report(user: User, put: Mapping[str, Any], key: uuid.UUID) -> dict[str, Any]:
    needs(user, "export")
    of = put["give"]
    made = regular.make(user, key, Regular.Kind.REPORT, put["title"], of["recipe"], of["days"], of["hour"])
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


_ACTS = {"task": _task, "report": _report, "alert": _alert, "view": _view}
