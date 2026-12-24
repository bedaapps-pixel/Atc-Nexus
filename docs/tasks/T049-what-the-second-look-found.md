# T049 · What the second look found
After: T048. Piece: 1. Effect: heavy. Found by: review 2, code 1 to 7; use 1 to 11 and 15; look 3, 4 and 8. The last round of repairs.

## Done when
- A delivery stands with its own unit, and at every material of its code, counted only where the unit is the same.
- The empty value of a column can be ticked and written to Excel; a list of filters that is too long ends with a mark.
- The plan in use changes while an upload is worked out: the upload is worked out again before anybody sees it.
- The stock twice, or one of stock and hold missing, hides nothing in the other files and blames no file wrongly.
- The plan that was in use before stands in the list at once, not after the clean-up.
- A refusal to publish stays while the files are compared once more, and nobody is told of a comparison as if it were a new upload.
- A filter on the findings ends with the files. The findings close with the upload, whoever drops it.
- The day is asked again when all the files are other ones. A name chosen twice is said. “These files are older” says how a wrong day is put right (other words since T073).

## Test
`test_t049_…` in `test_review.py`; “T049” in `pages.test.tsx`

## Built
Seven server tests and four page tests failed on the version before and pass now. The delivery is looked up by its code when a material is opened, so the tie that T044 wrote into the table is gone.

## Left, by name
| What | Why |
|---|---|
| A hold is blamed for what is wrong when the stock file cannot be opened | The damaged file is named beside it; the next upload clears both |
| “Nexus does not answer” stays in red after it answers again | Goes with the next press |
| The focus falls to the start of the page after Publish | With the keyboard work for Hadi |
| A shortage that also counts a late delivery does not say so | The owner's to say: “Confirm delivery” stands at that material, first of its actions |
| Names tried one after the other from one address are slowed by Traefik only | `release.md`; each name still locks after five |
| No test sees “Not sent”, the hour in the question, the mark's sentence in the card | Seen by two readers; no figure hangs on them |
