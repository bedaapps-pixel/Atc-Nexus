# T026 · Nobody is asked for a day that has passed
After: T025. Piece: 1. Found by: the review (T019).

## Why
48 of 74 deliveries to bring forward asked the supplier for a day before the plan's own day.

## Done when
- A day is asked for only when it is after the day of the plan. Otherwise the words are “as soon as possible”, with the start of the order.

## Test
`test_t026_…`, `pages.test.tsx`

## Built
Before: the day asked for could be long past. After: a day only when it is still to come, and otherwise “as soon as possible, for an order of …”.

One server test and one page test, both failed before and pass now.
