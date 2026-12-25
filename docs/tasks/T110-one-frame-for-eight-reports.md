# T110 · One frame for eight reports, from the server
State: planned. After: T089. Feature: P051. Rules: R047, R048. Batch: 4.
Release: own, the eight reports (T115). Book: C5, C46; p19, p20.

## What
The part that every report shares, on the server: which reports there are, what one row of each is, its columns, the one filter it has, how it can be grouped, and its Excel file. Monthly shortages is the first to use it, since its rows and its file are there already (T102).

## Why now
T111, T112 and T113 are built beside each other. Without one frame they would write it three times.

## How
- `planning/reports.py` of T089 becomes a folder `planning/reports/`: `__init__.py` (the list of reports, the call, the file) and one file for each report. The three of T089 move in unchanged.
- A report is a declaration: name, what one row is, noun, columns (name, kind, width, group), filter, groups, and a function that takes a plan and a period and gives rows. It asks the function that its page asks; it never adds up anything itself (R048).
- The file: `Data` and `Report Notes` as in `lists_excel.py`: files of which day, plan, period, filters, groups, units, what is not known. Groups keep their heading in the file. No sum under a column that holds more than one unit (p20).
- Taking a file writes an `Event` with report, plan, period, filter and number of rows, as today.
- The names on the page: Monthly shortages, MO readiness, Requirements, Projection, Procurement meeting, Overdue incoming, Expedite delivery, Purchase review. They are the business names of p19; “To buy”, “Late from suppliers” and “Readiness of orders” of T089 become the last, the sixth and the second of them.

## Calls
`GET /api/reports?revision=&months=` the list with its counts · `GET /api/reports/{id}?revision=&months=&filter=&group=&q=` · `POST /api/reports/{id}.xlsx {revision, months, filter, group, columns, order, q}`. The period is that of T080, with a first month of one's own.

## Done when
- The list names eight reports, each with what one row is, and how many rows it has in the plan in use.
- Monthly shortages has the rows, the columns and the order of p20, with the actions and the first affected Start after the months (p19), and is the same as the file of Shortage Analysis, cell by cell.
- The three of T089 give the same rows and files as before the move.
- Asked with the number of an older plan: told to read again, as everywhere.
- A category of materials in two units: no total anywhere.

## Test
- `test_t110_…` in the new file `backend/tests/test_reports_all.py`; the tests of T089 unchanged.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built

## Review
