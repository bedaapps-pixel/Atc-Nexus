# T062 · Buying: whom to call, and the message
State: planned. After: T055, T057, T059. Feature: P026. Rules: R023, R024, R027, R029, R031. Batch: 2.
Release: 2. Book: C23, C24, C47, A30, A32; p14, p18 (Procurement Follow-up).

## What
The page Buying with its first view, Call suppliers, and the panel of a supplier with the message to copy (drawings 06 and 12).

## Why now
One call settles many orders.

## How
`frontend/src/pages/BuyingView.tsx` (the frame and its views) and `SupplierPanel.tsx`, `words/buying.ts`. Nexus sends nothing: the button copies, and the mark says on which day. Joined with T055 and T057.

## Done when
- The message names each purchase order, material, quantity and day, first what may not come any more, then new dates, then earlier days.
- A late delivery stands under “Overdue Incoming — Delivery Date Unconfirmed” with the day it was due and the days it is late (C24). The deliveries show open and needed quantity, day, usable day, the day to ask for and how much earlier; the transfer and the row of the file open with one press.
- The message holds no order number of the plant, no stock and no other supplier.
- After copying the row says “Copied 22 Dec”; a second supplier is not marked with it.
- Copying that the browser refuses says so and shows the text to mark by hand.
- Supplier, country, purchase order and material find their rows (p18), and each purchase order has its copy button that opens nothing.
- Local, import and not known can be told apart.

## Test
- `frontend/src/pages/buying.test.tsx`; the browser test `call a supplier` in the new file `frontend/e2e/buying.spec.ts`.
- Rows 7 and 8 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. The findings of the last reading are repaired; the repairs themselves were not read again.

## Questions
None.

## Built

## Review
