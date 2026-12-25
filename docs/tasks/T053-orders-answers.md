# T053 · MO Readiness: the list of orders, from the server
State: done. After: T052. Feature: P021, P022. Rules: R004, R009, R014, R015, R018, R020, R028. Batch: 2.
Release: 1. Book: C2, C5, C10, C11, C30, C39, C45, A9, A17, A18, A39, A40, A46; p12, p13, p17, p18 (MO Readiness).

## What
One answer with every order of the period: its state on page 12, what holds it, and what the filters need.

## Why now
The page filters by itself, as Material Explorer does. Only the search by a component asks the server, since every order has many.

## How
`backend/planning/orders.py`, one line in `nexus/urls.py`. It reads `Order`, `Part`, `Wait` and `Note`, joined once and not for each row. `Order.step` is read by nothing here.

## Calls
`GET /api/orders?revision=&months=&material=` → `{revision, months, states, unconfirmed, notSearched, rows}`.
- `states`: how many rows are in each of `data`, `short`, `late`, `covered`, `ready`, `none`, in this order. Together they are all rows.
- `unconfirmed`: how many Data Issues wait for the new date of a late delivery (C24, p17).
- `notSearched`: with `material`, the orders whose components are not kept because they have no start.
- `rows`: `{n, ref, start, passed, old, product, sec, secFrom, group, qty, uom, state, soLine, status, unconfirmed, why, ready, lateDays, alone, parentN, held: [{key, kind, cause, material, name, supplier, qty, uom, due, days}], note}`. `state` is the one in Odoo, `status` the one of page 12. There is no step in it.
- `held` begins with what gives the order its state. `why` says why there is no day, by what stands first in `held`.
- `passed`: days since the start on the day of the files; `old`: more than 30 (R028). `secFrom`: `direct`, `sales_line`, `ambiguous` or `unassigned`.
- 409 `stale`, `steps_pending`, `steps_never`; 400 for months outside 1 to 12. Whoever is signed in may.

## Done when
- The counts of the states are the rows of each state, in the same period, and add up to all of them.
- An order that hangs wholly on a late delivery without a new date is a Data Issue and is in `unconfirmed` (C39, C45).
- An order with one uncovered line and one that hangs wholly on a late delivery is a Data Issue, and its shortage stands in `held` (A46).
- An order that a late delivery covers in part, and nothing covers for the rest, is an Uncovered Shortage; the late delivery stands in `held` (p12).
- No answer names a step.
- The rows come by start, then by number (R004); those without a start last.
- 3, 6 and 12 months give the same state for an order that is in all of them. An order without a start is in every period.
- An order that has components and none that counts is `none` with its reason, and never ready (p12).
- An order without a SEC item is in the list, and says whether the item is direct, by the sales line, ambiguous or missing (p13).
- `material` gives the orders that ask for that code, also through a parts order (p18).
- What is not known is empty and not 0.
- With 10,000 orders the answer takes less than 1.5 seconds.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t053_…` in `backend/tests/test_orders.py`; the time in T067.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
`backend/planning/orders.py`, one line in `nexus/urls.py`, and in `planning/steps.py` the orders of a period as a function of its own (`in_period`), which `answers` uses too, so that no page counts another period. `with_steps(revision)` is the one place for `stale`, `steps_pending` and `steps_never`; T054 to T056 use it too; since the branches were joined it stands in `planning/web.py`, beside `active` and `months_of`.

**Since the owner went back to the book (24 December 2026, 19:56 in Riyadh)** the answer speaks of the states of page 12 and of no step: `{revision, months, states, unconfirmed, notSearched, rows}`.
- `states` counts the rows by state in the order of the book, `none` (no material lines) last; together they are all rows. `unconfirmed` counts the Data Issues that wait for the new date of a late delivery, alone or beside a fault; such a row says `unconfirmed` too (C24, p17). A shortage that counts on a late delivery in part is no Data Issue (p12) and is not among them; the delivery stands in its `held`.
- A row has no `step`. `held` begins with what gives the order its state: by the state of the line it is about (p12), then a fault, to buy, a new date, an earlier day. So an order with an uncovered line and one that hangs wholly on a late delivery begins with the delivery, and the shortage stays in sight after it (A46). Each entry has its `cause`: the fault, or `start`.
- `why` says why there is no day by what stands first in `held`.
- `notSearched`: with a search by component, how many orders of the period have components nobody looked at, because they have no Start, and are not among the rows. An order without a Start is not found by one line of it that happens to be known.
- Only what holds the orders that are shown is read. With 10,000 orders, 122,000 lines and 31,792 waits, uncompressed: 0.78 to 0.98 s for twelve months, 0.25 to 0.33 s for six, 0.05 to 0.08 s for the search; the version before took 0.79 to 0.91, 0.61 to 0.69 and 0.38 to 0.56 s for the same on the same machine.

Eight tests of T053, T054 and T059 used a missing quantity, which stops the files since T100. They use a component without its category now, or a plan of before T100, which can still be there.

Differs from “Calls” as it was: `old` is new, so that the 30 days stand in `engine/rules.py` alone; `steps_never` is new; the names of `why` are written there.

Chosen where the text left it open:
- The rows come by Start, then by number as in the queue (9 before 10), those without a start last. The page sorts its views itself.
- `states` has all six, 0 too. With `material` they count the rows that were found.
- A search finds the whole code, whatever its capitals and unit. An order that asks for 0 of it is not found, as in the panel of a material; one whose line has no quantity, unit or category is, from what was found in the file.
- Beside a material, `held` is blank where the fault is one of the order itself; its number stands in `key`.
**Not found by the search:** an order without a Start. Its components are in the files and are not kept with the plan (piece 1); it is in every list but this one, and `notSearched` says how many they are. Keeping them needs a table or a column more.

Run on 24 December 2026: 32 tests in `test_orders.py`. In one of them 100 made-up plans are worked out by `engine`, kept, and each row is held against the calculation: step, state, day, days late, what holds it with its quantity and day, and the search. 31 faults were put in one at a time, each noticed. With a made-up plan of 9,040 orders, 109,139 lines and 12,219 waits, on a machine that other work was done on: 0.37 to 0.40 s for twelve months, 0.44 to 0.49 s compressed (398 KB, 6 MB before), 0.12 to 0.23 s for the search; 11 questions to the database, 12 with a search, however many rows.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
