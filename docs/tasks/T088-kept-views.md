# T088 · Kept views
State: planned. After: T084, T063. Feature: P047. Rules: R047. Batch: 3.
Release: 4. Book: p3, p19, p23.

## What
Columns, their order and width, filters, grouping, periods and order of rows, kept by name for the person who made them.

## Why now
Today a view is kept in one browser and is gone in the next.

## How
`planning/kept.py`, `frontend/src/kept.ts`, one part for Material Explorer, MO Readiness, Procurement and Reports, on the state of `DataTable`. What is kept in the browser today is taken over once. One view of a page can be the one it opens with.

## Calls
`GET /api/views?page=` · `POST /api/views {page, name, state, version}` · `POST /api/views/open {page, id, version}`, which makes it the one the page opens with, or none when `id` is empty · `POST /api/views/delete {id, version}`. A view of somebody else is 404.

## Done when
- A kept view opens on the newest plan, never on the day it was made (p19).
- Signed in on another computer: the same views.
- A column that no longer exists is left out and the page says so; the rest works.
- A category or supplier that is not in the new plan stays as a filter that is seen, with no rows.
- One view of a page is the one it opens with: choosing another ends the first, deleting it leaves none.
- Two windows change one view: the second is told.

## Test
- `test_t088_…` in the new file `backend/tests/test_kept.py`; `frontend/src/kept.test.tsx`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
On 25 December 2026: `planning/kept.py`; `KeptViews.tsx`, `kept.ts`, `words/kept.ts`. No table changed: `KeptView` is there since T082.
- The button “Views” stands on Material Explorer, Material Plan, MO Readiness, Shortage Analysis, Procurement and each report. The button of the table itself, which kept views in one browser, is hidden on these pages. Procurement has no table that can be set up, so its views hold its filters and months only.
- What a browser had kept is taken over the first time that somebody signed in opens the page there, and then taken out of the browser. On a computer that several people use, it goes to the first of them.
- A view is checked by the page when it is read. A column that is gone is left out and the page says which; a category or supplier that the plan does not have stays as a filter in sight, with no rows.
- The view that opens the page is used only when the address holds no choice: never over a link with choices, nor over the page that Back returns to.
- A name has 60 letters at most and is there once for a person and a page, whatever its capitals and spaces; 30 views on a page; what a view may hold is a list of names for each page, and the server refuses the rest.
- That a name is there once, and that one view at most opens the page, is held by a lock on the person's row while it is written, not by the database.
- Everybody who can sign in may keep views. Nothing of it stands in `Event`: it is nobody else's.

Run: `test_kept.py`, `kept.test.tsx` (34), `e2e/reports.spec.ts`. “Another computer” is a second session in the test.

## Review
