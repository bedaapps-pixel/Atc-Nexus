# T126 · Guides, for whoever uses it and whoever runs it
State: planned. After: T119, T122, T124. Feature: P056. Rules: none of its own. Batch: 4.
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

## Review
