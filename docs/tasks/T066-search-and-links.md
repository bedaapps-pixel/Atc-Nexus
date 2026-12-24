# T066 · Search finds orders and suppliers, and the pages know each other
State: planned. After: T060, T061, T062. Feature: P031. Rules: none of its own. Batch: 2.
Release: 4. Book: p13 (SEC item), p17, p18 (search, one panel with a way back).

## What
Ctrl K finds an order, a sales line, a purchase order, a supplier, a SEC item, and a material in stock that no order asks for. The panel of a material opens the orders that wait for it, and the other way round.

## Why now
A number from a mail or a call leads to its place in one step.

## How
`frontend/src/search.ts`, `backend/planning/finder.py`; `MaterialPanel.tsx`: order and supplier become links.

## Calls
`GET /api/find?q=&revision=` → up to 8 for each kind. From 2 letters.

## Done when
- Part of a number is enough, and the exact one stands first.
- A material that nobody asks for shows what is in stock and on hold, and says that no open order asks for it (p17).
- Nothing found says what can be searched for.
- Material, the orders that wait, one order, its supplier, and back three times: each step stands as it was left, with its filter, its place and its row (p18).
- Copying a code does not open the row.

## Test
- `test_t066_…` in the new file `backend/tests/test_finder.py`; `frontend/src/search.test.ts`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. The findings of the last reading are repaired; the repairs themselves were not read again.

## Questions
None.

## Built

## Review
