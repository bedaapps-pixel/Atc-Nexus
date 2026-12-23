# T034 · What a hold would cover, and a material nobody asks for
After: T022. Piece: 1. Found by: comparing also the actions that the first comparison had left out.

## Why
“Review hold” gave all that is held. The specification (page 14, “QC hold review”) wants the part of it that would cover what is missing: the smaller of the two. And a material that is not in the stock file, and that no order asks for in the months shown, stood under “To check”.

## Done when
- The figure at “Review hold” is the smaller of the lowest balance below zero and what the release would add; with nothing below zero there is no figure.
- The panel also says how much could be used after a release.
- A fault makes a material “To check” only when an order of these months asks for it.
- The comparison covers all five actions, and what still differs has its reason in `docs/compare.md`.

## Test
`test_acceptance.py`, `pages.test.tsx`, `tools/compare.py`

## Built
Before: 20 of 30 holds had another figure than the old results, and one material that nobody asks for stood under “To check”. After: 29 of 30 are the same, the last one with its rule in `docs/compare.md`, and all five actions are compared. Three server tests and two page tests failed before and pass now.
