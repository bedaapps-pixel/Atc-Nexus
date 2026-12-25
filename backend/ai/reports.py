"""The reports that a person asks for in words. The provider lays down a whole set-up (`papers.py`): the name, the
sentences of the first page, the figures, the charts, the parts with their columns, order and headings. Every sentence
of it is checked here, and every question is asked once before anything is made.

A report that was made, or that the person keeps, comes back as the same set-up (`set_up`): so “take the second chart
out” is that set-up once more, changed, and what is kept can be asked for by its name on another day.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any

from django.utils import timezone

from planning.search import typed
from team.rights import may

from . import papers, regular
from .ledger import SYMBOL, bare_symbol
from .makes import DAYS, NO_FILES, filled, lay, when_in_words
from .models import Paper, Regular
from .names import ARABIC, in_words
from .query import Query, Refused
from .tables import TABLES
from .tools import CHARTS, Desk, a_list, a_text, a_tool, an_object, chart_of, in_english, set_of

NAME_MOST, LINE_MOST, WORDS_MOST = 90, 240, 1500
PARTS_MOST, FIGURES_MOST, SHOWN_MOST, FRONT_MOST, COLUMNS_MOST = 10, 12, 8, 4, 20
FILE_CHARTS = (*CHARTS, "lying", "lying_stacked", "area", "ring")
POINTS_MOST = 3  # beside a chart, on a slide
RING_MOST = 6  # parts of a ring that can still be told apart
MADE_SHOWN = 10
_CALLED = {papers.EXCEL: "Excel", papers.PDF: "PDF", papers.SLIDES: "PowerPoint"}
WHENS = ("only_when_asked", "after_every_plan", "on_days")
_DIGITS = re.compile(r"\d+")


# ------------------------------------------------------------------ the words of a set-up


def _name(desk: Desk, said: str, what: str, most: int = NAME_MOST) -> str:
    """A name is the person's: what they typed is taken letter for letter, in any language and with its numbers.
    Every other one is Nexus' own, so it is in English and holds no figure."""
    bare = typed(SYMBOL.sub(r"\1", said))
    theirs = [typed(x) for x in desk.ledger.typed]
    if bare and any(bare in x for x in theirs):
        text = SYMBOL.sub(lambda m: filled(desk, m[0]), said)
    else:
        if ARABIC.search(said):
            raise Refused(f"{what}: write it in English, or letter for letter as the person said it.")
        known = {n for x in theirs for n in _DIGITS.findall(x)}
        # A number that they typed, as in “the worst 5”, is no figure of the plan.
        numbers = _DIGITS.sub(lambda m: "" if m[0] in known else m[0], SYMBOL.sub(" ", said))
        if _DIGITS.search(numbers):
            filled(desk, said)  # says what is wrong with it
        text = SYMBOL.sub(lambda m: filled(desk, m[0]), said)
    text = " ".join(text.split())
    if len(text) > most:
        raise Refused(f"{what} has {most} letters at most.")
    return text


def _sentence(desk: Desk, said: str, what: str, most: int, figures: int) -> str:
    """Its figures stand as [[k1]], so that they are those of the day on which the report is made."""
    if missing := [m[0] for m in papers.KEY.finditer(said) if not 1 <= int(m[1]) <= figures]:
        raise Refused(f"{what}: there is no figure {', '.join(missing)}. [[k1]] is the first of figures.")
    keys: list[str] = []

    def aside(m: re.Match[str]) -> str:
        keys.append(m[0])
        return "\x00"

    bare = papers.KEY.sub(aside, in_english(said))
    if any(x in desk.ledger.figures for x in (m[1] for m in SYMBOL.finditer(bare))):
        raise Refused(f"{what}: a figure stands here as [[k1]], [[k2]], the first and second of figures, and not as "
                      "[[a1]]: so it is right on every day the report is made.")  # fmt: skip
    text = filled(desk, bare)
    for key in keys:
        text = text.replace("\x00", key, 1)
    if len(text) > most:
        raise Refused(f"{what} has {most:,} letters at most.")
    return text.strip()


# ------------------------------------------------------------------ from what the provider gave


