# T129 · The first page in two views
State: done. After: T064, T106, T128. Rules: R024, R035, R036, R040, R067 to R070. Promise: P060.
Release: alone.

## What
Overview answers two questions more, and keeps the six figures, the critical materials and the overdue suppliers of page 17.

- **Who frees them.** Every open order of the period, once in each of three columns: when it starts, where it stands (the states of page 12, with Data Issue in two), whose answer it waits for. Beside it the answers, the one that frees most first; whoever is ticked turns their orders green.
- **Week by week.** One ground for the whole period: orders due against orders that can start, orders by their Start, deliveries, materials below zero. One week stands open beside it.

A name or a figure opens its orders in the same place, sixty at a time, and leads on to MO Readiness where that page has a view with the very same orders.

## Why
The owner asked for a professional first page, worked out from what Nexus knows, saw two drawings and wanted both in one page (A060).

## How
- `backend/planning/board.py`: four addresses that only read. `board` gives each order as eight small numbers (some 230 KB before it is packed, 32 KB after, for 4,800 orders), so that a product group or a tick is counted in the browser at once. `orders` gives the names of up to sixty. `weeks` and `week` are asked only when that view is open.
- `frontend/src/board.ts`: the counting, without a page. `OverviewFlow.tsx`, `OverviewWeeks.tsx`, `OverviewOrders.tsx`: the views and the list. `OverviewView.tsx`: what is around them.
- What is chosen stands in the address: `view`, `group`, `if`, `week`, `open`. So a link and Back find it again.
- On a phone the bars of page 12 stand in place of the flow.

## Done when
- Each order stands in one place of every column, and every column adds up to the open orders of the period.
- Every name opens as many orders as it says, and so does its link into MO Readiness.
- What several answers free is what R024 says of them one by one, and never less than any of them.
- The weeks agree with Material Explorer by week and with the lists.

## Test
`backend/tests/test_board.py`; `frontend/src/board.test.ts`; `frontend/src/pages/overview.test.tsx`; `frontend/e2e/overview.spec.ts` and `links.spec.ts`.
