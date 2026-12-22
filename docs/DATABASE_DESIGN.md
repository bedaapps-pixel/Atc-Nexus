# Database Design (PostgreSQL)

Planning data is per snapshot and immutable once published; only an approved overlap recalculates the results of the active snapshot, as a new revision. Users, permissions, tasks, settings, exclusions, saved reports and audit are permanent and survive restore.

## Permanent
| Table | Key columns |
|---|---|
| `accounts_user` | username (lower-case, unique), full_name, role (super_admin/engineer/viewer), is_active, must_change_password, password (hash only), password_changed_at, last_login, position, department, email, preferences JSONB (theme, sidebar), date_joined, updated_at (edit version) |
| `accounts_profilephoto` | user (primary key), image: a 256-pixel JPEG made by the server. `accounts_user.photo_key` is part of its address and changes with the picture; empty without a photo |
| `accounts_usersession` | session_key = SHA-256 digest of the cookie, session_data, expire_date, user — rows are deleted on logout, reset and deactivation |
| `accounts_grant` | user, permission (`publish_data`, `manage_exclusions`, `approve_overlap`, `export_reports`, `task_manager`), granted_by, granted_at — unique (user, permission); allowed grants per role in `capabilities.GRANTABLE` |
| `audit_auditevent` | at, actor (nullable for failed sign-in and console), actor_name, action, result (success/failure/denied), target_type, target_id, target_label, ip_address, detail JSONB without secrets — append-only |
| `planning_exclusionstate` | single row: revision, raised by every exclusion change |
| `planning_materialexclusion` | code, name, category, method (code/prefix/category) and value, reason, created_by/at, removed_by/at, removed_reason — one active row per code, history kept |
| `planning_overlapapproval` | snapshot, keep and reduce line with their orders and rows, code, uom, qty > 0, evidence, `since`/`until` (value of the batch counter from which it counts), created_by/at, removed_by/at, removed_reason — one active row per pair of lines. `snapshots_importbatch.overlap_wanted` counts changes, `overlap_applied` names the one in the stored results |
| `reporting_savedreport` | user, report, name (unique together), config JSONB (columns, filters, group, sort, period) |
| `reporting_reportexport` | user, report, config JSONB, batch, revision, status, row count; the workbook is on the private volume and both are removed after 24 hours |
| `favorite` | user, kind, key, unit (materials). Kept by code or number, so it survives new publications |
| `tasks_task`, `tasks_taskassignment`, `tasks_taskcomment` | holder, created/assigned/completed times, material, order and PO as text (readable after a snapshot is purged), `source_key` of the follow-up line with one open task per key; the assignment trail drives Pending Days; history is read from these rows |
| `notification` | user, kind (revision, task_assigned, task_comment, error), title, body, task or revision, created_at, read_at. Revision notices older than 90 days are removed on publish |
| `app_setting` | key, value JSONB, updated_by |

| `core_errorreport` | One row per kind of failure: fingerprint (unique), source (server, worker, browser), kind, location, count, first_seen, last_seen, status (open, resolved), resolved_by, resolved_at; message, trace, context and version of the latest occurrence. Resolved rows go 30 days after last_seen, all others after 90 |

## Snapshot (implemented in Phase 2)
| Table | Key columns |
|---|---|
| `snapshots_importbatch` | snapshot_date, status (processing → preview / failed / error → stale / expired / discarded / published → archived), stage, uploaded_by, digest of the file set, rule_version, base_revision, base_batch, classification_source, preview_expires_at (1 h), revision (publication number, unique), published_at/by, summary / changes / durations JSONB, error, data_purged |
| `snapshots_snapshotpointer` | single row (id 1): active batch, revision (monotonic, row-locked on publish/restore), changed_at |
| `snapshots_activation` | revision (unique), batch, kind (publish/restore), actor, at |
| `snapshots_importfile` | batch, role, original filename, sha256, size, row_count, storage name (`<uuid>/<n>.xlsx` on the private volume) |
| `snapshots_dataissue` | batch, stage (validation/engine), severity (critical/warning), role, row, column, code, message, material code/UoM, order ref |
| `planning_moorder`, `planning_mocomponent` | batch + source row; all source fields as text/decimal/date |
| `planning_inventoryrow` (kind stock/hold), `planning_receiptrow`, `planning_classificationrow` | batch + source row |

Every per-batch row table is written with PostgreSQL COPY and deleted with one `DELETE … WHERE batch_id` when a preview is discarded, expires, goes stale or a publication is archived. Retention keeps the ten latest publications; the active one is never archived.

## Results (per snapshot + rule version)
| Table | Grain |
|---|---|
| `material_pool` | (code, uom): on_hand, hold, opening, incoming_control, status, reasons, supply flags/risk |
| `ledger_line` | demand line: required, stock, overdue, dated, uncovered, gap_at_start, fifo_rank, bucket_month |
| `ledger_allocation` | demand line × source (stock / receipt row): qty, kind, usable date |
| `pool_period` | pool × month (12 months): opening, demand, backlog, dated, conditional, closing, shortage |
| `order_readiness` | (snapshot, exclusion revision) × order: status, ready date, days late, SEC, group, product, state, blocking materials, excluded codes, flags. `snapshots_importbatch.exclusion_revision` names the set in use |

Numeric columns use `NUMERIC(28,10)`. Identifiers are text. Foreign keys use `(snapshot_id, source_row)`; transient indexes are never exposed. Indexes: pool code, order ref, SO line, PO, supplier, status. The latest ten published snapshots are retained.
