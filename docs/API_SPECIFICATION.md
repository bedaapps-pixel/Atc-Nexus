# API Specification (DRF, `/api/v1/`)

Session authentication (cookie `nexus_session`: HttpOnly, Secure, SameSite=Lax, eight hours; stored server-side as a SHA-256 digest) with CSRF on unsafe methods. No session → 401; a pending temporary password → 403 `password_change_required` on everything except auth endpoints; missing capability → 403 `permission_denied`. Every planning request includes `revision`; a stale revision returns `409 stale_revision` with the active revision.

| Method & path | Purpose | Permission |
|---|---|---|
| `GET auth/csrf` | Sets the `nexus_csrf` cookie echoed in `X-CSRFToken` | public |
| `POST auth/login` | Sign in (CSRF required, rate-limited per address, locked per username and address after repeated failures). 401 `invalid_credentials`, 429 when locked | public |
| `POST auth/logout`, `GET auth/me`, `PATCH auth/me/preferences` (`theme`, `sidebar_collapsed`), `POST auth/password` (`current_password`, `new_password`) | Session lifecycle; reachable while a temporary password is pending | signed in |
| `GET rules` | Fixed planning rules and rule version, read-only | signed in |
| `PUT, DELETE auth/me/photo` (multipart `photo`: JPEG, PNG or WebP, 10 MB; 50 megapixels for JPEG, 16 for the others) | Own profile photo; answers like `auth/me`. 422 `file_type`, `file_too_large` | signed in |
| `PUT, DELETE users/{id}/photo` | The same for any account; answers like `users/{id}` and leaves `updated_at` | Super Admin |
| `GET photos/{id}/{key}` | The picture. Accounts and the people of a task carry this address as `photo`, or null | signed in |
| `GET errors/?status=open,resolved` | Collected errors, newest first, paged, with the number of `open` ones | Super Admin |
| `GET, PATCH errors/{id}` (`status`) | With trace, context and version; resolve or open again | Super Admin |
| `POST errors/browser` (`kind`, `message`, `trace`, `path`) | A failure in the browser; 10 a minute for each user | signed in |
| `GET system` | Version, rule version, state of database, cache and worker, number of open errors, last recorded backup | Super Admin |
| `GET/POST users/`, `GET/PATCH users/{id}`, `POST users/{id}/reset-password` | Accounts and grants. Create and reset return `temporary_password` once. PATCH accepts `expected_updated_at` (409 `stale_record`). 422 `last_admin`, `self_change`, `grant_not_allowed`, `username_taken` | Super Admin |
| `GET audit/` (`action` prefix, `actor`, `result`, `target_type`, `from`, `to`, `page`) | Activity log | Super Admin |
| `GET snapshots/active` | Active revision, snapshot date, publisher, files, summary, and whether an exclusion or overlap change is still being applied. Polled every minute and on focus; a different revision shows the refresh banner | view_plan |
| `GET snapshots/` | Publications (active, retained, archived) with `restorable`, plus the last 50 activations | view_plan |
| `POST imports/` (multipart: `files` ×4–5 `.xlsx` ≤32 MiB, `snapshot_date`) | Stores files privately (renamed), returns 202 and queues validation + isolated calculation. 422 `file_count`, `file_type`, `file_too_large`, `duplicate_file`, `future_snapshot`, `older_snapshot`, `duplicate_submission` | publish_data |
| `GET imports/` | Open (unpublished) batches, newest first | publish_data |
| `GET imports/{id}` | Status, stage, detected roles, row counts, summary, changes vs active, `issue_summary`, `can_publish`, `active_revision`. Previews expire after one hour | publish_data |
| `GET imports/{id}/issues` (`severity`, `stage`, `role`, `code`, `search`, `page`) | Validation report | publish_data |
| `POST imports/{id}/publish` (`expected_revision`) | Atomic publish by the uploader. 409 `stale_revision` when newer data was published (the preview becomes stale) or the client shows an older revision; 422 `not_owner`, `invalid_state` | publish_data |
| `POST imports/{id}/discard` | Discard own preview or failed batch; its rows are purged | publish_data |
| `POST snapshots/{id}/restore` (`expected_revision`) | Make a retained publication active again as a new revision; uses no history slot. 422 `not_restorable`, `already_active` | Super Admin |
| `GET quality/summary`, `GET quality/` (`revision` required; filters as issues) | Data Quality for the active snapshot. 409 `stale_revision`, `no_data` | view_plan |
| `GET plan/overview?revision&first&last` | Readiness and action counts, orders by Start month, top 10 critical materials, top 8 overdue suppliers, receipts by origin, orders awaiting confirmation | any |
| `GET plan/materials` (`search`, `category`, `uom`, `flag`; `scope=stock_only` for unplanned stock) | Material Plan list, with periods. Each row has `first_short`, `most_short`, `most_short_month`, `actions`, and a `state` per period (`short`, `not_confirmed` or null). `uncovered_in_range` and `flag=uncovered` cover the months of the range. `counts` says how many materials are `short`, `not_confirmed`, `due_week`, `held` and `unknown` under the other filters; each is also a `flag`. `sort=attention` puts short materials first and `sort=short_since` the oldest shortage; without `sort` the order is by code | view_plan |
| `GET plan/material?code&uom`, `GET plan/material/demand?code&uom`, `GET plan/material/period?code&uom&start` | Material detail with receipts and allocation; demand in FIFO order; how one period's balance was made, with source rows | view_plan |
| `GET plan/orders` (`search`, `group`, `sec`, `state`, `status`, `cause`, `material`, `awaiting`, `one_blocker`, `overlap`), `GET plan/order?ref` | MO Readiness with `status_counts` and `causes` (the "Data issue" orders by cause, each with its next step), and order detail | view_plan |
| `GET plan/overlaps` | MO and PCON orders by sale line and product with their shared material lines, what is still free on each line, earlier approvals to confirm, and the approvals of this data | view_plan |
| `POST plan/overlaps?revision` (`keep`, `reduce`, `quantity`, `evidence`), `POST plan/overlaps/{id}/remove?revision` (`reason`) | Approve or remove; the worker recalculates and raises the revision. 422 `unknown_line`, `material_differs`, `no_overlap`, `already_approved`, `chained_overlap`, `quantity_too_large`, `already_removed`; 409 `stale_revision` | approve_overlap |
| `GET plan/transfer/options?ref` (`all`, `search`) | Materials the order lacks in stock, each with earlier orders that hold some | view_plan |
| `GET plan/transfer/compare?donor&recipient&quantity` | Effect on both orders and on any other whose status or date changes. Stores nothing. 422 `invalid_transfer` | view_plan |
| `GET plan/shortages` (`search`, `category`, `group`, `sec`, `action`, `supplier`, `origin`, `excluded`) | Shortage Analysis with `action_counts`. Quantities stay plant-wide under every filter | view_plan |
| `GET plan/facets` | Filter values | view_plan |
| `GET procurement/actions` (`mode` supplier/material, `group`, `action`, `category`, `uom`, `supplier`, `origin`, `search`) | One row per follow-up line with reason, next step, dates, affected orders and its open task; `action_counts` and `groups` | view_plan |
| `GET exclusions/` | Active exclusions, history, materials to review, wanted and applied revision | view_plan |
| `GET exclusions/candidates` (`method` code/prefix/category, `value`), `POST exclusions/` (`codes`, `method`, `value`, `reason`), `POST exclusions/{id}/remove` (`reason`) | Preview exact codes, exclude, include again. Readiness is re-assessed by the worker. 422 `unknown_code`, `already_excluded`, `already_removed` | manage_exclusions |
| `GET reports/` | Report catalogue: columns, filters, groupings and defaults of each report | export_reports |
| `POST reports/{id}/preview` (`columns`, `filters`, `group`, `sort`, `period`; what is left out keeps the default) | First 50 rows as they will be exported, with the full `count` | export_reports |
| `POST reports/{id}/export` (same body, optional `title`) | 202; the worker writes the workbook. 409 `stale_revision` | export_reports |
| `GET reports/exports`, `GET reports/exports/{id}`, `GET reports/exports/{id}/download` | Own workbooks of the last 24 hours, their status, and the file. Others' files answer 404 | export_reports, own |
| `GET/POST reports/saved`, `PATCH/DELETE reports/saved/{id}` | Personal saved settings. 422 `name_taken`, `too_many` (100) | export_reports, own |
| `GET favorites/`, `PUT favorites/` with `kind`, `key`, `uom`, `on` | Personal bookmarks: material, order, report, saved_report. Repeating a request changes nothing | own |
| `GET tasks/` (`view` mine/team/completed, `search`), `POST tasks/`, `GET tasks/people`, `GET tasks/{id}` | Team tasks with pending days and total age. 409 `task_exists` when the same follow-up already has an open task | participate_tasks |
| `POST tasks/{id}/comment` (`body`) | Comment; never resets a clock | participate_tasks |
| `POST tasks/{id}/assign` (`holder`, `assignee`, `note`), `POST tasks/{id}/complete` (`holder`, `note`) | Hand over or complete. `holder` is who held it on the user's screen: 409 `stale_record`, `already_completed`; 422 `not_holder` | the holder or task_manager |
| `GET notifications/`, `POST notifications/read` with `id` or `up_to` | Latest 30 in-app notifications and the unread count | own |
| `GET plan/search?revision&q=` | Command palette: up to 5 materials, orders, POs, SEC Items, suppliers and sales order lines each | any |
| `GET plan/receipts?revision&po=` or `supplier=` | Open receipt lines of one purchase order or supplier | any |
| `GET health` | Liveness, database, cache and `worker` (`ok`, `unavailable`, `unknown`). A missing worker is reported but does not turn the status | public |

Common query parameters: `revision`, `first`, `last` (month offsets 0–11 from the snapshot month, default 0–5), `granularity` (month/half/week), `page`, `page_size`, `sort` (`-a,b`; unknown values last), filters per screen (repeat a parameter for several values; `__none__` = unassigned). Quantities are decimal strings; `null` means unknown. Errors: `{ "code": "...", "message": "...", "detail": {...} }`.
