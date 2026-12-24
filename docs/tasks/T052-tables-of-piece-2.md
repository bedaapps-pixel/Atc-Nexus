# T052 · Where the steps are kept, also for the plans that are there
State: planned. After: T050, T073. Feature: P021, P032. Rules: R020, R032. Batch: 2.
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

## Review