def recipe_of(desk: Desk, given: Mapping[str, Any]) -> dict[str, Any]:
    if not may(desk.user, "export"):
        raise Refused(NO_FILES)
    title = _name(desk, given["title"], "The title")
    if not title:
        raise Refused("A report has a title.")
    files = [x for x in papers.FILES if x in given["files"]]
    if not files:
        raise Refused(f"A file is one of: {', '.join(papers.FILES)}.")
    figures, parts = given["figures"], given["parts"]
    if not 1 <= len(parts) <= PARTS_MOST:
        raise Refused(f"A report has 1 to {PARTS_MOST} parts.")
    if len(figures) > FIGURES_MOST or sum(x["show"] for x in figures) > SHOWN_MOST:
        raise Refused(f"A report has {FIGURES_MOST} figures at most, and {SHOWN_MOST} of them are shown.")
    if sum(x["front"] for x in parts) > FRONT_MOST:
        raise Refused(f"The first page holds {FRONT_MOST} charts at most.")
    n = len(figures)
    out = {
        "title": title,
        "dated": given["dated"],
        "files": files,
        "paper": given["paper"],
        "headline": _sentence(desk, given["headline"], "The headline", LINE_MOST // 2, n),
        "below": _sentence(desk, given["below"], "The line below", LINE_MOST, n),
        "words": _sentence(desk, given["words"], "The words", WORDS_MOST, n),
        "figures": [_figure(desk, x) for x in figures],
        "decide": set_of(desk, given["decide"]).kept() if given["decide"] else None,
        "parts": [_part(desk, x, n) for x in parts],
    }
    return _with_names(desk, out)


def _with_names(desk: Desk, recipe: Mapping[str, Any]) -> dict[str, Any]:
    """The names in its words are kept beside them. A later plan may not have them any more, and they would go out."""
    words = [*_named_by_person(recipe), *(recipe[k] for k in ("headline", "below", "words"))]
    for x in recipe["parts"]:
        words += [x["says"], *(y for p in x["points"] for y in (p["head"], p["words"]))]
    asked = [x["query"] for x in (*recipe["figures"], *recipe["parts"])] + [recipe["decide"] or {}]
    words += [v for q in asked for _, _, values in q.get("where", ()) for v in values]
    return {**recipe, "names": in_words(words, desk.names)}


def _named_by_person(recipe: Mapping[str, Any]) -> list[str]:
    names = [recipe["title"], *(x["label"] for x in recipe["figures"])]
    names += [y for x in recipe["parts"] for y in (x["title"], x["about"], *(h for _, h in x["columns"]))]
    return [x for x in names if x]


def _figure(desk: Desk, x: Mapping[str, Any]) -> dict[str, Any]:
    label = _name(desk, x["label"], "The words under a figure", 80)
    if x["show"] and not label:
        raise Refused("A figure that is shown has words that say what it is.")
    of = {"query": set_of(desk, x["set"]).kept(), "column": x["column"], "label": label, "show": x["show"]}
    papers.figure_of(desk, of)  # refused now, with the reason, and not on the day it is made
    return of


def _part(desk: Desk, x: Mapping[str, Any], figures: int) -> dict[str, Any]:
    query, chart = set_of(desk, x["set"]), None
    title = _name(desk, x["title"], "The title of a part")
    if not title:
        raise Refused("Every part has a title.")
    if x["chart"] != "none":
        chart = {"kind": x["chart"], "labels": x["labels"], "values": [*x["values"]], "split": x["split"]}
        _drawable(chart_of(desk, query, chart | {"title": title}))
    if x["front"] and not chart:
        raise Refused(f"“{title}” stands on the first page, so it needs a chart. A table stands on the pages after it.")
    if len(x["columns"]) > COLUMNS_MOST:
        raise Refused(f"A part has {COLUMNS_MOST} columns at most.")
    if x["under"] and chart and chart["split"]:
        raise Refused(
            "A part whose chart is split has a column for each word already, so nothing stands over its rows."
        )
    return {
        "title": title,
        "about": _name(desk, x["about"], "The line under a title", LINE_MOST),
        "query": query.kept(),
        "front": x["front"],
        "table": x["table"],
        "columns": [[c["column"], _name(desk, c["head"], "The name of a column", 40)] for c in x["columns"]],
        "under": x["under"],
        "rows": max(0, min(papers.ROWS_MOST, x["rows"])),
        "chart": chart,
        **_on_slide(desk, x, bool(chart), figures),
    }


def _on_slide(desk: Desk, x: Mapping[str, Any], drawn: bool, figures: int) -> dict[str, Any]:
    if len(x["points"]) > POINTS_MOST:
        raise Refused(f"Beside a chart stand {POINTS_MOST} points at most.")
    if x["points"] and not drawn:
        raise Refused("Points stand beside a chart, and this part has none.")
    if x["cards"] and drawn:
        raise Refused("A part is a chart or cards, not both.")
    return {
        "says": _sentence(desk, x["says"], "The title of a slide", NAME_MOST, figures).rstrip("."),
        "points": [
            {
                "head": _sentence(desk, p["head"], "The head of a point", 40, figures),
                "words": _sentence(desk, p["words"], "The words of a point", 120, figures),
            }
            for p in x["points"]
        ],
        "cards": x["cards"],
    }


def _drawable(chart: Mapping[str, Any]) -> None:
    values = [v for x in chart["series"] for v in x["values"] if v is not None]
    if chart["kind"] in ("ring", "area", "stacked", "lying_stacked") and any(v < 0 for v in values):
        raise Refused(f"A {chart['kind']} chart shows parts of a whole, and one of these is below 0. Draw bars.")
    if chart["kind"] == "ring" and (len(chart["series"]) != 1 or len(chart["labels"]) > RING_MOST):
        raise Refused(f"A ring has one column of values and {RING_MOST} parts at most. Draw bars, or ask for fewer.")


# ------------------------------------------------------------------ the reports there are


def _there(desk: Desk) -> dict[str, tuple[str, Mapping[str, Any]]]:
    """By its name what it is and its set-up. A name stands for the one the person keeps, then for the last made."""
    out: dict[str, tuple[str, Mapping[str, Any]]] = {}
    for x in Regular.objects.filter(user=desk.user, kind=Regular.Kind.REPORT).order_by("-pk"):
        hour = f"{x.hour:%H:%M}" if x.hour else ""
        out.setdefault(x.title, (f"kept. {when_in_words(x.days, hour, x.asked)}", x.recipe))
    for x in Paper.objects.filter(user=desk.user).order_by("-pk").only("title", "recipe", "at")[:MADE_SHOWN]:
        out.setdefault(x.title, (f"made on {timezone.localtime(x.at):%Y-%m-%d}", x.recipe))
    out.setdefault(BRIEF["title"], ("Nexus' own: the plan as a whole, for management", BRIEF))
    out.setdefault(MEETING["title"], ("Nexus' own: slides for a meeting on the plan", MEETING))
    for _, recipe in out.values():
        desk.learns(recipe.get("names", ()))
    return {title: (what, papers.of_now(recipe, desk.batch.cutoff)) for title, (what, recipe) in out.items()}


def _named(desk: Desk, symbol: str) -> Mapping[str, Any]:
    symbol = bare_symbol(symbol)
    if (made := desk.ledger.shown.get(symbol)) and made.get("what") == "paper":
        if there := Paper.objects.filter(user=desk.user, key=made["paper"]).only("recipe").first():
            desk.learns(there.recipe.get("names", ()))
            return papers.of_now(there.recipe, desk.batch.cutoff)
    elif (name := desk.ledger.names.get(symbol)) and name["kind"] == "report":
        there = _there(desk)
        if name["label"] in there:
            return there[name["label"]][1]
    raise Refused(f"“{symbol}” is no report. my_reports lists those there are.")


def my_reports(desk: Desk, given: Mapping[str, Any]) -> str:
    if given["report"]:
        return _told(desk, _named(desk, given["report"]))
    rows = [f"{desk.ledger.name('R', title)} | {desk.ledger.text(desk.known(title))} | {desk.known(what)}"
            for title, (what, _) in _there(desk).items()]  # fmt: skip
    return "\n".join(["Symbol | name | what it is", *rows])


def _told(desk: Desk, recipe: Mapping[str, Any]) -> str:
    """The set-up in the fields of make_report, each of its questions a set of its own that can be asked anew."""
    sets: dict[str, str] = {}
    lines: list[str] = []

    def of(kept: Mapping[str, Any]) -> str:
        key = repr(kept)
        if key not in sets:
            sets[key] = desk.ledger.keep(kept)
            lines.append(f"{sets[key]}: {_asked(desk, Query.of(kept))}")
        return sets[key]

    # What the person once named stays theirs, also in a conversation in which they did not type it.
    desk.ledger.typed += [y for x in _named_by_person(recipe) if (y := desk.known(x)) not in desk.ledger.typed]
    said = {k: recipe[k] for k in ("dated", "files", "paper")}
    said |= {k: desk.known(recipe[k]) for k in ("title", "headline", "below", "words")}
    said["figures"] = [
        {"set": of(x["query"]), "column": x["column"], "label": desk.known(x["label"]), "show": x["show"]}
        for x in recipe["figures"]
    ]
    said["decide"] = of(recipe["decide"]) if recipe["decide"] else ""
    said["parts"] = [
        {"title": desk.known(x["title"]), "about": desk.known(x["about"]), "set": of(x["query"])}
        | {k: x[k] for k in ("front", "table", "under", "rows")}
        | {"columns": [{"column": c, "head": desk.known(h)} for c, h in x["columns"]]}
        | {"chart": (x["chart"] or {"kind": "none"})["kind"]}
        | {k: (x["chart"] or {}).get(k, [] if k == "values" else "") for k in ("labels", "values", "split")}
        | {"says": desk.known(x.get("says", "")), "cards": x.get("cards", False)}
        | {"points": [{k: desk.known(v) for k, v in p.items()} for p in x.get("points", ())]}
        for x in recipe["parts"]
    ]
    return "\n".join(["Its sets:", *lines, "Its set-up, as make_report takes it:", _written(said)])


def _written(value: Any) -> str:
    if isinstance(value, Mapping):
        return "{" + ", ".join(f"{k}: {_written(v)}" for k, v in value.items()) + "}"
    if isinstance(value, list):
        return "[" + ", ".join(map(_written, value)) + "]"
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value) if isinstance(value, int) else f"“{value}”"


