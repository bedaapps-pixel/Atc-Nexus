# T103 · The day of the files and the plan on every page, the menu, and what the app opens on
State: planned. After: T059. Feature: P011, P034. Rules: none of its own. Batch: 2.
Release: 1; opening on Overview with 3. Book: p17, p18 (navigation).

## What
On every page one quiet line: “Files of 16 Dec 2026 · plan 12”. The menu in one order, with the names of the book. After signing in the app opens on Overview.

## Why now
Every page of this piece shows figures of one plan. Which one it is has to be readable without a press.

## How
`frontend/src/App.tsx`, `parts.tsx` (`Top`), `switches.ts`, `addresses.ts`.
- The line stands in the top line of the page, left of Export; on a phone under the filters. It takes the place of the age of the data, and says that too: after four days it is amber and adds the days, with the way to the upload (P011).
- The menu: Overview, Material Explorer, Material Plan, MO Readiness, Shortage Analysis, Procurement, Reports, Data. A page that is off is not in it (T059). Reports stays off until piece 3; Settings comes with piece 3.
- The page to open on is Overview once it is on, before that Material Explorer. The address of a page still opens that page.
- `/materials` and every address of before keep working, with what was chosen in them.

## Done when
- The line stands on every page, also on Data, with the day of the files in use and the revision; after a publication it changes without a new load.
- Without a plan it is not there, and the page leads to the upload.
- With all pages on, the menu has the names and the order above; with some off, the others keep their order.
- After signing in: Overview when it is on; with an address asked for before signing in, that page.
- A saved address of the Materials page opens Material Explorer with the same view, months and panel.
- The line moves nothing when it arrives late (S07), is read by a screen reader, and is whole at 1280, 1440 and 390 beside the longest views.
- No page has a word for the program other than Nexus.

## Test
- `frontend/src/parts.test.tsx`; the browser test in `frontend/e2e/parts.spec.ts`.
- Row 18 of piece 2 in `docs/tests.md`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built

## Review
