# T052 · Where the steps are kept, also for the plans that are there
State: done. After: T050, T073. Feature: P021, P032. Rules: R020, R032. Batch: 2.
Release: 1. Book: C3, C5, A10, I01, I02, I03; p5, p13, p23.

## What
The tables for steps, waits, parts orders and notes. The plans that were published before get theirs too.

## Why now
The pages have to open in under five seconds and read, not work out.

## How
Tables (`backend/planning/models.py`, migration `0002`), all of them added, none changed or emptied:
- `Order`: `step`, `alone`, `held` (how many different answers, whatever the number of waits). `Batch`: `rules` (the version of the calculation it was worked out with, p23; 0 = before there was one, −1 = could not be done again). Each has a default in the database itself (`db_default`), so that the version before this one can still write.
- `Part` (batch, n): parent, child. `Wait` (batch, n): order, via, need, kind, key, material, receipt, supplier, quantity. `Idle` (batch, n): what the stock file holds and no open order asks for: code, unit, name, on hand, held.
- None of these ties is held by the database (`db_constraint=False`), so that the version before can still delete a plan; rows left behind are taken away by the worker of this one.
- `Note`: kind (`reason`, `message`), about (order number or supplier), choice, words, by, at, version. It belongs to no plan and outlives it.
New file `backend/planning/steps.py` writes them, called by `store.save` in the same transaction, and gives every page the same `answers(batch, months)`: who has to answer, how many orders wait, how many can start after it, and for a supplier how many deliveries there are to ask about (`deliveries`) and how many of them orders wait for (`waited`). It is made from the waits and from every late delivery that counts, so a supplier for whose late deliveries nobody waits is in it too, with no orders (R027).
`jobs.py`: when the worker is free it works out the steps of published plans whose `rules` are below the version, or that have an order without a step (the version before may have written them again), but never those at −1, the one in use first, from the files kept with them, one plan in one transaction. The revision does not change, so nobody is told that the plan changed and no waiting preview is refused; `/api/revision` says when the steps are there, and the new pages ask again. The rows of piece 1 stay as they are but for the state of an order that R021 or R022 corrects, which no page shows today. When the calculation or the excluded materials (piece 3) change, the same road is taken.
The drawing of the tables in `docs/system.md` changes with it.

## Done when
- A new upload has its steps in the same transaction: cut off half way, there is neither plan nor step.
- A plan published before the release gets its steps by itself; until then its pages say that they are being worked out, and Materials works as before.
- The version before this one, on the new tables: uploads, publishes, drops an upload, goes back to an older plan and cleans up. Then this one again: no row without its plan is left.
- A preview that waits while the steps are filled can still be published (I02).
- A plan whose files cannot be read any more is marked, says so on the pages, and is not tried again and again.
- The upload of the plant-sized sample takes no more than 3 seconds longer than before.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t052_…` in the new file `backend/tests/test_steps_store.py`.
- A new script, `scripts/try-back.sh`, with the two real images and one database (`try-release.sh` plays docker and has none): from the version on `main` with a published plan to this one, back, an upload, a publication, a drop and a clean-up on the old one, then this one again (row 1 of piece 2 in `docs/tests.md`).

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
Migration `0002_steps` (four tables, two columns on `Batch`, three on `Order`, one index; 0.7 s on ten plans of the plant's size), `planning/steps.py` (writes, `standing`, `answers`, `sweep`), `planning/bulk.py` (COPY, and the comparison of what was worked out again with what is kept), `jobs.fill_steps` for the plans that are there, `steps` in `/api/revision`, `scripts/try-back.sh` in the job `whole` (whose limit went from 20 to 30 minutes).

Chosen where the text left it open:
- One column more than planned, `Batch.begun`: a plan at which the program is killed or the database fails is tried three times, then marked −1. After a fault of the database the worker leaves the old plans alone for five minutes. Without it one bad plan could stop the worker again and again.
- The steps are only written when material, order and shares come out as they were published; else the plan gets −1 and nothing is written. Steps of one calculation never stand beside figures of another.
- `/api/revision` says `ready`, `pending` or `never`, and says nothing while there is no plan. The refusals of the pages (409) come with the pages, T053.
- `answers` has the faults in the files too, under their own kinds, and they free nobody; Today leaves them out (T056). Every late delivery that counts is in it, also when its material has a fault: R027 goes before the last sentence of R013, which speaks of Materials.
- `deliveries` and `waited` are the rows of the deliveries, not only how many: T055 has to show them. Deliveries to bring forward are in both, as T056 counts them.
- `Idle` goes by code and unit: stock in KG of a code that is only asked for in PC is in it.
- `Note.by` is held by the database, as every tie to a person: nobody is ever deleted, in either version.
- `try-back.sh` goes back to `live`, not to `main`: that is what the factory runs, and on `main` itself `main` is this version already.
- A preview that the version before made gets its steps after it is published, not before.
- One worker at a time fills in steps (a lock of the database that goes when the worker goes). A plan that was worked out again leaves an `Event` `worked_again` with both versions of the calculation and how many orders went from which state to which; the notes of every Excel file have the line “Calculation” (p23).
- `clean_up` leaves a plan that is just being filled in until the next time: before that two workers could have held each other up.

Measured on 24 December 2026 with made-up files of 8,974 orders and 110,594 lines (12,000 waits), in turns on one database with a plan in use, six times each: an upload worked out in 7.0 to 8.4 s before (middle 8.1) and 8.8 to 9.8 s now (middle 9.1), so 1 s more where 3 are allowed; the writing in it 1.9 and 3.2 s; most memory 266 and 268 MB. The version before is as fast on the new tables as on its own. Ten plans published by the version of `main` got their steps in 65 s, one after the other, at most 356 MB. `answers` 57 ms, the question whether the steps are there 1 ms, the look for plans without steps 4 ms each second, the clean-up of rows without a plan 22 ms.

On the plant's files of 16 December (trial copy, wiped afterwards), against the version in use: 9,231 orders, none with another state, day or lateness; materials, needs, deliveries and shares the same to the last mark of `release.md`, and so is what the page Materials says for 1, 3, 6 and 12 months. Eight orders that were a data issue say “late” among their reasons too (R022). An upload 8.6 s, 7.2 before; the plan of the version before is filled in 8.3 s and is then equal to a new upload. No order there is held by an empty parts order (R021). One order has a material in time for its parts order and too late for itself (R022); it was a data issue and stays one.

Run: 38 tests in `test_steps_store.py`, three of them with two connections at once and one with a connection that is cut; 17 faults put in one at a time, each noticed. All 288 tests of the server, none changed. The ten browser tests against the whole of it on this machine. A worker killed twice in the middle of a plan of the plant's size, then two at once: the same rows, to the last one.
`try-back.sh` was played from start to end with the code of `main` (`e6ca59e`) and this one as real programs on one PostgreSQL 16, and a stand-in for docker: all 21 points good. **With real images it has not run yet:** there is no Docker here. Not run either: shellcheck.

## Review
ok: two readers who did not build it, 24 December 2026. The first found no wrong figure and two stops in `try-back.sh`; repaired. The second cut the connection before each of the 23 questions of the filling, killed a worker at the plant's size and ran the migration into a running upload of the version before: nothing lost, no lock left. They also saw: a drop or a clean-up of the version before in the same 5 ms as the migration can end in one refused request; it is tried again by hand. A third read what came after them (a plan with an empty cell keeps its steps, T100) and found nothing to change. `try-back.sh` with real images ran in the job `whole` on GitHub.
