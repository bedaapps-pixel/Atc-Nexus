# T058 · The new lists in Excel
State: done. After: T053, T055, T056, T060, T062, T063, T064, T072. Feature: P030. Rules: R014, R015, R020, R030. Batch: 2.
Release: 4. Book: C5, C15, C46, A9, A22, A40, A53, I02, I05, I10; p20.

## What
MO Readiness, Procurement, and the orders of the readiness chart: the rows and the order of the screen as an Excel file. The files of Material Explorer and Shortage Analysis are T072 and T102.

## Why now
Purchasing works in Excel, and a list that is sent has to say of which day it is.

## How
New file `backend/planning/lists_excel.py`. What `excel.py` has for heads, notes and formats is taken out into functions that both use. The Export button of the new pages is switched on here; until then they have none. Not here: the reports of page 19 (T089, T104).

## Calls
`POST /api/orders.xlsx`, `POST /api/buying.xlsx {revision, months, view, rows, shown}` as `materials.xlsx`. The chart sends `POST /api/orders.xlsx {revision, months, view: readiness, group}` without rows: the server takes the orders of that product group itself. Without `group` it takes all of them; an empty `group` is the orders that have none.

## Done when
- Two sheets, “Data” and “Report Notes” (p20). The state of an order stands in the words of page 12, and no column holds a step. An order that waits for a date has the words of C24 in a column of its own.
- Procurement: one row for each action, with every column of the page, transfer and row too.
- The file has the rows of the screen, in their order, and says the day of the files, the plan and the filter.
- A name that begins with “=” is text.
- Unknown is “unknown”, not 0 and not blank.
- Days are real days and quantities real figures; the column that Odoo calls “Free To Use” is nowhere (A22).
- The chart for all groups, for one, and for the orders without a group: three files, each with the count of its bars.
- Filtered by product group, country and supplier: the same figures for each row as without the filter (I05).
- A file asked for from a plan that is not in use any more is refused (I02).
- An export leaves its line in `Event`.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t058_…` in the new file `backend/tests/test_lists_excel.py`, read back with openpyxl.
- Opened in Excel by a person: row 12 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
`backend/planning/lists_excel.py`, with three calls: `orders.xlsx`, `buying.xlsx` and `plan.xlsx`. The two sheets, the notes, the check of the rows that are asked for and the line in `Event` are functions of `excel.py`, which the files of Material Explorer and Shortage Analysis use too. Every figure comes from the functions that answer the pages (`order_rows`, `actions`, `store.lines`): nothing is worked out for a file.

- The green Export stands at the end of the bar of MO Readiness, Procurement, Overview and Material Plan, as on Material Explorer, behind the switch `excel`. On MO Readiness it goes to a second line where the seven views leave no room, seen at 1280.
- `rows` are the `n` of the orders, and the `key` of each row of Procurement: a material can have several actions. A view of Procurement decides which columns stand first; the filters and the view stand under “Shown”.
- An order has one row. The columns that begin with “What Holds It” are of the first thing that holds it; how many others there are stands beside it.
- The chart of Overview: with `group`, with an empty one, or without. The server takes the orders itself.
- Beyond the task, Material Plan: page 18 wants the Excel control in the same place on the operational views and names Material Plan among them. A row is a material in a month, `[n, month]`, as the list has it; of one open material its months. “Not requested” has no file: it is of page 17, and neither page 18 nor page 20 asks for one.
- These three calls take 512 KB, since 20,000 rows of a plan are 205 KB; every other one still 128 KB (`web.py`).
- With files of the plant's size and 12 months: all orders in about 2 seconds, 701 KB; 1,432 actions in under 1 second, 85 KB; 20,028 rows of the plan in about 2 seconds, 936 KB.
- Read back with openpyxl, also as a browser saves it (`frontend/e2e/xlsx.spec.ts`). In Excel itself: not opened yet, row 12 of piece 2.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
