# T056 · Overview, from the server
State: planned. After: T052, T055. Feature: P034, P036. Rules: R009, R018, R019, R020, R027, R031, R035, R036. Batch: 2.
Release: 3. Book: C5, C39, A9, A46; p14, p17 (Overview).

## What
The cards of Overview, the readiness of the orders for the chart, the critical materials and the overdue suppliers.

## Why now
The page asks once and is there.

## How
`backend/planning/overview.py`. It has no rule of its own: the orders are those of T053, the actions those of `engine/advice.py`, the suppliers and their late lines those of T055.

## Calls
`GET /api/overview?revision=&months=` → `{revision, cutoff, months: {orders, materials}, orders: {all, ready, short, unconfirmed}, pairs: {purchase, expedite, late, hold, verify}, beside, readiness: [{group, state, orders, unconfirmed}], critical: {count, rows: [{n, code, uom, name, actions: [{kind, qty}], orders, first}]}, suppliers: {count, rows: [{key, supplier, country, origin, oldest, lines, orders}]}}`. Six months when `months` is left out. Refusals as T055.
- `months.materials` is that of the orders; for one month it is that month and the next two (p17).
- `pairs` counts a code in a unit once for each action. `beside`: late ones that no open order asks for, or whose material has a fault; they are in `late` too.
- `readiness`: the states of page 12 for each product group, “No material lines” too. A pair that no order has is left out; an order without a group stands under an empty one. `unconfirmed` is 0 for every state but `data`.
- `critical` and `suppliers` have the first ten rows; `count` says how many there are.

## Done when
- Each figure is the number of rows that its list shows, in the same months: orders on MO Readiness, pairs in Procurement By Material, lines in Procurement By Supplier.
- The readiness adds up to the open orders of the period. Orders that wait for a confirmed date stand inside Data Issue (C39).
- Critical materials: the most affected orders first, each order once, then the earliest need, then the code (R035).
- Suppliers: the most late receipt lines first, then the oldest (R036); Local, Import or Unknown is said.
- A material with a fault is no critical material: whom it affects is not known.
- Nothing in the answer ranks by what an answer would free, and nothing names a step.
- With nothing held the lists are empty, not a fault.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t056_…` in `backend/tests/test_overview.py` (before 24 December, 19:56: `test_today.py`).

## Checked by
changed on 24 December 2026 to follow the book; to be read again

## Questions
None.

## Built
`backend/planning/today.py` with its address. It has no rule of its own: the suppliers and what to buy are the rows of `buying.py`, in its order (`most_first`), who waits is `answers` of T052, and the orders are those of `in_period`.

Chosen where the text left it open:
- **`held` is new.** The page says “55 orders can start now, and 153 wait for an answer” (`design.md`), and the second number was in none of the fields.
- `start.ready` counts the orders whose start has come, not every order with all its materials: the others are in `readiness`, under `ready` and `covered`.
- An answer to buy is there when Buying has it in its list. What only a part needs that starts after these months, and what R033 takes off that list, is not among the answers; its orders are in `held`.
- `unconfirmed` is said of a Data Issue only, as the task has it. A material of which a late delivery covers a part and nothing the rest makes its order `short`, and that order is not in the figure.

Run on 24 December 2026: 19 tests in `test_today.py`, one of them on 150 made-up plans held against Buying, Materials and what is kept of each order; 29 faults put in one at a time, 3 of them were not noticed at first and are now. The database is asked the same number of times with 3 orders and with 60.

| Middle of six, in ms | 9,231 orders, 112,841 lines, 5 suppliers | 9,040 orders, 109,139 lines, 140 suppliers |
|---|---|---|
| Today; again | 337; 186 | 420; 197 |

The first is with nothing in memory. 11 questions to the database, 156 and 185 KB. Not run: with several people at once, and on the plant's files.

## Review
