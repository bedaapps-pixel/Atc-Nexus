# T055 · Suppliers, buying and quality hold, from the server
State: planned. After: T052. Feature: P026, P027, P028. Rules: R012, R013, R019, R023, R024, R027, R029, R030, R031. Batch: 2.
Release: 2. Book: C19, C21 to C27, C36, C43, C45, C47, A19, A28, A30 to A32, A34, A35, A50, A52, A54; p14, p15, p16, p18 (Procurement Follow-up), p41.

## What
Three lists: suppliers with what to ask each, materials nobody has ordered in full, stock on quality hold that would help. And the panel of a supplier and of a material to buy.

## Why now
Forty late deliveries are a few calls.

## How
New file `backend/planning/buying.py`. It counts with `answers` of T052, which has the suppliers nobody waits for as well. The quantity to buy is the one `engine/advice.py` gives the Materials page. The words of the message are made here, so that the page and the Excel file say the same.

## Calls
Changed on 24 December 2026, while it was built: only added to, nothing renamed or taken away. New: `check` in the first answer; `key` and `throughParts` in `buy`; `waits` in `serves`; `check` of a delivery; `through` of an order.

`GET /api/buying?revision=&months=` → `{calls: [{key, supplier, country, origin, dates, still, earlier, others, oldest, orders, throughParts, frees, soon, first, copied, pos, materials}], buy: [{n, key, code, uom, name, qty, by, held, orders, throughParts, frees, soon, first}], hold: [{n, code, uom, name, held, short, relief, rest, orders, first}], check: [{n, code, uom, name, deliveries, stockReport, orders, first}]}`.
- The rows stand in the order of the page: calls as Today, `buy` by what has to arrive first.
- `key` is `supplier:NAME`, `po:NUMBER` or `transfer:NUMBER`, for `buy` `buy:CODE|UNIT`: the one of T053, and of the mark of T057. `supplier` is the name, or “Supplier not named”. `country` as in the file, or empty; `origin`: `local`, `import`, `unknown`.
- Counts of deliveries: `dates` all late ones, `still` those of them more than 60 days late, `earlier`, `others`. `oldest`: the most days late, or null.
- Counts of orders: `orders` who wait, `throughParts` those of them that wait only through a part, `frees` who can start after it, `soon` those of `frees` that start within 30 days after the day of the files or before it. `first`: the earliest start of `orders`.
- `copied`: null, or `{at, by, version}`; null is version 0 for T057. `pos` and `materials` (`[{code, uom, name}]`) of the deliveries that are asked about.
- `by`: the day to arrive by; null: as soon as possible. `relief` null: nothing is short at the end of a month, and an order waits all the same, as on Materials.

`GET /api/buying/supplier?key=&revision=&months=` → `{message, deliveries: [{transfer, po, row, material, name, uom, open, needed, due, days, usable, target, daysEarlier, kind: still|date|earlier|other, check, serves: [{ref, qty, waits}]}], orders: [{n, ref, start, through, also: [{key, name}]}]}`.
- `needed`: the part that orders wait for, the sum of `serves` with `waits`; null where the material has a fault. `serves` also has the orders it reaches in time. `days`: days late, of a late one. `target`: the day to ask for; null: nobody waits (`needed` 0), or as soon as possible. `daysEarlier` only for `earlier`.
- `check`: null, or `{deliveries, stockReport}` when these two differ: then nothing is brought forward (C43), and a delivery that comes too late stands under `other` with this.
- `also`: what else holds the order, once for each `key`: a supplier, the code of a material, or the number of an order with a fault.

`GET /api/buying/material/N?revision=&months=` → `{request, qty, by, held, orders: [{n, ref, start, through, qty, also}]}`. An order and its parts order both show the quantity, so these can be more than `qty`.
404 `gone`: nothing to ask or to buy there; 409 `steps_never` beside `steps_pending`: the steps of this plan cannot be worked out. Else as T053.

