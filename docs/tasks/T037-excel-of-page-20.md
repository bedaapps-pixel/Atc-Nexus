# T037 · The Excel file of page 20, and tests that hold it
After: T036. Piece: 1. Found by: `check-1-figures.md` D6, D7.

## Why
Overdue and dated deliveries stood in one column, the hold had none, and 22 of 29 faults put into the server were noticed by nobody.

## Done when
- Overdue deliveries have their own column, and the hold its own.
- The 29 faults are noticed, or named here as harmless.

## Test
`test_server.py`

## Built
Before: 22 of the 29 faults of the other reader were noticed by nobody. After: those that were named in the report, and some more, were put in one at a time, 29 in all, and each one makes the tests fail. The Excel file has two more columns at its end, “Overdue, no new date” and “Hold that would cover it”; the first four and the months stand as page 20 wants them, with overdue deliveries counted in the first month.
