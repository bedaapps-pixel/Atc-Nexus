# T130 · A card over whatever the pointer rests on
State: in work. After: T129. Rules: none new.
Release: its own.

## What
Whoever rests the pointer on a figure, a state, a bar, the head of a column or a name (material, order, supplier) reads in a small card what it is, where it comes from and what belongs to it, with the colours of the states and a small picture. The same by keyboard and by finger.

## Why now
The owner asked for it, for everything that can have it (A076), and said yes to the look from pictures on 25 December 2026.

## How
“The card over what the pointer rests on” in `docs/design.md`. The server gives one line of a list by its name; no calculation is changed.

## Done when
- Each kind of thing has its card on every page and panel, light and dark.
- A figure in a card is the one of the page.
- It covers nothing that is read, and leaves each press, hint and shortcut as it was.
- A long table is as quick as before.

## Test
- `frontend/src/tells/tells.test.tsx`, `frontend/e2e/tells.spec.ts`, `backend/tests/test_buying.py`.
