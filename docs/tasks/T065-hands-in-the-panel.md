# T065 · If material changed hands: in the panel of an order
State: planned. After: T051, T054, T061. Feature: P024, P025. Rules: R025, R026. Batch: 2.
Release: 4. Book: C35, A43; p3.

## What
The part “If material changed hands” of the panel (drawing 04).

## Why now
The owner decides with it whether to speak to someone; Nexus moves nothing.

## How
`backend/planning/hands.py` reads only the materials that are touched and asks T051. `frontend/src/pages/OrderHands.tsx`, one line in `OrderPanel.tsx`. It is asked for when the part is opened, not with every panel.

## Calls
`GET /api/orders/N/let-go?revision=` and `GET /api/orders/N/from/M?material=&qty=&revision=`. 400 with the reason of T051; else as T053.

## Done when
- “Advice only” stands above it, and nothing in the database changes.
- The names of the orders that could start open those orders.
- Both orders and every other one that changes are shown with before and after.
- On the plant-sized sample the answer takes less than 2 seconds.

## Test
- `test_t065_…` in the new file `backend/tests/test_hands_answers.py`; the browser test `material changes hands` in the new file `frontend/e2e/hands.spec.ts`.
- Row 11 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. The findings of the last reading are repaired; the repairs themselves were not read again.

## Questions
None.

## Built

## Review
