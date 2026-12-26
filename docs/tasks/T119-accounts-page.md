# T119 · Settings: Accounts, who may do what, and my account
State: done. After: T118, T084. Feature: P052, P057. Rules: R053 to R057. Batch: 4.
Release: own, the team (T127). Book: p18 (visual contract), p21, p22 (Settings boundaries).

## What
The views Accounts and Who may do what in Settings, and My account from the menu of the account. Drawing: `docs/shots/plan-4/08`, `09`, `10`.

## Why now
A right that nobody can see is a right that nobody checks.

## How
- `frontend/src/pages/AccountsView.tsx`, `AccountPanel.tsx`, `MyAccount.tsx`; the words in `words/team.ts`.
- The panel: role, then the rights with a tick each. What comes with the role is ticked and cannot be changed; what the role can never have says so; what can be given is given here. Before saving the page says in words what the person gets and loses.
- Appearance stays each person's own.
- A person without the right sees neither the view nor its address.

## Done when
- Making an account: the temporary password is shown once, with a button that copies it, and not again after the panel is closed.
- The last Super Admin: the role cannot be changed, and the page says why before anybody tries.
- Closing asks who takes over the open tasks, and names their number.
- Two people change one account: the second sees what the first did.
- 1440 and 390 wide, light and dark, by keyboard.

## Test
- `frontend/src/pages/accounts.test.tsx`; the browser test `an account from beginning to end`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built
`frontend/src/pages/AccountsView.tsx`, `AccountPanel.tsx`, `AccountForm.tsx` (the boxes and ticks that two pages share), `RightsView.tsx`, `MyAccount.tsx`; `account.ts` (what a role and the ticks come to), `photo.ts` (cuts a photo), `words/team.ts`; `api/accounts.ts` got the profile and the photo. Everything is behind the switch `team`.

| Address | What | Who |
|---|---|---|
| `/settings/accounts`, `?open=<number>`, `?open=new` | The list, the panel of one, the form for another | `accounts` |
| `/settings/rights` | Who may do what, as the server has it now | `accounts` |
| `/account` | My account, from the menu of the account | Everyone |

- **The password** lives in the panel that asked for it and nowhere else: not in the address, not in the browser's store. It goes when the panel closes or shows another account.
- **Two people:** what is ticked keeps the version it was ticked on. After a refusal the panel says line by line what the other one changed, shows the account as it is now, and nothing of the second is kept: they decide again.
- **A new account** begins as a Viewer with nothing given, so the right to the Excel files is a tick that somebody makes (R057).
- **Before the first plan** Settings shows its tabs, with Accounts first. With the switch off it stays as it was.
- **A photo** is cut to its middle, 256 by 256, and drawn anew in the browser before it is sent.
- **Otherwise than the drawing:** the plan is not named at the top, as on Activity and Errors, which need none either. The panel has the e-mail and the open tasks too, and the name, position, department and e-mail are changed under a fold. The sentence under the role is left out, since the ticks below say it, and what it said of an Engineer is not true before the owner's yes (R066). For the same reason the table says “No” for an Engineer where the drawing has “If given”.
- Appearance stays in the menu of the account, for each person and browser.

Run: `accounts.test.tsx` (24), `accounts.spec.ts` (9) at 1440, 1280 and 390, light and dark, with our letters and wider ones, and by keyboard. Once also by hand against a running Nexus: two accounts made, a real photo, two people at one account, a task that came before the closing, signed out by the closing, opened again.

Looked at besides: a comment that is pressed twice leaves one line since T121 (`key` on `/say`), and the filter of the activity finds the lines without a kind since T120. Both have tests. `release.md` says how an account made by the old version during the release gets the Excel files.

## Review
ok: read and tried by separate agents who built none of it, 25 December 2026: every address with every kind of account, two people at once, the accounts of before; and the pages walked as each person at 1440, 1280 and 390. One fault stopped the release (a new password written over in the same second); it is repaired and was tried again. Noted for later: names that look alike, no hourly limit on changes of a task, no way back to an earlier plan for an Engineer who published.
