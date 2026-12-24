# T051 · If material changed hands: the calculation
State: planned. After: T050. Feature: P024, P025. Rules: R025, R026. Batch: 2.
Release: 4. Book: C3, C16, C17, C18, C35, A43; p3 (nothing is moved by itself), p9, p10.

## What
Two answers that are only looked at: which orders could start if this blocked order let its stock go, and what happens to both orders and every other when one gives a quantity to the other.

## Why now
Asked for by the owner twice (the old Nexus on 22 December, the plan of 23 December).

## How
New file `backend/engine/hands.py`. It works on copies of the pools that are touched and gives nothing back into the plan.
- `let_go(order)`: the order and its family stand last in the queue for the stock they hold. Deliveries are given out again. The answer lists the orders that become ready and were held before.
- `move(giver, receiver, material, quantity)`: the quantity leaves the stock share of the giver. Both, and everyone who shares a delivery with them, are covered again in their turn (R004). The answer lists every order whose step or date changes.
- Suggested givers: earlier orders that hold stock of this material and wait for something else.
- `step` and `waits` of T050 judge the result; there is no second set of rules.

## Done when
- A43 to the digit: one order needs 100 copper and 50 steel, a later one 100 copper; there are 100 copper and no steel. After the move the later one is ready, the first lacks 100 copper and 50 steel, 100 copper are given out, and closing the view leaves the plan as it was.
- Stock of 10 given to a blocked order, a later order needs 10 and nothing else: letting go lets that one start.
- Letting go never lists the order itself, one of its parts orders, or an order that was ready before.
- Moving 4 changes the giver from ready to “to buy” when nothing else is coming, and the answer says so.
- Moving more than the giver holds from stock, to itself, or between two units is refused with its reason.
- A parent order whose state changes through its parts order is in the list.
- The plan before and after the question is the same, row for row.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t051_…` in the new file `backend/tests/test_hands.py`; the first is A43 with the book's own figures.
- On 500 made-up plans: nothing is given out twice, and what is given equals what is there.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. The findings of the last reading are repaired; the repairs themselves were not read again.

## Questions
Change 2 waits for the owner's own yes.

## Built

## Review
