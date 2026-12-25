# T122 · The Tasks page
State: done. After: T121. Feature: P053. Rules: R058 to R061, R064. Batch: 4.
Release: own, the team (T127). Book: p18 (visual contract), p22 (My Tasks, Team Tasks, Completed, detail).

## What
My tasks, Team tasks, Completed, and one task opened. Drawing: `docs/shots/plan-4/04`, `05`, phone `13`.

## Why now
It can be drawn on made-up answers as soon as the calls of T121 are agreed.

## How
- `frontend/src/pages/TasksView.tsx`, `TaskPanel.tsx`, `GiveTask.tsx`, `words/tasks.ts`; the address holds the view, the filter and the open task.
- The list: task, about, pending with, pending days, days in all, wanted by, last update, status. The longest with one person first; a day that has passed in the colour of a warning.
- The panel: words, both clocks, what it is about then and now, history signed and dated, a box to write. Complete and Hand over stand there only for whoever may.
- The menu shows how many are mine.
- A page that is open learns of changes with the question of the minute, and says so before it draws again (p22, visible refresh notice). What somebody is typing stays.

## Done when
- All six columns p22 names are in sight at 1440, and on a phone in a card.
- Giving a task: three things to fill in at most, two of them needed.
- A comment that was added cannot be changed; the box says so before one writes.
- Two windows: the second hand-over is told that the first was quicker, and by whom.
- Empty, loading, no match, no connection; light, dark, 390, by keyboard.

## Test
- `frontend/src/pages/tasks.test.tsx`; the browser test `a task from hand to hand`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built
`frontend/src/pages/TasksView.tsx`, `TaskPanel.tsx`, `GiveTask.tsx` (giving, handing over, changing the words), `words/tasks.ts`, `press.ts`; behind the switch `team`. In `App.tsx`: the entry in the menu with the number of mine, its page, and the question of the minute.

- **The address:** `/tasks?view=team|done&q=&who=&open=`; `to.tasks()` makes it, and `to.about()` the way to what a task is about. A delivery opens the panel of its material.
- **The question of the minute** asks with `?team=1` only where the team is switched on. Without it the server looks up nothing of the team, so until the release it costs less than before. The page also asks once when it opens, so that the number is in the menu at once.
- **Somebody changed something:** `touched` is later than all that this page knows or did itself. It says so, then reads again. The words that are being written stay, also when another task is opened meanwhile.
- **Somebody was quicker:** the form closes, the panel says who did what, and shows the task as it is now.
- **Chosen:** three things to fill in; more words wait behind a fold. Completing asks once more, since nobody can open a task again; the drawing does not have that. A press after a lost connection sends the same key, so it gives no second task and writes no second line.
- **Differs from the drawing:** the list does not say “Now: Ready Now” under what a task is about. The list asks nothing of the plan (T121), so that it opens at once; the panel says it.
- The server gives a hundred at a time; the foot says how many there are and has “Show more”. Nothing is sorted from the heads.
- The page is there before the first plan too.

Run: `tasks.test.tsx` (15), `tasks.spec.ts` (9) in Chromium at 1440, 1280 and 390, light and dark, in the width of the letters of Windows and in wider ones, WCAG 2.2 AA, by keyboard.

## Review
ok: read and tried by separate agents who built none of it, 25 December 2026: every address with every kind of account, two people at once, the accounts of before; and the pages walked as each person at 1440, 1280 and 390. One fault stopped the release (a new password written over in the same second); it is repaired and was tried again. Noted for later: names that look alike, no hourly limit on changes of a task, no way back to an earlier plan for an Engineer who published.
