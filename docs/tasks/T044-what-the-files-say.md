# T044 · What stands in the files is said
After: T043. Piece: 1. Effect: heavy. Found by: review 1, code 1, 2, 6, 9; use 3; general 5.

## Done when
- A delivery in another unit, or without one, stands at its material with its reason, before the page says buy.
- A hold without a unit makes the usable stock unknown, and is found with its row.
- A file that is missing, doubled, damaged or with a formula does not hide what is wrong in the others; a formula and an #N/A come with their row.
- “1_000” is no number, and a cell of blanks is an empty one.

## Test
`test_t044_…` in `test_review.py`; “T044” in `pages.test.tsx`

## Built
Six server tests and one page test failed on the version before and pass now. The material's fault also covers the hold; no finding was added. A delivery that does not count keeps its tie to the material by its code (`store.save`).
