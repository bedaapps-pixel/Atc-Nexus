# T087 · Data: written twice?
State: planned. After: T086, T059. Feature: P044, P045, P046. Rules: R045, R046. Batch: 3.
Release: 3. Book: p13, p18; I08.

## What
The view “Written twice?” on Data: the pairs, the two side by side, what to take off, the proof and what would change (drawing 03).

## Why now
A list nobody can act on would only worry.

## How
`frontend/src/pages/PairsView.tsx`, `PairPanel.tsx`, `words/data.ts`. The number on the view is what still has to be looked at.

## Done when
- The quantity offered is the smaller of the two; it can be lowered, and not raised above it.
- Without words under “How do you know” the button says what is missing.
- Who may not approve sees the pairs and what was decided, and no button.
- With no pair the page says that none was found, not an empty table.
- On a phone the pair can be read and decided.

## Test
- `frontend/src/pages/pairs.test.tsx`; the browser test `written twice`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built

## Review
