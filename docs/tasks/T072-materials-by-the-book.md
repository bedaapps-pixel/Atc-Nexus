# T072 · Material Explorer, as page 17 has it
State: done. After: T052, T059. Feature: P007, P008, P035. Rules: R004, R006, R007, R010, R011, R014, R019. Batch: 2.
Release: own (Materials). Book: C24, C32, C33, C34, A41, A42; p11, p14, p17, p18, p20.

## What
The Materials page of piece 1 becomes Material Explorer: the columns of page 17, the older demand under its own name, the materials nobody asks for; and what the panel did not say yet.

## Why now
The orders and suppliers of this piece lead into this page, and it has to say the same.

## How
`planning/store.py` (`material_detail`, `material_rows`), `engine/months.py`, `excel.py`, `api/materials.ts`, `MaterialPanel.tsx`, `MaterialsView.tsx`; no figure changes, they are only shown. The address `/materials…` stays. Drawing 07 of `docs/shots/plan-2-book/`.
- Columns: Code, Description, On Hand, QC Hold, then for each month Demand, Incoming, Balance. Code and Description stand still when the list moves sideways. The unit and the first affected start stand small under the description.
- Widths: with the menu open at 1440 the two fixed columns and three whole months are in sight, up to −9,999,999.
- Views: Runs short (first), Waits for a delivery, To check, All, Not requested.
- What to do stands in the panel and in a filter, not in a column.
- It has no switch: it is released together with T101 and T102, with a trial on a temporary copy, a reader who did not build it, S01 to S24, and the version to go back to.

## Calls
What stands in every list and in the panel of a material (`MaterialHead` in `frontend/src/api/materials.ts`): `{n, code, uom, name, conditions, actions: [{kind, qty}], shortFrom, waiting, onHand, held, opening, older, first}`. `opening` is what can be used; `older`: how much of the first month's demand is from before it; `first`: the earliest start that is affected; `waiting`: how many orders are. What is not known is null.
`GET /api/materials?revision=&months=` → `{revision, months, rows}`: each row has besides `category`, `credit` (the open quantity of the late deliveries, counted in the first month), and for every month `demand`, `incoming`, `balances`, `fromStock` (what its orders have from stock), `gaps` (what they still miss at its end) and `hangs` (enough only if a late delivery still comes).
`GET /api/materials/N?revision=&months=` → the same head with `{fault, unread, control, received, lowest, disputed, months: […], olderDemand: [{month, demand, left}], needs: […], laterNeeds, receipts: […]}`: `olderDemand` names the older demand by its month; `receipts` has for each delivery the transfer and the row, its orders with their quantities, and `used`, `later` and `spare`, which add up to what is open.
`GET /api/materials/idle?q=&revision=` → `{revision, total, rows: [{code, uom, name, onHand, held}]}`: what is in stock and nobody asks for, apart from every total. `total` is all that fit, `rows` the first 200 by code. 409 `steps_pending` and `steps_never` as T053.
`POST /api/materials.xlsx {revision, months, rows, shown}`: `rows` are the `n` of the screen, in their order; `Nexus Material Explorer DAY.xlsx` with the sheets “Data” and “Report Notes”.

## Done when
- Under the demand of the first month stands how much of it is older, smaller and amber, with a legend and a name for a screen reader; in the panel by its month: “Overdue November 2026” (C33, C34). With October 30 and November 80 open, 60 coming in December and 50 in January: December covers 30 and 30, January the last 50, still named November (A42).
- Zero is 0, and what is not known is a dash.
- A press on a Demand, an Incoming or a Balance opens what makes exactly that figure, and it adds up.
- A long description is cut in the row and whole in the panel and on hover. Code and description have a copy button that opens nothing.
- The search finds part of a code, a name or a category.
- A material that is in stock and nobody asks for can be found, is marked “Not requested”, and is in no total (p17).
- “Goes to 3 orders” opens the three, each with its quantity; they add up to what the delivery gives (p17). Each delivery names its transfer and the row of the file (p18).
- The earliest start that is affected stands in the row and in the Excel file (p18, p20).
- The panel and the Excel file say “Overdue Incoming — Delivery Date Unconfirmed” with the day it was due and the days it is late (C24); no page says “No new date” any more.
- The sheets of the Excel file are called “Data” and “Report Notes” (p20); its button is green and stands at the right end of the top bar as on every page (p18), with the rows of the screen.
- No figure is cut and no column shows half of one, with 3, 6 and 12 months, at 1280 and 1440, menu open and closed.
- Every figure that stood there before is the same.

## Test
- `test_t072_…` in the new file `backend/tests/test_material_book.py`; `frontend/src/pages/materials-book.test.tsx`; the browser test looks at the two fixed columns and the widths.
- Row 15 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
The server side, 24 December 2026, by the newer agreement that puts Material Explorer, Material Plan and Shortage Analysis in the place of the one page (p17, p18).

- `GET /api/materials` serves the Explorer and the list of the Plan: month by month demand, incoming, balance, allocated stock and monthly shortage; on hand, hold, what is older in the first month, the open quantity of late deliveries, the first affected Start. `GET /api/materials/<n>` serves the panel and the Plan of one material, so the Plan has no address of its own.
- `GET /api/materials/idle?q=` finds what is in stock and nobody asks for, 200 at a time, apart from every total. It answers `steps_pending` as the orders do.
- `GET /api/shortages` has one row for each code and unit. The server knows no filter by group or SEC item: it says who asks, and the page chooses rows.
- `POST /api/shortages.xlsx` and `/api/materials.xlsx` give the same file, that of page 20, each under the name of its page.
- `olderDemand` of the panel is the demand from before under its own month, with what of it is still open at the end of each month (A42). The orders of a delivery are those of the period; `used`, `later` and `spare` add up to what is open.
- The real answers for the pages stand in `frontend/src/made/materials.ts`, written by `backend/tests/test_material_book.py`.

The page, 24 December 2026.

- Columns, widths and views as above. Each head names its figure and its month in two lines, in place of the row of months over them in drawing 07: so the month is known also when the list has moved, in “Columns” and to who hears it. Short from, Affected orders, Unit and Usable wait in “Columns”.
- `useWholeColumns` (`whole.ts`, since 25 December 2026 `useEdge` in `edge.ts`) knows any number of columns that stand still. Beside a panel on a narrow screen two would leave no room for the figures: then the description moves with them.
- The list says besides `dated` (the part of the incoming that has a day) and `disputed`: “Verify Supply” is said only where two totals differ (p14), and “Data Issue”, as in the Excel file, where something cannot be read. The filter has the five names of page 14.
- A press on a figure writes `part=demand:2026-12-01` into the address, and the panel begins with its sum and with the orders or deliveries in it.
- “Not requested” reads `/api/materials/idle`. The server writes no Excel file of it, so Export is not there.
- On a phone the description moves too, and the copy buttons stand in the panel alone, as large as a thumb needs them.
- The search finds code and name. By category: T097.
- The words of the page are in `words/materials.ts`; its actions are those of `words/buying.ts`.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
