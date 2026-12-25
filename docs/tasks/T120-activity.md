# T120 · Activity: who did what, with its result
State: done. After: T117. Feature: P054. Rules: R062. Batch: 4.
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
`backend/team/activity.py`, `acts.py`; `web.call(act=…)` on every address that changes something or writes a file. Page: `ActivityView.tsx`, `api/activity.ts`, `words/activity.ts`, the tabs in `SettingsTabs.tsx`; behind the switch `team`.

| Address | Sends | Answers |
|---|---|---|
| `GET /api/activity` | `who` (the name to sign in with), `kind`, `from`, `to`, `q`, `page`, `before` | `total`, `size`, `before`, `rows`, and the choices `people` and `kinds` |
| `POST /api/activity.xlsx` | the same but the page, and `shown`: it in words | the file, 20,000 lines at most, the newest |

A line: `id`, `at`, `who` (`id`, `name`, `fullName`, `photo`), `did`, `about`, `result` (`done`, `refused`), `why`.

- **Chosen:** pages with a number, and `before` as the line they all begin behind: a line that comes meanwhile moves nothing, and a person can go back a page.
- **What was refused** says why in words of ours by the code of the refusal, never what was typed. A fault of Nexus has its number of T125 behind it. Sixty lines in an hour for one person and act, and the last says that there were more.
- **The kinds:** every act has one in `ACTS`; an act that no address names, or an address that names none it should, fails a test.
- **Lines of before:** they have no kind; it is found from what was done. Their `detail` can hold the quantity of a deduction (piece 3: it is the proof of one). The page, the file and the search never show it.
- A preview that a newer upload throws away has no line of its own: the newer upload is the line.
- The tab and its address are there only for whoever has the right.

Run: `test_activity.py` (20), `activity.test.tsx` (9), `activity.spec.ts` in Chromium at 1440, 1280 and 390, light and dark, with our letters and wider ones.

## Review
ok: read and tried by separate agents who built none of it, 25 December 2026: every address with every kind of account, two people at once, the accounts of before; and the pages walked as each person at 1440, 1280 and 390. One fault stopped the release (a new password written over in the same second); it is repaired and was tried again. Noted for later: names that look alike, no hourly limit on changes of a task, no way back to an earlier plan for an Engineer who published.
