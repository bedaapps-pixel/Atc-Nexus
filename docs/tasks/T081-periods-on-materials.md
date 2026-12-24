# T081 · Materials by half month and week, and a range of one's own
State: planned. After: T080, T059, T072. Feature: P040, P041. Rules: R040, R041. Batch: 3.
Release: 1. Book: C20, C46, A44, I05, I09; p11, p17, p20.

## What
Three choices in the bar of Materials: by month, half month or week; from which month; how many (drawings 01, 02 and 10).

## Why now
The planner asks for “the first two weeks of January”, not for a month.

## How
`planning/store.py`, `views.py`, `excel.py`, `api/materials.ts`, `MaterialsView.tsx`, `MaterialPanel.tsx`. The choice stands in the address. Weeks are offered up to 3 months at once, half months up to 6, so that the table opens in time; the page says so where it cuts. The views (run short and so on) and the action keep judging what they judge today, in the months shown.

## Calls
`GET /api/materials?revision=&months=&from=&by=month|half|week`: as today, and each row has `carried` and, for each period, its balance and what was missing on a day in it (`missed`). 400 for a first month before the files or an end more than 12 months after it.

## Done when
- The panel and the Excel file show for each period what was missing on the day of the Start: the week of 1 March says 200 missing on its day, though it ends at 100 (A26). In the list it stands in small under the figure of that period, “−200 on 1 Mar”, wherever the period ends with enough (drawing 01).
- Without the new choices the answer, the page and the Excel file are the same as before.
- The panel shows need, arrivals and balance for each period, and they add up line by line.
- The Excel file has the periods of the page, keeps On Hand and hold of the day of the files, and says what was carried in (p20).
- “No date yet” says in its help “Overdue Incoming — Delivery Date Unconfirmed”.
- 9,000 orders by week over 3 months: open in under 5 seconds.

## Test
- `test_t081_…` in `backend/tests/test_periods.py`; `frontend/src/pages/periods.test.tsx`; the browser test `by week`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built

## Review
