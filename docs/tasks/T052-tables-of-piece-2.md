# T052 · Where the steps are kept, also for the plans that are there
State: planned. After: T050. Feature: P021, P032. Rules: R020, R032. Batch: 2.
Release: 1. Book: C3, C5, A10, I01, I02, I03; p5, p13, p23.

## What
The tables for steps, waits, parts orders and notes. The plans that were published before get theirs too.

## Why now
The pages have to open in under five seconds and read, not work out.

## How
Tables (`backend/planning/models.py`, migration `0002`), all of them added, none changed or emptied:
- `Order`: `step`, `alone`, `held` (how many answers), all empty at first. `Batch`: `steps` (the version of the rules they were made with, 0 = not yet).
- `Part` (batch, n): parent, child. `Wait` (batch, n): order, via, need, kind, key, material, receipt, supplier, quantity.
- `Note`: kind (`reason`, `message`), about (order number or supplier), choice, words, by, at, version. It belongs to no plan and outlives it.
New file `backend/planning/steps.py` writes them, called by `store.save` in the same transaction, and gives every page the same `answers(batch, months)`: who has to answer, how many orders wait, how many can start after it.
`jobs.py`: when the worker is free it fills the steps of published plans with `steps` below the version, the one in use first, from the files that are kept with them. Then the revision grows by one, so that open pages read again. The rows of piece 1 are left as they are but for the state of an order that R021 or R022 corrects.
The drawing of the tables in `docs/system.md` changes with it.

## Done when
- A new upload has its steps in the same transaction: cut off half way, there is neither plan nor step.
- A plan published before the release gets its steps by itself; until then its pages say that they are being worked out, and Materials works as before.
- Going back to the version before this one works without a change to the tables.
- A plan whose files cannot be read any more says so on the pages, and stops nothing.
- The upload of the plant-sized sample takes no more than 3 seconds longer than before.

## Test
- `test_t052_…` in the new file `backend/tests/test_steps_store.py`.
- `scripts/try-release.sh` from the version on `main` with a published plan to this one and back (row 1 of piece 2 in `docs/tests.md`).

## Checked by
nobody yet

## Questions
None.

## Built

## Review
