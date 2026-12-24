# T056 · What to do first, from the server
State: planned. After: T052. Feature: P034, P036. Rules: R020, R024, R027, R028. Batch: 2.
Release: 3. Book: C5, C39, A9, A46; p14, p17 (Overview).

## What
The four figures of Today, and the table of answers in the order of how many orders each lets start.

## Why now
The page asks once and is there.

## How
New file `backend/planning/today.py`, from the same `answers` as T055.

## Calls
Changed on 24 December 2026, while it was built: only added to, nothing renamed or taken away. New: `held`. Said more exactly: what stands in `about` and `ask`, and the words of `who` and `state`.

The months are `defaultMonths`, and every link of the page carries them. `GET /api/today?revision=` → `{start: {ready, old}, call: {suppliers, deliveries, waited, orders}, buy, check, held, answers: [{key, who, name, about: {materials: [{code, uom, name}], oldest}, ask: {dates, earlier, qty, uom}, soon, later, wait, first}], readiness: [{group, state, orders, unconfirmed}]}`. Refusals as T055.
- `start`: `ready`, the orders with the step “ready” whose start is the day of the files or before it; `old`, those of them that started more than 30 days before it (R028).
- `call`: `suppliers`, the rows of `calls` on Buying; `deliveries`, all that are asked about; `waited`, those of them that orders wait for; `orders`, who waits for one of them, each once.
- `buy`: the rows of `buy` on Buying. `check`: the orders with the step “to check”. `held`: the orders of the period that wait for anything, a fault too; the “153 wait for an answer” of the page.
- `key` as on Buying. `who`: `supplier` or `buy`; `name`: the supplier as Buying writes it, or the code. The words are made by the page.
- `about.oldest`: the most days late, or null. `ask`: for a supplier `dates` (late ones) and `earlier`, with `qty` null; for `buy` the quantity and its unit, with 0 and 0.
- `soon`: who can start after it, within 30 days after the day of the files or before it; `later`: the others who can start after it; `wait`: who waits for it; `first`: the earliest start of those.
- `state`: `data`, `short`, `late`, `covered`, `ready`, `none` (“No material lines”). A pair of group and state that no order has is left out. An order without a product group stands under an empty `group`, last. `unconfirmed` is 0 for every state but `data`.

## Done when
- The first row is the answer that lets the most orders start that are due within 30 days; equal ones go by how many can start later, then how many wait, then the earliest start. Thirty days are counted from the day of the files.
- Readiness counts the orders by the states of page 12 for each product group, “No material lines” too; `unconfirmed` says how many of a Data Issue count on a late delivery without a confirmed date. The sum is the number of open orders of the period.
- An order that waits for two answers is in “wait for it” of both, and in “can start after it” of neither.
- A fault in the data stands in its own figure and not among the answers: what the order waits for after it is not known.
- `call` counts every supplier with a late delivery or one to bring forward, the same number as on the view, and says how many of the deliveries orders wait for. `check` counts the orders whose step is “to check”.
- `answers` holds only those that an order waits for; a supplier with nothing but other late deliveries is in `call` and on Buying.
- With nothing held the answer is an empty list, not a fault.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t056_…` in the new file `backend/tests/test_today.py`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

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
