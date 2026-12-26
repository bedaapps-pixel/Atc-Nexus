# T063 · Procurement: By Material
State: done. After: T055, T062. Feature: P027, P028. Rules: R002, R008, R012, R019, R030, R033. Batch: 2.
Release: 2. Book: C13, C14, C36, C43, A19, A52; p14, p18.

## What
The second view of Procurement: the same rows under their material, and the panel of a material to buy (drawing 06 of `docs/shots/plan-2-book/`).

## Why now
One material can need a purchase, an earlier day and an answer from quality at the same time.

## How
`frontend/src/pages/BuyPanel.tsx`; the rows, filters and counts are those of `BuyingView.tsx` (T062), grouped by code and unit. `BuyTab.tsx` and `QualityTab.tsx` are gone: what they showed are two of the five actions.
- The heading of a material: code with its copy button, description, unit, affected orders.
- For a hold it also says: on hold, short at the end of which month, what the hold would cover, what stays missing. For totals that differ: deliveries, stock report, difference, the orders it touches.

## Done when
- The rows, the counts and the quantities are the same in both views.
- The material that affects the most orders stands first.
- The quantity to purchase is the one on Material Explorer and in Shortage Analysis, and a link opens the material there.
- What has to arrive earlier than today says “as soon as possible”.
- Relief is the smaller of what is short and what is held, and the hold is counted nowhere as supply (p14).
- Where the two totals differ nothing advises to buy or to expedite.
- One code in two units is two materials.

## Test
- `frontend/src/pages/buy.test.tsx`; the browser test `buy` in the new file `frontend/e2e/buy.spec.ts`.
- Row 9 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
The view By Material in `BuyingView.tsx` and `BuyPanel.tsx`; `BuyTab.tsx` and `QualityTab.tsx` are gone.

- **The orders a material affects come from the server** (`materials` in `/api/buying`): each order once, though several of its rows may speak of it, so the page cannot add them up. One of which no order line can be read says “Whom it affects is not known”; any other with a fault has its number.
- The sentence of a hold and of two totals stands in the heading here, and in the row itself in By Supplier.
- The panel holds everything about the material, whatever is filtered: verify, purchase, deliveries to ask about, hold. The row that was pressed says where it begins. A quantity on hold is named beside the purchase and never taken off.
- A code leads to this panel, and from there to Material Explorer and Material Plan.
- “Unassigned” opens all purchases that are shown as one text, for a browser that refuses to copy.

Run: `src/pages/buy.test.tsx` (13 tests); the browser test `buy` stands in `e2e/procurement.spec.ts`, not in a file of its own. In a real Nexus with 9,040 orders the quantity to purchase was the one of Material Explorer for every material at 1, 3, 6 and 12 months (0, 24, 292 and 1,059).

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
