# T084 · Settings: materials left out
State: done. After: T083, T060, T062, T064, T081. Feature: P042, P043. Rules: R042, R043, R044. Batch: 3.
Release: 2. Book: C41, A48, I08; p13 (Global exclusions), p21.

## What
The page Settings with its first view: the list, leaving out by code, by the beginning of a code or by category, and counting it again (drawing 07).

## Why now
One list for all, that says since when and why.

## How
`planning/excluded.py`, `frontend/src/pages/SettingsView.tsx`, `words/settings.ts`. Written with the version that was read. The panel of a material on Materials has “Leave out” as well. MO Readiness, Procurement, Shortage Analysis and Overview say how many materials are left out, with a link to the list.

## Calls
`GET /api/excluded` · `GET /api/excluded/find?text=&category=` → the codes with how many orders wait for each · `POST /api/excluded {codes: [{code, uom}], why, version}` · `POST /api/excluded/back {codes, version}`. 403 without the right to publish, 409 `changed` with the list as it is now.

## Done when
- Only what is ticked is left out: a new upload with a new code of the same beginning does not add it, and the page says “1 new code begins like these” (A48).
- Before it is saved, it says how many orders would no longer be held.
- Who only reads sees the list and no button, and the server refuses them (I08).
- Who, when, which codes and why stand in `Event`, for taking back in as well.
- An excluded code that is not in the new files stays on the list and says so.

## Test
- `test_t084_…` in `backend/tests/test_left_out.py`; `frontend/src/pages/settings.test.tsx`; the browser test `leave out`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
On 24 December 2026, behind the switch `settings`: `planning/excluded.py`, `SettingsView.tsx`, `words/settings.ts`.
- Two more calls than in the paper: `POST /api/excluded/look` says before saving how many orders would no longer be held, and how many of them wait for something else too; `POST /api/excluded.xlsx` writes the list that is shown.
- There is one form, in Settings. The panel of a material leads to it with the material ticked, and back from it; “Open the list” leads to its row.
- “Orders it would hold” stands beside each material, so that what the list hides can be seen.
- A code that begins like one of the list and is not on it stands under “New, and begin like those”, without a tick.
- When somebody else changed the list first, the form stays as it was filled in, shows the list of now, and takes the second press.
- On a phone each material is a card.

Run: `settings.test.tsx` (28), `e2e/settings.spec.ts` (9: 1440, 1280 and 390, light and dark, with axe and by keyboard). Looked at with a plan of the plant's size in a real Nexus.

Found on the way, there before and not touched: on Material Plan the link of a supplier under a delivery is lower than WCAG 2.2 asks of a target (2.5.8), and in MO Readiness the button “With …” has another name for a screen reader than it shows. This spec reads only its own part of these pages.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. Nothing found that stops it; small things are repaired in 1e3e800.
