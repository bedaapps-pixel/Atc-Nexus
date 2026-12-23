# T015 · When the plan changed, every page reads it again
After: T004, T007, T008. Piece: 1.

## Why
On the Data page an open finding says “It has been read again” when somebody else published, and nothing was read again.

## How
The answer “stale” is handled in the one place that every page goes through.

## Done when
- On both pages a stale answer reads the plan again, and the page goes on with the new one.

## Test
`pages.test.tsx`

## Built
Before: the Data page said that the plan had been read again, and had not read it. After: every page reads it.

The page test for Data failed before and passes now; the one for Materials passed before and after. On the way: the server tests read a setting from the computer they run on, and no longer do.
