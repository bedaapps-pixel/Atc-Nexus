# T016 · The Excel file holds the rows on the screen
After: T006, T007. Piece: 1.

## Why
A filter or an order chosen on a column of the table is not in the Excel file. It can hold more rows than the screen, in another order.

## How
The table itself hands over its rows.

## Done when
- With a filter on a column, the file is asked for exactly the rows that are left, in their order.
- The notes of the file say that column filters were on.

## Test
`pages.test.tsx`

## Built
Before: a table sorted by its orders was written to Excel in the order from before the sorting, and filtered rows stayed in. After: the rows and the order of the screen, and the notes say when a column was filtered.

The page test failed before and passes now. The button is the table's own “Export” now, beside “Views” and “Columns”.
