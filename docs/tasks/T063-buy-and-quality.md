# T063 · Buying: what to buy, and what quality holds
State: planned. After: T055, T062. Feature: P027, P028. Rules: R012, R019, R030. Batch: 2.
Release: 2. Book: C13, C14, C36, A19, A52; p14, p18.

## What
The views Buy and Ask quality, and the panel of a material to buy (drawings 07 and 08).

## Why now
The quantity and the day in one line that can be sent.

## How
`frontend/src/pages/BuyTab.tsx`, `QualityTab.tsx`, `BuyPanel.tsx`; one line for each in `BuyingView.tsx`.

## Done when
- The quantity is the one on Materials, and a link opens the material there.
- What has to arrive first stands first; a day that has passed says “as soon as possible”.
- Quality lists only holds that would help an order: on hold, short at month end, what it would cover, still short.

## Test
- `frontend/src/pages/buy.test.tsx`; the browser test `buy` in the new file `frontend/e2e/buy.spec.ts`.
- Row 9 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. The findings of the last reading are repaired; the repairs themselves were not read again.

## Questions
None.

## Built

## Review
