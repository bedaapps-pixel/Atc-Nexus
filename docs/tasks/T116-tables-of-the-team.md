# T116 · The tables of the team
State: done. After: T082. Feature: P052 to P057. Rules: R053 to R065. Batch: 4.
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
- `backend/team/` with `models.py` and two steps of its own; `planning` got two: `0006` for `User.engineer` and `0007` for the three columns of `Event`, each by itself, so that a step never holds one table while it waits for the other. `Dockerfile` takes the new folder along.
- The trigger is one function, `nexus_stays()`, on `planning_event` and `team_taskline`: no update, no delete, no truncate. For the program it is an `IntegrityError`. Consequence for whoever builds on it: a line is written whole, once, and nothing is filled in later.
- `Grant.by` may be empty: the rows of today's accounts were given by nobody. Closed accounts have theirs too, since a closed account that is opened again had the files before.
- `Task` holds that a day and a person of completion stand together or not at all; `Turn` one open turn; `Task.key` one task for a press; `Fault` one line for place, kind and version.
- Two things that were there emptied a table that now stays: a line in `test_review.py`, taken out (the test does not need it), and `scripts/try-backup.sh`, which spoils its trial now by dropping the tables. In the databases of the tests alone `truncate` is let through (`tests/conftest.py`), because the tests that write for good clean up with it.
- An account that the version before makes, or lowers from Super Admin, after a going back, has no row `export` when this version comes again: the step runs once. It is refused with words and given by name (T118).

Run: `test_team_tables.py`; `scripts/try-back.sh origin/main` with the stand-in for docker: there, back and there again, with an account that only reads and takes a file in each of the versions, and every line of the activity there at the end. Not run: the same and `try-backup.sh` with real containers; the checks do that.

## Review
ok: read and tried by separate agents who built none of it, 25 December 2026: every address with every kind of account, two people at once, the accounts of before; and the pages walked as each person at 1440, 1280 and 390. One fault stopped the release (a new password written over in the same second); it is repaired and was tried again. Noted for later: names that look alike, no hourly limit on changes of a task, no way back to an earlier plan for an Engineer who published.
