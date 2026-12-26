# T056 · Overview, from the server
State: done. After: T052, T055. Feature: P034, P036. Rules: R009, R018, R019, R020, R027, R031, R035, R036. Batch: 2.
Release: 3. Book: C5, C39, A9, A46; p14, p17 (Overview).

## What
The cards of Overview, the readiness of the orders for the chart, the critical materials and the overdue suppliers.

## Why now
The page asks once and is there.

## How
`backend/planning/overview.py`. It has no rule of its own: the orders are those of T053, the actions those of `engine/advice.py`, the suppliers and their late lines those of T055.

## Calls
`GET /api/overview?revision=&months=` → `{revision, cutoff, months: {orders, materials}, orders: {all, ready, short, unconfirmed}, pairs: {purchase, expedite, late, hold, verify}, needed, readiness: [{group, state, orders, unconfirmed}], critical: {count, rows: [{n, code, uom, name, actions: [{kind, qty}], orders, first}]}, suppliers: {count, rows: [{key, supplier, country, origin, oldest, lines, orders}]}}`. Six months when `months` is left out. Refusals as T055.
- `months.materials` is that of the orders; for one month it is that month and the next two (p17).
- `pairs` counts a code in a unit once for each action. `needed`: of the late ones those that an order of these months needs, said beside the card (R027).
- `readiness`: the states of page 12 for each product group, “No material lines” too. A pair that no order has is left out; an order without a group stands under an empty one. `unconfirmed` is 0 for every state but `data`.
- `critical` and `suppliers` have the first ten rows; `count` says how many there are.

## Done when
- Each figure is the number of rows that its list shows, in the same months: orders on MO Readiness, pairs in Procurement By Material, lines in Procurement By Supplier.
- The readiness adds up to the open orders of the period. Orders that wait for a confirmed date stand inside Data Issue (C39).
- Critical materials: the most affected orders first, each order once, then the earliest need, then the code (R035).
- Suppliers: the most late receipt lines first, then the oldest (R036); Local, Import or Unknown is said.
- A material with a fault that affects an order is a critical material too, with “Check data” (changed after the reading of the pages: it had been left out).
- Nothing in the answer ranks by what an answer would free, and nothing names a step.
- With nothing held the lists are empty, not a fault.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t056_…` in `backend/tests/test_overview.py` (before 24 December, 19:56: `test_today.py`).

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
**The page is Overview, as page 17 has it** (the owner, 24 December 2026: in everything as the book). This section holds; what stands above it of “Today”, its four figures and the table of answers does not. `backend/planning/overview.py`, tests in `backend/tests/test_overview.py`. No step stands in the answer.

`GET /api/overview?revision=&months=` → `{revision, cutoff, months: {orders: [first days], materials: [first days]}, orders: {all, ready, short, unconfirmed}, pairs: {purchase, expedite, late, hold, verify}, needed, readiness: [{group, state, orders, unconfirmed}], critical: {count, rows: [{n, code, uom, name, actions: [{kind, qty}], orders, first}]}, suppliers: {count, rows: [{key, supplier, country, origin, oldest, lines, orders}]}}`. `months` 1 to 12, 6 when it is left out. Refusals as T055.

**Which months.** `orders` and `readiness` cover the months that were asked for (`months.orders`). `pairs`, `needed`, `critical` and `suppliers` cover `months.materials`: the same, and for one month that one and the next two (p17). A link carries the number of months of its own figure.

**What each figure counts, and the list with as many rows:**

| Figure | Counts | Opens |
|---|---|---|
| `orders.ready`, `orders.short` | orders | MO Readiness, state `ready` or `short` |
| `orders.unconfirmed` | orders | MO Readiness, state `data` and “waits for a confirmed date”: something in `held` has the kind `confirm`. An order with a fault that waits for a date too is in it; one that is short and counts on a late delivery is `short`, and not in it |
| `readiness` | orders | MO Readiness by state and product group; an empty `group` is “without one”. A pair that no order has is left out. The sum is `orders.all` |
| `pairs.*` | pairs of code and unit | Procurement by that action, counted in pairs: one pair can have several rows there, and stand under several actions |
| `critical.count` and its rows | pairs, and in each row orders | Material Explorer by code; the orders are those of the panel |
| `suppliers.rows[].lines` | lines of the transfers file | Procurement by supplier, action `late` |
| `suppliers.rows[].ordersForLate` | orders | MO Readiness: something in `held` has this `key` **and** the kind `confirm`. The key alone also finds those who only want an earlier day of him. The address says both, `held` and `kind`, and `holds` in `api/orders.ts` asks both of one entry |

- **The actions** are those of Materials (`engine/advice.py`): the same pairs in the same quantities, with one exception. `late` has every pair with a delivery past its day, as pages 14 and 18 want it: also one that no open order asks for, or whose data has a fault. `needed` says how many those are, so `late` less `needed` is what Materials shows as “Confirm delivery”.
- `verify` (Verify Supply) counts where the two totals differ and an order hangs on it with a component of its own (C43). A material with another fault (not in the stock file, another unit) is no Verify Supply; “Check data” on Materials has both.
- **An affected order** lacks some of the material, gets some of it after its Start, or counts on a late delivery of it. It counts once for each material, however many lines it has, and where its own component is, not at the order above it. It is `waiting` of `store.lines`, the one number of every page, also for a material whose totals differ or that has a fault: there every order that asks for it is affected.
- `critical`: the most affected orders first, then the earliest need, then the code. `actions` in the order of page 14; `qty` as in the rows of Procurement, added up for the material: null for totals to verify, 0 for a hold that covers no month's deficit. `suppliers`: the most late lines first, then the oldest. Both have the first ten rows; `count` is how many there are.
- Who waits for a supplier waits through a part too (R023). A supplier without a name is one row for each purchase order or transfer.
- What comes from Procurement is read out of `actions`, `counts` and `calls` of `planning/buying.py`, and the critical materials out of `store.lines` and `store.to_do`; no action is named or worked out a second time.

Run on 24 December 2026: 21 tests in `test_overview.py`, with the figures of pages 15, 16 and 41, and 120 made-up plans over 1, 3, 6 and 12 months held against `/api/orders`, `/api/materials` and `/api/buying`. Of 19 faults put in one at a time 3 were not noticed: two are now, the third was none. The database is asked the same number of times with 3 materials and with 60.

| Middle of six, in ms, `plant()` of `tools/sample.py` | 1 month | 6 months | 12 months |
|---|---|---|---|
| With nothing in memory | 336 | 448 | 622 |
| Again | 148 | 170 | 253 |

15 questions to the database, 4 KB. Not run: with several people at once, and on the plant's files.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
