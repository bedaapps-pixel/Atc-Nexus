# T064 · The page Overview
State: done. After: T056, T059. Feature: P034, P036. Rules: R009, R018, R020, R027, R031, R035, R036. Batch: 2.
Release: 3. Book: C24, C39, C45; p17 (Overview).

## What
The page the app opens on (drawings 01 and 11 of `docs/shots/plan-2-book/`; for the chart also 13 and 14 of `docs/shots/plan-2/`): six cards, the readiness chart, the critical materials, the overdue suppliers.

## Why now
The day begins with one look at the whole plant.

## How
`frontend/src/pages/OverviewView.tsx`, `words/overview.ts`. The table “which answer frees the most orders” and the four steps of the drawing before are not built.
- Period: the month of the files, three months, six months (first). The range of one's own comes with T080.
- Cards: Ready Now and Uncovered Shortage count orders; Expedite, Late delivery, QC review and Purchase required count a code in a unit, once.
- The chart: the states of page 12 and No material lines, with a choice of product group for the chart and its export alone.
- Critical materials: action, quantity, unit, affected orders, earliest need. Overdue suppliers: Local, Import or Unknown, late lines, the oldest, the orders that wait.

## Done when
- Someone who did not build it says in five seconds what to do first, and why (S10).
- Each card says what it counts, orders or materials, and opens exactly those rows: orders on MO Readiness, materials in Procurement By Material.
- For one month the page says that the figures of materials show that month and the next two (p17).
- A bar opens exactly its orders. The part of Data Issue that waits for a confirmed date stands inside its bar, with the words of C24, and opens exactly that part.
- The product group changes only the chart and its export, and the page says so.
- Critical materials and suppliers stand in the order of R035 and R036.
- Without a plan the page leads to the upload; with old files it says of which day they are.
- On a phone the cards stand in rows of two, then the chart, the suppliers, the materials.

## Test
- `frontend/src/pages/overview.test.tsx`; the browser test `overview` in the new file `frontend/e2e/overview.spec.ts`.
- Rows 10 and 14 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
24 December 2026. `OverviewView.tsx`, `words/overview.ts`, a block at the end of `app.css`; behind the switch `overview`.

- **Every figure is a link made by `to`**, with the months of its own figure (`months.orders` or `months.materials` of the answer). A 0 is no link, and where the page behind it is not released the figure stands without one. A bar and the part of Data Issue that waits for a day carry the product group too. A supplier opens his late lines with his panel, his orders those that count on them (`held` with `kind=confirm`), the foot every late line.
- **The bars** are drawn here on one scale, with the state's name and number beside each; the colours are the tones of the states. The two parts of Data Issue are two steps of its violet, and the link under it carries the mark of its part. Red and amber are too near each other for some eyes (checked with the validator of `dataviz`), so the words carry the meaning.
- **One Export**, the green one at the top (p18), writes the orders of the chart (`view: readiness`, with the group). The drawing has a second button at the chart; two buttons for one file were not built. It shows with the switch `excel` (T058).
- **All critical materials**: “Show all 27” puts the rest under the first ten (`all=1` in the address). For that the server knows `GET /api/overview?critical=all`. The drawing led to Shortage Analysis, which lists every material and so not those that were counted.
- **What stands in full** beside a material is the action Material Explorer names first; one with nothing to do now stands last. A material opens Material Plan as in the drawing, and its panel in Material Explorer while the switch `plan` is off (`to.short`).
- **One month**: `monthsOf` and `Period` in `parts.tsx` know it now, or a link for one month would have opened six.
- A group in the address that these months do not have stays chosen, and the chart says that it has no order.

Run: `overview.test.tsx`, 29 tests, each figure held against the rows its address opens, on the made-up plant and on the answers of the server; `e2e/overview.spec.ts`, 15 tests, at 1440, 1280 and 390, light and dark, the last one on a running Nexus with 4,803 orders, for 1, 3 and 6 months, with and without a group. Not done: the five seconds of someone who did not build it, and the pages behind the links, which are built at the same time.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
