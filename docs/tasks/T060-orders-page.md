# T060 · The page MO Readiness
State: planned. After: T053, T057, T059. Feature: P021, P022, P029. Rules: R004, R009, R020, R028. Batch: 2.
Release: 1. Book: C2, C10, C24, C39, C45; p12, p18 (MO Readiness), I05.

## What
The list as in the drawings 02 and 12 of `docs/shots/plan-2-book/`: a view for each state, its filters, what holds the order, and the day it can start.

## Why now
The first page of the piece that is released.

## How
`frontend/src/pages/OrdersView.tsx`, `words/orders.ts`; the names of the files stay. Built on the made-up answers of T059, joined with T053 and T057.
- Views: All, Data Issue, Uncovered Shortage, Late Material, Covered by Incoming, Ready Now, No material lines.
- Under All and Data Issue a button with its count shows only the orders that wait for a date: “Overdue Incoming — Delivery Date Unconfirmed”, in short “Delivery date unconfirmed”.
- Filters: month of the start, product group, state in Odoo, what holds it; the views are the filter by readiness.
- Row: SEC item with the order's number, product, quantity and unit, start, state, what holds it (the first, and how many more), the day it can start, days late. With nothing that holds it and a start that has passed: the reason, or the button to write one.
- Ticks, and one reason for all of them.

## Done when
- The number on each view is the number of its rows, and the views add up to All.
- No step stands anywhere: no view, filter, count, column or sentence.
- The search finds a number, a product, a sales line, a SEC item and a component. When orders without a start could not be searched by component, the page says how many.
- Every view stands by start, then by number.
- Where no day can be given, the row says why (p18).
- “What holds it” finds a supplier and a material.
- A ready order whose start passed more than 30 days ago asks “Still needed?”, the others “Say why”.
- Ticking 12 orders says “12 orders” before it writes, and a refused write says which order changed.
- Nine rows or more at 1280×720. At 1440 with the menu open every column is in sight; with the panel open whole columns only. On a phone the order, its state and what holds it stand first.
- Empty, loading, failed, old plan and steps still being worked out each have their words, and these do not say “step”.

## Test
- `frontend/src/pages/orders.test.tsx`; the browser test `orders` in the new file `frontend/e2e/orders.spec.ts`.
- Rows 4 and 5 of piece 2 in `docs/tests.md`.

## Checked by
changed on 24 December 2026 to follow the book; to be read again

## Questions
None.

## Built

## Review
