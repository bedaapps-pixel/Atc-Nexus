# T024 · What is asked for never disappears
After: T023. Piece: 1. Found by: the review (T019).

## Why
A component line without a category left no trace on the material, which stayed “Enough”. A material whose every line misses something was on no page. A quantity in another unit stood under the wrong unit, and “incoming 0” stood for “not known”.

## Done when
- Each of the four is shown as something to check, on the page and in Excel.
- The findings about the hold and about the two reports name the file and row they stand in.

## Test
`test_t024_…` in `test_acceptance.py`

## Built
Before: all four as the reviewers said. After: a line without a category counts as unread on its material and marks its order; a material whose lines all miss something has its row; a quantity in another unit is “unknown”; a fault does not hide the deliveries.

Five tests failed before and pass now. The comparison with the old results shows one difference that is meant: the incoming of C-ALB-080X08, counted in another unit than its orders, is now “unknown” where the old one said 0.
