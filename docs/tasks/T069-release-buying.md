# T069 · Release 2: Procurement
State: done. After: T055, T062, T063, T068. Feature: P026, P027, P028. Rules: none of its own. Batch: 2.
Release: 2. Book: The lines of the tasks it holds.

## What
Procurement is switched on, with By Supplier and By Material, after it was tried whole.

## Why now
One page at a time, so that the screens do not wait for each other.

## How
The switch of T059 for Procurement (`buying`) becomes on. Before it: the whole road on a temporary copy with the sample of T067, and with the plant's own files where the owner allowed it for a trial (calculation or Materials touched), then that copy is wiped. A reader who built none of it goes through the page by S01 to S24. The version to go back to is written down before the merge.

## Done when
- Every task it names is done, and every test of the application passes.
- The reader's findings that matter are repaired, the others are lines in the list.
- The link from the panel of an order opens the message of the supplier.
- The five actions add up to the rows of both views, and each quantity is the one of Material Explorer.
- The version before opens again in the copy, with the tables as they are now.
- After the merge: the release ended and the site answers. Nothing else is looked at there.

## Test
- The rows of piece 2 in `docs/tests.md` that name Procurement, walked and signed by the reader.
- `scripts/try-release.sh`, `scripts/try-back.sh`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
With all of pieces 2 and 3 in one release, as T068 says.

## Review
ok: the whole was read and tried by a separate agent who built none of it, 25 December 2026 (afee7eb, 2e2eca0, and what came after). There and back with the version of `main` was tried with `scripts/try-back.sh`, and on the plant's own files on a temporary machine that was wiped afterwards.
