# Business Rules

Rule version: `2026.12.2` (`backend/nexus_engine/rules.py`). Any change requires an owner decision, a version bump and a regression test.

`2026.12.2` (22 Dec 2026) corrects the calculation where it did not follow the approved rules below. No order or action of the 16 Dec 2026 export changed.
- A parent order is Data Issue when a linked child order has no component rows (C11: such an order is never treated as ready).
- An excluded material no longer makes an order Data Issue through a negative or missing quantity (C42).
- Quantities are read with ten decimals, as they are stored, so that Excel's binary noise never becomes a shortage.

## Owner decisions (19 Dec 2026)
| # | Decision |
|---|---|
| Q2 | Stack as specified in MASTER_PROMPT (Django/DRF/PostgreSQL/Celery/Redis, React/Vite/Tailwind/shadcn/TanStack) |
| Q3 | Build order: documents, then calculation engine with acceptance tests, then foundation, then Data Center, then screens |
| Q4 | Real Odoo workbooks may be used inside the private build environment for reconciliation; never committed |
| Q5 | C43 discrepancies are flagged in both directions with tolerance 0.001, only where they change a line's coverage (see below). Reconfirmed by the owner on 19 Dec 2026 after seeing the impact (~720 orders to Data Issue, purchase advice withheld for 20 materials) |
| Q6 | Horizon default 6 months, extendable to 12 in the UI; the engine always allocates all dates |
| Q7 | Task manager override is an individual `Task Manager` grant; Super Admin has it implicitly |
| Q8 | Notifications are in-app only in V1 (new revision, task assigned to me, comment on my task) |
| Q9 | Docker Compose and Ubuntu install guide are delivered; no deployment until hosting is approved. Approved and deployed on 22 Dec 2026 |
| C11 | An eligible MO with zero component rows is Data Issue. An MO with components but no positive material line is No Material Lines |

## Demand (C1, C2, C8–C12, C17, C30–C33, C44)
- Eligible states: Confirmed, In Progress, To Close. PCON follows identical rules.
- Material lines: component category root `Raw Material` or `Consumables`. Parents that make Semi-FG stay in scope.
- Quantity: `Components/Real Quantity` exactly once. Never multiplied, never reduced by U/V, BoM fields are comparison only: rows whose BoM is absent or names another code are listed in Data Quality (`nexus_engine/bom.py`).
- Zero quantity is visible and consumes nothing. A missing quantity is unknown.
- Pool key: exact `(Internal Reference, UoM)`. No unit conversion. No description matching.
- Demand date: calendar date of MO Start. Starts before the first day of the snapshot month are backlog, folded into the snapshot month once.

## Opening stock (C13–C15, C28–C29, C36)
`Opening = max(0, signed On Hand − HM01 On Hand)` per pool, once. No inventory row or a different unit makes the pool **unknown**. A hold in a different unit is unknown. `Free To Use`, `Forecasted` and the `Incoming` field never add supply.

## FIFO priority (C16–C18, C35)
Start date, then numeric order number after the last `/`, then split suffix (`9 < 10 < 10-001 < 10-007 < 10-010 < 11`), then source row. Prefixes never matter. Two different orders with identical date and number, or an order number that cannot be ranked, make the pool **unresolved**: no allocation, Data Issue, reason shown. Partial allocations are kept even if another material blocks the order.

## Receipts (C19–C27, C47)
- Eligible: Status `Ready`, source `Partner Locations/Vendors`, code, unit, positive open quantity, scheduled date.
- Scheduled before the Snapshot Date: overdue. Credited once in the snapshot month, no confirmed date, "Overdue Incoming — Delivery Date Unconfirmed".
- On or after the Snapshot Date: day 1–24 usable next calendar day; day 25–end usable on day 1 of next month.

## Allocation per line
`S = min(stock left, Q)`, then overdue credit `C`, then dated receipts `D` in usable-date order (including beyond the horizon), then `U = Q − S − C − ΣD`. Identity `Q = S + C + ΣD + U` is asserted for every line; no lot is over-allocated.

## Four shortage measures
| Measure | Formula |
|---|---|
| Gap at Start | `Q − S − D(Start)`; unknown when Start is before the Snapshot Date |
| Period shortage | `Q − S − C − D(end of need period)` summed per period |
| Uncovered (purchase) | `U` |
| Closing balance | previous closing + all eligible receipts usable in the period (+ all overdue open quantity in period 0) − demand. Period 0 opens with usable opening stock |

