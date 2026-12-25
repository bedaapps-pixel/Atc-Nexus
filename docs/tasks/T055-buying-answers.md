# T055 · Procurement, from the server
State: done. After: T052. Feature: P026, P027, P028. Rules: R012, R013, R019, R023, R024, R027, R029, R030, R031, R033, R036. Batch: 2.
Release: 2. Book: C19, C21 to C27, C36, C43, C45, C47, A19, A28, A30 to A32, A34, A35, A50, A52, A54; p14, p15, p16, p18 (Procurement Follow-up), p19 (grain of “procurement”), p41.

## What
Every action of page 14 as a row of its own, for the two views By Supplier and By Material; the suppliers in the order of page 17; and the panels of a supplier and of a material to buy.

## Why now
Forty late deliveries are a few calls, and one material can need more than one action.

## How
`backend/planning/buying.py`; the name of the file and of the address stay. It counts with `answers` of T052. The quantities are the ones `engine/advice.py` gives Material Explorer: nothing is worked out twice. The words of the message are made here, so that the page and the Excel file say the same.

## Calls
`GET /api/buying?revision=&months=` → `{actions, counts, materials, calls}`.
- `actions`: one row for each action on one receipt line, one for each code and unit to purchase, one for each hold to review, one for each difference to verify: `{key, action, n, code, uom, name, qty, orders, first, supplier, supplierKey, country, origin, po, transfer, row, open, due, usable, target, daysEarlier, days, still, passed, request, hold, check}`. `request`: the text to hand over, of a purchase only (added with T062).
- `action`: `purchase`, `expedite`, `late`, `hold` or `verify`. What an action does not know is null.
- `open` is the whole line, `qty` the part that orders need. `first` is “needed by”: the first affected start. `target`: the day to ask for; null for a purchase or an expedite: as soon as possible; always null for a late one, since no day is promised (p14). `daysEarlier` = `due` − `target`; `days`: days overdue.
- `supplier` is “Unassigned” for a purchase, null for a hold and for totals to verify. `origin`: `local`, `import`, `unknown` (R031).
- `hold`: `{held, adds, month, short, relief, rest}`: the month that ends lowest, the deficit at its end, relief = the smaller of deficit and what a release adds, what stays missing. `check`: `{deliveries, stockReport, difference, orders, receipts}`.
- `counts`: for each action and for `all`, `{rows, pairs}`. A pair is a code in a unit; Overview counts pairs (T056).
- `materials`: each code and unit that has a row, `{n, code, uom, name, orders, first}`: the orders it affects, each once, the most first, then the earliest need (R035; added with T063). `orders` is null only where no order line that asks for it can be read.
- `calls`: one entry for each supplier with a late delivery or one to expedite: late lines, the oldest, more than 60 days late, to expedite, orders that wait for any answer of his (`orders`), those of them that wait for a late line (`ordersForLate`, the number of Overview), orders its answer would free, the mark of T057. Most late lines first, then the oldest (R036).

`GET /api/buying/supplier?key=&revision=&months=` → `{message, deliveries: […], orders: […]}`: each delivery with transfer, row, open and needed quantity, the day it was due, the day it can be used, the day to ask for, days earlier or days overdue, and the orders it goes to with the quantity of each.
`GET /api/buying/material/N?revision=&months=` → `{request, qty, by, held, orders: […]}`.
404 `gone`; else as T053.

