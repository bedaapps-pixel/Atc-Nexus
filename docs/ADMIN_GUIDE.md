# Administration Guide

For Super Admins. Installing, updating and restoring the server is in `DEPLOYMENT.md`.

## People
- **Users → Add user** creates an account and shows a temporary password once. The person must change it at the first sign-in.
- Deactivate people who leave; their tasks and history stay. Hand over their open tasks first.
- Resetting a password or deactivating an account signs that person out everywhere.
- Everyone can set their own photo. In **Edit** you can change or remove the photo of any account.
- The last active Super Admin cannot be disabled, and nobody can change their own role.

| Can | Super Admin | Engineer | Viewer |
|---|---|---|---|
| See plans, take part in tasks | Yes | Yes | Yes |
| Export Excel | Yes | Yes | With permission |
| Publish data, manage exclusions, approve overlap | Yes | With permission | No |
| Manage every task (Task Manager) | Yes | With permission | With permission |
| Restore snapshots, users, activity log, system information and errors | Yes | No | No |

Nobody can change the calculation rules in the application.

## Data
- The last ten publications are kept. **Data Center → Snapshot History → Restore** returns to an earlier one. Users, tasks, comments and saved reports are not affected.
- **Data Quality** lists what to correct in Odoo. "Bom mismatch" and "Bom missing" are for review only: the plan always uses the actual component of the order.
- **Global exclusions** silence alerts for exact material codes, for everyone. Demand and stock do not change. New codes with the same prefix wait for review.
- **Overlap Review** takes a quantity that an MO and a PCON both ask for off one of them, for everyone. Give the "Approve demand overlap" permission only to people who can prove it. An approval belongs to one snapshot and must be confirmed again on newer data.

## Check regularly
- **Settings → System:** the database, cache and background work must say "Working", and the last backup must be less than a day and a half old.
- **Settings → System → View errors:** unexpected failures. Open one, copy the trace for the developer, and mark it as resolved once it is dealt with; it opens again if it comes back. A notification tells you about new ones.
- **Activity Log:** sign-ins, uploads, publications, restores, exports and account changes.
- Copy backups to another machine, and keep the backup key somewhere other than the server. Without the key a backup cannot be opened.

## When something is wrong
| Sign | Do this |
|---|---|
| Uploads and exports stay "processing" | See Background work in Settings. If it is not available, restart the `worker` service (`DEPLOYMENT.md`, section 8) |
| Wrong data was published | Restore the earlier snapshot. Do not restore a server backup |
| Someone is locked out | Too many wrong passwords. Wait, or reset the password |
