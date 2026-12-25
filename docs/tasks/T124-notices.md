# T124 · Notices: the bell and the list
State: planned. After: T121, T118. Feature: P054. Rules: R063. Batch: 4.
Release: own, the team (T127). Book: p22 (visible refresh notice); the longer document (notices inside the application only).

## What
What concerns one person, said to that person, in the application and nowhere else. Drawing: `docs/shots/plan-4/07` (list), `06` (bell).

## Why now
Without it a task is found when somebody happens to look.

## How
- `backend/team/notices.py` writes them in the same step as what they speak of. The cases: a task was given or handed over to me, or taken from me; somebody wrote on a task that I have or gave; a task I gave is completed; my rights were changed; somebody else published or brought back a plan, with how many of my tasks speak of something that changed.
- Never about what I did myself. Never a figure of the plan beside its words.
- `/api/revision`, which every open page asks each minute, tells how many are unread; no second question, no open line to the server, no e-mail, nothing to the telephone.
- The bell stands beside the account at the foot of the menu, because the owner wants no bar on top; on a phone in the small bar. The list is a view of Tasks.
- Deleted 90 days after they were made. The history of the task and the activity stay.

## Calls
`GET /api/notices?before=` · `POST /api/notices/read {until}`; `/api/revision` gets `unread`.

## Done when
- Each case above: exactly one notice for each person it concerns, none for whoever did it.
- A plan is published while someone holds three tasks, one of which speaks of an order that is now ready: one notice, which names that one.
- Read on the desk: read on the phone within a minute.
- The question of the minute is not measurably slower with 10,000 notices.
- After 90 days gone, and nothing else with it.

## Test
- `test_t124_…` in the new file `backend/tests/test_notices.py`; `frontend/src/bell.test.tsx`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built

## Review
