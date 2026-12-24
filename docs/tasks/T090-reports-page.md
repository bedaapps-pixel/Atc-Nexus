# T090 · The Reports page
State: planned. After: T088, T089. Feature: P048, P049. Rules: R047, R048. Batch: 3.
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

## Review
