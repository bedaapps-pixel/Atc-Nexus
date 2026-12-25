# T118 · Accounts: made, changed, closed, from the server
State: done. After: T117. Feature: P052, P057. Rules: R053 to R057. Batch: 4.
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
`backend/team/accounts.py`, `pictures.py`, `acts.py`; `web.call(act=…)`, `web.note`, `web.not_done`, `web.speaks_of`.

| Address | Sends | Answers |
|---|---|---|
| `GET /api/accounts` | | `accounts`, and `rights`: the table, a row for each right with `super_admin`, `engineer`, `viewer` as `yes`, `given`, `no` |
| `POST /api/accounts` | `name`, `fullName`, `role`, `given`, `position`, `department`, `email`, `key` | `account`, `password` |
| `POST /api/accounts/{id}` | `version`, `role`, `given`, `fullName`, `position`, `department`, `email`: all of them, also what stays | `account` |
| `…/password` | `version`, `key` | `account`, `password` |
| `…/close` | `version`, and `handTo` (T121): who takes the open tasks, needed when there are any, else 409 `hand_to` | `account` |
| `…/open` | `version` | `account` |
| `GET`, `POST /api/me/profile` | `version`, `fullName`, `position`, `department`, `email` | the profile |
| `POST /api/me/photo` | the picture itself; nothing takes it away | `photo` |
| `GET /api/people` | | `people`: `id`, `fullName`, `position`, `photo` |
| `GET /api/people/{id}/photo` | | the picture |

An account: `id`, `name`, `fullName`, `role`, `given`, `position`, `department`, `email`, `photo` (a number that changes with the photo, for the end of its address, or null), `version`, `state` (`open`, `waits` for a password of one's own, `closed`), `lastSignIn`, `since`, `openTasks`, `last` (the last Super Admin). A refusal with 409 `changed` has `account` (or `profile`) as it is now; `last`, `closed`, `open`, `name`, `given`, `own`, `too_many` say the rest.

- **Chosen:** the name to sign in with is never changed, since the activity goes by it. Role and rights are always sent together, so the page can say what somebody gets and loses. A Super Admin has nothing given by name: whoever is lowered gets only what is ticked then.
- **Opening** an account gives it back with the password and the rights it had. Sessions of before are gone.
- **The press twice:** the temporary password is made of the key of the press; the second of two presses gets the same answer.
- **Oneself:** a Super Admin cannot give themselves a temporary password (that would go round the present one). They can close or lower themselves while there is another one.
- **The activity** is written from here on also for what is refused, with the code of the refusal: whatever address names an `act`, and every other one when the right is missing. Role and rights before and after; of an e-mail address only that it changed.
- `manage.py account` writes its lines as “at the server”, ends the sessions, and lets the version grow.
- Closing hands the open tasks over in the same step since T121.

Run: `test_accounts.py` (61), `test_rights.py`, `test_limits.py`.

## Review
ok: read and tried by separate agents who built none of it, 25 December 2026: every address with every kind of account, two people at once, the accounts of before; and the pages walked as each person at 1440, 1280 and 390. One fault stopped the release (a new password written over in the same second); it is repaired and was tried again. Noted for later: names that look alike, no hourly limit on changes of a task, no way back to an earlier plan for an Engineer who published.
