# T031 · The pages keep up with the person
After: T030. Piece: 1. Found by: the review (T019).

## Why
Fast typing in the search lost letters. Findings of one kind stood under another title. The end of a slow calculation never showed. Nothing said that an upload was ready or gone.

## Done when
- Typing without a pause keeps every letter.
- The menu says when an upload is ready, and the page until when it waits.
- Trying again shows that it tries.

## Test
`pages.test.tsx`

## Built
Before: nine page tests failed, one for each point the reviewers raised. After: all pass. The menu shows a count at Data, a message says when an upload is ready, refused or gone, and the page names the hour until which it waits.

Also repaired here: asking again every second and a half threw away every answer that took longer than that, so with a slow server the end of the calculation never showed.
