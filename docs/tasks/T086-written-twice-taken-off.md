# T086 · One need written twice: taken off with proof
State: planned. After: T084, T085. Feature: P045, P046. Rules: R046. Batch: 3.
Release: 3. Book: C6, C7, A13, A14; p13, p23, p42.

## What
A quantity that is proven to be written twice is taken off the row that is reduced, once, and the plan is worked out again.

## Why now
It changes what is bought. So it needs proof, a person, a look before, and a way back.

## How
`engine/allocate.py` takes the deductions as an input: the need of the reduced row is its quantity less what is taken off, before stock is given out; the quantity of the file is kept beside it. The look before works out only the materials that are touched, as D013. The yes locks `Site`, writes the deduction and marks the plan `due`; the worker then works it out from its own files with its deductions by the one function of T083, and the revision grows by one with the new figures, so older pages and exports are refused (I02). While a plan is `due` its pages say so, and another look, yes or undo is refused with 409 `working`. If the plan stops being the one in use in between, it is worked out all the same, and the revision, which speaks of the plan in use, stays. If it cannot be worked out, the deduction is taken back, the figures stay, and the pair says so. New files start without deductions: those of the plan before are shown as “confirm again” when both rows are the same as before.

## Calls
`POST /api/pairs/look {revision, pair, off: [{keep, reduce, qty}]}` → what changes: purchases, balances, states of orders. `POST /api/pairs/approve {revision, pair, off, proof}` · `POST /api/pairs/both` · `POST /api/pairs/undo`. 403 without the right to publish, since the plan in use changes, 409 `stale`, 409 `changed`, 409 `working`, 400 with the row that does not fit.

## Done when
- 10 and 6 with 4 proven, stock 10: needed 16 becomes 12, buy 6 becomes 2, balance −6 becomes −2. All 6 proven: needed 10, buy 0 (A14).
- Refused, each with its sentence: no proof; 0 or less; another code or unit; a row with itself; a row that is reduced and keeps for another (a chain); the same two rows twice; together more than the row had; together more than the row that keeps has.
- What the look before says is what comes out after the yes, for every material and order it names.
- An order whose needs are all taken off is “No material lines” with the reason “written twice with” and the other order; its lines stay in its panel with 0 and what was taken off.
- Undo brings back every figure of the plan before, line by line.
- Two people at once: the second is told and nothing is taken off twice.
- Between the yes and the worker: a material is left out, another plan is published, the first is used again. After each every figure is that of the files, the deductions and the list, and none changed without a new revision.
- Going back to an older plan brings that plan with its own deductions.
- The panel of the material says “4 taken off, written twice”, with the two orders, the proof and who approved it; the Excel files say it in Report Notes.

## Test
- `test_t086_…` in `backend/tests/test_pairs.py`, with the figures of A13 and A14 and a sum over the whole sample: needed + taken off = the files.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
Who may approve: the specification does not say. Whoever may publish, which today is the owner alone; no new right (24 December). Before its release the number of possible pairs in the plant's files is counted in the trial and told.

## Built

## Review
