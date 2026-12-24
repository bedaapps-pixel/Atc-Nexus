# T089 · The three reports, from the server
State: planned. After: T053, T055, T058, T083, T080. Feature: P048, P049. Rules: R048. Batch: 3.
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

## Review
