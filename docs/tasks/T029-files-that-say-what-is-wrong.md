# T029 · Files that are refused say what to put right, all at once
After: T028. Piece: 1. Found by: the review (T019).

## Why
A hold file with nothing on hold stopped every upload. Some faults came to light only on the second or third try, and a damaged file gave “Nexus could not”. After a refusal the chosen day had jumped back to today.

## Done when
- No quality hold is a good hold file.
- Each fault of the reviewer's list names the file, and the row where there is one.
- After a refusal the day and the files are still there.

## Test
`test_t029_…`, `pages.test.tsx`

## Built
Before: a hold file with nothing in it stopped every upload, and the other faults were as the reviewers said. After: everything that is wrong is said in one answer, with the file and the row; numbers above 1,000,000,000,000, days outside 2000 to 2099 and cells with an error are refused by their row or file.

Seven server tests and one page test failed before and pass now. The company's own files read as before, and every figure is the same.
