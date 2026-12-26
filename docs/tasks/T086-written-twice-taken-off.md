# T086 · One need written twice: taken off with proof
State: done. After: T084, T085. Feature: P045, P046. Rules: R046. Batch: 3.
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
On 24 and 25 December 2026. How it runs: `docs/system.md`, “One need written twice”.
- `Need.qty` is what counts, `Need.off` what was taken off; together they are the file. `allocate.py` takes it off before stock is given out. Every sum of a page was one of `qty` before, so none of them has a second calculation.
- `0004_written_twice.py` only adds: `Need.off`, `Pair.work` (`due`, `fail`), `Pair.again` (what was decided in the plan before). Each may be missing where a version before writes.
- `jobs._written` reads the deductions beside the list, compares both again with `Site` locked, clears `due` and raises the revision when the plan is the one in use. `store.write_again` writes every figure of a published plan that is `due`; for any other `store.add_steps` still refuses a figure that changed.
- The yes changes no figure and no revision: until the worker is through, the pages say “being worked out again”, and look, yes, both and undo answer 409 `working`. An undo keeps its rows until the figures are written, so a plan that cannot be worked out goes back to what its figures say.
- The yes has to name the version of the pair and the revision, and gives the quantities that were looked at. All 409 bring the pair as it is now.
- A figure of the page is the nearest number a browser has. The limit is known on the server to its last digit, and all of it is taken when the page sends all of it. Sentences about a limit give all its digits.
- Beyond the paper: a preview that waits is compared again when the plan in use got new figures; a part that is written twice is said of the order above it too.

Known, and left so: when the version before runs again and the list of excluded materials is changed meanwhile, it cannot judge a plan with a deduction and marks it; the new version then says “judged with an earlier list” of it until the list changes once more. No figure is wrong.
- After the first check, 25 December: an order is “written twice” only when everything of it was taken off. When the rest is excluded the reason is `twice_left_out`, when all of it is excluded that alone.
- “N more lines start after” leaves out lines that were wholly taken off. Which materials still count in both orders comes with the pair (`still`).
- A proof needs a letter or a number that can be seen. In Report Notes a full stop ends it.
- Who writes to an excluded material while another plan is published is told that the plan changed (409 `stale`), no longer that there is none.

Run: `test_pairs.py` (79). The calculation with deductions against a slow and simple one of its own, that asks the files for less, on 2,200 random plans; 60 random plans written again in the database, held against those written at once and against what the look before said; needed and taken off together are the files over the sample of the plant; two people, a worker in the middle, a changed list, another plan and back, each as its own test. A made-up plant in a running Nexus: look 0.2 s, yes 0.1 s, new figures after 11 to 14 s; after an undo every row of Material Explorer was as before. `scripts/try-back.sh` with an approved deduction, against 7fe8ed6 and 14ad9c2, with a stand-in for docker: green. How many pairs the plant's files hold is not counted yet.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. It may be released; what was found (a proof that could not be read, a cause named wrongly) is repaired in 5c87e1d, and read again at afee7eb.
