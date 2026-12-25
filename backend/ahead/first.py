"""The first step that an answer of the assistant ends with: what to do, whom to ask and until when, with a button that
opens the message, the request or the rescue plan. Nexus chooses it, never the provider: of an order the first step of
its rescue plan, of a material or a supplier the first of its rows on Procurement, and of the whole plan the answer
that frees the most orders, as “This morning” has it."""

from __future__ import annotations

from collections.abc import Mapping
from datetime import date
from typing import Any

from ai.ledger import bare_symbol
from ai.query import Query, Refused
from ai.tables import NAMELESS
from ai.tools import Desk
from planning.buying import Do
from planning.models import Order
from planning.steps import answers

from .morning import MONTHS, start_of
from .rescue import plan_for

# Before anything is asked for the totals have to agree, and what lies on quality hold is there already.
TURN = (Do.VERIFY, Do.LATE, Do.EXPEDITE, Do.HOLD, Do.PURCHASE)
NONE = "No first step: nothing has to be done about it now. Leave the line out."
WHOLE = "plan"
DELIVERY = {"po": "po", "transfer": "transfer"}


def first_step(desk: Desk, given: Mapping[str, Any]) -> str:
    said = bare_symbol(given["of"])
    if said in ("", WHOLE):
        return _of_plan(desk)
    there = desk.ledger.named(said)
    if there is None:
        raise Refused(f"“{said}” is no symbol that was given. Use find first, or give “{WHOLE}” for the whole plan.")
    return of_thing(desk, there) or NONE


def of_thing(desk: Desk, there: Mapping[str, Any]) -> str:
    """Empty: there is none. What has no step of its own, such as a SEC item, has none either."""
    kind, label = there["kind"], there["label"]
    if kind == "order":
        return _of_order(desk, label)
    column = {"material": "code", "supplier": "supplier", **DELIVERY}.get(kind)
    if column is None:
        return ""
    source = desk.source(Query(table="meeting"))
    rows = [x for x in source.actions if x[column] == label]
    if not rows:
        return ""
    # What nobody needs now comes last, and of the others what has been late the longest, then what is needed first.
    x = min(rows, key=lambda x: (TURN.index(x["action"]), not x["orders"], -(x["days"] or 0), x["first"] or date.max))
    kept = desk.ledger.keep(Query(table="meeting", where=((column, "is", (label,)),)).kept())
    return _of_row(desk, x, kept)


def _of_row(desk: Desk, x: Mapping[str, Any], kept: str) -> str:
    tell = _Tell(desk, kept)
    code, uom, do = x["code"], x["uom"], x["action"]
    what = tell.material(code, uom)
    if do in (Do.LATE, Do.EXPEDITE):
        open_ = {"kind": "supplier", "key": x["supplierKey"]}
        who = tell.supplier(x["supplier"])
        qty = tell.figure(x["qty"] or x["open"], f"To ask for, {code}", uom)
        for_ = tell.delivery(x["po"], x["transfer"], x["due"], x["days"], code)
        if do == Do.LATE:
            return tell.step(f"Call {x['supplier']}", open_, f"Ask {who} for a new day of {qty} of {what}{for_}.")
        by = tell.until(x["target"], code)
        return tell.step(f"Call {x['supplier']}", open_, f"Ask {who} to bring {qty} of {what} earlier{for_}, {by}.")
    open_ = {"kind": "material", "key": f"{code}|{uom}", "do": do}
    if do == Do.VERIFY:
        said = (f"The deliveries and the stock report say different totals of {what}. Put that right in Odoo before "
                "anything is bought or asked for.")  # fmt: skip
        return tell.step(f"Check the totals of {code}", open_, said)
    if do == Do.HOLD:
        qty = tell.figure(x["hold"]["adds"], f"On quality hold and usable once released, {code}", uom)
        return tell.step(f"Ask quality about {code}", open_, f"Ask quality to look at {qty} of {what} that is on hold.")
    qty, by = tell.figure(x["qty"], f"To buy, {code}", uom), tell.until(x["target"], code)
    return tell.step(f"Buy {code}", open_, f"Buy {qty} of {what}, {by}: nobody has ordered it.")


