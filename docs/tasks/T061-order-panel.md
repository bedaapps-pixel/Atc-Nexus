# T061 · The panel of an order
State: planned. After: T054, T059. Feature: P023. Rules: R012, R023, R029, R030. Batch: 2.
Release: 1. Book: C30, C33, C45, A7, A38, A46; p12, p13, p18 (one panel).

## What
Beside the list, as in drawings 04 and 11: the state in a sentence, what to do, what holds it, parts orders, more about it.

## Why now
The answer to “why” without leaving the list.

## How
`frontend/src/pages/OrderPanel.tsx`, opened by T060 with one line. Only what holds the order is in sight; “Show all” opens the rest. Links go to the material and the parts orders, and to the message of the supplier once Buying is on (T069).

## Done when
- What it says to do is what stands in the row, and all of it.
- Late and dated quantities stand in columns of their own (p4).
- Under a fault: the two quantities or the missing field, the file, the row, and what to do in Odoo.
- Quality hold is asked about before buying.
- A parts order opens in the same place and back returns.
- The panel covers nothing on a desk (S14) and closes with Escape; on a phone it stands before the list.

## Test
- `frontend/src/pages/order-panel.test.tsx`; the browser test `order panel` in the new file `frontend/e2e/order-panel.spec.ts`.
- Row 6 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. The findings of the last reading are repaired; the repairs themselves were not read again.

## Questions
None.

## Built

## Review
