# T125 · Errors that happened
State: done. After: T116. Feature: P055. Rules: R065. Batch: 4.
Release: own, the team (T127). Book: p21 (no credentials in logs); the longer document (page of errors).

## What
When Nexus itself fails, the person gets a number, and a Super Admin finds that number with what failed and how often.

## Why now
The owner had to point out this page in the old one. Today it takes someone who reads the records of the server.

## How
- The server writes an own fault of an address, of the worker, or one that a page sends in: where, kind, version, first, last, how often. The same fault is one line that counts up.
- Not in it: an address's question, a name, a figure, what was typed, the text of a fault that might hold one of these. The place in the program and the kind are enough.
- What a page sends in is limited: 10 in an hour for each session, 1 KB, and only while signed in.
- View Errors in Settings, with “Mark as looked at”. Lines older than a year go.

## Done when
- A fault in each of the three places: a number for the person, a line here with the same number.
- 1,000 times the same: one line that says 1,000.
- A fault whose words hold a material code and a password: neither stands in the line.
- Writing the line fails too: the person still gets the ordinary answer.

## Test
- `test_t125_…` in the new file `backend/tests/test_faults.py`; `frontend/src/pages/faults.test.tsx`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built
`backend/team/faults.py` (keeps, counts), `errors.py` (the addresses). Caught in `web.call`, in the worker (`jobs.py`, `work.py`) and in the frame of the pages (`Fence` in `App.tsx`). Page: `FaultsView.tsx`, `api/faults.ts`, `words/faults.ts`; behind the switch `team`.

| Address | Sends | Answers |
|---|---|---|
| `GET /api/faults` | | `rows`, the newest 500, and `new`: how many nobody looked at |
| `POST /api/faults` | `page`, `kind`, `at`: from a page that broke, by anybody signed in | `number`, or null |
| `POST /api/faults/{id}/seen` | `count`: how often it had happened when it was read | the list; 409 `changed` with `list` when it happened again |

A row: `id`, `number` (“E-12”), `place`, `kind`, `version`, `first`, `last`, `count`, `new`, `seenAt`, `seenBy`.

- The place is the last line of ours that the fault went through; the address stands by its pattern, without what was asked.
- One that happens again after it was looked at is new again. Who looked first stays.
- Lines a year old go with the clean-up of the worker.
- The number beside the tab stands on every view of Settings.

Run: `test_faults.py` (14), `faults.test.tsx` (6), and `activity.spec.ts`.

## Review
ok: read and tried by separate agents who built none of it, 25 December 2026: every address with every kind of account, two people at once, the accounts of before; and the pages walked as each person at 1440, 1280 and 390. One fault stopped the release (a new password written over in the same second); it is repaired and was tried again. Noted for later: names that look alike, no hourly limit on changes of a task, no way back to an earlier plan for an Engineer who published.
