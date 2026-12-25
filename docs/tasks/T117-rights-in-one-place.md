# T117 · Rights in one place, and every address looks
State: done. After: T116. Feature: P052. Rules: R053, R054, R066. Batch: 4.
Release: own, the team (T127). Book: p21 (matrix, server-side authorization); I08.

## What
One table of rights in the code, one question that every address of the server asks, and `/api/me` that tells the page what the person may do.

## Why now
Today there are two kinds of people: whoever may publish, and everyone else. Accounts, tasks and activity need finer rights, and those have to be there first.

## How
- `backend/team/rights.py`: the twelve rights with what each role has (yes, by grant, no), and `may(user, right)`. A Super Admin is `is_superuser` as today, an engineer `User.engineer`, everyone else a viewer.
- `web.call(method, right="…")` takes the place of `publish=True`. An address without a right named does not start: a test goes through `urls.py`.
- The rights are read at each request, not kept in the session: a right taken away ends with the next press (R054).
- Publishing, reasons, left out materials and deductions ask for their own right. The table stands as the owner agreed to it on 25 December 2026 (R066). Of the accounts of before only the first open one that could publish becomes a Super Admin (`team/0005`, R057).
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
- `backend/team/rights.py`: `RIGHTS`, the one table; `may(user, right)`; `rights_of(user)` for `/api/me`; `REFUSED`, one sentence for each right. Read from the database at each request.
- `web.call(method, right="…")` for every address. One that is open says `open_to_all=True`. An unknown right fails where it is written; one without a right is found by `every_one_asks` at the end of `nexus/urls.py`, which `nexus/wsgi.py` now reads at the start and not at the first request, and which `migrate` reads too, before a release touches anything.
- The three addresses of the reports name their right in `urls.py` (`asks("read", …)`), since `reports.py` was being changed at the same time. Whoever comes by later may move them into `reports.py`.
- In a view, for a part of an answer: `web.needs(user, right)`. A GET and a POST at one address: `web.one_address(read, write)`.
- `/api/me` says `rights` beside `user`; `mayPublish` stays for a page of the version before. In the pages `may(user, "…")` of `api/session.ts` decides on each button by its own right, and the green button of every page goes by `export`. Whoever has an account today sees what they saw.
- **R055 is built here**, for T118 to use: `with one_super_admin_stays(refusal):` around whatever closes an account or lowers a role. `manage.py account` goes through it, so the last Super Admin cannot be closed at the server either. Two tests of before did exactly that, and have a second one now.
- Changed on purpose: a **new** account made at the server without `--may-publish` or `--super-admin` takes no Excel files (R053), and the command says so. A new password there no longer writes the role back that somebody took away meanwhile.
- `person()` in `test_server.py` gives whoever only reads the right `export`: that is an account of today after the step of T116. No other test of the addresses was changed.

### Every address, before and now

“Before” knew two kinds: signed in, and may publish (a Super Admin). `test_rights.py` holds the same list, asks each address with every kind of account, and fails when an address is missing in it.

