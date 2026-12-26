# T081 · Materials by half month and week, and a range of one's own
State: done. After: T080, T059, T072. Feature: P040, P041. Rules: R040, R041. Batch: 3.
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
24 December 2026.

- Three choices in the bar of Material Explorer: By month, By half month, By week; From; how many months. They stand in the address as `by`, `from=2027-01` and `months`; what a plan opens with is left out. No more months are offered than the plan has from there, and an address that asks for more is told where the plan ends.
- Weeks and half months are offered over all twelve months, not up to 3 and 6: the answer comes in about a second. So the page cuts nothing.
- By week and half month a period has one column, its balance, as in the drawings; demand and incoming are in the panel, the Excel file and the answer. Usable stands before the first one, or Carried in when the range begins later. By month from a later month on, the three columns of a month stay.
- “No date yet” stands after the last period of the month of the files, with the late quantity under its balance and its help at the foot of the list. A range that begins later has it in what is carried in.
- A figure that is pressed writes `part=balance:2026-12-08`, or `balance:late`. Links to other pages, which know whole months only, ask for as many as reach the same orders.
- The Excel file has the periods of the page, “Carried In”, and “Missing on a Day” for each. Since 25 December 2026 each period has the three columns of p20 and no fourth: “Missing on a Day” stands for all of them after everything else.
- `made/materials.ts` has real answers by week, and by half month and month from January; `cutOf` in `made/server.ts` gives them to every page test.
- Not here: Material Plan stays by month, as page 18 has it. The range of one's own on Overview (p17) came with T106.

Ran, on a plan of the plant's size: by week over twelve months the answer takes 0.6 to 1.0 s, 1.5 to 1.9 s the first time after a start; in the browser the page is open in about 2 s, as by month; the Excel file takes about 4 s. The browser spec `periods.spec.ts` looks at 1440, 1280 and 390, light and dark, with twelve months of weeks, seven figures below zero and wide letters.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. The first found nothing that stops it; small things are repaired in 1e3e800. The second read the joined program (afee7eb).
