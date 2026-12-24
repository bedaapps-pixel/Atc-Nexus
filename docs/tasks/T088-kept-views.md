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

## Review
