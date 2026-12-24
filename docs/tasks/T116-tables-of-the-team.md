# T116 · The tables of the team
State: planned. After: T082. Feature: P052 to P057. Rules: R053 to R065. Batch: 4.
Release: none. Book: p5, p21, p22, p23 (identity and tasks); I07.

## What
Where rights, profiles, tasks, notices and errors live. Only added; nothing is renamed or dropped.

## Why now
Every other task of the team writes into them, and they can lie there unused for a while.

## How
Drawing in `docs/system.md`, “What piece 4 adds”. A new part of the server, `backend/team/`, with its own steps in the database, so that it never waits for `planning/migrations`. Four columns go to tables that are there: `User.engineer` and `Event.result`, `Event.ref`, `Event.kind`, each with its default in the database, since the old and the new version run beside each other for half a minute at a release.
- `Grant`, `Profile`, `Photo`, `Task`, `Turn`, `TaskLine`, `Notice`, `Fault`.
- The database itself holds: one grant for a person and right; one open turn for a task; a task that is done has a day and a person; one task for one press (`key`).
- The database refuses to change or delete a row of `Event` and `TaskLine` (a trigger). The clean-up touches neither.
- One step fills in what is so today: whoever has an account and is not Super Admin gets the grant `export`, because today everybody who is signed in may take files (R057). No account is made and nobody becomes an engineer.
- Nothing here has a tie to `Batch`: a plan that is brought back or deleted cannot reach it (I07).

## Done when
- The version before this one works on the new tables, and this one again after it.
- After the step every account can do exactly what it could before: held for a Super Admin and for one without the right to publish, address by address.
- An attempt to change or delete an `Event` or a `TaskLine`, also straight in the database as the application: refused.
- Going back to an earlier plan, dropping an upload and the clean-up leave every row of these tables as it was.

## Test
- `test_t116_…` in the new file `backend/tests/test_team_tables.py`; `scripts/try-back.sh`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built

## Review
