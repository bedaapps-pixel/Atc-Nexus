# T121 · Tasks: given, handed over, completed, from the server
State: done. After: T116, T117. Feature: P053. Rules: R058 to R061, R064. Batch: 4.
Release: own, the team (T127). Book: p5, p22 (every row of its table, clock test); I07.

## What
The part of p22 that has nothing to do with the calculation: a task with one person, two clocks, words that are signed, and a history.

## Why now
The pages, the panels and the notices all stand on it.

## How
- `backend/team/tasks.py`. It imports nothing from `engine/` and writes to no table of `planning`; a test holds that (R061).
- Turns: each person who had the task has a turn with a beginning and an end. Handing over ends one and begins the next, and nothing else begins one (R060).
- Two clocks, in days of the calendar in Riyadh (R059): in all since it was given, and with this person since their turn began. Both stop when it is completed. They are worked out when they are asked for; nothing counts at night.
- Who may (R058): give and write, everyone; hand over, complete and change the words: the person who has it, and whoever has the right `tasks_all`. Nobody becomes an administrator by having a task.
- Each change names the version it was read with. Two at once: the second is told and shown what is there now.
- What it is about: an order, a material in its unit, a supplier, a delivery, a report, or nothing. Kept by its own name (number, code and unit), never by a row, and with what the plan said of it at that moment. What today's plan says of it is asked of the pages' own answers.
- “Wanted by” is one day, may stay empty and changes nothing by itself.

## Calls
`GET /api/tasks?view=mine|team|done&q=&who=&before=` · `GET /api/tasks/{id}` · `GET /api/tasks/about?kind=&key=` · `POST /api/tasks {title, words, about, who, due, key}` · `POST /api/tasks/{id}/say {words, key}` · `/hand {who, version}` · `/done {version}` · `/change {title, words, due, version}`

## Done when
- The example of p22: given 10 December, a comment on the 11th, handed over on the 13th, completed on the 16th: 6 days in all, 3 with the last person, and the same on the 17th.
- Given at 23:50 in Riyadh and looked at 20 minutes later: 1 day.
- Handing over to the person who has it: refused, no clock moves.
- A task is given, handed over and written on; then an earlier plan is brought back: person, days, words, history, rights and accounts are as they were (I07).
- The order a task speaks of is not in the new plan: the task stays open and says so.
- Whoever is not allowed, asked straight at the address: refused, and a line in the activity.
- Changing a task leaves every figure of every page as it was: the answers are compared before and after.
- A double press gives one task.

## Test
- `test_t121_…` in the new file `backend/tests/test_tasks.py`, with a clock that is set.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built
`backend/team/tasks.py` (the addresses), `turns.py` (turns, days, handing over), `says.py` (what the plan says of a thing); step `team/0003`: two columns and two indexes, only added. For the pages: `api/tasks.ts`, the real answers in `made/team.ts`, and a made-up team that remembers what is done to it (`made/room.ts`).

| Address | Sends | Answers |
|---|---|---|
| `GET /api/tasks` | `view` (`mine`, `team`, `done`), `q`, `who` (a number), `before` | `view`, `total`, `counts` of the three views, `rows` (100), `next`: sent back as `before`, or null |
| `GET /api/tasks/about` | `kind`, `key` | `rows`, those that are open about it, and `done`, how many are completed |
| `GET /api/tasks/{id}` | | the task |
| `POST /api/tasks` | `title` (200 letters), `words` (4,000), `about` (`kind`, `key`, or null), `who`, `due` (or null), `key` | the task |
| `…/say` | `words`, `key` | the task |
| `…/hand`, `…/done`, `…/change` | `version`, and `who`; nothing; `title`, `words`, `due` | the task |

A row: `id`, `title`, `about` (`kind`, `key`, `label`), `person`, `pending` and `days` (the two clocks), `due`, `late`, `at`, `by`, `touched`, `done` (`at`, `by`), `version`, `mayDo`. The task has also `words`, `turns`, `history`, `then` and `now` (`revision`, `cutoff`, `there`, `label`, `facts`). Refusals: 409 `changed` and `done` with `task` as it is now, `same_person`, `who` (nobody who can sign in); 403 `not_allowed`; 404 `gone`.

- **The keys of the things:** an order by its `ref`, a material `code|unit`, a supplier by the `key` of Procurement, a delivery `transfer|code|unit`, a report by its `id`. What the plan in use does not have gets no task; one that is there stays when the thing goes, with `now.there` false.
- **Chosen:** a comment moves no version, so it never stops a handing over; whoever looks for news goes by `touched`. Everybody may write, on a completed task too. A day “wanted by” that has passed is taken.
- **What stood there before** a change stays in the history, the words too. The activity has the title and the two persons, never the words of a comment.
- `/api/revision` has `tasks`: `mine`, the open ones of whoever asks, and `touched`, when anything about any task was last written.
- **Closing an account** needs `handTo` when there are open tasks (R056). `manage.py account --close` refuses then and names the page, since no person signs there.
- 200 tasks and comments of one person in an hour at most.
- An order or a supplier while its steps are worked out: `there`, with `facts` null.

Run: `test_tasks.py` (60), `test_team_answers.py`, `test_rights.py`, `room.test.ts` (4).

## Review
ok: read and tried by separate agents who built none of it, 25 December 2026: every address with every kind of account, two people at once, the accounts of before; and the pages walked as each person at 1440, 1280 and 390. One fault stopped the release (a new password written over in the same second); it is repaired and was tried again. Noted for later: names that look alike, no hourly limit on changes of a task, no way back to an earlier plan for an Engineer who published.
