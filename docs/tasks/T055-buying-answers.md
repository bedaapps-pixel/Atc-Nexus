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
`GET /api/buying?revision=&months=` → `{calls: [{key, supplier, country, origin, dates, earlier, still, others, oldest, orders, throughParts, frees, soon, first, copied, pos, materials}], buy: [{n, code, uom, name, qty, by, held, orders, frees, soon, first}], hold: [{n, code, uom, name, held, short, relief, rest, orders, first}]}`.
`GET /api/buying/supplier?key=&revision=&months=` → `{message, deliveries: [{transfer, po, row, material, name, uom, open, needed, due, days, usable, target, daysEarlier, kind: still|date|earlier|other, serves: [{ref, qty}]}], orders: [{n, ref, start, also}]}`.
`GET /api/buying/material/N?revision=&months=` → `{request, qty, by, held, orders: [{n, ref, start, qty, also}]}`. 404 `gone`; else as T053.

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

## Review