def _asked(desk: Desk, query: Query) -> str:
    """A question in the words of ask_table, with a symbol for every name."""
    table, said = TABLES[query.table], [f"table {query.table}"]
    for name, op, values in query.where:
        f = table.by_id.get(name)
        words = [desk.ledger.name(f.hides, v) if f and f.hides else desk.known(v) for v in values]
        said.append(f"where {name} {op} {' or '.join(words)}".strip())
    said += [f"grouped by {', '.join(query.by)}"] if query.by else []
    said += [f"measures {', '.join(f'{how} {of}'.strip() for how, of in query.measures)}"] if query.measures else []
    said += [f"columns {', '.join(query.show)}"] if query.show else []
    said += [f"sorted by {query.sort}, {'largest' if query.down else 'smallest'} first"] if query.sort else []
    said += [f"limit {query.limit}"] if query.limit else []
    said.append(f"{query.months} months{f' from {query.start}' if query.start else ''}")
    return "; ".join(said)


# ------------------------------------------------------------------ making one


def make_report(desk: Desk, given: Mapping[str, Any]) -> str:
    return _made(desk, recipe_of(desk, given))


def make_again(desk: Desk, given: Mapping[str, Any]) -> str:
    if not may(desk.user, "export"):
        raise Refused(NO_FILES)
    recipe = {**_named(desk, given["report"])}
    if files := [x for x in papers.FILES if x in given["files"]]:
        recipe["files"] = files
    return _made(desk, recipe)


