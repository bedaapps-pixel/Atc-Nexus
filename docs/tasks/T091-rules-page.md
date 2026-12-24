# T091 · How Nexus counts
State: planned. After: T084. Feature: P050. Rules: R049. Batch: 3.
Release: 4. Book: C1 to C47 in words; p22 (Settings boundaries).

## What
The fixed rules for reading, with an example each, and what the words and colours mean (drawing 08).

## Why now
Whoever doubts a figure finds out how it was made.

## How
A view of Settings. The figures in the text (the 25th, 30 and 60 days, the tolerance, the version) come from `engine/rules.py` by the server and stand nowhere twice.

## Calls
`GET /api/rules` → the figures and the version.

## Done when
- Nothing on it can be changed, and it says so.
- A changed figure in `engine/rules.py` changes the page; a test holds that.
- Every state, step and action of the other pages is there with the same word and colour.

## Test
- `test_t091_…` in `backend/tests/test_limits.py`; `frontend/src/pages/settings.test.tsx`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built

## Review
