# T126 · Guides, for whoever uses it and whoever runs it
State: done. After: T119, T122, T124. Feature: P056. Rules: none of its own. Batch: 4.
Release: own, the team (T127). Book: p24 (setup, backup, restore, rollback); the longer document (guides).

## What
A page Guide in the application with the common tasks, step by step; a second part that only a Super Admin sees; and one paper for whoever looks after the server.

## Why now
New colleagues come with the team. They should not need the owner beside them.

## How
- `frontend/src/pages/GuideView.tsx` and `words/guide.ts`: begin the day, ask a supplier for a date, give and hand over a task, take a report, what the colours and words mean. Each step names the button by its word, taken from the same place as the button, so that a renamed button renames the guide.
- For a Super Admin: make an account, give a right, close one, a wrong plan, what to do with an error number.
- `docs/running.md`: copies, bringing one back, releasing, taking a release back, the first Super Admin; put together from `release.md` and tried on a copy, step by step.

## Done when
- A person who never used Nexus does three of the tasks with the guide alone; what they stumbled over is written here.
- Every step was pressed as it is written.
- The steps for the server were done on a copy by someone who did not write them.

## Test
- `frontend/src/pages/guide.test.tsx`: every button the guide names exists.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
To the owner: English like the pages, or Arabic (question 4 of the plan). The words stand in one file; it can be changed at the end.

## Built
Page: `GuideView.tsx` at `/guide`, `words/guide.ts` (the steps, the colours), `words/menu.ts` (the names of the menu, new, so that the menu and the guide have one source). It stands in the menu of the account, all of it behind the switch `team`. Paper: `docs/running.md`.

- **Chosen:** a list of tasks beside the steps, each with an address (`/guide#supplier`); a task or a step whose right somebody does not have is left out, and the page says so. The part for a Super Admin goes by the right too, not by the name of the role.
- **The words:** a step is a template with named words in it. The test refuses a name that is typed by hand, and looks for each named button on its page. To have one source, labels that stood in a page went into `words/`: the menu, Export, “Check the files”, “Use this plan”, “What to do” and some more. None of them reads differently.
- **Names of pages that are not here yet** stand in `LATER` in `words/guide.ts`: Tasks, My tasks, Give a task, Give the task, Hand over, Complete, Notices (T122 to T124); My account, Accounts, Who may do what, New account, Make the account, Save the changes, Give a new temporary password, Close the account, Open the account again (T119). They were held against the branches of T119 and T122 on 25 December by reading, and are the same. When joined, each comes from its constant in `words/team.ts`, `words/tasks.ts` and `words/notices.ts`, and `LATER` goes. The test names whatever is left.

**Pressed as written**, on the running application with made-up files, by a script in Chromium: begin the day; an order and why it cannot start; ask a supplier; what to buy; leave a material out and take it back; a need that is written twice, taken off, undone, and as two needs; keep a view; a report as a file; upload, drop, publish; an earlier plan, and back again; the tabs Errors and Activity with its Export. **Not pressed:** everything in `LATER`; printing; “Looked at” on an error, since none was there; Sign out.

**Stumbled over while pressing it:**
- A second press of “Use this plan” that was refused left a line in the activity, and Nexus took it for the last change of the plan: from then on every page said that the plan could not be read. Mended in a commit of its own (`plan_changes()` in `planning/jobs.py`, `test_t126_…` in `test_review.py`).
- “Press the order” was not enough: only the underlined word of a row opens it. The guide says so now, on top and in the two steps.

**Not done:** a person who never used Nexus has not tried three tasks with it, and nobody but the writer has followed `running.md`. What of that paper was tried, and what not, stands at its end.

Run: `guide.test.tsx` (26), `guide.spec.ts` in Chromium at 1440, 1280 and 390, light and dark.

## Review
ok: read and tried by separate agents who built none of it, 25 December 2026: every address with every kind of account, two people at once, the accounts of before; and the pages walked as each person at 1440, 1280 and 390. One fault stopped the release (a new password written over in the same second); it is repaired and was tried again. Noted for later: names that look alike, no hourly limit on changes of a task, no way back to an earlier plan for an Engineer who published.