def _made(desk: Desk, recipe: Mapping[str, Any]) -> str:
    if papers.many_today(desk.user):
        raise Refused(papers.MANY)
    paper = papers.make(desk.site, desk.user, recipe, desk)
    symbol = desk.ledger.show("f", {
        "what": "paper", "paper": str(paper.key), "title": recipe["title"], "files": recipe["files"],
        "rows": paper.rows, "parts": [x["title"] for x in recipe["parts"]],
    })  # fmt: skip
    desk.ledger.text(desk.known(recipe["title"]))  # a name such as “Week 52” may stand in the answer
    return f"{symbol} is made. Put [[{symbol}]] on a line of its own: the person takes the file there."


def propose_report(desk: Desk, given: Mapping[str, Any]) -> str:
    if not may(desk.user, "export"):
        raise Refused(NO_FILES)
    recipe = {**_named(desk, given["report"])}
    if name := _name(desk, given["keep_as"], "The name"):
        recipe = _with_names(desk, recipe | {"title": name})
    asked = given["when"] == "only_when_asked"
    days = given["days"] if given["when"] == "on_days" else []
    if given["when"] == "on_days" and not days:
        raise Refused("on_days needs its days and an hour.")
    days = [*range(7)] if "every_day" in days else [DAYS.index(d) for d in days if d in DAYS]
    try:
        days, at = regular.when_of(days, given["hour"])
    except ValueError as e:
        raise Refused(str(e)) from None
    hour = f"{at:%H:%M}" if at else ""
    same = Regular.objects.filter(user=desk.user, kind=Regular.Kind.REPORT, title=recipe["title"]).exists()
    says = [("Files", " and ".join(_CALLED[x] for x in recipe["files"])),
            ("In it", ", ".join(x["title"] for x in recipe["parts"])), ("When", when_in_words(days, hour, asked)),
            ("Arrives", "" if asked else "In your notices in Nexus"),
            ("Replaces", "The report you keep under this name" if same else "")]  # fmt: skip
    return lay(desk, "report", recipe["title"], says, {"recipe": recipe, "days": days, "hour": hour, "asked": asked})


