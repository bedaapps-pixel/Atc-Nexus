# T011 · What the page says about buying and checking is true
After: T010. Piece: 1.

## Why
The page says “No delivery is open for it” about a material that has an open delivery, only a smaller one. And it decides by itself, on rounded numbers, whether the receipts and the stock report differ, also when no order of the period hangs on it.

## How
The words are changed, and the server says whether a difference holds back an order of the period (C43).

## Done when
- A material with a delivery that is too small does not claim there is none.
- The sentence about the two reports stands exactly when the calculation withheld its advice for that reason.

## Test
`test_t011_…` in `test_server.py`, and in `pages.test.tsx`

## Built
Before: “No delivery is open” stood above an open delivery, and a difference of the two reports was named where it held nothing back. After: neither.

One server test and two page tests failed before and pass now. On the way: a test that failed about once in ten runs, because the made-up workbooks carried the second they were written in. They no longer do.
