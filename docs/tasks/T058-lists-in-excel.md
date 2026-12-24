# T058 · The new lists in Excel
State: planned. After: T053, T055, T056, T060, T062, T063, T064, T072. Feature: P030. Rules: R014, R015, R030. Batch: 2.
Release: 4. Book: C5, C15, C46, A9, A22, A40, A53, I02, I05, I10; p20.

## What
Orders, suppliers, materials to buy, and the orders of the readiness chart: the rows and the order of the screen as an Excel file.

## Why now
Buying works in Excel, and a list that is sent has to say of which day it is.

## How
New file `backend/planning/lists_excel.py`. What `excel.py` has for heads, notes and formats is taken out into functions that both use; the materials file stays the same, byte for byte but for its date. The Export button of the new pages is switched on here; until then they have none. Not here: the three reports of piece 3.

## Calls
`POST /api/orders.xlsx`, `POST /api/buying.xlsx {revision, months, view, rows, shown}` as `materials.xlsx`. The chart sends `POST /api/orders.xlsx {revision, months, view: readiness, group}` without rows: the server takes the orders of that product group itself. Without `group` it takes all of them; an empty `group` is the orders that have none.

## Done when
- Two sheets, “Data” and “Report Notes” (p20); the state of an order in the words of page 12 beside its step, and the words of C24.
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
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built

## Review
