# T104 · The eight reports of page 19
State: planned. After: T089, T090, T096. Feature: P051. Rules: R048. Batch: 4.
Release: own. Book: C4, C5, C15, C36, C43, C46; p14, p19, p20.

## What
The reports of page 19 that piece 3 does not have yet, beside the three of T089. First a plan and a drawing of each, shown to the owner; then the code.

## Why now
The owner took back on 24 December 2026 that three are enough.

## How
In `backend/planning/reports.py` and on the page of T090, in the same way as the three. A report reads the answer of its page and has no figure of its own.

| Report of page 19 | One row is | Where the figures are | When |
|---|---|---|---|
| Shortages | A code in a unit | Shortage Analysis; its file is there since T102 | A choice on the Reports page here |
| MO readiness | An order | MO Readiness | T089 |
| Requirements | One need of an order and one source of it: stock, or one delivery; what nothing covers is a row too | Material Plan, the panel of an order | Here |
| Projection | A code in a unit and a month | Material Explorer | Here |
| Procurement | One action on one receipt line, or one residual to buy | Procurement | Here |
| Overdue | One late receipt line | Procurement, Late delivery | T089 |
| Expedite | One receipt line to bring forward | Procurement, Expedite delivery | Here |
| Purchase | A code in a unit to buy | Procurement, Purchase required | T089 |

Two more views that page 14 asks for: the effect of the quality hold (held, short, relief, remaining, the orders it touches) and Verify Supply (both totals, the difference, the deliveries and the orders behind it).

## Done when
- The owner has seen a plan and a drawing of each and said yes. Until then no code.
- The shares of a need add up to the need, and the rows of a delivery to no more than what is open (p19).
- Each source names the transfer and the row of the file; each need its order and the row of the orders file (C4).
- Each figure is the one of its page, on the same plan and the same months (C5).
- A late delivery has the words of C24 and no usable day; it is in the projection once, in the first month.
- Held stock is counted nowhere as supply (C36). Where two totals differ no report advises to buy or to expedite (C43).
- Each file has the sheets “Data” and “Report Notes”, with the plan, its day, the period and the filters (p20).
- The largest, requirements, opens and is written at the size of the plant; the time it may take is set with the plan.

## Test
- `test_t104_…` in `backend/tests/test_reports.py`, each report held against the answer of its page; each file opened in Excel by a person.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
To the owner, with the drawing: which of the eight are sent to whom.

## Built
The plan and the drawing of each, on 24 December 2026: T110 to T115, `docs/shots/plan-4/`. One thing is otherwise than in the table above: Requirements has one row for each need, and its sources stand in the row, under it and on a sheet of their own (R050). A row for each source would repeat a need, which p19 forbids.

## Review
