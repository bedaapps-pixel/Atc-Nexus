# T091 · How Nexus counts
State: built, waits for T084 to link it. After: T084. Feature: P050. Rules: R049. Batch: 3.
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
- `backend/tests/test_rules_page.py`; `frontend/src/pages/rules.test.tsx`; `frontend/e2e/rules.spec.ts`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
In files of its own, before T084, so that both could be built at the same time: `backend/planning/rules.py`, and `api/rules.ts`, `words/rules.ts` and `pages/RulesView.tsx` in `frontend/src`. It stands behind the switch `rules` at `/rules`. No page and no menu leads there yet: T084 makes it a view of Settings and takes the switch and the address over.

- `GET /api/rules` is for everybody who is signed in, reads no plan and changes nothing. Its figures are the constants that the calculation itself uses, and its examples are worked out by the functions of `engine/rules.py`.
- The page takes its words and colours from the word files of the other pages. Only what a word means stands in `words/rules.ts`.
- A changed figure changes the page: held on the server with other constants, and on the page with another answer.
- Read at 1440, 1280 and 390, light and dark, in the letters of Windows and in wider ones: nothing is cut, and it can be read with the keyboard.

## Review

A separate agent that did not build it read and tried it on 25 December 2026. Three sentences did not say what the calculation does: the day to ask for near the end of a month, how the state of an order follows from its materials and those of its parts, and what an overdue delivery makes of a shortage. They are put right, each held against `engine/rules.py`, `readiness.py` and `allocate.py`.
