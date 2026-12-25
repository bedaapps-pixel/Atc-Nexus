# T062 · Procurement: By Supplier, and the message
State: done. After: T055, T057, T059. Feature: P026. Rules: R012, R023, R024, R027, R029, R031, R036. Batch: 2.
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
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
`BuyingView.tsx` (filters, the table of both views), `SupplierPanel.tsx`, `words/buying.ts`; `CallsTab.tsx` is gone. The address is `/procurement`, the switch `procurement`; `to.procurement` and `to.supplier` make the links.

- **The table is drawn here and not by `DataTable`**, which has no headings between its rows: so there is no sorting by a column and no hiding of one. The order is the one of the server (R036). It keeps the list's place, zoom, whole columns and states of the shared parts. A year of a large plant has over a thousand rows: the first screen is drawn first, and a browser leaves out the rows that are out of sight.
- **The counts stand on the filters and count what the other filters leave**, so each says how many rows it shows when it is pressed. The figures in the heading of a supplier speak of the whole supplier and are not changed by a filter.
- Period and search stand beside the actions; supplier, purchase type, country and material under “Filters”. All are in the address: `action`, `origin`, `country`, `supplier`, `material`, `q`, `months`.
- `open` in the address opens a panel and narrows nothing: from Overview “Overdue suppliers” the panel begins with the message, and its “Overdue Incoming — Delivery Date Unconfirmed” holds exactly the late rows that were counted.
- Two purchase orders without a supplier are two headings, “Supplier not named, P03131”.
- A delivery that was due between the day of the files and today says “Ask when it arrives” in place of a day.
- The mark goes through T057: another one's mark is shown and the next copy goes through; who only reads copies without a mark; a copy that the browser refuses leaves none.
- The server gives the text to hand over at each purchase (`request`), so that “Copy the request” over “Unassigned” copies all that is shown without a question for each.
- Left out: the button Excel of the drawing. Its file comes with T058.

Run: `src/pages/buying.test.tsx` (38 tests, on the answers that the tests of the server wrote down and on the made-up plant) and `e2e/procurement.spec.ts` (20, with `buy` of T063 in the same file: at 1440, 1280 and 390, light and dark, with axe). Looked at with 9,040 orders in a real Nexus.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