# ------------------------------------------------------------------ Nexus' own


def _q(table: str, *where: tuple[str, str, tuple[str, ...]], **more: Any) -> dict[str, Any]:
    return Query(table, where=where, **more).kept()


def _shown(title: str, about: str, query: Mapping[str, Any], columns: str, **more: Any) -> dict[str, Any]:
    """`columns`: each by its name, and “name=Another Name” where the report calls it otherwise."""
    return {
        "title": title, "about": about, "query": query, "front": False, "table": True,
        "columns": [[*x.partition("=")[::2]] for x in columns.split(", ") if x], "under": "", "rows": 0, "chart": None,
    } | more  # fmt: skip


_LATE, _NONE, _DATA = "Late Material", "Uncovered Shortage", "Data Issue"
_WAITS = ("state", "is", (_NONE, _LATE, _DATA))
_COUNT = (("count", ""),)

# The look that the owner chose (25 December 2026). Whoever asks for a report on the plan as a whole gets this one, or
# this one changed.
BRIEF: dict[str, Any] = {
    "title": "Shortages and orders at risk",
    "dated": False,
    "files": [papers.EXCEL, papers.PDF],
    "paper": papers.AS_FITS,
    "headline": "[[k1]] of [[k2]] open orders cannot start on their day as things stand",
    "below": "[[k3]] wait for material that nobody has ordered, [[k4]] for deliveries that are late or come after the "
    "start, and [[k5]] for a new delivery day or for data to be put right in Odoo.",
    "words": "",
    "figures": [
        {"query": query, "column": column, "label": label, "show": bool(label)}
        for query, column, label in (
            (_q("readiness", _WAITS), "", ""),
            (_q("readiness"), "", ""),
            (_q("readiness", ("state", "is", (_NONE,))), "", ""),
            (_q("readiness", ("state", "is", (_LATE,))), "", ""),
            (_q("readiness", ("state", "is", (_DATA,))), "", ""),
            (_q("readiness", ("state", "is", ("Ready Now",))), "", "orders can start, stock covers them"),
            (_q("buy"), "", "materials have to be bought"),
            (_q("late"), "", "deliveries are past their day"),
            (_q("late", measures=(("max", "days"),)), "max_days", "late is the oldest of them"),
        )
    ],
    "decide": _q(
        "meeting", ("action", "is", ("Purchase required", "Late delivery", "Expedite delivery")), sort="orders"
    ),
    "parts": [
        _shown("When the orders are to start", "How many open orders start in each month, by what they wait for.",
               _q("readiness", by=("month", "state"), measures=_COUNT, sort="month", down=False), "",
               front=True, table=False, chart={"kind": "lying_stacked", "labels": "month", "values": ["count"],
                                               "split": "state"}),
        _shown("What is missing", "Materials that nobody has ordered enough of, the most orders first.",
               _q("materials", ("purchase", "above", ("0",)), sort="orders",
                  show=("code", "name", "demand", "opening", "incoming", "purchase", "uom", "orders", "first")),
               "code=Material, name, demand=Needed, opening=In stock, incoming=Coming, purchase=To buy, uom=Unit, "
               "orders=Orders, first=First start"),
        _shown("Whom to call", "Deliveries past their day by supplier, the oldest first.",
               _q("late", sort="days", show=("supplier", "po", "code", "name", "open", "uom", "due", "days")),
               "po, code, name, open, uom, due, days", under="supplier"),
        _shown("Which orders wait", "Each under what holds it most, the earliest start first.",
               _q("readiness", _WAITS, sort="start", down=False, show=("first", "ref", "product", "group", "start",
                                                                       "state")),
               "first=Held by, ref, product, group, start, state", under="first"),
    ],
}  # fmt: skip


