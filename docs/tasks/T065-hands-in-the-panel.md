# T065 · If material changed hands: in the panel of an order
State: done. After: T051, T054, T061. Feature: P024, P025. Rules: R025, R026. Batch: 2.
Release: 4. Book: C35, A43; p3.

## What
The part “If material changed hands” of the panel of an order on MO Readiness (`docs/shots/plan-2/04-order-panel.png`; the panel around it is drawing 03 of `docs/shots/plan-2-book/`).

## Why now
The owner decides with it whether to speak to someone; Nexus moves nothing.

## How
`backend/planning/hands.py` reads only the materials that are touched and asks T051. `frontend/src/pages/OrderHands.tsx`, one line in `OrderPanel.tsx`. It is asked for when the part is opened, not with every panel.

## Calls
`GET /api/orders/N/let-go?revision=` and `GET /api/orders/N/from/M?material=&qty=&revision=`. 400 with the reason of T051; else as T053.

## Done when
- “Advice only” stands above it, and nothing in the database changes.
- The names of the orders that could start open those orders.
- Both orders and every other one that changes are shown with before and after, each by its state on page 12; no step is named.
- On the plant-sized sample the answer takes less than 2 seconds.

## Test
- `test_t065_…` in the new file `backend/tests/test_hands_answers.py`; the browser test `material changes hands` in the new file `frontend/e2e/hands.spec.ts`.
- Row 11 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
On 24 December 2026, behind the switch `hands`.
- `planning/hands.py` makes the `Sheet` of T051 from the kept rows: every order by number and Start, and only the materials, needs and deliveries that a question touches, each read once. The tests of T051 now read with it too.
- The part stands under “It is a part of” with “Advice only. Nexus moves nothing, here or in Odoo.” over it, open or closed. Pressing “Work it out” asks, and `part=hands` in the address keeps it open, so Back from another order finds it.
- First what the order and its parts orders have from stock, who could start with it and what becomes of the order itself; then each material it lacks, with whoever has it from stock and waits for something else. The best giver of the first material stands there compared already, with as much as would help. Another quantity is worked out on a press.
- Now and after it stand beside each other: the state of page 12, the day, what it waits for. What is not on the other side stands first and darker; of what stays the same there are a few, and how many more.
- “Others” are also the orders whose state and day stay and that wait for something else or for more (`same_step` of T051): without them “No other order changes” could be said while 5 to buy become 10.
- Besides the two calls of the paper nothing new: `let-go` also gives `takes`, who could give what the order lacks. Without `qty` the second answers for as much as can change hands.
- All that can change hands is known here to its last digit, and the page has it as a number of the browser, a hair more or less. Both are taken as the same quantity; else a hair more was refused, or a hair less left the order short of 0.

Run: `test_hands_answers.py` (23), among them A43 to the digit with every row of the database held before and after, and 30 made-up plans against `engine/hands.py`; `hands.test.tsx` (17) on the real answers in `made/moves.ts`; `hands.spec.ts` (8). Time through the running server on the plant-sized plan: `let-go` of 160 orders at random 0.30 s in the middle, the longest 0.63 s, about the same for the fifteen that wait for most; `from` 0.11 s and 0.23 s. That sample has no parts orders: with 900 families of three put in, inside the program, 0.4 s in the middle and 0.8 s the longest of 60.

Not done: Material Plan is reached from the material, not from this part.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
