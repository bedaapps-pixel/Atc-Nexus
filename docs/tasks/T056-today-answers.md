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
**The page is Overview, as page 17 has it** (the owner, 24 December 2026: in everything as the book). This section holds; what stands above it of “Today”, its four figures and the table of answers does not. `backend/planning/overview.py`, tests in `backend/tests/test_overview.py`. No step stands in the answer.

`GET /api/overview?revision=&months=` → `{revision, cutoff, months: {orders: [first days], materials: [first days]}, orders: {all, ready, short, unconfirmed}, pairs: {purchase, expedite, late, hold, verify}, beside, readiness: [{group, state, orders, unconfirmed}], critical: {count, rows: [{n, code, uom, name, actions: [{kind, qty}], orders, first}]}, suppliers: {count, rows: [{key, supplier, country, origin, oldest, lines, orders}]}}`. `months` 1 to 12, 6 when it is left out. Refusals as T055.

**Which months.** `orders` and `readiness` cover the months that were asked for (`months.orders`). `pairs`, `beside`, `critical` and `suppliers` cover `months.materials`: the same, and for one month that one and the next two (p17). A link carries the number of months of its own figure.

**What each figure counts, and the list with as many rows:**

| Figure | Counts | Opens |
|---|---|---|
| `orders.ready`, `orders.short` | orders | MO Readiness, state `ready` or `short` |
| `orders.unconfirmed` | orders | MO Readiness, state `data` and “waits for a confirmed date”: something in `held` has the kind `confirm`. An order with a fault that waits for a date too is in it; one that is short and counts on a late delivery is `short`, and not in it |
| `readiness` | orders | MO Readiness by state and product group; an empty `group` is “without one”. A pair that no order has is left out. The sum is `orders.all` |
| `pairs.*` | pairs of code and unit | Procurement by that action, counted in pairs: one pair can have several rows there, and stand under several actions |
| `critical.count` and its rows | pairs, and in each row orders | Material Explorer by code; the orders are those of the panel |
| `suppliers.rows[].lines` | lines of the transfers file | Procurement by supplier, action `late` |
| `suppliers.rows[].orders` | orders | MO Readiness: something in `held` has this `key` **and** the kind `confirm`. The key alone also finds those who only want an earlier day of him |

- **The actions** are those of Materials (`engine/advice.py`): the same pairs in the same quantities, with two exceptions. `late` has every pair with a delivery past its day, as pages 14 and 18 want it: also one that no open order asks for, or whose data has a fault. `beside` says how many those are, so `late` less `beside` is what Materials shows as “Confirm delivery”. And `purchase` leaves out a material whose stock report has an Incoming below zero without any delivery (R033): it is under `verify`, while Materials still says “Buy”.
- `verify` (Verify Supply) counts where the two totals differ and an order hangs on it with a component of its own (C43). A material with another fault (not in the stock file, another unit) is no Verify Supply; “Check data” on Materials has both.
- **An affected order** lacks some of the material, gets some of it after its Start, or counts on a late delivery of it. It counts once for each material, however many lines it has, and where its own component is, not at the order above it. Without a fault or a difference it is the number Materials says is waiting. Nothing is given out of a material with a fault, so nobody can say whom it affects, and it is not in the list.
- `critical`: the most affected orders first, then the earliest need, then the code. `actions` in the order of page 14; `qty` null where there is nothing to act on. `suppliers`: the most late lines first, then the oldest. Both have the first ten rows; `count` is how many there are.
- Who waits for a supplier waits through a part too (R023). A supplier without a name is one row for each purchase order or transfer.
- What comes from Procurement is read in one function, `_procurement`.

Run on 24 December 2026: 21 tests in `test_overview.py`, with the figures of pages 15, 16 and 41, and 120 made-up plans over 1, 3, 6 and 12 months held against `/api/orders`, `/api/materials` and `/api/buying`. Of 19 faults put in one at a time 3 were not noticed: two are now, the third was none. The database is asked the same number of times with 3 materials and with 60.

| Middle of six, in ms, `plant()` of `tools/sample.py` | 1 month | 6 months | 12 months |
|---|---|---|---|
| With nothing in memory | 336 | 448 | 622 |
| Again | 148 | 170 | 253 |

15 questions to the database, 4 KB. Not run: with several people at once, and on the plant's files.

## Review