_BUY = _q("materials", ("purchase", "above", ("0",)), sort="orders",
          show=("purchase", "uom", "code", "name", "orders", "first"))  # fmt: skip
_HOLDS = _q("materials", ("orders", "above", ("0",)), sort="orders", limit=8,
            show=("name", "orders", "code", "uom"))  # fmt: skip
_CALL = _q("suppliers", ("late", "above", ("0",)), sort="frees",
           show=("supplier", "country", "late", "days", "orders", "frees"))  # fmt: skip

# Slides for a meeting on the plan (25 December 2026): each says one thing in its title and shows it below, and the last
# one is filled in there.
MEETING: dict[str, Any] = {
    "title": "Planning meeting",
    "dated": True,
    "files": [papers.SLIDES],
    "paper": papers.AS_FITS,
    "headline": "[[k1]] of [[k2]] open orders can start now, and [[k3]] more with one answer each",
    "below": "",
    "words": "",
    "figures": [
        {"query": query, "column": column, "label": label, "show": bool(label)}
        for query, column, label in (
            (_q("readiness", ("state", "is", ("Ready Now",))), "", ""),
            (_q("readiness"), "", ""),
            (_q("readiness", ("alone", "is", ("Yes",))), "", ""),
            (_q("readiness", ("state", "is", ("Ready Now",))), "", "orders can start, stock covers them"),
            (_q("readiness", ("state", "is_not", ("Ready Now",))), "", "orders cannot start now"),
            (_q("buy"), "", "materials have to be bought"),
            (_q("late"), "", "deliveries are past their day"),
            (_CALL, "supplier", ""),
            (_CALL, "frees", ""),
            (_q("readiness", ("state", "is", (_NONE,))), "", ""),
            (_q("readiness", ("undated", "is", ("Yes",))), "", ""),
            (_HOLDS, "name", ""),
            (_HOLDS, "orders", ""),
        )
    ],
    "decide": BRIEF["decide"],
    "parts": [
        _shown("When the orders are to start", "",
               _q("readiness", by=("month", "state"), measures=_COUNT, sort="month", down=False), "", table=False,
               chart={"kind": "lying_stacked", "labels": "month", "values": ["count"], "split": "state"},
               says="[[k5]] of [[k2]] open orders cannot start now",
               points=[{"head": "Nobody has ordered it", "words": "[[k10]] of them wait for something to be bought."},
                       {"head": "The delivery is late", "words": "[[k11]] of them wait for its new date."},
                       {"head": "One answer is enough", "words": "[[k3]] of them wait for one thing only."}]),
        _shown("Which materials hold the most orders",
               "An order can wait for several materials, so the bars do not add up.", _HOLDS, "", table=False,
               chart={"kind": "lying", "labels": "name", "values": ["orders"], "split": ""},
               says="[[k12]] holds up [[k13]]"),
        _shown("Whom to call first", "Freed by one answer: the order waits for nothing and nobody else.", _CALL,
               "supplier, country, late=Late deliveries, days=Days late, orders=Orders that wait, "
               "frees=Freed by one answer", says="One answer from [[k8]] frees [[k9]]"),
        _shown("What to order first", "", _BUY, "purchase=To buy, uom=Unit, code=Material, name, orders=Orders, "
               "first=First start", cards=True, says="Materials to order: [[k6]]"),
    ],
}  # fmt: skip


# ------------------------------------------------------------------ how they are offered

_FILES = a_list("excel, pdf, powerpoint. Excel and PDF when the person does not say; powerpoint for a meeting, slides "
                "or a presentation",
                {"type": "string", "enum": [*papers.FILES]})  # fmt: skip
_SET = "A set, such as d1. Its where, sort, limit and months are those of the report"
_REPORT = "The symbol of a file that was made (f1), or of a report of my_reports (R1)"

