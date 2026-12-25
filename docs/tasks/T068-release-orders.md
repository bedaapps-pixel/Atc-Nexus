# T068 · Release 1: MO Readiness
State: done. After: T050, T052, T053, T054, T057, T060, T061, T067, T103. Feature: P021, P022, P023, P029, P032. Rules: none of its own. Batch: 2.
Release: 1. Book: The lines of the tasks it holds.

## What
MO Readiness is switched on, after it was tried whole. With it the menu has its new names and order, and every page the quiet line (T103).

## Why now
One page at a time, so that the screens do not wait for each other.

## How
The switch of T059 for MO Readiness (`orders`) becomes on. Before it: the whole road on a temporary copy with the sample of T067, and with the plant's own files where the owner allowed it for a trial (calculation or Materials touched), then that copy is wiped. A reader who built none of it goes through the page by S01 to S24. The version to go back to is written down before the merge.

## Done when
- Every task it names is done, and every test of the application passes.
- The reader's findings that matter are repaired, the others are lines in the list.
- The plan in use before the release can be read on MO Readiness within a minute after it, tried in the copy.
- The states of page 12 on the copy are counted and told before the merge: how many orders in each, and how many Data Issues wait for a delivery date. No page names a step.
- The version before opens again in the copy, with the tables as they are now.
- After the merge: the release ended and the site answers. Nothing else is looked at there.

## Test
- The rows of piece 2 in `docs/tests.md` that name MO Readiness, walked and signed by the reader.
- `scripts/try-release.sh`, `scripts/try-back.sh`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
Its pages go out with all of pieces 2 and 3 in one release: the owner said on 24 December 2026, 22:29 UTC, that all is to be finished first and published once, and on 25 December that the team and the eight reports follow in steps. No task of it stands alone any more. How the states of the plant's own files stand was told to the owner outside the repository.

## Review
ok: the whole was read and tried by a separate agent who built none of it, 25 December 2026 (afee7eb, 2e2eca0, and what came after). There and back with the version of `main` was tried with `scripts/try-back.sh`, and on the plant's own files on a temporary machine that was wiped afterwards.
