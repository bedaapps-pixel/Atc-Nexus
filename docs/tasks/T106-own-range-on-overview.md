# T106 · A range of one's own on Overview
State: done. After: T056, T080, T081. Feature: P034. Rules: R022, R035, R036, R040. Batch: after 3.
Release: own. Book: C20, A44; p11, p17, p20.

## What
Beside one, three and six months the person chooses the first and the last month of Overview. Every figure, chart and list, and every link from them, is of that range.

## Why now
Page 17 asks for it, and since T080 a plan can be cut at a later first month.

## How
- `planning/periods.py`: `range_of` reads `from` and `months` with `view_of`; `firsts_of` gives the months. No second way of counting: Overview counts the rows of `planning/orders.py` and `planning/buying.py`, and these two leave out what starts before the first month.
- In a range are the orders whose Start lies in it. An order without a Start and a delivery that is past its day have no month, so they are in every range. What an earlier order took stays taken: the range is a cut of the plan, not a plan of its own.
- What is missing is what is missing at the end of the last month, as Material Explorer has it from a later month on (p11).
- `frontend/src/range.ts`: a range is one value, `2027-01.3`, wherever a number of months stood. In an address it is `from=2027-01&months=3`, as on Material Explorer.
- MO Readiness and Procurement take the range, with their panels, their search and their Excel files. Material Plan always begins with the month of the files (p18): it shows the months up to the end of the range and says so.

## Calls
`GET /api/overview`, `/api/orders`, `/api/buying`, `/api/buying/supplier`, `/api/buying/material/<n>`: `from=2027-01` beside `months`. `POST /api/orders.xlsx`, `/api/buying.xlsx`: the same in the body. Without `from` every answer is as before. A month the plan does not have: 400 with “This plan reaches from Dec 2026 to Nov 2027. Choose months of these.”

## Done when
- Each figure of Overview is the number of rows of its list in the same range, on many made-up plans.
- Ranges that follow each other without a gap hold each order with a Start once.
- Without a range every answer, address and file is as before.
- A month before the first one, or an end after the last one, is refused in a sentence, with a way back.
- Reload and Back find the range.

## Test
`backend/tests/test_range.py`; `frontend/src/pages/range.test.tsx`; the browser test `a range of one's own` in `overview.spec.ts`.

## Checked by
ok: read with what was built by a separate agent, 25 December 2026.

## Questions
None.

## Built
25 December 2026.

- “Own range” is the fourth choice. It begins with the months that were shown; two lists, From and To, change it. The last month is never before the first one, and moves with it only when it has to.
- For one month of one's own the materials are of that month alone. The two months that “December” adds for the materials (p17) belong to that choice.
- The line under the bar says the range, and that orders that start before are left out.
- On MO Readiness and Procurement the range stands in Period as “Jan to Mar 2027”; another choice there takes it off. A kept view holds it in the place of its months, so nothing of the kept views on the server is changed. When a later plan does not have the range any more, the view opens without it and says so (T088).
- Material Explorer takes any number of months from 1 to 12 now, since a link may bring 4 or 5.
- Not here: Shortage Analysis, Material Plan and Reports begin with the month of the files. Overview has no link to Shortage Analysis or to Reports.
- MO Readiness and Procurement say a range that the plan does not have as Overview does, with the same sentence and the same way back; before, they said that the orders could not be read, with a “Try again” that could not help.

Ran: 200 made-up plans over a year, each with a range drawn at random, every figure against the lists of the same range; 60 plans whose ranges add up to the whole. On about 9,000 orders, 1440, 1280 and 390, light and dark: nothing is cut, and Ready Now and Late delivery are the numbers of their lists.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. Read with the repairs at afee7eb: nothing found that stops it.
