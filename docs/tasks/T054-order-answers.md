# T054 · One order, from the server
State: planned. After: T052. Feature: P023. Rules: R012, R014, R023. Batch: 2.
Release: 1. Book: C1, C4, C7, C8, C30, C33, C44, A7, A8, A13, A38, A40, A46; p10 to p14, p18 (MO Readiness).

## What
Everything the panel of an order says: its state in a sentence, what to do, each component with its shares, its parts orders, what it is part of.

## Why now
Whoever sees “to buy” asks at once what, how much and by when.

## How
In `backend/planning/order.py`, a file of its own beside T053. What to do is grouped by who answers. The day to arrive by is R012.

## Calls
`GET /api/orders/N?revision=` → `{revision, order, step, todo: [{key, kind, material, name, qty, uom, held, by, supplier, delivery, days, still, check}], lines: [{code, name, uom, via, need, stock, overdue, dated, late, missing, last, noDay, check}], parts: [{n, ref, step}], partOf, note}`. 404 `gone` for an order that is not in the plan, else as T053.
- `order` has the fields of a row of T053 without `parentN`, `held` and `note`. `note` is the reason as in T057, or null. `partOf` is `{n, ref, step}` or null; `parts` has every order below, on every level.
- `todo`: `kind` is `check`, `start`, `confirm`, `buy` or `advance`; `key` says who answers, as in T053, and those with one key stand together. `held` is what is on quality hold and would be added by a release. `by` is the last day it may arrive on; null = as soon as possible. `delivery` is `{transfer, po, row, due, usable}` or null; `usable` is null for one that is late, and `days` is then how many days late.
- `lines`: `via` is the number of the parts order that asks for it, blank for a component of the order itself. `dated` is all that has a day to come, `late` the part of it that comes too late. The shares are null where the material has a fault; `need` too where the line itself cannot be read. `last` is the day the last of its deliveries is usable. `noDay`: this component has no day, so the order has none.
- `check` is null, or `{cause, file, row, ref, deliveries, stockReport, next}`. `cause` is as `why` in T053, and `start` where a parts order starts after the order above it; in place of `line_unread` it is what the component lacks first: `no_category`, `no_code`, `no_quantity` or `no_unit`. `file` is `orders`, `stock` or `hold`; `row` is null where nothing stands in the file; `ref` is the order it stands at, or blank; `deliveries` and `stockReport` are the two quantities of `incoming_differs`, else null; `next` is a sentence, ready to show.

## Done when
- For each component: need = from stock + overdue + dated + missing; where the material has a fault the shares are not known and are a dash.
- Each fault says its cause, the file and the row, and the next step in Odoo; a difference shows both quantities (A011, p14).
- Two equal lines of one order are two lines (A13).
- The day it can start is given only when every component has one; otherwise it says which one has none (p12).
- A shortage that is known stays in sight under a fault in the data (A46).
- When stock of the material is on quality hold, the answer says how much before it says buy.
- A component that belongs to a parts order names that order.
- A delivery more than 60 days late asks whether it is still coming.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t054_…` in the new file `backend/tests/test_order.py`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
`backend/planning/order.py` and one line in `nexus/urls.py`. It reads what was worked out with the plan and gives nothing out again; the head of the order is the one of the list (`head`), the refusals are those of the list (`with_steps`).

**Since the owner went back to the book (24 December 2026, 19:56 in Riyadh):** `{revision, order, todo, lines, noStart, parts, partOf, note}`, and no step anywhere. `parts` and `partOf` have the `status` of the order.
- `todo` and `lines` begin with what holds the order most, by the state of the line (p12), as `held` in the list. A line says with `holds` whether it is among what holds the order: those stand first, the others are for “Show all materials” (p18), its own before those of its parts, in the order of the file.
- `noStart` names the order itself, or parts of it, whose components are not known because they have no Start. No line of theirs is there. Before, only the lines that cannot be read were, as if they were all.
- `todo` has `come`: an earlier day would be asked for, and the day of the delivery came between the files and today. Nothing is left to bring forward; it is asked whether it has left and when it arrives. `by` is empty then, as it is for “as soon as possible”, and `come` tells the two apart.

Differs from “Calls” as it was: `key`, `name` and `check` in `todo`; `name` and `noDay` in `lines`; `ref` in `check`; `revision`; `delivery` and `partOf` are objects.

Chosen where the text left it open:
- “A sentence” for the state and for what to do is made by the page from the codes (T060). Only `next` is a sentence here, as “Calls” says: what to do in Odoo about each fault stands in one table, `NEXT`.
- The day to arrive by goes by the Start of the order whose component it is, so a part is asked for by its own Start. Where the order and its part lack the same material it is one thing to do, with the earlier day.
- It is measured from the day it is read, not from the day of the files: a day that has passed is of no use to anyone.
- `held` is what a release would add, never more than there is on hand.
- A component that cannot be read stands in `lines` too, at its own place, with what is known of it.
**Not in the panel:** the components of an order without a Start. They are not kept with the plan (as in T053). The panel says “no start” and what to do; `lines` is empty and `noStart` names the order, also in the panel of the order it is made for.

Run on 24 December 2026: 33 tests in `test_order.py`. In one of them 60 made-up plans, some with lines that lack their quantity, unit or code, are worked out by `engine`, kept, and every order is opened and held against the calculation: each component with its shares, the parts, what to do with its quantities, and the day. 56 faults were put in one at a time, 55 noticed; the last showed a condition that nothing needed, and it is gone. On the made-up plan of T053, on a machine that other work was done on: 27 ms in the middle of 200 orders, 100 ms at most, 13 questions to the database however many lines. The whole suite, with T057 and T053: 426 passed.

## Review
