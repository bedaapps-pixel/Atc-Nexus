# T122 · The Tasks page
State: planned. After: T121. Feature: P053. Rules: R058 to R061, R064. Batch: 4.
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

## Review
