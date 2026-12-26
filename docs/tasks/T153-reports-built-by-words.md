# T153 · Reports built by words, and shown to everyone
State: done. After: T152. Feature: P067. Rules: R093, R048.
Release: alone, the second of the two that the owner agreed to on 26 December 2026.

## What
- Ask AI builds a report from nothing, step by step before the eyes of the person: which rows, put together or not, its columns, order, figures, charts, colours and bars. “New report” over the list begins the sentence.
- One request takes a report off the list and builds another one in its place.
- Over a report that was built a figure or a chart can count another table.
- A Super Admin shows a report to everyone as they have it, takes it back, and takes a report off the list of everyone and back.
- Requirements has figures and charts.

## Why now
It is the second half of the plan that the owner agreed to on the evening of 26 December 2026: nothing deleted for good, “For everyone” by the press of a Super Admin alone, no figure that is guessed.

## How
- `backend/ai/report_new.py`: a kept question becomes a `Report` of the same frame as the eight (`planning/reports/frame.py`), so the page, the file, the views, the tasks and the assistant's own steps take it like any other. Its id begins with `own-`.
- `backend/ai/report_changes.py`: `build`. It is tried whole on a copy; what is taken off comes last when something is built.
- `backend/ai/report_look.py`: figures and charts over another table, and over a long report. `look.over` stays empty for a long one, so a page of the version before shows nothing there; the page of today reads `later` and asks for them.
- `backend/team/my_reports.py`: `State`, the reports of a person with those of everyone beneath. `team/0010` adds a column with a default in the database and the one row that counts for everyone. The version before runs on both.
- `frontend/src/pages/ReportsView.tsx`, `ReportView.tsx`, `ReportLook.tsx`: the list, the page and the strip. `ask.ts`, `begins`: words that a page puts in the box of Ask AI.
- A tab of the version before does not know the step `build`: it says that the answer is of a later version and carries nothing out.

## Done when
- Every row of a report that was built is the one that its page gives, counted another way in the tests.
- Whoever stops the steps half way has the old report or the new one, and never neither.
- What somebody built is seen by nobody else before “For everyone”, not by its address, a task or a view either.
- No step of the assistant presses what counts for everyone, and nobody without the right `accounts` can.
- A page of the version before works on the new tables and the new answers.

## Test
`backend/tests/test_ai_report_new.py`, `test_report_answers.py`, `test_rights.py`, `test_activity.py`; `frontend/src/run/built.test.tsx`; `frontend/e2e/my-reports.spec.ts`.
