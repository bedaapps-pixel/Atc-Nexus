# T072 · Materials: what the book asks and the page does not say yet
State: planned. After: T052, T059. Feature: P035. Rules: R004, R007. Batch: 2.
Release: own. Book: C24, C33, C34, A41, A42; p11, p14, p17, p18, p20.

## What
Four gaps in the page of piece 1 that the comparison with the book found on 24 December.

## Why now
The orders and suppliers of this piece lead into this panel, and it has to say the same.

## How
`planning/store.py` (`material_detail`, `material_rows`), `excel.py`, `api/materials.ts`, `MaterialPanel.tsx`, `MaterialsView.tsx`; no figure changes, they are only shown. It has no switch: it is a release of its own, with a trial on a temporary copy, a reader who did not build it, S01 to S24 on Materials, and the version to go back to.

## Done when
- Under the need of the first month stands how much of it is older, and in the panel the month it comes from: “Overdue November 2026” (C33, C34). With October 30 and November 80 open, 60 coming in December and 50 in January: December covers 30 and 30, January the last 50, still named November (A42).
- “Goes to 3 orders” opens the three, each with its quantity; they add up to what the delivery gives (p17).
- Each delivery names its transfer and the row of the file (p18).
- The earliest start that is affected stands in the row of a material and in the Excel file (p18, p20).
- The panel and the Excel file say “Overdue Incoming — Delivery Date Unconfirmed” with the day it was due and the days it is late (C24); no page says “No new date” any more.
- The sheets of the Excel file are called “Data” and “Report Notes” (p20); its button is green and stands at the right end of the top bar as on every page (p18), with the rows of `shown` (T059): the file is the same as the one of the table's own button before.
- Every figure that stood there before is the same.

## Test
- `test_t072_…` in the new file `backend/tests/test_material_book.py`; `frontend/src/pages/materials-book.test.tsx`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
The server side, 24 December 2026, by the newer agreement that puts Material Explorer, Material Plan and Shortage Analysis in the place of the one page (p17, p18). The pages are not built yet.

- `GET /api/materials` serves the Explorer and the list of the Plan: month by month demand, incoming, balance, allocated stock and monthly shortage; on hand, hold, what is older in the first month, the open quantity of late deliveries, the first affected Start. `GET /api/materials/<n>` serves the panel and the Plan of one material, so the Plan has no address of its own.
- `GET /api/materials/idle?q=` finds what is in stock and nobody asks for, 200 at a time, apart from every total. It answers `steps_pending` as the orders do.
- `GET /api/shortages` has one row for each code and unit. The server knows no filter by group or SEC item: it says who asks, and the page chooses rows.
- `POST /api/shortages.xlsx` and `/api/materials.xlsx` give the same file, that of page 20, each under the name of its page.
- `olderDemand` of the panel is the demand from before under its own month, with what of it is still open at the end of each month (A42). The orders of a delivery are those of the period; `used`, `later` and `spare` add up to what is open.
- The real answers for the pages stand in `frontend/src/made/materials.ts`, written by `backend/tests/test_material_book.py`.

## Review
