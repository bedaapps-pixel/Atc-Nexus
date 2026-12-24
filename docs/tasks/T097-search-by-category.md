# T097 · The search finds a material by its category
After: L007. Piece: the first small change after `hadi-ui` 0.17.5. Found by: the comparison with the book (page 17: “Search exact or partial code, name or component path”).

## Why
Whoever typed a category into the search got nothing, though the path of the category stands with every material and has a filter of its own.

## Done when
- A part of the path of a category finds its materials in the list, alone and together with words of the code or the name.
- The Excel file of that list holds the same rows and says what was searched.
- The search with Ctrl and K finds the same. Those whose own code or name has the words come first there, since it shows twenty and a category can hold hundreds.

## Test
`pages.test.tsx`

## Built
Before: “insulation” found nothing in a category “Raw Material / Insulation”. After: its materials, in the list, the file and the search with Ctrl and K. The path can be typed with or without the spaces around its “/”, and a “/” in a code or a size is searched as it stands. One rule for all, in `search.ts`. No figure and no calculation is touched.
