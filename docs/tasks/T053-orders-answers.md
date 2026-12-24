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
`GET /api/orders?revision=&months=` → `{revision, months, steps: {step: count}, rows: [{n, ref, start, passed, old, product, sec, group, qty, uom, state, soLine, secFrom, step, status, why, ready, lateDays, parentN, held: [{key, kind, material, name, supplier, qty, uom, due, days}], alone, note}]}`: `state` is the one in Odoo and `status` the one of page 12. `passed` is the number of days since the Start on the day of the files, 0 on the day itself, empty when it is still to come or there is none; `old` is true when that is more than 30 (R028). `secFrom` is `direct`, `sales_line`, `ambiguous` or `unassigned`. `note` is empty or `{choice, words, by, at, version}` (T057). `held` has one entry for each wait, so one supplier can stand there twice, with two deliveries or two kinds; how many answers that is goes by the different keys. Each has the day the delivery is or was due and the days it is late, `why` the reason for “no material” (`no_material`, or `zero` when it asks for 0), for a fault (the first one, by the names of the findings: `no_start`, `no_components`, `line_unread`, `incoming_differs`, `no_stock`, `unit`, `stock_value`, `same_rank`, `no_rank`), or for no day (`uncovered`, `date_unconfirmed`); it is blank when `ready` has a day. What the step says stands first in `held`. 409 `stale` for another plan, 409 `steps_pending` while they are being worked out, 409 `steps_never` when they cannot be (only new files help), 400 for months outside 1 to 12. Whoever is signed in may.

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
`backend/planning/orders.py`, one line in `nexus/urls.py`, and in `planning/steps.py` the orders of a period as a function of its own (`in_period`), which `answers` uses too, so that no page counts another period. `with_steps(revision)` is the one place for `stale`, `steps_pending` and `steps_never`; T054 to T056 use it too; since the branches were joined it stands in `planning/web.py`, beside `active` and `months_of`.

Differs from “Calls” as it was: `old` is new, so that the 30 days stand in `engine/rules.py` alone; `steps_never` is new; the names of `why` are written there.

Chosen where the text left it open:
- The rows come by Start, then by number as in the queue (9 before 10), those without a start last. The page sorts its views itself.
- `steps` has all seven, 0 too. With `material` they count the rows that were found.
- A search finds the whole code, whatever its capitals and unit. An order that asks for 0 of it is not found, as in the panel of a material; one whose line has no quantity, unit or category is, from what was found in the file.
- Beside a material, `held` is blank where the fault is one of the order itself; its number stands in `key`.
**Not found by the search:** an order without a Start. Its components are in the files and are not kept with the plan (piece 1); it is in every list but this one. Keeping them needs a table or a column more.

Run on 24 December 2026: 32 tests in `test_orders.py`. In one of them 100 made-up plans are worked out by `engine`, kept, and each row is held against the calculation: step, state, day, days late, what holds it with its quantity and day, and the search. 31 faults were put in one at a time, each noticed. With a made-up plan of 9,040 orders, 109,139 lines and 12,219 waits, on a machine that other work was done on: 0.37 to 0.40 s for twelve months, 0.44 to 0.49 s compressed (398 KB, 6 MB before), 0.12 to 0.23 s for the search; 11 questions to the database, 12 with a search, however many rows.

## Review
