# T117 · Rights in one place, and every address looks
State: planned. After: T116. Feature: P052. Rules: R053, R054, R066. Batch: 4.
Release: own, the team (T127). Book: p21 (matrix, server-side authorization); I08.

## What
One table of rights in the code, one question that every address of the server asks, and `/api/me` that tells the page what the person may do.

## Why now
Today there are two kinds of people: whoever may publish, and everyone else. Accounts, tasks and activity need finer rights, and those have to be there first.

## How
- `backend/team/rights.py`: the twelve rights with what each role has (yes, by grant, no), and `may(user, right)`. A Super Admin is `is_superuser` as today, an engineer `User.engineer`, everyone else a viewer.
- `web.call(method, right="…")` takes the place of `publish=True`. An address without a right named does not start: a test goes through `urls.py`.
- The rights are read at each request, not kept in the session: a right taken away ends with the next press (R054).
- Publishing, reasons, left out materials and deductions ask for their own right. **As long as the owner has not said yes to the table (R066), only a Super Admin has them, as today.** The table is one constant; his yes changes that constant and nothing else.
- The page hides what a person may not do; the server refuses it all the same.

## Done when
- For each right and each role: allowed or refused as the table says, asked straight at the address, without the page (I08).
- A session that is open while a right is taken away: the next press is refused, with words that say so.
- An unknown right, or an address without one: the application does not start.
- With the table of today every test of the server that is there passes unchanged.

## Test
- `test_t117_…` in the new file `backend/tests/test_rights.py`: one table of address by role, whole.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
To the owner: the table of rights (question 1 of the plan). The task does not wait for it; opening the rights does.

## Built

## Review
