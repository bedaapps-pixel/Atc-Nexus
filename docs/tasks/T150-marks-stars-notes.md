# T150 · What changed, stars and notes
State: done. After: T127. Feature: P062, P063, P064. Rules: R071, R072, R073.
Release: joint, fifth batch.

## What
- A mark beside each order and material that stands better, worse or is new since the plan before, with what it was and what it is. A filter, and the count at the foot.
- A star for each person, a page “Following”, and one notice when a new plan changed some of it. Over ticked rows one press puts it on all of them.
- Notes of the team on an order or a material, seen by everybody.

## Why now
The owner said yes to it on 25 December 2026, after seeing the list of what would make Nexus easier. The look was agreed from pictures on 26 December.

## How
`planning/changes.py` is the one place that says what changed. `team/follows.py`, `team/remarks.py` and `team/marks.py` answer the pages; `team/changed.py` writes the notice when a plan is published or brought back. `frontend/src/Marks.tsx` has everything that stands in a row or a panel, and `pages/FollowingView.tsx` the page. Two new tables, `team/0008`; the version before does not know them, and nothing hangs on them. It leaves out a notice of a kind that it does not know, and a page that was opened before this version gets one that it can read.

## Done when
- No figure, state or order of rows is another one than before.
- An excluded material is in no mark, count, star, note, notice or Excel file.
- A press that is sent twice counts once, and one that is refused leaves the page as it was.
- Whoever only reads has stars and reads the notes, and writes none.

## Test
- `backend/tests/test_marks.py`, `test_rights.py`, `test_nowhere.py`, `test_team_tables.py`.
- `frontend/src/pages/marks.test.tsx`, `frontend/e2e/marks.spec.ts`, `frontend/e2e/fills.spec.ts`.
