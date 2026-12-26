# T088 · Kept views
State: done. After: T084, T063. Feature: P047. Rules: R047. Batch: 3.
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
- What a browser had kept before the server did is copied: whoever signs in there gets a copy of their own, once. See “A browser that several people use”.
- A view is checked by the page when it is read. A column that is gone is left out and the page says which; a category or supplier that the plan does not have stays as a filter in sight, with no rows.
- The view that opens the page is used only when the address holds no choice: never over a link with choices, nor over the page that Back returns to.
- A name has 60 letters at most and is there once for a person and a page, whatever its capitals and spaces; 30 views on a page; what a view may hold is a list of names for each page, and the server refuses the rest.
- That a name is there once, and that one view at most opens the page, is held by a lock on the person's row while it is written, not by the database.
- Everybody who can sign in may keep views. Nothing of it stands in `Event`: it is nobody else's.

### Repaired after an independent reader, 25 December 2026

- **A browser that several people use.** What the version before kept in a browser was seen by everybody who opened Nexus there, and nobody knows whose it was. So each person who signs in there gets a copy of all of it, and from then on a copy is theirs alone: “Only you see yours” is true of the list. The browser's own is not touched, so the version before still has it after a way back. Which ones somebody has is remembered in the browser by the number of the person (`/api/me` says it now), with what was in them: a view that was deleted on the server does not come back, and one that was changed in the version before comes as a new one. A second browser with views of its own brings its own once.
- What does not arrive (no answer, a fault, the version before, 30 views already) is said in the box with the words of the server, and is tried again each time the box is opened; “Leave them out” ends that. A browser that can remember nothing takes nothing over. Two windows at once: the second meets the same view under the same name, and counts it as there.
- Columns that are gone are left out quietly while taking over. Elsewhere one is named only when its heading is known; otherwise “a column that is not there any more”.
- Two windows with one view: “changed” and “Keep the changes” compare with the view as this window chose it. Did another window change it, the box says so before anything is kept, with “Show it as it is now”, “Keep what you see in its place” and a new name. That a view opens the page is no change of it.
- The step in the history of the browser holds which view is on, what it held, and how its table stands: Back and a reload find the name, the sort and “Keep the changes”, also after a reload elsewhere. It is read only for the person who was signed in. (As written here first it did not hold after a reload: see “Repaired before the release”.)
- While a view is on, its columns are lent to the table; the person's own are not written over, and come back with “Without a view”, on every opening without one, and for a new view that starts from them. When the view in use is deleted the page stays as it is seen, so that it can be kept under another name.
- The list stands by name with 2 before 10, says how many there are, shows a shade where there is more, and begins at the one in use. The focus stays in it after deleting. A name that is cut is read whole on hover and by a screen reader. Beside the house stands “Open with it” or “Opens the page”.
- A view with a range that the plan in use does not have (T106) opens without its period, and the page says which one it was and which months the plan has.
- Not done: a view has no “Rename”; and the notice repeats the name of the view when several things of it are gone.

Run on 25 December for the repairs: `kept.test.tsx` (62), all page tests (730), `test_kept.py` and `test_server.py`, the browser specs of the six pages; the box on about 4,800 orders at 1440, 1280 and 390, light and dark, with 30 views.

Run before: `test_kept.py`, `kept.test.tsx` (34), `e2e/reports.spec.ts`. “Another computer” is a second session in the test.

### Repaired before the release, 25 December 2026

- **What was changed beside a view was gone after a reload.** Its state was written into the step of the history when the page went (`pagehide`), and Chromium takes no new state for a step by then: a hidden column, a sort and a width were lost, and nothing said so. The page test had not shown it, since jsdom takes it. Now it is written right after each change, with half a second between two of them while a width is pulled (Safari refuses more than a hundred in half a minute), and at once before a press that may lead to another page. Left: whoever changes something twice and goes Back with the button of the browser within that half second finds the first of the two after a later reload.
- **One damaged view of the browser held up all after it.** Those that cannot be read, by the page or by the server, are passed over and named; “Leave them out” ends the note. Only what the next one would hear too (no answer, no room, not signed in) ends the round.
- A period in a view that is no month, or no number of months, is called “a period that cannot be read”.

Run: `kept.test.tsx` (67), `e2e/reports.spec.ts` with two new tests in Chromium: a hidden column and a sort over “Data, reload, Back” and over a reload; sixty moves of a width write less than twelve states.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. It had to change; repaired in 5c87e1d and a4aadff. The reader of the repairs found one thing left, a step in the history of the browser; repaired in 3fb81a5 and b13f45d, and read again at 2e2eca0.
