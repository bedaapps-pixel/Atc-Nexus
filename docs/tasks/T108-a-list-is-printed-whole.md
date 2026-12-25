# T108 · A list is printed whole
State: done. After: T059. Feature: P033. Rules: none of its own. Batch: 2.
Release: with pieces 2 and 3.

## What
On paper a list has every row, not only those that were in sight; it lies on its side and says at its head which page it is, the day of the files and the filters.

## Why now
A printed list held some of its rows with the number of all of them beneath. Whoever takes it to the store orders too little.

## How
`hadi-ui` 0.17.6, `Top` in `frontend/src/parts.tsx`, the last lines of `frontend/src/app.css`.

## Done when
- Every row of the list is on the paper, with the head of the table on each sheet.
- The page, the day of the files and the filters stand on the paper.
- Nothing on the screen moves.

## Test
- `frontend/e2e/nexus.spec.ts`, “On paper every row stands”.

## Checked by
ok: read with the joined program by a separate agent.

## Questions
None.

## Built
As described, in c07dd0b and after the review. How small a list is drawn is measured when it is printed (`Paper` in `parts.tsx`): as a rule at 62 in 100, with more columns as small as they need, and at 32 at the least; what does not fit then is said at the head of the sheet. Twelve months of Material Explorer are small letters on A4. A list of thousands of rows takes the browser some memory and time; the Excel file is the better way for it.

## Review
ok: a separate agent who built none of it printed every page of the small and the large sample, light, dark and from a phone, 25 December 2026: the rows on paper are those of the lists. It had to change in three points, repaired since: Procurement has its headings on every sheet, twelve months fit beside each other, and the head line says the view and the filters.