## Readiness (C39, C45)
Per line, in order: Data Issue → Uncovered Shortage → Late Material → Covered by Incoming → Ready Now. An order takes the most severe status of its own lines plus lines of linked Semi-FG child orders. Data Issue covers unknown stock, unresolved priority, missing code/quantity (D54), C43 supply risk affecting the line, and full coverage that depends on overdue credit. Ready date: snapshot date for stock-only lines, last usable date for dated lines, unknown otherwise. Days late = `max(0, ready − Start)`; unknown for past Starts covered from stock.

## C43 supply verification (owner decision Q5)
Compare eligible transfer quantity with inventory `Incoming` per pool. Never add them together.
- Transfers above control (**overcount** risk) affect lines that use overdue or dated receipts.
- Control above transfers (**undercount** risk) affect lines that are uncovered, late, or depend on overdue credit.
Affected lines become Data Issue; purchase and expedite advice for the pool is withheld and a Verify Supply action is shown.

## Linked orders, SEC Item, overlap
- Child qualifies when it is Semi-FG output, its Source is a different eligible parent, the parent has a positive Semi-FG component with the child's product code, and both share the same nonblank SO line. Cycles are guarded. Child demand is never duplicated.
- SEC Item: bracketed product code matched to Classification `Code`; a single valid label (not `-`) is Direct; otherwise a unique label from eligible Finished Good orders with the same SO line is Via FG; several are Ambiguous; none is Unassigned. Combined labels such as `7019/7023` stay one label. Product group uses the same method on `Main Product`.
- MO and PCON sharing SO line and product are flagged for review. Demand is reduced only by approved adjustments with evidence (no self-links, chains or duplicates; capped by the original quantities of both lines over all their links).
- An approval names one MO line and one PCON line of the same material and unit, which of them keeps the need, the shared quantity and the proof. It belongs to one snapshot. The active data is recalculated as a new revision; removing the approval restores the earlier numbers. On newer data an earlier approval is offered again, never applied by itself.

## Stock transfer comparison (C35, A43)
Advice only: nothing is stored, and FIFO priority stays as it is. An order that lacks stock is compared with an earlier order that holds some. The given quantity moves from the giver's stock to the receiver's; both lines are then covered again from the open receipts in FIFO order, with the same dates and statuses as everywhere else. Suggested givers wait for something else anyway. The result shows both orders, and every parent or other order whose status or date would change.

## Procurement (selected month range)
| Action | Rule |
|---|---|
| Purchase Required | Σ uncovered of selected lines; supplier Unassigned |
| Expedite Delivery | Dated quantities usable after the line's Start, per receipt; target = latest receipt date that the availability rule makes usable by the earliest affected Start; days = scheduled − target; a past target is flagged |
| Late Delivery | Every overdue open lot (always listed when the range starts at the snapshot month) with credit allocated to selected lines and days overdue |
| QC Hold Review | Positive hold with purchase, late-credit or expedite exposure. Potential relief = min(worst month-end deficit in range, held); never credited |
| Verify Supply | C43 risk affecting selected lines |
| Data Issue | Unresolved pool with selected demand |
Supplier origin: `Saudi Arabia` → Local, other named country → Import, blank/Unknown/N/A/`-` → Unknown.

## Global exclusions (C40–C42)
Shared list of reviewed full codes. Suppresses readiness impact, alerts and procurement actions only. Demand, stock use, receipts and balances are unchanged.

## Precision
Decimal everywhere; display up to two decimals; never hide a shortage that rounds to zero.

## Reconciliation against the earlier pilot (16 Dec 2026 data)
With the pilot's one-direction C43 check, the engine reproduces the pilot exactly: Ready Now 1,790, Covered 364, Late 98, Uncovered 2,946, Data Issue 3,922 + 23 (C11), No Material Lines 111 − 23. Purchase 350, Expedite 67, Late Delivery 271 materials. With the approved Q5 rule, 39 undercount pools move about 720 orders from Uncovered/Late to Data Issue and withhold purchase advice for 20 materials.

Checked again with the final version on 22 Dec 2026 by running the pilot's own code beside it:
- QC Hold Review 29 against 30: one held material has its purchase advice withheld by the approved C43 rule.
- 824 action rows against 793: with the pilot's C43 rule, late (369), purchase (350) and expedite (74) rows are identical line by line, and the pilot does not count QC review (30) and data issue (1) rows. The approved rule turns 20 purchase and 2 expedite rows into Verify Supply (23 rows) and gives late 369, purchase 330, expedite 72, verify 23, QC 29, data issue 1.
- 585 materials against 586: the pilot lists one material with unknown stock whose only demand is zero; it needs no action.
