"""Compares this calculation with the saved results of the application it replaces, row by row.

    python tools/compare.py FOLDER_WITH_THE_FIVE_FILES FOLDER_WITH_THE_SAVED_RESULTS 2026-12-16

The saved results are the company's figures: they stay outside the repository. Ends with 1 when something differs by
more than a millionth, which is far below what Odoo keeps and above the noise of a binary number.
"""

from __future__ import annotations

import csv
import sys
from collections import Counter
from datetime import date
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from engine.advice import Action, advice_of
from engine.allocate import plan
from engine.model import Plan
from engine.rules import ask_for, months_from
from engine.workbooks import Upload, read_batch

NOISE = Decimal("0.000001")
STATUS = {
    "data_issue": "data",
    "uncovered_shortage": "short",
    "late_material": "late",
    "covered_by_incoming": "covered",
    "ready_now": "ready",
    "no_material_lines": "none",
}

SEC_FROM = {"Direct": "direct", "Via FG": "sales_line", "Ambiguous": "ambiguous", "Unassigned": "unassigned"}
TODO = {
    "purchase": "buy",
    "expedite": "advance",
    "late": "confirm",
    "qc_review": "hold",
    "verify": "check",
    "data_issue": "check",
}


def rows(folder: Path, name: str) -> list[dict[str, str]]:
    with (folder / name).open(encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


class Check:
    def __init__(self) -> None:
        self.same: Counter[str] = Counter()
        self.different: dict[str, list[str]] = {}

    def __call__(self, what: str, key: object, old: object, new: object) -> None:
        if old == new or (isinstance(old, Decimal) and isinstance(new, Decimal) and abs(old - new) <= NOISE):
            self.same[what] += 1
        else:
            self.different.setdefault(what, []).append(f"{key}: was {old}, is {new}")


def number(text: str) -> Decimal | None:
    return Decimal(text) if text else None


def _to_ask_for(check: Check, p: Plan, old: list[dict[str, str]], cutoff: date) -> None:
    """The day to ask a supplier for, of each delivery that is too late, as it was read on the day of the files."""
    new: Counter[tuple] = Counter()
    for (code, uom), pool in p.pools.items():
        if advice_of(pool, cutoff, 6).disputed:
            continue  # its advice waits, and the old gave none either
        end = months_from(cutoff, 7)[-1]
        first: dict[int, date] = {}
        for need in pool.needs:
            for r, _ in need.dated:
                if r.usable and r.usable > need.start and need.start < end:
                    first[r.row] = min(first.get(r.row, need.start), need.start)
        for r in pool.receipts:
            if r.row in first:
                new[code, uom, r.po, first[r.row]] += 1
    for r in old:
        if r["action"] == "expedite":
            start = date.fromisoformat(r["need"])
            check(
                "first order it is late for", (r["code"], r["po"]), True, new[r["code"], r["uom"], r["po"], start] > 0
            )
            check("day to ask for", (r["code"], r["po"]), r["target"], str(ask_for(start, cutoff) or "none"))


def main(files: Path, saved: Path, cutoff: date) -> int:
    batch = read_batch([Upload(p.name, p.read_bytes()) for p in sorted(files.glob("*.xlsx"))], cutoff)
    p = plan(batch.inputs)
    check = Check()

    old = {r["ref"]: r for r in rows(saved, "orders.csv")}
    check("orders", "count", len(old), len(p.orders))
    for r in p.orders:
        o = old[r.order.ref]
        check("order status", r.order.ref, STATUS[o["status"]], r.status.value)
        check("order ready date", r.order.ref, o["ready_date"], str(r.ready or ""))
        check("order days late", r.order.ref, o["days_late"], "" if r.late_days is None else str(r.late_days))
        check("order SEC item", r.order.ref, o["sec_item"], r.sec)
        check("order group", r.order.ref, o["group"], r.group)
        check("order start", r.order.ref, o["start"], str(r.order.start or ""))
        check("order state in Odoo", r.order.ref, o["state"], r.order.state)
        check("order SEC item from", r.order.ref, SEC_FROM[o["sec_source"]], r.sec_from)
        check(
            "order waits for a date", r.order.ref, o["awaiting_confirmation"] == "True", "date_unconfirmed" in r.reasons
        )
        # The old counted here every material that is not wholly in stock today.
        asks = {(n.component.code, n.component.uom) for n in r.needs if n.qty > 0 and n.from_stock < n.qty}
        check("order materials not in stock", r.order.ref, int(o["blocking"]), len(asks))

    old = {(r["code"], r["uom"]): r for r in rows(saved, "balances.csv")}
    check("materials", "count", len(old), len(p.pools))
    actions: dict[tuple[str, tuple[str, str]], Decimal] = {}
    for key, pool in p.pools.items():
        advice = advice_of(pool, cutoff, 6)
        overdue = sum((r.qty or Decimal(0) for r in pool.receipts if r.overdue), Decimal(0))
        for name, value in (
            ("on_hand", pool.on_hand),
            ("hold", pool.held),
            ("opening", pool.opening),
            ("incoming_control", pool.control),
            ("receipts", pool.received),
            ("overdue", overdue),
        ):
            check(f"material {name}", key, number(old[key][name]), value)
        before_it = pool.opening
        for m in advice.months:
            for name, value in (
                ("opening", before_it),
                ("deferred_out", m.next_month),
                ("demand", m.demand),
                ("backlog", m.backlog),
                ("incoming_dated", m.dated),
                ("incoming_conditional", m.credit),
                ("closing", m.closing),
                ("shortage", m.gap),
            ):
                check(f"month {name}", (key, m.first), number(old[key][f"{m.first}:{name}"]), value)
            before_it = m.closing
        for action, quantity in advice.actions:
            # Of a check the old kept no quantity that means the same: there it is only whether there is one.
            actions[action.value, key] = Decimal(1) if action is Action.CHECK else quantity or Decimal(0)

    alone = {(n.order.ref, n.component.row): n for pool in p.pools.values() for n in pool.needs}
    needs = dict(alone)
    for r in rows(saved, "demand_lines.csv"):
        n = needs[r["ref"], int(r["row"])]
        alone.pop((r["ref"], int(r["row"])), None)
        of = (n.component.code, n.component.uom, str(n.start))
        check("line code, unit, start", (r["ref"], r["row"]), (r["code"], r["uom"], r["start"]), of)
        for name, value in (
            ("required", n.qty),
            ("stock", n.from_stock),
            ("overdue", n.from_overdue),
            ("dated", n.from_dated),
            ("uncovered", n.uncovered),
        ):
            check(f"line {name}", (r["ref"], r["row"]), Decimal(r[name]), value)
        check("line status", (r["ref"], r["row"]), STATUS[r["status"]], n.status.value)

    for (ref, row), n in alone.items():
        check("lines only here, not zero", (ref, row), Decimal(0), n.qty)

    before: dict[tuple[str, tuple[str, str]], Decimal] = {}
    for r in rows(saved, "actions_six_months.csv"):
        name, k = TODO[r["action"]], (r["code"], r["uom"])
        if name == "check":
            before[name, k] = Decimal(1)
        else:
            before[name, k] = before.get((name, k), Decimal(0)) + Decimal(r["qty"])
    _to_ask_for(check, p, rows(saved, "actions_six_months.csv"), cutoff)
    for k in before.keys() | actions.keys():
        check(f"to {k[0]}", k[1], before.get(k), actions.get(k))

    for what in sorted(check.same.keys() | check.different.keys()):
        wrong = check.different.get(what, [])
        print(f"{what:<28}{check.same[what]:>9} the same{len(wrong):>7} different")
        for text in wrong[:5]:
            print("     ", text)
    return 1 if check.different else 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1]), Path(sys.argv[2]), date.fromisoformat(sys.argv[3])))