| Address | Before | Right now | Who has it, with the table of today |
|---|---|---|---|
| GET `/api/me` | nobody asks who it is | open | everyone |
| POST `/api/sign-in` | nobody asks who it is | open | everyone |
| POST `/api/sign-out` | nobody asks who it is | open | everyone |
| POST `/api/password` | signed in | `read` | every account |
| GET `/api/revision` | signed in | `read` | every account |
| GET `/api/data` | signed in | `read` | every account |
| POST `/api/uploads` | may publish | `publish` | Super Admin |
| POST `/api/uploads/{id}/publish` | may publish | `publish` | Super Admin |
| POST `/api/uploads/{id}/withdraw` | may publish | `publish` | Super Admin |
| POST `/api/plans/{id}/use` | may publish | `restore` | Super Admin |
| GET `/api/findings` | signed in | `read` | every account |
| GET `/api/materials` | signed in | `read` | every account |
| POST `/api/materials.xlsx` | signed in | `export` | Super Admin, Engineer, and a Viewer who was given it: every account of today |
| GET `/api/materials/idle` | signed in | `read` | every account |
| GET `/api/materials/{n}` | signed in | `read` | every account |
| GET `/api/shortages` | signed in | `read` | every account |
| POST `/api/shortages.xlsx` | signed in | `export` | Super Admin, Engineer, and a Viewer who was given it: every account of today |
| POST `/api/plan.xlsx` | signed in | `export` | Super Admin, Engineer, and a Viewer who was given it: every account of today |
| GET `/api/orders` | signed in | `read` | every account |
| POST `/api/orders.xlsx` | signed in | `export` | Super Admin, Engineer, and a Viewer who was given it: every account of today |
| GET `/api/orders/arrivals` | signed in | `read` | every account |
| GET `/api/orders/{n}` | signed in | `read` | every account |
| GET `/api/orders/{n}/map` | signed in | `read` | every account |
| GET `/api/orders/{n}/let-go` | signed in | `read` | every account |
| GET `/api/orders/{n}/from/{giver}` | signed in | `read` | every account |
| POST `/api/notes/reasons` | may publish | `reasons` | Super Admin |
| POST `/api/notes/messages` | may publish | `reasons` | Super Admin |
| GET `/api/buying` | signed in | `read` | every account |
| POST `/api/buying.xlsx` | signed in | `export` | Super Admin, Engineer, and a Viewer who was given it: every account of today |
| GET `/api/buying/supplier` | signed in | `read` | every account |
| GET `/api/buying/material/{n}` | signed in | `read` | every account |
| GET `/api/overview` | signed in | `read` | every account |
| GET `/api/find` | signed in | `read` | every account |
| GET `/api/excluded` | signed in | `read` | every account |
| POST `/api/excluded` | may publish | `leave_out` | Super Admin |
| POST `/api/excluded.xlsx` | signed in | `export` | Super Admin, Engineer, and a Viewer who was given it: every account of today |
| GET `/api/excluded/find` | may publish | `leave_out` | Super Admin |
| POST `/api/excluded/look` | may publish | `leave_out` | Super Admin |
| POST `/api/excluded/back` | may publish | `leave_out` | Super Admin |
| GET `/api/pairs` | signed in | `read` | every account |
| POST `/api/pairs.xlsx` | signed in | `export` | Super Admin, Engineer, and a Viewer who was given it: every account of today |
| GET `/api/pairs/{order}/{reservation}` | signed in | `read` | every account |
| POST `/api/pairs/look` | may publish | `deduct` | Super Admin |
| POST `/api/pairs/approve` | may publish | `deduct` | Super Admin |
| POST `/api/pairs/both` | may publish | `deduct` | Super Admin |
| POST `/api/pairs/undo` | may publish | `deduct` | Super Admin |
| GET `/api/rules` | signed in | `read` | every account |
| GET `/api/reports` | signed in | `read` | every account |
| POST `/api/reports/{name}.xlsx` | signed in | `export` | Super Admin, Engineer, and a Viewer who was given it: every account of today |
| GET `/api/reports/{name}` | signed in | `read` | every account |
| GET `/api/views` | signed in | `read` | every account |
| POST `/api/views` | signed in | `read` | every account |
| POST `/api/views/open` | signed in | `read` | every account |
| POST `/api/views/delete` | signed in | `read` | every account |
| GET `/api/ring` | signed in | `read` | every account, its own ring |
| POST `/api/ring` | signed in | `read` | every account, its own ring |
| POST `/api/me/own` | signed in | `read` | every account, its own settings |
| GET `/api/dashboard` | signed in | `read` | every account, its own dashboard |
| POST `/api/dashboard` | signed in | `read` | every account, its own dashboard |
| POST `/api/dashboard/show` | signed in | `read` | every account, its own dashboard |
| POST `/api/dashboard/look` | signed in | `read` | every account |
| GET `/api/dashboard/7` | signed in | `read` | whoever it is shown to |
| GET `/api/health` | nobody asks who it is | open | everyone |
| GET `/api/… (anything else)` | nobody asks who it is | open | everyone |

`GET /api/findings?upload=…`, the findings of a preview, asks for `publish` beside `read`, as before. `/api/data` tells only whoever has `publish` of an upload that waits, as before. Every other address is a page of the application without a figure, open as before.

Held against the server of before, address by address, with a Super Admin, an account that only reads, one with a temporary password, a closed one and nobody: 55 addresses each, on one database with two published plans. Status and answer were the same before the step of T116, after it, and with the server of before on the new tables. What differs: `rights` in `/api/me`, and the sentence of a refusal, which names what it is about now where it said “cannot change the plan”.

### Where it meets the repair of the sign-in (PR 45)
- `planning/views.py`: it changes `sign_in` and `password`, and both end with `JsonResponse(_me(request))`; here only the decorator of `password` and `_me` changed. Both import lines from `.web` need both lists. `_me` stays a dict.
- `planning/web.py`: `let_try` and its limits there, `call` and `note` around it here; the constants above stand beside each other.
- `management/commands/account.py`: both change the imports and the end of `handle`. Keep the `with one_super_admin_stays(…)` around the write, and put its line that forgets the tries after it.
- Settings and middleware: it changes none. `door.py` asks for no right and needs none.

### Run
The whole backend suite, 986 passed; `npm run check`, 779 passed; `scripts/try-back.sh origin/main` with the stand-in for docker, true; the browser specs on the running application, `nexus` and `after` 24 passed, `pages` 261 passed and 1 failed. Not run: real containers.

Two specs fail and neither file was changed here:
- `find.spec.ts`, “back three times”, is unsteady: it counts the panel of the page before while that panel is going, and then waits for its title. With the pages of before this work it failed 4 times in 12, with these 3 times in 12.
- `nexus.spec.ts`, “holds as many materials as a plant has”, looks for a figure that the large made-up sample no longer has when it is made afresh; it passes with an older one. Not tried on the version before.

## Review
ok: read and tried by separate agents who built none of it, 25 December 2026: every address with every kind of account, two people at once, the accounts of before; and the pages walked as each person at 1440, 1280 and 390. One fault stopped the release (a new password written over in the same second); it is repaired and was tried again. Noted for later: names that look alike, no hourly limit on changes of a task, no way back to an earlier plan for an Engineer who published.
