# T061 · The panel of an order
State: done. After: T054, T059. Feature: P023. Rules: R012, R020, R023, R029, R030. Batch: 2.
Release: 1. Book: C24, C30, C33, C45, A7, A38, A46; p12, p13, p18 (one panel).

## What
Beside the list, as in drawings 03, 10 and 13 of `docs/shots/plan-2-book/`: the state in a sentence, what to do, what holds it, parts orders, more about it.

## Why now
The answer to “why” without leaving the list.

## How
`frontend/src/pages/OrderPanel.tsx`, opened by T060 with one line. What holds the order stands first; “Show all materials” opens the rest (p18). Links go to the material and the parts orders, and to the message of the supplier once Procurement is on (T069).

## Done when
- What it says to do is what stands in the row, and all of it.
- The state is one of page 12. Under a Data Issue the known shortage stands with its quantity and the day to arrive by (A46).
- A late delivery stands with the words of C24, the day it was due and the days it is late.
- Late and dated quantities stand in columns of their own (p4).
- Under a fault: the two quantities or the missing field, the file, the row, and what to do in Odoo.
- Quality hold is asked about before buying.
- A parts order shows its state, opens in the same place, and back returns.
- The panel covers nothing on a desk (S14) and closes with Escape; on a phone it takes the place of the list, with the way back on top.

## Test
- `frontend/src/pages/order-panel.test.tsx`; the browser test `order panel` in `frontend/e2e/orders.spec.ts`.
- Row 6 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
On 24 December 2026, behind the switch `orders`.
- State and start, why it did not start, what to do, what holds it, the orders below and above it, and the facts. “What to do” is the `todo` of the server, all of it, one entry each. What one answer settles stands together, so its order can differ from the row; both begin with the same one.
- Before a purchase of what lies on quality hold stands an entry of its own, “Ask quality”, with what a release would leave to buy.
- The name of a material stands over its five figures and not beside them as drawn: so seven digits stand whole in the panel and on a phone.
- A part opens in the same place as an address of its own, so Back returns. On a phone “Back to the list” takes the place of views and filters; the cross stays too.
- Run: `order-panel.test.tsx` (69: all 37 orders the server answers for, and every kind of fault), and the tests `order panel` for desk and phone. They stand in `e2e/orders.spec.ts` with those of the list, not in a file of their own.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
