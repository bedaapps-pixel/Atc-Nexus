# T118 · Accounts: made, changed, closed, from the server
State: planned. After: T117. Feature: P052, P057. Rules: R053 to R057. Batch: 4.
Release: own, the team (T127). Book: p21 (accounts, profile, last administrator, sessions, rate controls); I08.

## What
What today only `manage.py account` can do on the server, for a Super Admin in the application: make an account, give a role and rights, a new temporary password, close and open again. For everyone: one's own name, position, department, e-mail and photo.

## Why now
Without it the owner needs someone at the server for each colleague.

## How
- `backend/team/accounts.py`. A new account has a temporary password that is shown once and stored only as a digest; the first sign-in asks for one of one's own, as today.
- A new password, closing, and lowering a role end the open sessions of that person in the same step (R054).
- **The last open Super Admin** can be neither closed nor lowered, also when two do it to each other at the same moment: the rows are locked before they are counted (R055).
- Closing hands over the open tasks of the person in the same step, to someone the Super Admin names (R056). Until T121 is there this has nothing to hand over.
- Nothing is ever deleted: tasks, notes and activity keep the name.
- Photo: the browser cuts it to 256 by 256 before it is sent; the server takes PNG, JPEG or WebP up to 100 KB, looks at the first bytes and the size in the picture, writes it to its own table and gives it out only to whoever is signed in, always as a picture. No new library.
- `manage.py account` stays for the first Super Admin, made at the server as p21 has it, and writes an `Event` from now on.
- Position, department and e-mail may stay empty. Nexus sends nothing to the e-mail.
- Making accounts and passwords: at most 30 in an hour for one person, so that a stolen session cannot fill the list.

## Calls
`GET /api/accounts` · `POST /api/accounts {name, full_name, role, …, key}` · `POST /api/accounts/{id} {version, role, grants, …}` · `POST /api/accounts/{id}/password` · `POST /api/accounts/{id}/close {hand_to, version}` · `POST /api/accounts/{id}/open` · `GET`, `POST /api/me/profile` · `POST /api/me/photo` · `GET /api/people` (names, positions and photos of open accounts, for everyone) · `GET /api/people/{id}/photo`

## Done when
- Each step leaves a line in the activity: who, whom, what before and after, done or refused; never a password.
- Closed: signed out at once, cannot sign in, the name stays on everything.
- Two Super Admins close each other at once: one of them stays.
- Sent twice by a double press: one account.
- A picture with a program in it, of a wrong kind or too large: refused, with words.
- No answer of the server holds a password or its digest, except the temporary one in the answer that made it.

## Test
- `test_t118_…` in the new file `backend/tests/test_accounts.py`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
Position, department, e-mail and photo are only proposed in p21. They are in the plan because the owner asked for the photo; the others may stay empty.

## Built

## Review
