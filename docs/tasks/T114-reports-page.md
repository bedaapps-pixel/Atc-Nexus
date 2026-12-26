# T114 · The Reports page: eight, one opened, views kept
State: done. After: T110, T088, T090. Feature: P051, P047. Rules: R047, R048. Batch: 4.
Release: own, the eight reports (T115). Book: p3, p18 (visual contract), p19; I10.

## What
The page Reports with the list of the eight, and one report opened: kept views as tabs, the period, one filter, a group, the green Excel button, “Keep this view”. Drawing: `docs/shots/plan-4/01` to `03`, `12`.

## Why now
With three reports a choice at the top is enough (T090). With eight, a person first needs to see what each is for.

## How
- `ReportsView.tsx` of T090 becomes the opened report, at `/reports/{id}`; new is the list at `/reports`: name, one row is, for whom, on which page its figures stand, rows now, views, last taken by oneself.
- The columns come from the server with the answer, so a new report needs no page of its own. Requirements asks for its rows by 200.
- Kept views: T088, with the report as their page. The two ready-made views of T113 and those of one's own stand in the same strip; one's own can be renamed and deleted.
- Built on made-up answers beside T111 to T113.
- “Give a task” in the opened report comes with T123 and is not shown before.

## Done when
- What stands on the page is what is in the file: the same rows, columns, order and groups.
- Taking last week's report again: three presses from the menu (Reports, the view in the list, Export).
- A view kept on Monday opens on Thursday's plan, also on another computer (p19).
- The page says of which day the files are and which plan it is; so does the file.
- Whoever may not take files sees no Export (from T117 on; until then everyone may, as today).
- 1440, 1280 and 390 wide, light and dark, by keyboard; no page moves sideways.

## Test
- `frontend/src/pages/reports.test.tsx`; the browser test `eight reports`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built
- `/reports` is the list (`pages/ReportsView.tsx`): for each of the eight what a row is, for whom, on which page its figures stand, its rows now, its views, and when whoever is signed in took its file last. On a phone each is a card.
- `/reports/{id}` is one of them, opened (`pages/ReportView.tsx`, that of T090): the way back, the choice of another report, and its views in one strip: all rows, the ready-made ones, and one's own, also those kept under a ready-made view. An address of before (`/reports?report=…`) leads on with all that is in it; a name that is none leads to the list.
- A choice in place of eight tabs: seven were too wide for 1440 beside the line of the plan. The period goes along to the next report, the filters do not; Back leads to the one before, and the focus stays on what was pressed.
- One's own view can be renamed in the box “Keep this view”, on every page that has kept views; a name that another view has is refused. A link to a view is `?kept=` with its number: it is replaced by what the view holds, and whoever does not have that view gets the report as it is.
- Requirements comes in parts of 200, and a kept view, its sort and Back go on working there: Back finds the same part.
- “Give a task” is not shown. Without the right to take files there is no Export (R053), which T117 brought already.

Other than the drawing: “Last taken” says one's own day and nobody's name, as the task has it; one's own views carry no number, since it would have to be worked out for each; the first month can be chosen too (T106).

Last week's report is three presses: Reports, the view in the list, Export.

Looked at: every report at 1440, 1423, 1280 and 390 wide, light and dark, on a made-up plan of the plant's size, and Requirements on paper. No page moves sideways; Monthly shortages alone is wider than the screen and moves in its own box, as Shortage Analysis does.

Run: `frontend/src/pages/reports.test.tsx`, `frontend/src/kept.test.tsx`; in the browser `eight reports`, `a kept report`, one by keyboard, the letters of Windows; `test_kept.py`, `test_t114_…`. Not run: a phone in the hand, and a kept view on two real computers (two sessions are tried in `test_kept.py`).

## Review
ok: read and tried by a separate agent who built none of it, 25 December 2026: every figure worked out again on 110 random plans and one of the plant's size, no difference. What it found (a tab of the version before, a cut year) is repaired. Not opened in Excel on Windows.
