# T067 · Made-up files of the plant's size, and the time it takes
State: done. After: T050, and the sample `plant` of the repairs of 24 December on `main`. Feature: P033. Rules: none of its own. Batch: 2.
Release: 1. Book: p24 (made-up data), p41.

## What
A made-up plant with the cases that the new pages are about, in the number of the real one, and a script that measures.

## Why now
A tidy few rows hide what S03, S04, S06, S13 and S20 look for.

## How
`backend/tools/sample.py`, on top of the sample in the plant's sizes (`plant`) that the repairs of 24 December bring: parts orders, orders without components, overdue by 5 to 200 days, long names, one supplier for many orders, figures that differ. About 9,000 orders and 1,200 materials. `scripts/try-speed.sh` measures each address and the whole opening of each page.

## Done when
- The files hold no name, code or figure of the plant.
- Two runs with one seed give the same files.
- Every step, every kind of wait and every fault of T050 occurs at least 20 times.
- The script measures each address and page that is on; each release walks it for its own pages (T068 to T071): under 5 seconds.

## Test
- `test_t067_…` in the new file `backend/tests/test_sample.py`; the measures in `docs/tests.md`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
`backend/tools/sample.py`: `python -m tools.sample FOLDER DATE plant` makes the files at the plant's size; `backend/tests/test_sample.py` holds the sizes. The times stand in the tasks of the answers and in `docs/tests.md`. The job `whole` works every change out on them.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
