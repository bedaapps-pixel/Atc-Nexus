# T064 · The page Overview
State: planned. After: T056, T059. Feature: P034, P036. Rules: R009, R018, R020, R027, R031, R035, R036. Batch: 2.
Release: 3. Book: C24, C39, C45; p17 (Overview).

## What
The page the app opens on (drawings 01 and 11 of `docs/shots/plan-2-book/`; for the chart also 13 and 14 of `docs/shots/plan-2/`): six cards, the readiness chart, the critical materials, the overdue suppliers.

## Why now
The day begins with one look at the whole plant.

## How
`frontend/src/pages/OverviewView.tsx`, `words/overview.ts`. The table “which answer frees the most orders” and the four steps of the drawing before are not built.
- Period: the month of the files, three months, six months (first). The range of one's own comes with T080.
- Cards: Ready Now and Uncovered Shortage count orders; Expedite, Late delivery, QC review and Purchase required count a code in a unit, once.
- The chart: the states of page 12 and No material lines, with a choice of product group for the chart and its export alone.
- Critical materials: action, quantity, unit, affected orders, earliest need. Overdue suppliers: Local, Import or Unknown, late lines, the oldest, the orders that wait.

## Done when
- Someone who did not build it says in five seconds what to do first, and why (S10).
- Each card says what it counts, orders or materials, and opens exactly those rows: orders on MO Readiness, materials in Procurement By Material.
- For one month the page says that the figures of materials show that month and the next two (p17).
- A bar opens exactly its orders. The part of Data Issue that waits for a confirmed date stands inside its bar, with the words of C24, and opens exactly that part.
- The product group changes only the chart and its export, and the page says so.
- Critical materials and suppliers stand in the order of R035 and R036.
- Without a plan the page leads to the upload; with old files it says of which day they are.
- On a phone the cards stand in rows of two, then the chart, the suppliers, the materials.

## Test
- `frontend/src/pages/overview.test.tsx`; the browser test `overview` in the new file `frontend/e2e/overview.spec.ts`.
- Rows 10 and 14 of piece 2 in `docs/tests.md`.

## Checked by
changed on 24 December 2026 to follow the book; to be read again

## Questions
None.

## Built

## Review
