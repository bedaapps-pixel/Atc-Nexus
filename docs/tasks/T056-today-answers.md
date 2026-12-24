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
`GET /api/today?revision=` → `{start: {ready, old}, call: {suppliers, deliveries, orders}, buy, check, answers: [{key, who, name, about, ask, soon, later, wait, first}]}`. As T053.

## Done when
- Each of the four figures is the number of rows on the page it opens.
- The first row is the answer that lets the most orders start that are due within 30 days; equal ones go by the earliest start.
- An order that waits for two answers is in “wait for it” of both, and in “can start after it” of neither.
- With nothing held the answer is an empty list, not a fault.

## Test
- `test_t056_…` in the new file `backend/tests/test_today.py`; the figures against T053 and T055 on the same plan.

## Checked by
nobody yet

## Questions
None.

## Built

## Review
