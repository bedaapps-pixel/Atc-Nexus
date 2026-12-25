# T140 · MO Readiness as strips over dates
State: built. After: T061, T063, T131. Rules: R004, R022, R040. Promise: P082.
Release: a joint one, with T131, T141 and the wheel into the time (A146).

## What
Each order of the list is a strip over the dates: its Start, each delivery it waits for on its day, days late, and beside the dates what has no day yet, by what has to be done.

## Why now
The owner chose it among six views on 25 December 2026 (A140), and agreed to the pictures the same day.

## How
- One new address, `GET /api/orders/arrivals`, for whoever may read (`backend/planning/arrivals.py`): what the orders wait for, by day, for the whole plan at once. It reads what the steps have worked out and calculates nothing. At the size of the plant (9,300 orders) 0.55 s and some 600 KB packed.
- `frontend/src/DateRows.tsx`, `dates.ts`, `dates.css`, `pages/OrdersTimeline.tsx`, and the words in `words/dates.ts`.

## Done when
- The rows are those of the list, in its order, and days late are its days.
- Nothing lies over anything from 1920 to 360, in the largest letters, light and dark.
- By keyboard and by finger as by mouse, and on paper.

## Test
See `docs/tests.md`, the line of T140.
