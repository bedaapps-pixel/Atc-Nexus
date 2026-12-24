# T119 · Settings: Accounts, who may do what, and my account
State: planned. After: T118, T084. Feature: P052, P057. Rules: R053 to R057. Batch: 4.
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

## Review
