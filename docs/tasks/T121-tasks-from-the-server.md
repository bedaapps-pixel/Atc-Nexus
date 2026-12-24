# T121 · Tasks: given, handed over, completed, from the server
State: planned. After: T116, T117. Feature: P053. Rules: R058 to R061, R064. Batch: 4.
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

## Review
