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
The months are `defaultMonths`, and every link of the page carries them. `GET /api/today?revision=` → `{start: {ready, old}, call: {suppliers, deliveries, waited, orders}, buy, check, answers: [{key, who, name, about, ask, soon, later, wait, first}], readiness: [{group, state, orders, unconfirmed}]}`. As T053.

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

## Review
