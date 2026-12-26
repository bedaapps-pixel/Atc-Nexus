"""All that the provider is offered, and the one road on which each of it is done."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from typing import Any

from ahead.first import first_step, of_thing
from planning.web import Stop, readable

from . import boards, handbook, report_changes, reports, steps, tools
from .makes import open_page, propose_alert, propose_count_again, propose_exclude, propose_task, write_message
from .query import Refused
from .regular import COMPARES
from .tables import TABLES
from .tools import Desk, a_list, a_text, a_tool, an_object
from .what_if import KINDS, what_if


def look_at(desk: Desk, given: Mapping[str, Any]) -> str:
    """With the first step at its end, so that most answers need no second question for it."""
    said = tools.look_at(desk, given)
    step = of_thing(desk, desk.ledger.named(given["symbol"]))
    return f"{said}\n\n{step}" if step else said


TOOLS = [
    *tools.TOOLS,
    *reports.TOOLS,
    handbook.TOOL,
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
    a_tool("propose_exclude", "Lays before the person that materials are excluded: left out of all of Nexus for "
           "everybody, as if they were not there. For “exclude”, “ignore”, “leave out” or “hide this material”. Nexus "
           "names on the card the orders whose state changes. Nothing is deleted, and it can be brought back.",
           materials=a_list("The symbols of the materials, such as M1"),
           why=a_text("Why, in a few words of English, as the person said it. Empty when they did not say it")),
    a_tool("propose_count_again", "Lays before the person that excluded materials count again. No tool finds an "
           "excluded material, so use the symbol that stands for the code they typed.",
           materials=a_list("Their symbols, such as M1")),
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
    a_tool("first_step", "The one thing to do first, chosen by Nexus: whom to ask, for what, and until when, with a "
           "button for the person that opens the message, the request or the rescue plan. look_at gives it already for "
           "the thing it looks at. Ask for it together with your last ask_table, to save the person a wait.",
           of=a_text("The symbol of an order, material, supplier, purchase order or transfer; or plan for the whole "
                     "plan")),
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
    *boards.TOOLS,
    *report_changes.TOOLS,
    steps.TOOL,
]  # fmt: skip

DO: dict[str, Callable[[Desk, Mapping[str, Any]], str]] = tools.DO | reports.DO | boards.DO | report_changes.DO | {
    "look_at": look_at, "first_step": first_step, "explain": handbook.explain,
    "propose_alert": propose_alert, "propose_task": propose_task, "open_page": open_page,
    "propose_exclude": propose_exclude, "propose_count_again": propose_count_again,
    "write_message": write_message, "what_if": what_if, "do_steps": steps.do_steps,
}  # fmt: skip

_MEANWHILE = {
    "find": "Looking for it", "look_at": "Looking at it", "work_out": "Working it out", "draw": "Drawing a chart",
    "first_step": "Finding the first step", "make_report": "Making the report", "make_again": "Making the report",
    "my_reports": "Looking at the reports",
    "write_message": "Writing the message", "open_page": "Finding the page",
    "explain": "Reading how Nexus works", "what_if": "Working the plan out once more",
    "propose_report": "Setting up the report",
    "propose_alert": "Setting up the alert", "propose_task": "Writing the task",
    "propose_exclude": "Looking at which orders change", "propose_count_again": "Looking at the list",
    "my_dashboard": "Looking at your dashboard", "change_dashboard": "Changing your dashboard",
    "report_setup": "Looking at your reports", "change_report": "Preparing the steps",
    "do_steps": "Preparing the steps",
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
        if not _readable(given):
            return "It holds a sign that cannot be written down. Leave it out.", True
        return DO[name](desk, given), False
    except Refused as e:
        return str(e), True
    except Stop as e:  # what a page would answer: another long list is being read, or a report cannot be shown now
        return desk.known(e.body["message"]), True
    except (
        KeyError,
        TypeError,
        AttributeError,
        ValueError,
        ArithmeticError,
    ) as e:  # the schema is held by the provider; this is for when it fails
        return f"This could not be read ({type(e).__name__}). Give every field as the schema has it.", True


def _readable(given: Any) -> bool:
    if isinstance(given, str):
        return readable(given)
    if isinstance(given, Mapping):
        return all(map(_readable, given.values()))
    return all(map(_readable, given)) if isinstance(given, list) else True
