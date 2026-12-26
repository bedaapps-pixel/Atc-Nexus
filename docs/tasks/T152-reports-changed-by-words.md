# T152 · The reports changed by words
State: done. After: T114, T132, T151. Feature: P066. Rules: R092, R048.
Release: joint, with T151. A second one brings what is under “Left for the next release”.

## What
- Ask AI changes a report on the page, step by step, before the eyes of the person: its name, columns, heads, order, headings, rows, up to four figures and four charts over the table, colours of rows and cells, bars in a column.
- It takes a report off the person's list and brings it back.
- Over the report stands who changed it, with Undo and “Original”. The Excel file looks as the page does.

## Why now
The owner asked for it on 26 December 2026 and agreed to the plan and the pictures the same evening: two releases, nothing deleted for good, no figure that is guessed.

## How
- `backend/team/my_reports.py`: what is kept for each person, in one row of a new table (`team/0009`), and the three ways back. The version before does not know the table, and nothing hangs on it.
- `backend/ai/report_look.py`: the set-up read over the rows that Nexus has. The figures and charts of all rows come with the report; `POST /api/reports/{id}/over` works out those of the rows that a search or a filter leaves.
- `backend/ai/report_changes.py`: the tools `report_setup` and `change_report`. The whole request is tried on a copy, becomes steps of the run (T132, `steps.py`), and is carried out one by one by `POST /api/ai/look`. `ai.md`, “Reports, by words”.
- `backend/ai/report_excel.py`: colours in the cells, bars and charts of Excel's own, and what they mean in the notes.
- `frontend/src/my-reports.ts`: how the reports of this person stand, as this window knows it. `pages/ReportLook.tsx`: the strip, the figures and charts, the bars.
- A step says what it does and not what stands there by then (`became`), so an older request that is run again leaves alone what came after it. Undo puts back only what its request had touched: how the report looks, its place in the list, or both.
- Requirements is given out in parts, so it gets columns, colours and an order, and neither figures nor bars.

## Done when
- Every figure, colour and bar is the one of the rows that are seen, on the page and in the file.
- A report that nobody changed is to the letter the one of before.
- A press in a window that has not heard of a change does nothing and shows how things stand.
- Whoever loses the right to the assistant still has Undo, Original and Bring back.
- On a phone and in a low window the table keeps its height, and nothing lies over anything.

## Test
`backend/tests/test_report_look.py`, `test_ai_report_changes.py`, `test_report_answers.py`; `frontend/src/run/reports.test.tsx`; `frontend/e2e/my-reports.spec.ts`.

## Left for the next release
A report built from nothing, one deleted and built again in one request, “For everyone” by a press of a Super Admin, and figures and charts over Requirements.
