# T103 · The day of the files and the plan on every page, the menu, and what the app opens on
State: done. After: T059. Feature: P011, P034. Rules: none of its own. Batch: 2.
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
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
24 December 2026, with the joining of the branches of this piece.
- `PlanLine` in `parts.tsx` is the line. `Top` holds it, so every page that has a `Top` has it; on Data it stands at the head of “The plan in use”, without the way to the upload, which is that page. It is seen at once, since Materials and Data are released: it takes the place of “Data from 16 Dec, 6 days old”. The days are said when they are more than four. The line is longer than the one before, so the filters of Material Explorer moved into the bar of the table, where every other page has them.
- `PAGES` in `App.tsx` is the one list of pages in the order of page 18. `addresses.ts` says which switch each waits for (`BEHIND`), makes every link (`to`), and knows the addresses of before (`MOVED`): `/buying` leads to `/procurement` and `/today` to `/overview`, with what was chosen in them. `/materials` stays. Reports is not in the list before T090.
- The menu says the whole names also when it is narrow, in two lines where they need them.
- The page to open on is Overview when its switch is on and there is a plan, else Material Explorer. Whoever comes with an address and signs in gets that page.
- Material Plan and Shortage Analysis have switches of their own, `plan` and `shortages`, and a placeholder each.
- With T064: the app opens on the finished Overview after signing in, tried in a browser and in `overview.test.tsx`.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
