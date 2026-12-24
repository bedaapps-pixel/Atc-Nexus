# T053 · The list of orders, from the server
State: planned. After: T052. Feature: P021, P022. Rules: R014, R015, R020, R028. Batch: 2.
Release: 1. Book: C2, C5, C10, C11, C30, C39, A9, A17, A18, A39, A40; p12, p13, p18 (MO Readiness).

## What
One answer with every order of the period: what the row shows and what the filters need.

## Why now
The page filters by itself, as Materials does. Only the filter by a component asks the server, since every order has many.

## How
New file `backend/planning/orders.py`, one line in `nexus/urls.py`. It reads `Order`, `Part`, `Wait` and `Note`, joined once and not for each row.

## Calls
`GET /api/orders?revision=&months=` → `{revision, months, steps: {step: count}, rows: [{n, ref, start, passed, product, sec, group, qty, uom, state, soLine, secFrom, step, status, why, ready, lateDays, parentN, held: [{key, kind, material, name, supplier, qty, uom, due, days}], alone, note}]}`: `state` is the one in Odoo and `status` the one of page 12. `held` has one entry for each wait, so one supplier can stand there twice, with two deliveries or two kinds; how many answers that is goes by the different keys. Each has the day the delivery is or was due and the days it is late, `why` the reason for “no material”, for a fault, or for no day. 409 `stale` for another plan, 409 `steps_pending` while they are being worked out, 400 for months outside 1 to 12. Whoever is signed in may.

## Done when
- The counts of the steps are the rows of each step, in the same period.
- 3, 6 and 12 months give the same step for an order that is in all of them.
- An order without a start is in every period.
- An order that has components and none that counts is “no material” with its reason, stands under All, and is never “ready” (p12).
- An order without a SEC item is in the list; the answer says whether the item is direct, by the sales line, ambiguous or missing (p13).
- `&material=` gives the orders that ask for that code, also through a parts order (p18: search by component).
- One supplier with a delivery to confirm and one to bring forward: two entries, one answer, and “counts on a late delivery” finds the order.
- What is not known is empty and not 0.
- With 10,000 orders the answer takes less than 1.5 seconds.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t053_…` in the new file `backend/tests/test_orders.py`; the time in T067.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built

## Review
