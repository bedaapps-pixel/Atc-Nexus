# T051 · If material changed hands: the calculation
State: done. After: T050. Feature: P024, P025. Rules: R025, R026. Batch: 2.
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
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
Change 2 has the owner's yes of 24 December.

## Built
`backend/engine/hands.py`: `let_go(sheet, order)`, `move(sheet, giver, receiver, (code, unit), quantity)` and `givers(sheet, receiver, (code, unit))`; orders are named by their row. Nothing calls it yet: T065 does.

What each gives back: the orders that were asked about, before and after (step, state of page 12, the day it can start, days late, what holds it), then every other order whose step or day changes. `let_go` also says what is held from stock and which orders start. A refused move raises `Refused` with its reason (`same_order`, `quantity`, `unit`, `not_asked`, `fault`, `holds`, `lacks`) and, for the last two, the most that can go.

What it needs (`Sheet`), all of it to be had from the tables. `sheet(plan)` makes it from a plan just worked out:
- `cutoff`; `orders` by row (row, number and Start are enough); `children` by row (`Part` of T052).
- `faults` by row: the `Wait` rows of kind `check` without a need whose `via` is the order itself; the middle of `data:…:…` is the fault. The first one is enough.
- `pools(keys)`: materials whole, with everyone who asks and every delivery that counts (`Material`, `Need`, `Take`, `Receipt`; `control` goes into `Stock.incoming`).
- `lines(orders)`: the needs of these orders with their material, its fault, stock and counted deliveries. Asked only for the orders in question, those whose shares change, those above them, and their families.

Changed in the files around, without another figure: `allocate.py` gives out stock and deliveries in two functions (`share`, `cover`), and `readiness.py` and `steps.py` can judge some orders alone (`judge_orders`, `waits_of`, `faults_of`). 12,000 made-up plans and one of the plant's size give the same digest before and after.

Chosen where the text was open:
- Letting go: the order and its parts orders stand last for the stock alone. For deliveries they keep their turn (R025: “for the stock they hold, everything else by R004”).
- “Held before” is an order that something holds (T050). One that was on its way and becomes ready stands among the other changes, not among those that start.
- Any open order can be asked to let go, also one that is ready.
- More than the receiver has not yet from stock is refused (`lacks`): a share above the need would break need = shares + missing. What it waits for from a delivery can be moved to it. Zero and less, and a material with a fault (R017), are refused too.
- The giver and the receiver are the orders whose own component it is. If a parts order lacks it, that one is the receiver, and the order above stands in the list.
- Suggested givers: whoever has all that is missing stands first, and among those whoever starts last, with the quantity that would help. An order that waits for this material alone is not one, and the parts orders of the receiver never are: it waits for them too, so it would gain nothing (R023). A refusal for “holds” names what could be moved, never more than the receiver lacks.
- `same_step`, more than the task asks: orders whose step and day stay but that lack more, or wait for something else. Without it “No other order changes” could be said while 5 to buy become 10.

Run: 38 tests in `test_hands.py`. One takes 500 made-up plans: every order lets go and up to four moves in each; the shares are held against a second calculation that gives out piece by piece, the answer against the whole plan judged again, and the same files with other row numbers give the same answers. One writes 40 plans into the tables and reads them back: the same answers. 32 faults put into `hands.py` one at a time each made a test fail. All 287 tests of the server passed.

Time, on a made-up plan of 9,000 orders, 1,700 materials and 99,114 lines, in memory: `let_go` 19 ms in the middle of 400 orders, the longest 204 ms; `move` 4 ms and 21 ms; `givers` 5 ms and 78 ms. A bolt that every order asks for: below 130 ms. Read from the tables with a simple reader: 0.4 s in the middle of 60 orders, 1.6 to 1.9 s for the largest order of all (104 materials), about four fifths of it reading. T065 has to read with care to stay under its 2 seconds. Measured with Python's own clean-up of memory held off: in a process that holds a whole plan of this size, that clean-up can add up to 1.8 s now and then; the server holds none.

On the plant's files of 16 December (trial copy, wiped afterwards), R025: of 6,001 orders that wait and hold stock, 378 would let at least one other order start by letting go, one of them 26; 101 different orders could start this way.

## Review
ok: two readers who did not build it, 24 December 2026. The first, on 80,000 made-up plans, found the calculation right and the parts orders of the receiver wrongly among the givers. Repaired. The second, on 32,621 plans with a calculation of their own: 532,597 questions about givers and 40,744 moves, no difference; 12 faults put in, 11 noticed, the twelfth now has its test (T073).
