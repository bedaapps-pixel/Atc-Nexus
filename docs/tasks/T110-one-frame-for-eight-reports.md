# T110 · One frame for eight reports, from the server
State: done. After: T089. Feature: P051. Rules: R047, R048. Batch: 4.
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
The folder `backend/planning/reports/`: `frame.py` (what a report says of itself, and `Source`, the answers of the pages for one plan and period), a file for each report, `__init__.py` (`REPORTS`, the three calls). The page is `ReportsView.tsx` of T090, with seven reports as tabs until T114.

Chosen, and where it differs from “How” and “Calls”:
- “To buy”, “Late from suppliers” and “Readiness of orders” are now called Purchase review, Overdue incoming and MO readiness. Their ids stay `buy`, `late`, `readiness`, so every kept view of before still opens. Rows, figures and files are the same as before the move, but for the name: answers and files of both versions were held against each other on 40 made-up plans, for 3, 6 and 12 months. Every column of a unit is 8 wider on the page.
- The page gets all rows and columns of a report and filters, sorts and groups them itself, as T089 and every list do; the file gets the keys of the rows and the ids of the columns as they stand there. So the calls have no `filter`, `group`, `order` or `q`. A report has several filters, as in T089, and not one.
- The rows of Monthly shortages are the materials that need something, as Shortage Analysis shows them (T102). From a later first month on it is the file of Material Explorer for that range, since Shortage Analysis has no later one. `excel.material_sheet` gives all of them, so there is one calculation. Its months stand side by side, so it is the one report that moves sideways at 1440.
- A period can begin later on every report (T080): `from=2027-02&months=3`, in the address, in a kept view and in the file. Months that the plan does not have are said as on Procurement.
- New in the declaration, for what followed: `of` (a ready-made view of another report), `ends` (it looks at a month end), `grouped` (whether it opens under headings), `later` (its notes when the months begin later), `by_month` (columns that follow the months), and the kind `month`.
- The line of who took a file also holds the period now, for every list. Long words in a cell stand in three lines at most; the title and the file have all of them.

**The place of T111.** Requirements comes after `READINESS` in `REPORTS`, as the docstring there says; `TO_COME` in `test_reports_all.py` names it and has to be emptied. What the frame does not have yet, because only that report needs it:
- `report()` sends every row. Requirements needs a page of 200, with search, filter and order on the server.
- `listed()` counts with `len(rows(source))`. Requirements needs a count that builds no rows.
- `excel()` writes `Data` and `Report Notes` in memory. Requirements needs a third sheet, `Sources`, and writing row by row.
A field in `Report` for each of the three leaves the other reports as they are.

Run: `backend/tests/test_reports_all.py`: Monthly shortages cell by cell against the file of its page on made-up plans, with materials left out, needs taken off and later months, and once at the size of the plant; `test_reports.py` unchanged but for one name. `frontend/src/pages/reports.test.tsx`, `frontend/e2e/reports.spec.ts` and `letters.spec.ts` with every report. On made-up files of the plant's size, twelve months, by a browser on this machine: a report is drawn within 2.5 seconds, its file is there within 2, the list with its counts takes up to 3. Not run: desktop Excel.

## Review
ok: read and tried by a separate agent who built none of it, 25 December 2026: every figure worked out again on 110 random plans and one of the plant's size, no difference. What it found (a tab of the version before, a cut year) is repaired. Not opened in Excel on Windows.
