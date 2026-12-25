# T087 · Data: written twice?
State: done. After: T086, T059. Feature: P044, P045, P046. Rules: R045, R046. Batch: 3.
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
On 24 and 25 December 2026, behind the switch `twice`: `/data/twice`, `DataTabs.tsx`, `PairsView.tsx`, `PairPanel.tsx`, `words/data.ts`.
- **Other than the drawing: no quantity stands in a box by itself.** Each box is empty, with “Put in 6” beside it, one press for one material. Nothing is taken off that nobody put in, and there is no button for all of them.
- Which of the two asks for less is chosen; the reservation at first.
- The button says what is missing: “Say how much is written twice”, “Say how you know it”, “Working out what would change”. A press on it leads there. Only what was looked at can be approved.
- What was taken off in the plan before is shown with its proof and its name; “Put these quantities in” fills the boxes, and the proof is asked for again.
- The unit stands with the name of the material and not in the box: a long one ran over the number.
- Where a need was taken off it is said: in the line with the day of the files (“2 taken off”, with the way to the list), in Material Explorer, Material Plan, Shortage Analysis, Procurement and Overview beside the material, in the panel of a material with both orders, the proof and who approved it, in MO Readiness as “Written twice with”, and in Report Notes of every file.
- The page asks every second and a half while the plan is being worked out, and says when it is done, or that the decision was taken back.
- On a phone the line with the day of the files may take two lines, since more can stand in it.
- After the first check, 25 December: whoever only reads sees what was taken off before as well, without the button. Below a decision for a part stands what still counts in both.
- `pairs.test.tsx` failed now and then, since one test read the panel while it still said “Loading”. It waits for the answer now, and the made server lets it wait on purpose.

Run: `pairs.test.tsx` (20) on the answers of the server; `e2e/pairs.spec.ts` (12: 1440, 1280 and 390, light and dark, wide letters, keyboard, phone, axe); all specs of the pages, and those that need a running Nexus. Looked at in a running Nexus with a plan of the plant's size and 230 pairs, light and dark, at the three widths.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. It may be released; what was found is repaired in a4aadff, and read again at afee7eb.
