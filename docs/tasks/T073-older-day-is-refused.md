# T073 · An older day is always refused
State: planned. After: none. Feature: P037. Rules: none of its own. Batch: 2.
Release: own. Book: p5; A45.

## What
Files with an earlier day than the plan in use are refused, the same files too. The page says why and what to do, and the day is plain to see before publishing.

## Why now
The owner, 24 December: as the book has it. T045 had let the same files through with an earlier day.

## How
`planning/views.py` (`_same_files` no longer opens the way in the upload and in `publish`; `_older` gets new words), the page Data and its preview. T045 gets a line that says what replaced it. The way out of a wrong day that is published: the plan before it is used again, which the book allows (p5), then the files with the right day. Released with T072, or before it.

## Done when
- The same files and other files with an earlier day: both refused, on upload and on publishing; the plan in use stays.
- The same day with other files is allowed, as before; the same files with the same day are refused as before. The same files with a later day are allowed.
- The message says of which day the plan in use is, and which day was chosen; and what to do if the day in use is wrong: use the plan before it again, then upload with the right day. When there is no plan before it, it says that only a day from the one in use on can be published.
- Before publishing the day stands large, as a weekday with its date and “9 days before today”, beside the day of the plan in use; the button says it too: “Publish the plan of Wed 16 Dec 2026”.
- A plan published with a day that is too late is put right in a test by those two steps, and the figures are those of the right day.

## Test
- `test_t073_…` in `backend/tests/test_review.py`, in place of the lines of `test_t045_…` that let the earlier day through; `frontend/src/pages/data.test.tsx`; the browser test of publishing.

## Checked by
nobody yet

## Questions
None.

## Built

## Review