TOOLS = [
    a_tool("my_reports", "The reports there are: those the person keeps under a name, those made for them lately, and "
           "Nexus' own for management. With a symbol: its whole set-up with its sets, to be changed. Use it when "
           "they name a report, want one changed that this conversation has not made, or want one on the plan as a "
           "whole.",
           report=a_text("Empty for the list, or a symbol such as R1 or f1")),
    a_tool("make_report", "Makes a file now from a set-up, for the person to take. Everything they say about it "
           "counts: its name, which charts, parts, columns and figures, their order and names. To change a report, "
           "give its whole set-up again with only that changed.",
           title=a_text("Its name, on it and of the file: letter for letter as the person said it, in any language. "
                        "Else a few words of English"),
           dated={"type": "boolean", "description": "The day of the files follows the name of the file. When asked"},
           files=_FILES,
           paper=a_text("How the PDF lies", enum=[*papers.SHEETS]),
           headline=a_text("One English sentence that says the most important thing, its figures as [[k1]], [[k2]]: "
                           "the first and second of figures. True on any day. No other figure"),
           below=a_text("The next most important thing, in the same way, or empty"),
           words=a_text("A short text for the first page, in the same way. Empty unless they asked for words"),
           figures=a_list("Up to twelve. Four that are shown fill a row, eight are the most", an_object(
               set=a_text(_SET),
               column=a_text("Empty: how many rows it has. Or a column, whose first cell is taken: a total of a set "
                             "without groups (sum_qty), or the first of a sorted one"),
               label=a_text("The few words that stand under it, such as: materials have to be bought"),
               show={"type": "boolean", "description": "Large on the first page. false: only for a sentence"})),
           decide=a_text("A set of rows of the table meeting, sorted by what comes first: “Decide first” on the "
                         "first page, one action in each line. Or empty"),
           parts=a_list("One to ten, in their order. Each has its sheet in Excel", an_object(
               title=a_text("A few words"),
               about=a_text("One sentence under it: what it shows and in which order. No figures"),
               set=a_text(_SET),
               front={"type": "boolean", "description": "Its chart stands on the first page"},
               table={"type": "boolean", "description": "Its rows stand in the PDF, too. false for a chart that says "
                                                        "it all"},
               columns=a_list("Which columns, in which order. Empty: those of the set", an_object(
                   column=a_text("Of the set"), head=a_text("Another name for it, if they want one. Else empty"))),
               under=a_text("A column of the set whose words stand as a heading over their rows, such as supplier, "
                            "state or action. Use it for every list of more than a dozen rows. Else empty"),
               rows={"type": "integer", "description": "Rows in the PDF; 0: a short list, as usual. Excel has all"},
               chart=a_text("lying: names one under the other. ring: up to six parts of a whole. area: a sum over "
                            "months", enum=["none", *FILE_CHARTS]),
               labels=a_text("Of a chart: the column along the axis. Else empty"),
               values=a_list("Of a chart: one to four columns of numbers in one unit. Else empty"),
               split=a_text("Of a chart: a column whose words become its series, such as state. The set is then "
                            "grouped by labels and split. Else empty"),
               says=a_text("PowerPoint only: the title of its slide, a short sentence that says what it shows, figures "
                           "as [[k1]]. Else empty"),
               points=a_list("PowerPoint only: up to three beside the chart, or empty", an_object(
                   head=a_text("A few words"), words=a_text("One short sentence, figures as [[k1]]"))),
               cards={"type": "boolean", "description": "PowerPoint only: the first rows as six cards, its first "
                                                        "number large. For what has to be bought"}))),
    a_tool("make_again", "Makes a report that is there once more with the figures of today, unchanged.",
           report=a_text(_REPORT), files=a_list("Empty: as it was", {"type": "string", "enum": [*papers.FILES]})),
    a_tool("propose_report", "Lays before the person to keep a report under a name: to ask for it again, or so that "
           "Nexus makes it by itself and puts it in their notices. Make it first, so that they see it. One they keep "
           "under the same name is replaced.",
           report=a_text(_REPORT),
           keep_as=a_text("Its name, as they said it. Empty: the name it has"),
           when=a_text("When it is made", enum=[*WHENS]),
           days=a_list("Of on_days. Else empty", {"type": "string", "enum": ["every_day", *DAYS]}),
           hour=a_text("Of on_days: in Riyadh, as 07:00. Else empty")),
]  # fmt: skip

DO = {"my_reports": my_reports, "make_report": make_report, "make_again": make_again, "propose_report": propose_report}
