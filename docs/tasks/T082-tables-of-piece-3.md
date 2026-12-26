# T082 · The tables of piece 3
State: done. After: T052. Feature: P042, P044, P047. Rules: R042, R045, R047. Batch: 3.
Release: none. Book: C41, C42, A48, I06; p13, p23.

## What
Where the excluded materials, the pairs that were looked at, the deductions and the kept views live.

## Why now
None of it belongs to an upload except the deductions, and those have to be in the plan they changed.

## How
One step in the database that only adds. Drawing in `docs/system.md`.
- `Excluded`: code, unit, why, by, at, version. One list for all (C41). `Site.exclusions` grows with each change.
- `Pair` and `Deduction` stand outside `BATCH_TABLES`, which `store.save` empties when a plan is written again; they go only when their plan is deleted.
- `Pair`: batch, sales line, product, order, reservation, decision (`look`, `both`, `off`), by, at, version.
- `Deduction`: batch, pair, row that keeps, row that is reduced, quantity, proof, by, at. The database holds: quantity above 0, the two rows differ, one deduction for the same two rows.
- `KeptView`: user, page, name, state, `opens` (the one the page opens with, one for each user and page), version, at. The state is checked against the columns of the page when it is read.
- `Order`: `left_out` (how many of its materials are excluded).
- `Batch`: `written` (grows each time its rows are written again; the key of what the server keeps in memory), `judged` (the state of `Site.exclusions` its rows were worked out with), `due` (a deduction was approved or undone and is not in the figures yet).
- Each new column has its default in the database itself, as in T052.

## Done when
- Going back to an older plan, dropping an upload and cleaning up leave the excluded materials, the kept views and the history as they are.
- A plan that is deleted takes its pairs and deductions with it.
- The version before this one works on the new tables (`scripts/try-back.sh`), and this one again after it.

## Test
- `test_t082_…` in the new file `backend/tests/test_piece3_store.py`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
On 24 December 2026: `0003_exclusions.py`, one step that only adds, every new column with its default in the database.
- `Excluded` has its code with its unit as one key; `Pair`, `Deduction` and `KeptView` as the paper has them. The database itself refuses a deduction of 0 or less, one of a row with itself, two for the same two rows, two pairs for the same two orders, and two views that one page opens with. No page writes these three yet: T085, T086 and T088 do.
- `Pair` and `Deduction` stand in `KEPT_WITH_PLAN`: writing a plan again leaves them, deleting it takes them, and the clean-up takes those of a plan that the version before deleted.
- Beyond the paper: `Material`, `Receipt`, `Finding` and `Idle` also got `excluded`, as it was when the plan was judged, so that no page puts a list of now beside a judgement of before. `Order.left_out` is empty where a version without a list wrote the row: such a plan is judged again.
- `Batch.due` and the pairs wait for T086.
- `scripts/try-back.sh` goes there and back once more with an excluded material. It now compares the quantities that both versions give: it stopped before, because the pages of piece 2 give more of them.

Run: `test_piece3_store.py` (5); `scripts/try-back.sh` against 14ad9c2 (the main branch) and against 99ea25a, with a stand-in for docker: green.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. Nothing found that stops it. The way there and back with the version before was tried with `scripts/try-back.sh`.
