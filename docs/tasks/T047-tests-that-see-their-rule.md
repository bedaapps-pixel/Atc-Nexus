# T047 · Tests that see their rule
After: T041. Piece: 1. Effect: heavy. Found by: review 1, code 5, general 3.

## Done when
Each rule that review 1 could break with every test green has a test that fails when it is broken: the list in `docs/review/1-code.md`, finding 5, and `1-general.md`, finding 3.

## Test
Break each one at a time, see its test fail, put it back.