def _of_order(desk: Desk, ref: str) -> str:
    n = Order.objects.filter(batch=desk.batch, ref=ref).order_by("n").values_list("n", flat=True).first()
    plan = plan_for(desk.batch, n, desk.today) if n is not None else None
    if not plan or not plan["steps"]:
        return ""
    tell = _Tell(desk, desk.ledger.name("O", ref), rescue=ref)
    s = plan["steps"][0]
    code, uom, do = s["code"], s["uom"], s["do"]
    if do == "check":
        said = (
            f"Put the data of {tell.material(code, uom)} right in Odoo." if code else "Give the order a Start in Odoo."
        )
        return tell.step(f"Put {code or ref} right in Odoo", {"kind": "order", "key": ref}, said)
    what, qty = tell.material(code, uom), tell.figure(s["qty"], f"For this step, {code}", uom)
    if do == "move":
        giver = s["giver"]["ref"]
        said = (f"Take {qty} of {what} from the order {desk.ledger.name('O', giver)}, which waits for something else "
                "in any case. The storekeeper and the owner of that order have to agree.")  # fmt: skip
        return tell.step(f"Take {code} from {giver}", None, said)
    by = tell.until(s["by"], code)
    if do == "buy":
        said = f"Buy {qty} of {what}, {by}: nobody has ordered it."
        if s["held"]:
            held = tell.figure(s["held"], f"On quality hold, {code}", uom)
            said += f" {held} of it is on quality hold, so ask quality before buying."
        return tell.step(f"Buy {code}", {"kind": "material", "key": f"{code}|{uom}", "do": Do.PURCHASE}, said)
    who = tell.supplier(s["supplier"])
    for_ = tell.delivery(s["po"], "", s["due"], s["days"], code)
    if do == "call":
        said = f"Ask {who} for a new day of {qty} of {what}{for_}. This order needs it {by}."
    else:
        said = f"Ask {who} to bring {qty} of {what} earlier{for_}, {by}."
    return tell.step(f"Call {s['supplier'] or 'the supplier'}", {"kind": "supplier", "key": s["key"]}, said)


def _of_plan(desk: Desk) -> str:
    """The same that “This morning” begins with. One supplier can be asked about several things at once: all of them
    stand in the message."""
    start = start_of(answers(desk.batch, MONTHS).values())
    if start is None:
        return _to_put_right(desk)
    tell = _Tell(desk, "")
    orders = tell.figure(start["orders"], "Orders that wait for it", "")
    frees = tell.figure(start["frees"], "Orders that nothing else holds", "") if start["frees"] else ""
    helps = f"Orders that wait for it: {orders}" + (f"; of these nothing else holds {frees}." if frees else ".")
    if start["buy"]:
        code, uom = start["code"], start["uom"]
        rows = [x for x in desk.source(Query(table="meeting")).actions
                if (x["action"], x["code"], x["uom"]) == (Do.PURCHASE, code, uom)]  # fmt: skip
        kept = desk.ledger.keep(Query(table="meeting", where=(("code", "is", (code,)),)).kept())
        return f"{_of_row(desk, rows[0], kept)}\n{helps}" if rows else NONE
    key = start["key"]
    who = tell.supplier(start["supplier"])
    said = f"Ask {who} about its open deliveries, all of them in one message. {helps}"
    return tell.step(f"Call {start['supplier']}", {"kind": "supplier", "key": key}, said)


def _to_put_right(desk: Desk) -> str:
    """Nobody is to be called and nothing to be bought. What is wrong in the files can still hold an order."""
    held = Order.objects.filter(batch=desk.batch, held__gt=0).order_by("start", "n").values_list("ref", flat=True)
    return (_of_order(desk, ref) if (ref := held.first()) else "") or NONE


class _Tell:
    """What goes out of a step: figures and names behind their symbols, and the button for the person."""

    def __init__(self, desk: Desk, source: str, rescue: str = ""):
        self.desk, self.source, self.rescue = desk, source, rescue

    def figure(self, value: Any, of: str, unit: str) -> str:
        return self.desk.ledger.figure(value, "number", of, unit, self.source) if value is not None else "not known"

    def day(self, day: date, of: str) -> str:
        return self.desk.ledger.figure(day, "date", of, "", self.source)

    def material(self, code: str, uom: str) -> str:
        return self.desk.ledger.name("M", code, uom=uom)

    def supplier(self, name: str | None) -> str:
        """One that the file does not name has no symbol."""
        return self.desk.ledger.name("S", name) if name and name not in NAMELESS else "the supplier, who is not named"

    def until(self, day: date | None, code: str) -> str:
        return f"to be here by {self.day(day, f'Last day to arrive, {code}')}" if day else "as soon as possible"

    def delivery(self, po: str | None, transfer: str, due: date, days: int | None, code: str) -> str:
        name = self.desk.ledger.name("P", po) if po else self.desk.ledger.name("T", transfer) if transfer else ""
        said = f"was due {self.day(due, f'Was due, {code}')}" if days else f"is due {self.day(due, f'Due, {code}')}"
        late = f", {self.figure(days, f'Late, {code}', 'days')} late" if days else ""
        return f" ({f'{name}, ' if name else ''}{said}{late})"

    def step(self, title: str, open_: Mapping[str, Any] | None, said: str) -> str:
        """`title`: for the button, which only the person sees. The provider gets the sentence."""
        symbol = self.desk.ledger.show("n", {"what": "step", "title": title, "open": open_, "rescue": self.rescue})
        return (f"The first step, chosen by Nexus: {said}\nSay it in your last line, after “First step:”, and put "
                f"[[{symbol}]] on a line of its own under it: that is its button.")  # fmt: skip
