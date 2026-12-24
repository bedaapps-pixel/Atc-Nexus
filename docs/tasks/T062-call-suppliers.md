# T062 · Procurement: By Supplier, and the message
State: planned. After: T055, T057, T059. Feature: P026. Rules: R012, R023, R024, R027, R029, R031, R036. Batch: 2.
Release: 2. Book: C23, C24, C47, A30, A32; p14, p18 (Procurement Follow-up).

## What
The page Procurement with its first view, By Supplier, and the panel of a supplier with the message to copy (drawings 04, 05 and 14 of `docs/shots/plan-2-book/`).

## Why now
One call settles many orders.

## How
`frontend/src/pages/BuyingView.tsx` (the frame, the filters and the table of both views) and `SupplierPanel.tsx`, `words/buying.ts`; the names of the files stay. Nexus sends nothing: the button copies, and the mark says on which day. Joined with T055 and T057.
- The five actions stand over the table as filters, each with its count: Purchase required, Expedite delivery, Late delivery, QC hold review, Verify Supply.
- Filters: period, supplier, purchase type (Local, Import, Unknown), country, action, material.
- A supplier is a heading over its rows: name, local or import, country, late lines, the oldest, orders that wait, how many could start after its answer, the button for the message, the day it was copied.
- “Unassigned” (to purchase) stands after the suppliers, with the button that copies the request; then “No supplier” (quality hold, totals to verify).
- Row: action, material, PO with its copy button, open quantity, action quantity, needed by, scheduled, usable from, target day, days earlier or days overdue, orders.

## Done when
- The supplier with the most late lines stands first, then the oldest (R036).
- One row is one action on one receipt line. A late delivery that no order needs is there, with action quantity 0.
- A target that has passed says “as soon as possible” and never a day in the past.
- The message names each purchase order, material, quantity and day, first what may not come any more, then new dates, then earlier days.
- In the panel a late delivery stands under “Overdue Incoming — Delivery Date Unconfirmed” with the day it was due and the days it is late (C24), and each delivery names its transfer and the row of the file.
- The message holds no order number of the plant, no stock and no other supplier.
- After copying the heading says “Copied 22 Dec”; a second supplier is not marked with it.
- Copying that the browser refuses says so and shows the text to mark by hand.
- Supplier, country, purchase order and material find their rows (p18); a copy button opens nothing.
- At 1440 with the menu open every column is in sight.

## Test
- `frontend/src/pages/buying.test.tsx`; the browser test `call a supplier` in the new file `frontend/e2e/buying.spec.ts`.
- Rows 7 and 8 of piece 2 in `docs/tests.md`.

## Checked by
changed on 24 December 2026 to follow the book; to be read again

## Questions
None.

## Built
`BuyingView.tsx` is a placeholder with both views on the rows of `actions`; `CallsTab.tsx` is gone. The address is `/procurement`, the switch `procurement`; `to.procurement` and `to.supplier` make the links.

## Review
