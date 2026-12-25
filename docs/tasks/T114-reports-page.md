# T114 · The Reports page: eight, one opened, views kept
State: planned. After: T110, T088, T090. Feature: P051, P047. Rules: R047, R048. Batch: 4.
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

## Review
