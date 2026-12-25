# T130 · The map of an order, and two of a kind side by side
State: built. After: T061, T063, T129. Rules: R024, R035, R040. Promises: P080, P081.
Release: a joint one.

## What
`/orders/map` draws one order: who gives what, for which material and part, with what is stuck lit. `/orders/compare`, `/materials/compare` and `/procurement/compare` put two of a kind on one page, with what they have in common. No new entry in the menu: the three panels lead there, and two ticked orders.

## Why now
The owner chose it among six views on 25 December 2026 (A080, A081), and agreed to the pictures the same day.

## How
- One new address, `GET /api/orders/N/map`, for whoever may read: the answer of the panel, and beside it `gives` (what the order has of each delivery, and whether it waits for it) and `ties` (what each part is made for). It reads what the steps have worked out and calculates nothing.
- `frontend/src/order-map.ts` and `side-by-side.ts` hold what is drawn and said, without React. `MapView.tsx`, `CompareView.tsx`, `map.css`, `compare.css`, and the words in `words/map.ts` and `words/compare.ts`.
- What two suppliers free together comes from `also` of the orders that wait, as “What if they answered?” does (R024).
- Whoever only reads the reasons has ticks in MO Readiness now, to compare two. Writing a reason still needs its right.

## Done when
- Every figure is the one of its own page, also in six months, in half months and with a start of one's own.
- Nothing lies over anything at 1440, 1280 and 390, in the largest letters and with the assistant open.
- By keyboard and by finger as by mouse; light and dark.

## Test
See `docs/tests.md`, the line of T130.
