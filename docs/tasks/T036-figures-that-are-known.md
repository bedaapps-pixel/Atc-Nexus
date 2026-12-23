# T036 · What is not known is not zero, and no day in the past
After: T035. Piece: 1. Found by: `check-1-figures.md` D1, D3, D4, D5, D8.

## Why
The specification has four measures of a shortage, and the application gave two. The day to ask for was measured from the day of the files. An unknown quantity stood as 0.

## Done when
- The gap at Start stands with each order line, and the shortage of the month with each month.
- The day asked for is never before today, and the day itself is still a day.
- A line of a material with a fault gives no shares, and a need that could not be read is not a balance.
- A stock row without its Incoming is told about.
- The four files of the plan in use are known again, also without the fifth.

## Test
`test_acceptance.py`, `test_server.py`

## Built
Before: 3 of the new tests failed on wrong figures and the fourth on a wrong edge that an old test held in place. After: all pass, and `compare.py` was widened to everything the old results hold: 41 kinds of figures, 111,153 lines, 9,231 orders.

Two things came out of the wider comparison and were put right here. An order that is short and also waits for an overdue delivery says both (page 12). Every overdue delivery is asked about, also one that no order needs yet (page 14): 271 materials, as before, and not 204.