## Done when
- One row is one action on one receipt line, or one residual to purchase (p19). One material may stand under several actions (p14).
- Each quantity is the one on Material Explorer and in Shortage Analysis, for 1, 3, 6 and 12 months.
- Every late delivery has a row, also one that no order needs: action quantity 0 (p18).
- Suppliers stand by late receipt lines, then by the oldest. What an answer would free is a number beside them and orders no list.
- A target in the past is never a promise: “as soon as possible” (R012).
- Of a material whose two totals differ there is a row `verify`, and no row to purchase or to expedite (C43, R033). A late delivery of it is still asked about.
- QC hold review: short at the end of the lowest month, held, relief, remaining; the same figures as on Material Explorer (p14).
- A quantity that a parts order and its parent both wait for is counted once.
- The made-up plant of page 41: expedite 5 KG to 4 December, two lines of one purchase order, one order waits, nothing to buy. The bushing of page 16: 36 to expedite, 4 to buy. The cable of page 15: 19,854.94 to expedite, 71,000 late, nothing to buy.
- An order that waits for the material of its parts order counts under that supplier, and once.
- “ saudi arabia ” is Local, another country Import, a blank one, “-”, “N/A” or “Unknown” is Unknown.
- One code in two units is two materials. Two spellings of one supplier are two suppliers, as in Odoo.
- Deliveries without a supplier stand under “Supplier not named”, one for each purchase order (for each transfer where there is none).
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t055_…` in `backend/tests/test_buying.py`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions


## Built
`backend/planning/buying.py` with its three addresses, and `own` in `steps.Answer`: who waits with a component of their own. `in_period` in `steps.py`, `with_steps` and `months_of` in `web.py` are the ones of T053: written twice on two branches, once since they were joined.

**As the book has it, since the evening of 24 December 2026** (p14, p16, p18, p19; it stands above the text before this section):
- `GET /api/buying` says two things more. `actions`: one row for each action on one line of a delivery, one for each material to purchase, to review on hold and to verify; `ActionRow` in `frontend/src/api/buying.ts` has its fields. `counts`: by action, and for `all`, `{rows, pairs}`; a pair is a material and its unit. `buy`, `hold` and `check` of the three views of before are gone, with `soon` of `calls`.
- `calls` stands by the number of late deliveries, then the oldest, then by name, no longer by who frees the most (p17, R036); those with nothing late come after, the first need first. `actions` follows it, then purchases, holds and totals to verify, each by the first start.
- `qty`, `orders` and `first` of a row are of the orders of the period and their own components, as on Materials (p14). So a part that starts after the period of the order it is made for brings its delivery into `calls` and the panel, as before, and into no row.
- Every late delivery that counts is a row. Without a need: `qty` 0. Of a material with a fault: `qty` and `orders` null. `n` null: no open order asks for the material, so it is not among the pairs of Materials either.
- `target` is null for a late one: no day is promised (p14). For a purchase and a delivery to expedite null is “as soon as possible”.
- `passed`, also in the panel: to bring forward by the day of the files, and due by the day somebody reads it. The message asks whether it has left. Kinds and counts stay those of the day of the files.
- `held` of a material to buy is what a release would add (`freed`), as at an order. A hold to review has both: `held` as in Odoo, and `adds`.
- Held against 120 made-up plans over 1, 3 and 12 months: each action has the quantities and the pairs of Materials, without exception.

Chosen where the text left it open:
- **A part that starts after the period of the order it is made for.** Materials counts only who asks in these months, Orders names everything that holds an order. So the purchases have exactly the rows and quantities of Materials, and a delivery is asked about when Orders names it; its quantity then is more than on Materials by what that part takes, and the part stands in `serves`. Such an order also waits for its two starts to be put right.
- **An Incoming below zero in the stock report, and no delivery at all** (R033, R008): the two totals differ, so nobody says “Buy”. Until the evening of 24 December Materials did; since then `engine/advice.py` says “Check data” there too, also of plans that were published before, since the advice is worked out when it is read. Of 200 made-up plans with 549 materials that changes 26 materials, all from “Buy” to “Check data”; no figure but the quantity to buy changes.
- A supplier whose rows name two countries, one of them Saudi Arabia, is `unknown`; a row without a country does not count against one that has it. A country without a letter in it is none, as “-” is.
- There is a row `hold` for every “Review hold” of Materials, also where nothing is short at the end of a month (`qty` 0 then).
- An earlier day is asked for the part that orders wait for: “40 KG, due 15 Dec 2026, 36 KG of it needed by 9 Dec 2026”.
- In the panel of a supplier `target` is given for a late delivery too: until when an order needs it. The message does not say it, as drawn.
- Quantities in the words that are sent are written as `quantity.ts` does, days as the rest of the server (“15 Sep”; the browser writes “15 Sept”).

Run on 24 December 2026: 82 tests in `test_buying.py`, one of them on 120 made-up plans over 1, 3 and 12 months held against Materials and the waits; 40 faults put in one at a time: 5 were not noticed at first; one of these was no fault, the other four are noticed now. Each address asks the database the same number of times with 3 orders and with 60.

| Middle of six, in ms | The plant's size, 5 suppliers | 9,040 orders, 109,139 lines, 140 suppliers |
|---|---|---|
| The lists, 6 months; again | 326; 120 | 330; 110 |
| The lists, 12 months; again | 592; 189 | 461; 130 |
| The supplier with the most orders (215, 96); again | 428; 175 | 372; 105 |
| The material with the most orders (35, 59); again | 266; 80 | 346; 93 |

The first of each is with nothing in memory. The largest answer has 401 KB. Not run: with several people at once, and on the plant's files.

With the rows of actions, on the same made-up plant, in ms: 6 months 556 to 689 the first time, 236 to 545 again, 607 KB; 12 months 1,069 to 1,305 the first time, 395 to 770 again, 1,309 KB (measured while others used the machine too).

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
