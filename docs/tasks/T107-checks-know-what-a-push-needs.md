# T107 · The checks know what a push needs
State: done. After: T100. Feature: P033. Rules: none of its own. Batch: 2.
Release: with pieces 2 and 3.

## What
A push plays the quick checks that read what it changed. The last commit before a merge says `[ready]` and plays every one. After the merge nothing is played again when that very code has passed.

## Why now
The owner, 25 December 2026: too many checks, for too little.

## How
`.github/workflows/ci.yml`, `scripts/which-checks.py`, `docs/release.md` “Which checks run”.

## Done when
- No release goes out unless every check passed on that very code: a check left out, failed or stopped, a run of a stranger, other code, GitHub without an answer.

## Test
- `backend/tests/test_which_checks.py`.

## Checked by
ok: read with the joined program by a separate agent who wrote none of it, 25 December 2026.

## Questions
None.

## Built
As described, in 64c0ec4, in a thread of its own. `scripts/server/first-day.sh back` refuses now: the Nexus before this one is off the server.

## Review
ok: read with the joined program by a separate agent who wrote none of it, 25 December 2026, with 203 tests of the server run again: a check that failed, was left out, was stopped or ran on other code never counts, in doubt everything is played, and a request of a stranger starts nothing but the gate of `main`. GitHub itself could not be tried from there.
