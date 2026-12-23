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
Not yet.
