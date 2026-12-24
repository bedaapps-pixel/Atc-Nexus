# T120 · Activity: who did what, with its result
State: planned. After: T117. Feature: P054. Rules: R062. Batch: 4.
Release: own, the team (T127). Book: p21 (record, view activity history), p22 (audit changes); I07.

## What
Everything p21 names leaves a line, with its result, and a Super Admin can read, filter and take it. Drawing: `docs/shots/plan-4/11`.

## Why now
Some of it is written today and no page shows it. What is refused is not written at all.

## How
- `web.note()` gets kind, result and the number of what it speaks of. Lines from before keep “done”.
- New lines: a sign-in that was refused, signing out, accounts and rights, exclusions, deductions, kept shared settings, tasks given, handed over and completed, files taken (which, how many rows, which plan), an upload that was refused.
- A refused sign-in is written with the name only when an account has that name. Otherwise it says “an unknown name”: people type their password into the wrong box.
- `backend/team/activity.py`: 100 lines at a time, by person, kind, day and word. View `ActivityView.tsx` in Settings.
- Never in a line: a password, a session, what a file holds, the words of a comment.

## Calls
`GET /api/activity?who=&kind=&from=&to=&q=&before=` · `POST /api/activity.xlsx`

## Done when
- Each kind p21 names has a test that does it once and once in vain, and finds both lines: actor, time, action, result, target.
- No line can be changed or deleted, by nobody, also not at the server through the application (T116).
- Going back to an earlier plan leaves every line, and adds one.
- 100,000 lines: the page answers within a second.
- Whoever is not Super Admin: refused, with the address typed in as well.

## Test
- `test_t120_…` in the new file `backend/tests/test_activity.py`; `frontend/src/pages/activity.test.tsx`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built

## Review
