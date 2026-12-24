# T060 · The Orders page
State: planned. After: T053, T057, T059. Feature: P021, P022, P029. Rules: R020, R028. Batch: 2.
Release: 1. Book: C2, C10, C39, C45; p12, p18 (MO Readiness), I05.

## What
The list as in the drawings 02, 03, 05 and 09: a view for each step, its filters, what holds the order, and the button that says what to do.

## Why now
The first page of the piece that is released.

## How
`frontend/src/pages/OrdersView.tsx`, `words/orders.ts`. Views: Ready, To buy, Date unconfirmed, Arrives late, To check, All. All has a filter by step, with On its way and No material, one by the state of page 12, and “counts on a late delivery” (a `confirm` among what holds it); the chart of Today opens these with its product group. Where an order counts on a late delivery, the row and the panel say “Overdue Incoming — Delivery Date Unconfirmed” with the day it was due and the days it is late (C24); the view itself is called “Date unconfirmed”. “Start” can be: has come, more than 30 days ago, within 30 days; Today opens these. Ready begins with those whose Start passed within 30 days, then the older ones, then those to come. Ready has the reason and ticks for many; the others have “Held by” and “What to do”. Built on the made-up answers of T059, joined with T053 and T057.

## Done when
- The number on each view is the number of its rows.
- The search finds a number, a product, a sales line, a SEC item and a component; the columns filter by month of the start, product group and state in Odoo (p18).
- Arrives late and On its way show the day it can start and how many days late; where no day can be given, the row says why (p18).
- “Held by” finds a supplier and a material; “One thing holds it” leaves the orders that one answer frees.
- An order whose start passed more than 30 days ago asks “Still needed?”, the others “Say why”.
- Ticking 12 orders says “12 orders” before it writes, and a refused write says which order changed.
- A click on “Buy 4” opens the panel at that step (S12); each head and figure says what it counts (S13).
- Seven rows or more at 1280×720, no sideways movement at 1280 with the panel closed, and on a phone the order and what to do stand first.
- Empty, loading, failed, old plan and steps still being worked out each have their words.

## Test
- `frontend/src/pages/orders.test.tsx`; the browser test `orders` in the new file `frontend/e2e/orders.spec.ts`.
- Rows 4 and 5 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. The findings of the last reading are repaired; the repairs themselves were not read again.

## Questions
None.

## Built

## Review
