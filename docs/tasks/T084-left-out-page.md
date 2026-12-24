# T084 · Settings: materials left out
State: planned. After: T083, T060, T062, T064, T081. Feature: P042, P043. Rules: R042, R043, R044. Batch: 3.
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

## Review
