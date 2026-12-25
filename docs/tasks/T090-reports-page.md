# T090 · The Reports page
State: done. After: T088, T089. Feature: P048, P049. Rules: R047, R048. Batch: 3.
Release: 4. Book: p18 (visual contract), p19; I10.

## What
One page, three reports, each with its kept views, grouping, period, preview and Excel file (drawings 04, 05, 06 and 09).

## Why now
What is sent to others is chosen once and is right every time.

## How
`frontend/src/pages/ReportsView.tsx`, `words/reports.ts`. The preview is the table itself.

## Done when
- What stands on the page is what is in the file: the same rows, columns and order.
- Choosing a kept view, then Export: two presses.
- A row opens its material, supplier or order, and back returns to the same place (p18).
- Light, dark, 1280, 1920 and 390 wide, by keyboard.

## Test
- `frontend/src/pages/reports.test.tsx`; the browser test `a kept report`; the file opened in Excel by a person.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
To Hadi: rows under a heading for each group in `DataTable`. Until then the column of the group stands first and the rows are sorted by it.

## Built
On 25 December 2026, behind the switch `reports`, which is on: `ReportsView.tsx`, `words/reports.ts`, the address `/reports?report=…`, in the menu after Procurement.
- One page with a tab for each report, and each report with its own kept views. A further report needs no change here.
- `DataTable` has headings for groups by now, so the question above is answered: each group stands under a heading with how many rows it has, never a sum. A report opens under its first group; “Not grouped” stands in the address as `by=-`.
- Choosing a kept view and Export are the two presses. The file has the rows, columns and order of the table.
- A row opens its material, supplier or order on that thing's own page, and Back returns to the row.
- Every filter stands in the address. What of a filter the plan does not have stays in sight, with no rows.
- With a product group or SEC item in To buy and Late, the page says “Plant-wide quantities”.
- After the first check, 25 December: choosing another report takes every filter of the one before out of the address, also one that was put there a moment ago. The small letters under a cell are found by the search.

Run: `reports.test.tsx` (18), `e2e/reports.spec.ts` (22: 1440, 1280 and 390, light and dark, in our letters and in wider ones, with axe and by keyboard; `a kept report` is the one the paper names). Looked at with a plan of the plant's size in a real Nexus, whose own browser tests passed as well (24). Not done: a person opening the file in Excel.

Repaired on the way: in Material Explorer a date breaks no more inside “needed 16 Jan 2027”; what App says when a page did not load no longer promises that files chosen on Data and not sent yet are safe.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. It had to change (filters of the report before); repaired in a4aadff, read again at afee7eb and at 2e2eca0.
