# T017 · One search, also on a phone
After: T007. Piece: 1.

## Why
“bushing 36” finds “Bushing, 36 kV” on the page and nothing with Ctrl and K. On a phone the search cannot be opened at all.

## How
One rule of what fits, used by both. A button on the small bar.

## Done when
- The same words find the same materials in both places.
- On a phone the search opens with a press.

## Test
`pages.test.tsx`, `nexus.spec.ts`

## Built
Before: the same words found a material on the page and nothing with Ctrl and K, and a phone had no way to the search. After: one rule, and a button on the small bar.

Both page tests failed before and pass now. The browser test does it on a phone too.
