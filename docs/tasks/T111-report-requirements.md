# T111 · Requirements: every need, and where it comes from
State: done. After: T110. Feature: P051. Rules: R050. Batch: 4.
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
`backend/planning/reports/requirements.py` on the frame of T110, which learned a long report (`Report.long`): its rows are asked for in parts of 200, and search, filters, sort, headings and counts are the server's. Nothing is stored again: the order of the rows and their number come from one question to the database, the names and words from the plan.

The size of the file, measured first on a made-up plan of 113,000 lines with 21 columns:

| Way | Time | Memory at its peak | In `/tmp` |
|---|---|---|---|
| As the other files, in memory | 14.5 s | 662 MB | nothing |
| Row by row with the library that writes our files | 14.7 s | 88 MB | 215 MB |
| Chosen: that library writes the empty book, and Nexus puts the rows into it one by one while it is packed (`long_workbook`) | 8.0 s | 102 MB, of a process that has 60 by itself | nothing |

So **`compose.yaml` stays as it is**: the application keeps 768 MB and `/tmp` 200 MB. On the running Nexus both its processes together stood at 315 MB at the most. The file came in 7.8 s with 10.9 MB; Material Explorer meanwhile answered mostly in 0.1 s, once in 1.1 s. One such file is written at a time: a second is asked to wait half a minute (a lock of the database that ends with the answer). The first 200 rows come in about half a second, on the page in 1.4 s with everything that opens around them.

Chosen, or other than the task says:
- An order without a Start stands in no month, so its lines are not in the report. How many such orders there are stands under the list and in the notes.
- Gap at Start is not known where the Start was before the day of the files.
- A row opens in place on where its quantity comes from: stock, each delivery with its PO, supplier, day, transfer and row, and what nothing covers. The order itself is one press on its number.
- The columns that are shown take 1,334 px with the button that opens a row. Product, Sales line, Product group and Category are hidden until chosen.
- On paper stands the part that is on the screen, and the head of the sheet says which: “rows 201 to 400 of …”.
- An answer of a report now has each text once (`texts`) and its cells say which: Projection for twelve months fell from 6.3 to 3.6 MB, and from 0.8 to 0.45 s.

Run: `backend/tests/test_report_requirements.py`, 14 tests with each line of “Done when”, the last ones at the size of the plant (the first part under 2 s, the file under 30 s); on a running Nexus the page against the file, `e2e/xlsx.spec.ts`. LibreOffice opened the file with its three sheets. Not run: desktop Excel, by a person; and nothing was measured on the owner's server.

## Review
ok: read and tried by a separate agent who built none of it, 25 December 2026: every figure worked out again on 110 random plans and one of the plant's size, no difference. What it found (a tab of the version before, a cut year) is repaired. Not opened in Excel on Windows.
