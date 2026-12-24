# T045 · The day of the files, and the way back
After: T044. Piece: 1. Effect: heavy. Found by: review 1, use 1, 2, 4, 5, 7, 9, 10, 15, 17; code 7, 8; general 4, 11; security 2.

## Done when
- Nobody fills in the day; the files of the plan in use can be taken again with the right one, also an earlier one (not since T073).
- A preview never stands beside a plan that is no longer in use: it is compared again by itself.
- The page says whose upload waits, and tells whoever looked at another one.
- Of the plans that are kept, the one in use before the present one is never the first to go.
- A refusal is brought into sight and goes when it is over. Whoever only reads gets nothing of an upload.
- “Ann” and “ann” are one name.

## Test
`test_t045_…` in `test_review.py`; “T045” in `pages.test.tsx`

## Built
Four server tests and two page tests failed before and pass now. The way back to the plan before is read from `Event`, so no table changed. Files chosen before the eight hours are over are not kept: the sentence at the door says so now.

Replaced in part by T073 (24 December 2026): the files of the plan in use are not taken with an earlier day any more. A wrong day is put right by going back to a kept plan first.
