# T102 · Shortage Analysis
State: done. After: T055, T072. Feature: P039. Rules: R010, R011, R012, R014, R015, R019, R033, R035. Batch: 2.
Release: own (Materials). Book: C5, C13, C14, C15, C46, A9; p11, p14, p18 (Shortage Analysis), p20.

## What
One row for each code and unit that needs something: what is there, what is asked, what comes, what is missing, and which quantity by which action (drawing 09 of `docs/shots/plan-2-book/`). Its Excel file is that of page 20.

## Why now
Procurement is read by supplier and by delivery line. This page says for a material how much in all.

## How
`planning/store.py`, one line in `nexus/urls.py`, new file `frontend/src/pages/ShortageView.tsx`, a switch of its own. The quantities by action are those of `engine/advice.py`, as in Procurement and on Overview; none is worked out here.
- Row: code, description with unit, category, usable opening, demand of the period, receipts, shortage, closing balance, the quantity of each action, earliest affected start, affected orders.
- Filters: period, component category, product group, SEC item, action.

## Calls
`GET /api/shortages?revision=&months=` → `{revision, months, asks: [{group, sec}], rows}`. A row is the head of T072 with `{category, demand, incoming, credit, shortage, closing, asks}`: `demand`, `incoming` and `shortage` over all the months (`shortage` is the monthly gaps added up), `closing` at the end of the last one, `credit` the part of the incoming that is late and has no day. `actions` are those of the head, `check` too, and are named by `ActionKind`: `buy`, `advance`, `confirm`, `hold`. `asks` of a row says who asks for it, by the place in the list of all: the page chooses rows with it, the server knows no filter.
`POST /api/shortages.xlsx {revision, months, rows, shown}`: the same file as `/api/materials.xlsx`, called `Nexus Shortage Analysis DAY.xlsx`. Refusals: `stale` and what every address has; it does not wait for the steps.

## Done when
- One code in two units is two rows, and quantities of different units are never added up (p20).
- Shortage is the monthly gaps added up, not the balances: a balance is carried on and would count twice (p11). The page says so.
- Each quantity by action is the one of Procurement for that material, and the pairs of each action are as many as on Overview.
- A product group or a SEC item changes which rows are there and no quantity in them, and the page says “Plant-wide quantities” (p18).
- The rows stand by affected orders, then by the earliest need (R035).
- The file has the sheets “Data” and “Report Notes”, begins with the columns of page 20 month by month, then those of this page; it has the rows of the screen and names the filters.
- A material with a fault stands with dashes and “Check data”; one whose totals differ has no quantity to buy or to expedite.
- With 1,700 materials the answer takes less than 1.5 seconds.
- Empty, loading, failed and old plan each have their words. At 1440 with the menu open every column is in sight.

## Test
- `test_t102_…` in `backend/tests/test_material_book.py`, each quantity held against `/api/buying` and `/api/materials`; the file read back with openpyxl.
- `frontend/src/pages/shortage.test.tsx`; row 17 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
The server side with T072: `store.shortages` and the file. The page on 24 December 2026, behind the switch `shortages`, at `/shortages`: `frontend/src/pages/ShortageView.tsx`, `words/shortages.ts`.

Chosen, and where it differs from “Calls”:
- `actions` of a row are named and counted as in Procurement (`purchase`, `expedite`, `late`, `hold`, `verify`), and `data` for what has to be put right in the files. `store.to_do` makes them, for the page and for the file. So a late delivery that nobody needs is 0 and not empty, and one of a material with a fault is named, with an unknown quantity.
- Added to the answer: `fault` of a row, and `lateUnasked`, the materials with a late delivery that no open order asks for. They have no row here; the page says how many Procurement has. With them the pairs of each action are as many as on Overview.
- The rows come from the server in the order of R035.
- The page shows the materials that need something; one that has enough is looked up in Material Explorer.
- A press on a row opens Material Plan as in the drawing, and the panel in Material Explorer while the switch `plan` is off (`to.short`). Back finds the list with its filters.
- An order has to have both the product group and the SEC item that are chosen.
- The file, here and of Material Explorer, has four more columns after the months: demand, incoming and shortage of the period, and the closing balance. “Late Delivery” and “QC Hold Review” say 0 where the page does.

“Orders” counts as Material Explorer does: also the orders that a difference of the two totals or a fault puts under Data Issue. Overview's critical materials and Procurement count the same way: one material, one number.

Run: `test_t102_…`, `test_r035_…` and `test_p20_the_file_of_the_shortage_analysis_…` in `backend/tests/test_material_book.py` (150 made-up plans, each period of the page, all twelve months for every tenth); `frontend/src/pages/shortage.test.tsx`; `frontend/e2e/shortages.spec.ts` with 1,684 materials. The answer for these took 0.6 seconds for six months, 0.7 for twelve. Not run: desktop Excel.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
