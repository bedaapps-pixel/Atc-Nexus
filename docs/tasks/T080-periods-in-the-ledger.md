# T080 · Half months, weeks and a later first month in the ledger
State: planned. After: none. Feature: P040, P041. Rules: R040, R041. Batch: 3.
Release: 1. Book: C5, C20, C24, C37, A26, A27, A44, I09; p11, p17, p20.

## What
The ledger of a material adds up in months, half months or weeks, from any month on.

## Why now
The balance of a month hides a week in which nothing is there.

## How
`engine/months.py`: `ledger(pool, cutoff, count)` becomes a case of `ledger(pool, cutoff, first, count, kind)`. Nothing is given out again. The first period of the month of the files holds the older need too. In half months and weeks the overdue quantity stands in a period of its own after the last one of that month, without a day; for months it stays where it is. The part of a balance that hangs on a late delivery is carried along from period to period as a figure of its own (`unconfirmed`), and `advise`, `hangs` and the column of late deliveries in `excel.py` read that instead of the first month, so that “if it comes” and “confirm delivery” stay when the view begins later. `unconfirmed` is never stored: `_month_out` leaves it out, and `_month_in` works it out from the stored `credit` over all twelve months, before the view is cut. So the stored months of a plan stay as they are: other periods are added up from the stored needs and deliveries when they are asked for.

## Done when
- For every material of the sample: the last balance of each month is the same in months, half months and weeks (I09).
- An overdue quantity counts once, and in no week. Until its own period the balance is without it; from there on it is with it.
- Zero stock, 200 needed on 1 March 2027, 300 due on 3 March: week 1 to 7 March ends at 100, and the need still says 200 were missing on its day (A26).
- Due 21 December: in the week 22 to 31 (A27). Due 28 December: in the week 1 to 7 January.
- From January on: “carried in” is the balance at the end of December, also below 0, and no figure differs from the same month in the whole view (p11, p20).
- From January on, a material whose balance hangs on a late delivery of December still says so and still asks to confirm it (C23). For a view from the first month every advice is as before.
- A plan stored before this task shows the same “if it comes”, the same advice and the same Excel file as before; and the version before opens a plan that this one stored.
- Weeks are 1 to 7, 8 to 14, 15 to 21 and 22 to the end, in February too.

## Test
- `test_t080_…` in the new file `backend/tests/test_periods.py`; every test of `ledger` that is there passes unchanged.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built

## Review
