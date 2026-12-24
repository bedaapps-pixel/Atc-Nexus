# T050 · The step of an order, and what holds it
State: done. After: none. Feature: P021. Rules: R018, R020, R021, R022, R023, R024, R028, R029. Batch: 2.
Release: 1. Book: C1, C2, C11, C23, C24, C30, C39, C43, C45, A7, A11, A12, A18, A30, A32, A38, A46, A50, A52; p12, p13, p14.

## What
For each open order one step (to check, to buy, date unconfirmed, arrives late, on its way, ready, no material) and the list of what holds it: which component, of which order of its family, and whose answer frees it.

## Why now
Everything on the three pages is counted from this. Until it stands, every page would have an answer of its own.

## How
New file `backend/engine/steps.py`, plain Python, no database. It reads the `Plan` that `allocate.plan` gives and changes none of it.
- `waits(plan)` gives, for each order, its waits: kind (`check`, `start`, `buy`, `confirm`, `advance`), the order whose component it is, the need, the material, the delivery, the supplier, the quantity, and the key of who answers (`data:…`, `buy:…`, `supplier:…`). Deliveries without a supplier are keyed by their purchase order, and without that by their transfer.
- A line whose state is a fault (R008, R017), and also a line that is late or not covered while the figures of its material differ, gets `check` and neither `buy` nor `advance`, as on Materials. What it takes from an overdue delivery keeps its `confirm` beside it. A line that is covered in time and that R008 does not touch gets nothing (R033).
- `advance` goes by the Start of the order whose component it is. Whenever the parts order starts after the order it is for, and its material is not certain to be there by the Start of that one (usable later, overdue or not covered), there is a wait `start` as well, beside the others: put the two days right in Odoo (R022). Its key is `data:start:` with the number of the parts order, and like every fault it frees nothing.
- `step(…)` takes the first that is true: to check (a `check`; a `start` alone is “arrives late”), to buy, date unconfirmed, arrives late, on its way, ready; no material when nothing it asks for counts.
- `alone(…)` is the key of the one answer that everything hangs on, or empty.
- `engine/readiness.py`: an order whose parts order has no components or no start is a data issue (R021). An order whose last material can be used only after its own Start is late, also when the material belongs to its parts order (R022). `Order.status` stays the state of page 12 beside the new step.
- 30 and 60 days stand once each in `engine/rules.py`.

## Done when
- A parts order that starts after its parent and whose material is late, overdue or not covered: each of the three has the wait `start` beside its own, and then no single answer frees the parent.
- The states of page 12 come out as the book has them (A7, A18, A38, A46, A52), beside the step.
- An order with one component not covered and one on an overdue delivery is “to buy”, and lists both waits.
- An order that only counts on an overdue delivery is “date unconfirmed”; one whose figures differ (C43) stays “to check”.
- An order whose parts order has no components is “to check”, and names that parts order.
- An order of 5 December whose parts order starts on 10 December and gets its last delivery on the 9th is “arrives late” by 4 days, and says that the two starts do not fit. Nothing is to be brought forward, here as on Materials.
- The same with a delivery usable on the 12th: 7 days late, both waits, and the call to the supplier does not free it.
- Order of 15 December, parts order of the 5th, its material usable on the 9th: “arrives late” with 0 days for the order itself, because its part is 4 days late (R018).
- An order whose Start has passed and that stock covers today is ready, not late (p12).
- Stock 0, a delivery of 10, the stock report says 8; A needs 10, B 5: both are to check, and nowhere stands “buy 5”.
- Need 10, a delivery of 10 in time, the stock report says 12: on its way, as on Materials.
- 10 on an overdue delivery, the stock report says 8: to check, and the supplier is still asked for a new date.
- Need 10, the stock report says 3, no delivery: to check; the 10 that nothing covers stay in sight (A46), and no answer is said to free the order.
- Two materials of one supplier are one answer (`alone` names the supplier); of two suppliers, or of two purchase orders without a supplier, they are none.
- PCON instead of MO in a number changes nothing (A11, A12).
- The step is the same for 3, 6 and 12 months, and after the rows of the files are shuffled.
- The steps of all orders add up to the number of open orders, and every order that is held has at least one wait.
- Every state, share and balance that piece 1 gives is the same as before, but for the two corrections in R021 and R022.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t050_…`, one for each line above, in the new file `backend/tests/test_steps.py`.
- Property test on 2,000 made-up plans: the sums, and that no order is ready or on its way that page 12 holds back.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
Changes 1 and 4 and the two corrections have the owner's yes of 24 December. What was not measured (R022, letting go) is counted on the trial copy with the plant's files before release 1, and told.

## Built
`backend/engine/steps.py` (`waits`, `step`, `alone`, `still_needed`, `still_coming`), and R021 and R022 in `engine/readiness.py`. Nothing calls it yet: T052 writes it.
Differs from the plan: a delivery without a supplier is keyed `po:…` or `transfer:…`, not under `supplier:`, so that no supplier of that name can fall together with it. The pair of starts is looked at between each order and the part made for it, on every level, and an order above takes “late” from a part that is late by R022 (R018).
After the review: an order that is late only by its part, on figures that differ, is to check (R033; the rule and the task said two things, the rule holds); “late” stands among the reasons also when something is short; the shuffle gives every row of every file another number.
Left: when an order asks for one material in two lines, the state of page 12 (not the step) can follow the order of the lines, as before this task: 55 of 122,938 made-up orders.
Run: 38 tests in `test_steps.py`, one of them on 2,000 made-up plans: an order has something that holds it exactly when page 12 holds it back, no sum moves, shuffled rows give the same steps, every step occurs. All 254 tests of the server passed, none skipped.

## Review
ok: a reader who did not build it, 24 December 2026, with a calculation of their own from the text of the rules: 369,359 orders of made-up plans, one place where the task and R033 said two things, and tests that let ten faults through. Repaired. A second reader held the repair against the same calculation, extended by R033: 590,677 orders, no difference; one test was missing and is there. Not seen: the plant's own files (T068 counts R022 and R025 on them).
