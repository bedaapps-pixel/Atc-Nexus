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
As described, in c07dd0b. A list of thousands of rows takes the browser some memory and time; the Excel file is the better way for it.

## Review
@PRINT@