## Done when
- “Buy” of a material is the same quantity here and on Materials, for 3, 6 and 12 months.
- Every late delivery is asked about and counted, also one that no order waits for, or whose material no open order asks for (p14, p18). Those that orders wait for stand first, and a supplier with only the others stands after all who hold an order. Its deliveries that are in time and that no order needs earlier (`others`) are shown, not asked about.
- The message asks about every late delivery, first those that orders wait for, and about those to bring forward.
- Each delivery names its transfer and the row of the file, and the orders it goes to with the quantity of each (p17, p18).
- Held stock: short at the end of the worst month, what the hold would cover, what stays short; the same figures as “Review hold” on Materials (p14).
- A quantity that a parts order and its parent both wait for is counted once; the orders are both counted, and it says how many of them wait through a part.
- For each delivery: the open quantity and, apart from it, the part that orders wait for; its day, the day it can be used, the day to ask for and how many days earlier that is (p14).
- The made-up plant of page 41: bring forward 5 KG to 4 December, two lines of one purchase order, one order waits, nothing to buy. The bushing of page 16: 36 to bring forward, 4 to buy. The cable of page 15: 19,854.94 to bring forward, 71,000 to confirm, nothing to buy.
- An order that waits for the material of its parts order counts under that supplier, and once.
- “ saudi arabia ” is Local, another country Import, a blank one, “-”, “N/A” or “Unknown” is Not known.
- One code in two units is two materials.
- Two spellings of one supplier are two suppliers, as in Odoo; nothing is guessed.
- A material under C43 suspicion has neither “buy” nor “earlier day”, and stands under the data to check with both quantities.
- Deliveries without a supplier stand under “Supplier not named”, one row for each purchase order (for each transfer where there is none), which is also the key of the message mark.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t055_…` in the new file `backend/tests/test_buying.py`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions


## Built
`backend/planning/buying.py` with its three addresses, and `own` in `steps.Answer`: who waits with a component of their own. `in_period` in `steps.py`, `with_steps` and `months_of` in `web.py` are the ones of T053: written twice on two branches, once since they were joined.

**As the book has it, since the evening of 24 December 2026** (p14, p16, p18, p19; it stands above the text before this section):
- `GET /api/buying` says two things more. `actions`: one row for each action on one line of a delivery, one for each material to purchase, to review on hold and to verify; `ActionRow` in `frontend/src/api/buying.ts` has its fields. `counts`: by action, and for `all`, `{rows, pairs}`; a pair is a material and its unit. `buy`, `hold` and `check` are for the three views of before and go with them.
- `calls` stands by the number of late deliveries, then the oldest, then the first start, no longer by who frees the most (p17). `actions` follows it, then purchases, holds and totals to verify, each by the first start.
- `qty`, `orders` and `first` of a row are of the orders of the period and their own components, as on Materials (p14). So a part that starts after the period of the order it is made for brings its delivery into `calls` and the panel, as before, and into no row.
- Every late delivery that counts is a row. Without a need: `qty` 0. Of a material with a fault: `qty` and `orders` null. `n` null: no open order asks for the material, so it is not among the pairs of Materials either.
- `target` is null for a late one: no day is promised (p14). For a purchase and a delivery to expedite null is “as soon as possible”.
- `passed`, also in the panel: to bring forward by the day of the files, and due by the day somebody reads it. The message asks whether it has left. Kinds and counts stay those of the day of the files.
- `held` of a material to buy is what a release would add (`freed`), as at an order. A hold to review has both: `held` as in Odoo, and `adds`.
- Held against 120 made-up plans over 1, 3 and 12 months: each action has the quantities and the pairs of Materials, but for the one difference of R033 below.

Chosen where the text left it open:
- **A part that starts after the period of the order it is made for.** Materials counts only who asks in these months, Orders names everything that holds an order. So `buy` has exactly the rows and quantities of Materials, and a delivery is asked about when Orders names it; its quantity then is more than on Materials by what that part takes, and the part stands in `serves`. Such an order also waits for its two starts to be put right.
- **One difference to Materials, by R033:** when the stock report has an Incoming below zero and there is no delivery at all, Materials says “Buy” (`engine/advice.py`), and all its orders are to check. Here the material stands under `check` and not under `buy`.
- A supplier whose rows name two countries, one of them Saudi Arabia, is `unknown`; a row without a country does not count against one that has it. A country without a letter in it is none, as “-” is.
- `hold` has every “Review hold” of Materials, also where nothing is short at the end of a month.
- An earlier day is asked for the part that orders wait for: “40 KG, due 15 Dec 2026, 36 KG of it needed by 9 Dec 2026”.
- `target` is given for a late delivery too: until when an order needs it. The message does not say it, as drawn.
- Quantities in the words that are sent are written as `quantity.ts` does, days as the rest of the server (“15 Sep”; the browser writes “15 Sept”).

Run on 24 December 2026: 82 tests in `test_buying.py`, one of them on 120 made-up plans over 1, 3 and 12 months held against Materials and the waits; 40 faults put in one at a time: 5 were not noticed at first; one of these was no fault, the other four are noticed now. Each address asks the database the same number of times with 3 orders and with 60.

| Middle of six, in ms | 9,231 orders, 112,841 lines, 5 suppliers | 9,040 orders, 109,139 lines, 140 suppliers |
|---|---|---|
| The lists, 6 months; again | 326; 120 | 330; 110 |
| The lists, 12 months; again | 592; 189 | 461; 130 |
| The supplier with the most orders (215, 96); again | 428; 175 | 372; 105 |
| The material with the most orders (35, 59); again | 266; 80 | 346; 93 |

The first of each is with nothing in memory. The largest answer has 401 KB. Not run: with several people at once, and on the plant's files.

With the rows of actions, on the same made-up plant, in ms: 6 months 556 to 689 the first time, 236 to 545 again, 607 KB; 12 months 1,069 to 1,305 the first time, 395 to 770 again, 1,309 KB (measured while others used the machine too).

## Review
