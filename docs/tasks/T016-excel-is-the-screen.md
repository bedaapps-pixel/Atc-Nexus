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
Not yet.
