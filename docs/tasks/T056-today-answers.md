# T056 · What to do first, from the server
State: planned. After: T052. Feature: P034. Rules: R020, R024, R027, R028. Batch: 2.
Release: 3. Book: C5, C39, A9, A46; p14, p17 (Overview).

## What
The four figures of Today, and the table of answers in the order of how many orders each lets start.

## Why now
The page asks once and is there.

## How
New file `backend/planning/today.py`, from the same `answers` as T055.

## Calls
The months are `defaultMonths`, and every link of the page carries them. `GET /api/today?revision=` → `{start: {ready, old}, call: {suppliers, deliveries, orders}, buy, check, answers: [{key, who, name, about, ask, soon, later, wait, first}]}`. As T053.

## Done when
- The first row is the answer that lets the most orders start that are due within 30 days; equal ones go by how many can start later, then how many wait, then the earliest start. Thirty days are counted from the day of the files.
- An order that waits for two answers is in “wait for it” of both, and in “can start after it” of neither.
- A fault in the data stands in its own figure and not among the answers: what the order waits for after it is not known.
- Suppliers with nothing but “others” are not counted, here and in the number on the view.
- With nothing held the answer is an empty list, not a fault.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t056_…` in the new file `backend/tests/test_today.py`.

## Checked by
nobody yet

## Questions
None.

## Built

## Review
