# T123 · A task from an order, a material, a supplier, a delivery, a report
State: done. After: T122, T114. Feature: P053. Rules: R061. Batch: 4.
Release: own, the team (T127). Book: p13, p18 (one panel), p22.

## What
“Give a task” where the question arises, and in the same place what is already open about it. Drawing: `docs/shots/plan-4/14`.

## Why now
A task that has to be described from memory on another page is not given.

## How
- One part, `TasksAbout.tsx`, in `OrderPanel.tsx`, `MaterialPanel.tsx`, `SupplierPanel.tsx` and `BuyPanel.tsx`; in a line of a delivery and in the opened report a button. The form knows what it is about; person and words are left to fill in.
- The way back: from a task to the panel, and back to the same place in the list (p18).
- A supplier's task says “Nexus sends nothing” beside the message that is copied, as today.

## Done when
- From an open order to a given task: four presses and one line of words.
- The panel shows how many are open about it, with whom and for how long.
- The panel opens as fast as before: tasks are asked for beside it, and when they do not come the panel stands without them.
- The five kinds each lead back to what they are about, also in a later plan.

## Test
- `frontend/src/pages/about.test.tsx`; the browser test `a task from an order`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built
`frontend/src/pages/TasksAbout.tsx`, words in `words/tasks.ts` (`ABOUT`); behind the switch `team`, and only for whoever has the right `tasks`. The server is as T121 left it.

- **In a panel** (an order, a material, also one that nobody asks for, a supplier, what to buy): how many are open, with whom and for how long, the first five and the others after a press, and “Give a task”. The way to a task keeps the address of the panel, so Back opens it again.
- **In a line of a delivery** (in the panels of a material, a supplier and of what to buy): “Tasks” opens the same under the line. It is asked only then: a supplier can have hundreds of deliveries. So the line itself does not say how many are open.
- **In an opened report:** the button “Tasks” in its bar, with the number of open ones.
- **Beside the panel:** nothing of the panel waits for the tasks. When they do not come, one line in their place says so, and a task can be given all the same.
- **The frame lends** what all of them need by the context `TeamHere`: when a task was last written about, and its question of the minute, asked at once after giving. So the number in the menu and the bell are right, and what somebody else gives stands in an open panel within a minute.
- **Presses:** from an open order: give, person (two), give: four, and one line of words.
- With it: the guide's words of the team are now looked for on their pages like all others, its step names the delivery and the report, and a notice of other rights leads to My account. A brace that was missing in `app.css` had taken every style from the guide; it is there again.

Run: `about.test.tsx`, `tasks.spec.ts` with `a task from an order` by keyboard, and the five places in Chromium at 1440, 1280 and 390, light and dark, in the letters of Windows and in wider ones, WCAG 2.2 AA.

## Review
ok: read and tried by separate agents who built none of it, 25 December 2026: every address with every kind of account, two people at once, the accounts of before; and the pages walked as each person at 1440, 1280 and 390. One fault stopped the release (a new password written over in the same second); it is repaired and was tried again. Noted for later: names that look alike, no hourly limit on changes of a task, no way back to an earlier plan for an Engineer who published.
