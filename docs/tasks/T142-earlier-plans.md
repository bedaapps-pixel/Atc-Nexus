# T142 · The shortages of the plans that are kept
State: built. After: T064, T106, T129. Rules: R042, R069, R085. Promise: P085.
Release: a joint one, with T131, T140, T141, T143 and the wheel into the time (A146).

## What
A second view of Shortage Analysis: one bar for each plan that is kept, a slider under them, and the list of the chosen plan by what is new, worse, the same, better and solved since the plan before it.

## Why now
The owner chose it among six views on 25 December 2026 (A142), and agreed to the pictures the same day.

## How
- `backend/planning/plans.py`: `GET /api/shortages/plans`, `/plans/material`, and the file. The database adds up the months, since `store.lines` would need seconds for ten plans; a test holds both against each other. What was worked out is kept until a plan is written again or the list of excluded materials changes.
- `frontend/src/plans.ts` says how a material moved and knows no React; `pages/EarlierPlans.tsx`, `pages/PlanSteps.tsx`.
- The switch `plans` closes it.

## Done when
- The last plan has the figures of Shortage Analysis, and each other one those it had.
- A material that is excluded now is in none of them, and in no file (`test_nowhere.py`).
- Ten plans of the plant's size are there within half a second the first time.

## Test
See `docs/tests.md`.
