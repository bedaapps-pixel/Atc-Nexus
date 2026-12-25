"""All that the provider is offered, and the one road on which each of it is done."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from typing import Any

from . import tools
from .makes import DAYS, make_report, open_page, propose_alert, propose_report, propose_task, write_message
from .query import Refused
from .regular import COMPARES
from .tables import TABLES
from .tools import CHARTS, Desk, a_list, a_text, a_tool, an_object
from .what_if import KINDS, what_if

_PARTS = a_list(
    "One to eight. Each becomes a table, and a chart when it says so",
    an_object(
        title=a_text("A few words in English, without figures"),
        set=a_text("The set, such as d1. Ask it without a limit unless one is wanted: the file has all its rows"),
        chart=a_text("How it is drawn", enum=["none", *CHARTS]),
        labels=a_text("Of a chart: the column along the axis. Else empty"),
        values=a_list("Of a chart: one to four columns of numbers in one unit. Else empty"),
    ),
)
_FILES = a_list("excel, pdf or both. Excel when the person does not say",
                {"type": "string", "enum": ["excel", "pdf"]})  # fmt: skip

TOOLS = [
    *tools.TOOLS,
    a_tool("make_report", "Makes a clean Excel or PDF file now, for the person to take. First ask the sets that belong "
           "in it with ask_table; the file has all their rows, with real names.",
           title=a_text("A few words in English"),
           files=_FILES,
           words=a_text("Two to five sentences in English that stand on the first page: what matters most, with "
                        "figures as symbols. No lists"),
           parts=_PARTS),
    a_tool("propose_report", "Lays before the person a report that Nexus makes by itself, on some days at an hour or "
           "after every new plan, and puts in their notices. Its figures are those of the day it is made.",
           title=a_text("A few words in English"),
           files=_FILES, parts=_PARTS,
           days=a_list("Which days. Empty: after every new plan", {"type": "string", "enum": ["every_day", *DAYS]}),
           hour=a_text("In Riyadh, as 07:00. Empty with no days")),
    a_tool("propose_alert", "Lays before the person an alert: after every new plan Nexus looks at the rows of a set, "
           "and tells them of those that were not there before. For what is new or worse since the last files, use a "
           "set of changed_orders or changed_materials.",
           title=a_text("What it tells of, in a few words of English"),
           set=a_text("The set whose rows are looked at, such as d2, asked without a limit"),
           column=a_text("A column of numbers that has to be above or below a value. Empty: every row of the set"),
           op=a_text("How it is compared; anything when there is no column", enum=[*COMPARES]),
           value=a_text("With what, such as 100. Empty when there is no column")),
    a_tool("propose_task", "Lays a task before the person. It is given to somebody only when they press.",
           title=a_text("What is to be done, in a few words of English. Symbols may stand in it"),
           words=a_text("What else has to be known, in English, with figures as symbols. May be empty"),
           person=a_text("Who is to do it: a symbol such as U1, or me for the person who asks"),
           about=a_text("The symbol of what it is about: an order, material, supplier, delivery; or empty"),
           due=a_text("Wanted by, as 2026-12-31, or empty")),
    a_tool("open_page", "Gives the person a page of Nexus filtered like a set, to open with one press, and to keep as "
           "a view of their own when they ask for that.",
           set=a_text("The set, such as d1"),
           title=a_text("What it shows, in a few words of English: also the name of the view"),
           save={"type": "boolean", "description": "They asked to keep it as a view"}),
    a_tool("write_message", "Writes a message to a supplier for the person to copy. In English, or in Arabic "
           "when they ask for that. Polite, short and exact: which orders and materials, how much, which day, and what "
           "is asked. Nexus does not send it.",
           to=a_text("The symbol of the supplier, or empty"), subject=a_text("Its subject"),
           text=a_text("The whole message in plain lines, with names and figures as symbols")),
    a_tool("what_if", "Works the plan out once more in memory with one to five changes, and says which orders would "
           "stand otherwise. Nothing is changed. Takes about ten seconds.",
           changes=a_list("What would be otherwise", an_object(
               what=a_text("order_starts: an order gets another Start. order_left_out: as if it were not there. "
                           "delivery_comes: a purchase order or transfer comes on another day. new_delivery: so much "
                           "of a material is bought and comes on a day. hold_released: its quality hold is released",
                           enum=[*KINDS]),
               of=a_text("The symbol of the order, purchase order, transfer or material"),
               day=a_text("As 2026-12-31, or empty where there is none"),
               quantity=a_text("Of new_delivery, as the person said it, such as 500. Else empty")))),
]  # fmt: skip

DO: dict[str, Callable[[Desk, Mapping[str, Any]], str]] = tools.DO | {
    "make_report": make_report, "propose_report": propose_report, "propose_alert": propose_alert,
    "propose_task": propose_task, "open_page": open_page, "write_message": write_message, "what_if": what_if,
}  # fmt: skip

_MEANWHILE = {
    "find": "Looking for it", "look_at": "Looking at it", "work_out": "Working it out", "draw": "Drawing a chart",
    "make_report": "Making the file", "write_message": "Writing the message", "open_page": "Finding the page",
    "what_if": "Working the plan out once more", "propose_report": "Setting up the report",
    "propose_alert": "Setting up the alert", "propose_task": "Writing the task",
}  # fmt: skip


def doing(name: str, given: Mapping[str, Any]) -> str:
    """What the person reads meanwhile."""
    if name == "ask_table" and (table := TABLES.get(given.get("table", ""))):
        return f"Reading {table.page.split(',')[0]}"
    return _MEANWHILE.get(name, "Working on it")


def carried_out(desk: Desk, name: str, given: Any) -> tuple[str, bool]:
    """What comes back, and whether it was refused. A refusal says why, so that the next question can be another one."""
    if name not in DO or not isinstance(given, Mapping):
        return "There is no such tool.", True
    try:
        return DO[name](desk, given), False
    except Refused as e:
        return str(e), True
    except (KeyError, TypeError, AttributeError) as e:  # the schema is held by the provider; this is for when it fails
        return f"This could not be read ({type(e).__name__}). Give every field as the schema has it.", True
