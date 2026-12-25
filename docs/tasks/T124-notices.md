# T124 · Notices: the bell and the list
State: done. After: T121, T118. Feature: P054. Rules: R063. Batch: 4.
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
`backend/team/notices.py` (writes, counts, deletes), `changed.py` (what another plan says otherwise), `bell.py` (the two addresses), the index in `migrations/0004_unread_notices.py`; `frontend/src/Bell.tsx`, `pages/NoticeList.tsx`, `words/notices.ts`, `api/notices.ts`. Behind the switch `team`.

- **The cases:** given, handed over, taken, written on, completed, other rights, another plan. Each is written in the transaction of what it speaks of. Somebody else completes my task: whoever had it hears of it too, and not only whoever gave it.
- **Another plan** tells a person only when at least one of their own open tasks speaks of something that changed; the paper can also be read as one notice for everybody with each plan. The notice says how many tasks, and names up to three things.
- **What counts as changed:** a state that the pages show, or that a thing is gone or came back. An order: its state. A material: what is said of it first. A supplier: whether something is late. A delivery: late, or another day. A report: never. No quantity counts, and none is in the notice.
- **The calls:** `GET /api/notices?before=` gives 100 at a time. `POST /api/notices/read` takes `until`, and also `one`, for a notice that somebody opens. `/api/revision?team=1` says in `tasks` how many are `unread`, and the number of the `newest`; the page reads the list again only when one of the two is another.
- **The bell** is that of hadi-ui, so its list is called “Notifications”; the view of Tasks is called “Notices”, as in the drawing. It counts what is unread among the newest 100.
- A notice about rights leads nowhere until the page “My account” is there (T119).

Run: `test_notices.py` (25), `bell.test.tsx` (8), `notices.spec.ts` (9) in Chromium at 1440, 1280 and 390, light and dark, WCAG 2.2 AA, by keyboard.

## Review
ok: read and tried by separate agents who built none of it, 25 December 2026: every address with every kind of account, two people at once, the accounts of before; and the pages walked as each person at 1440, 1280 and 390. One fault stopped the release (a new password written over in the same second); it is repaired and was tried again. Noted for later: names that look alike, no hourly limit on changes of a task, no way back to an earlier plan for an Engineer who published.
