# T080 · Half months, weeks and a later first month in the ledger
State: done. After: none. Feature: P040, P041. Rules: R040, R041. Batch: 3.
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
24 December 2026.

- `engine/months.py`: `ledger(pool, cutoff, count, first=None, by=By.MONTH)`. The number of months kept its place, so that every call and test that is there stays as it is. `Cut(cutoff, View(first, count, by))` says in which period a day counts; `add_up` is the one place that adds up, for a new plan and for a stored one. `By` and `days_of` stand in `engine/rules.py`.
- A period without a day has `last` None. `missed` is the lowest balance below zero at the end of a day on which something starts, whatever the period ends with (A26). A late delivery helps no day before its own period.
- `unconfirmed` is carried along in every period. `advise` reads that of the last one, `excel.py` and “if it comes” that of the `Line`. `last`, `unconfirmed` and `missed` are never stored (`store.UNSTORED`), so a plan is stored as before.
- `planning/periods.py` adds up a stored plan in other periods: `view_of` reads the address, `series` gives all materials from two sums by day in the database, `of_one` gives one material with its needs and deliveries. `store.lines_of(batch, view)` judges, `store.cut(batch, view)` gives each material with its periods.
- What runs short, waits and is to be done is judged by whole months in every cut, so a filter finds the same materials by month and by week.

Ran: 600 made-up plans against a slow count of day after day, 400 against the ledger of the version before, 60 stored ones (list, panel and ledger say the same). A plan of the size of a plant, stored by the version before and one stored by this one: 1,045 answers and parts of Excel files of 1, 3, 6, 9 and 12 months are the same in both versions.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. The first found nothing that stops it. The second, on the joined program (afee7eb), worked the periods out again on their own plans without a difference.
