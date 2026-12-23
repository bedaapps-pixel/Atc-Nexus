# T030 · The table shows what the person came for
After: T029. Piece: 1. Found by: the review (T019).

## Why
At 1440 wide three of six months were in sight, a second action was cut off without a mark, and a phone showed neither the month nor what to do. A filter of last week still hid rows.

## Done when
- Six months in sight at 1440.
- More actions than fit are counted.
- A phone shows the month and what to do without moving sideways.
- Filters and sorting of a column do not outlive the page.

## Test
`nexus.spec.ts`, looking at the pictures

## Built
Before: 1,585 pixels of columns for 1,352 of room; a second action cut off without a mark; on a phone neither the month nor what to do. After: six months in sight at 1440 with no heading cut, “+1” for what does not fit (the one that was filtered for comes first), the month and what to do right after the code on a phone, and a filter or a sorting that ends with the page while widths stay.

Four page tests failed before and pass now; the browser test measures the headings, the last month and the phone. Left as it is: the views, columns and export of the table have a row of their own under the filters, which is how the library lays them out.
