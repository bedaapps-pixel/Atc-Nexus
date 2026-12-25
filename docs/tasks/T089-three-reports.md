# T089 · The three reports, from the server
State: done. After: T053, T055, T058, T083, T080. Feature: P048, P049. Rules: R048. Batch: 3.
Release: 4. Book: C5, C32, C42, C46, A9, A40, I05; p14, p19 (mo, overdue, purchase), p20.

## What
To buy, late from suppliers, readiness of orders: rows, filters, groups and the Excel file, from the answers the pages already use.

## Why now
A report with a sum of its own would sooner or later say something else than the page.

## How
New file `backend/planning/reports.py`; the Excel file by the functions of T058. No quantity is worked out here.

## Calls
`GET /api/reports/buy|late|readiness?revision=&months=&group=&…` and `POST /api/reports/….xlsx` with the same choices, the columns and their order. Filters: category, product group, SEC item, supplier, country, state.
- To buy: category, code, name, quantity, unit, arrive by, first start, orders, on hold, supplier “Unassigned” (p19).
- Late: supplier, local or import, PO, transfer, row, code, name, open quantity, counted for orders, unit, was due, days late.
- Readiness: state (page 12), order, product, sales line, SEC item, group, start, can start, days late, held by, left out, row.

## Done when
- Each figure is the one on its page: To buy as Purchase required in Procurement, Late as Late delivery there, Readiness as MO Readiness, on the same plan and the same months. The months are 3, 6, 9 or 12 from the month of the files, as on those pages.
- All late deliveries are there, also those no order asks for (p18), but for those of a material that is left out (C42); the page and Report Notes say how many materials that is.
- A filter by product group, country or supplier changes the rows and no figure in them (I05); where a figure is of the whole plant, the report says so (p18).
- Quantities of different units are never added up; a group shows how many rows it has (p20).
- The file has the sheets “Data” and “Report Notes”, with the plan, its day, the period, filters, grouping and what is left out; the export stands in `Event`.
- 9,000 orders: rows and file in under 5 seconds each.

## Test
- `test_t089_…` in the new file `backend/tests/test_reports.py`, each figure held against the answer of its page.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
On 25 December 2026: `planning/reports.py`. The file is written by the functions of T058 (`lists_excel.py`), three of which got public names.
- A report is one entry in `REPORTS`: its columns, filters, groups and where its rows come from. The rows are the orders of MO Readiness and the actions of Procurement, as those pages read them. `GET /api/reports` lists what there is, and the page, its menu and the kept views follow from it.
- Other than in the paper, `GET` takes only the plan and the months, and answers all rows. Filters and groups work in the page, as in every other list; the file is written from the rows, columns and order that the page sends, and the server puts its own figures in them.
- The quantities of To buy and of Late are those of the whole plant. The notes of the file always say so, the page when a product group or SEC item is chosen.
- What nobody knows is said as such on the page and in the file, and is never 0.
- How many excluded materials there are stands in the line of the plan, as on every page, and in Report Notes.
- After the first check, 25 December: To buy says what was taken off as written twice, and Readiness why an order has no material lines: small letters on the page, a column of its own in the file, there only when a row has it.
- The category of a late delivery comes from the receipts file when no order asks for the material (`Receipt.category`, `0005_receipt_category.py`, only added). Plans published before have it not: they say “Not known” until the next upload.

Run: `test_reports.py`: every figure against the answer of its page, on 80 made-up plans and on the sample of the plant's size, there also the five seconds. Measured in a running Nexus with that sample, twelve months: To buy, 1,059 rows, 0.4 s and its file 0.5 s; Late, 387 rows, 0.4 and 0.9 s; Readiness, all orders, 0.8 and 1.4 s.

Found on the way: the notes of the Excel files named Verify Supply before Data Issue, the pages the other way round. Now as on the pages.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. It had to change (words of a cause, the category of the late lines); repaired in 5c87e1d, read again at afee7eb. At 2e2eca0 one thing was left, the SEC item that has to lead the readiness report; repaired in c07dd0b.
