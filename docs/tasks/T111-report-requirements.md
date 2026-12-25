# T111 · Requirements: every need, and where it comes from
State: planned. After: T110. Feature: P051. Rules: R050. Batch: 4.
Release: own, the eight reports (T115). Book: C1, C4, C5; p13, p19, p23 (source row).

## What
The report of p19 that follows one figure to its source: a row for each component line of an order, with its need, what stock gives, what late and dated deliveries give, what nothing covers, the gap on the Start, the deliveries by name, and the row of the orders file.

## Why now
It is the largest of the eight and the only one that is not on a page yet. What it costs has to be known before anything is promised.

## How
- `planning/reports/requirements.py`, from `Need`, `Take` and `Receipt`; nothing is stored again.
- **One row for a component line, never more** (p19 forbids to repeat one in the base ledger). T104 had one row for each source; that would show one need several times. The sources stand in a cell as text (“P03230: 40, P03251: 12”), open under the row on the page, and have a sheet of their own in the file, `Sources`: need, delivery, transfer, row, quantity, late or dated, usable from.
- The page takes 200 rows at a time from the server: a plan's lines are too many for a browser. Sorting, filter and search are the server's.
- **Begin with the size of the file.** Measured on 24 December 2026 with 113,000 rows of 20 columns in the program that writes our files: held in memory 14 s, 518 MB at the peak, a file of 8.7 MB; written row by row 15 s, 31 MB of memory and 233 MB in `/tmp`. Today the application may have 768 MB in all, `/tmp` holds 200 MB and is memory too, and an answer is cut off after 60 s. So neither fits beside other people's work. Proposed: row by row, `/tmp` 400 MB, the application 1 GB, and one such file at a time (a second asks to wait). Whether the server has that room is looked up there, without changing anything, before this task begins. If it has not: at most 50,000 rows, and the page says how many there are and asks for a filter.

## Done when
- For every row: from stock + late + dated + uncovered = the need, to the last decimal.
- The number of rows is the number of open component lines of the plan, and none stands twice.
- The rows of a delivery in `Sources` come to no more than what is open on it.
- Each need names its order and row, each source its transfer and row (C4).
- A need whose material has to be checked has empty quantities and the words why, never 0.
- At the size of the plant: the first 200 rows within 2 seconds; the file within 30 seconds while another person opens Material Explorer; the memory stays under what is allowed.

## Test
- `test_t111_…` in `backend/tests/test_report_requirements.py`; the time and the memory on the made-up plant of T067, written into this task; the file opened in Excel by a person.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None to the owner. Whether the server has the room is looked up, read only, when the task begins.

## Built

## Review
