# T027 · An address means the same material tomorrow
After: T026. Piece: 1. Found by: the review (T019).

## Why
The address held the place in the list, so after a new plan another material opened under it, and the old one's figures could stay without a word.

## Done when
- The address holds the code and the unit.
- A material that the new plan does not have says so.
- A period that could not be read says so, and no old row can be pressed meanwhile.

## Test
`pages.test.tsx`

## Built
Before: after a plan with one code more, another material stood in the open panel. After: the address holds the code and the unit, a material that is gone says so, and nothing old stands under a period that could not be read.

Three page tests failed before and pass now. The test of T015 for this page had hidden it, by giving the new material a name of its own choosing; it now uses a plan in which every place has moved.
