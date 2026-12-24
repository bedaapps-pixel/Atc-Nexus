# T064 · The Today page
State: planned. After: T056, T059. Feature: P034, P036. Rules: R024, R027, R028. Batch: 2.
Release: 3. Book: C39, C45; p17 (Overview).

## What
The sentence, the four steps and the table “which answer frees the most orders” (drawings 01 and 10). Beside it the view Readiness: the chart of page 17 by the states of page 12 (drawings 13 and 14).

## Why now
The day begins with one list instead of three.

## How
`frontend/src/pages/TodayView.tsx`, `words/today.ts`. Each step and each row opens its page with its filter on.

## Done when
- Someone who did not build it says in five seconds what to do first, and why (S10).
- Each figure opens a list with that many rows.
- A bar of the chart opens exactly its orders, and the part of Data Issue that counts on a late delivery opens exactly that part; the product group changes only the chart and its export, and the page says why its numbers are not those of the views of Orders (p17).
- Orders that wait for a confirmed date are shown inside Data Issue, with the words of C24.
- What the Overview of page 17 counts is one press away with the same figure: ready, not covered, to bring forward, late, quality hold, to buy, and it says whether orders or materials are counted.
- Without a plan the page leads to the upload; with old files it says of which day they are.
- On a phone the four figures stand in two rows, then the table.

## Test
- `frontend/src/pages/today.test.tsx`; the browser test `today` in the new file `frontend/e2e/today.spec.ts`.
- Row 10 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. The findings of the last reading are repaired; the repairs themselves were not read again.

## Questions
None.

## Built

## Review
