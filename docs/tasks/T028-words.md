# T028 · Every sentence is true, and one thing has one name
After: T027. Piece: 1. Found by: the review (T019).

## Why
“No delivery is open” above a delivery that was not counted; “Enough until May” about a material nobody can be sure of; receipts, deliveries and transfers for one thing.

## Done when
- As listed by the reviewer in [the log](../build-log.md).

## Test
`pages.test.tsx`

## Built
Before: the sentences the reviewers named were untrue. After: each says what the calculation knows; deliveries are called deliveries everywhere, and a transfer that is over is not called unready.

Two server tests and five page tests failed before and pass now. Left for the next piece: the sentences of the pages stand in the pages, and only the words for states in `words.ts`; the owner wants all in one place for an Arabic version.
