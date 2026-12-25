# T025 · “Enough” means that no order waits
After: T024. Piece: 1. Found by: the review (T019).

## Why
Some of the plant's materials were “Enough” while orders waited for a late delivery of them, and stood in no tab but All.

## Done when
- A material with a delivery to confirm or to bring forward is never “Enough”.
- It stands in the tab “Waits for a delivery”.

## Test
`test_t025_…`, `pages.test.tsx`

## Built
Before: a material with 5 to bring forward was “Enough”. After: “Waits for a delivery”, with a tab that also holds what hangs on a late one.

One server test and one page test, both failed before and pass now. The comparison with the old results is as before.
