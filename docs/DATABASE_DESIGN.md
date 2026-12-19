# Database Design (PostgreSQL)

Planning data is per snapshot and immutable once published. Users, permissions, tasks, settings, exclusions, saved reports and audit are permanent and survive restore.

## Permanent
| Table | Key columns |
|---|---|
| `accounts_user` | username (lower-case, unique), full_name, role (super_admin/engineer/viewer), is_active, must_change_password, password (hash only), password_changed_at, last_login, position, department, email, preferences JSONB (theme, sidebar), date_joined, updated_at (edit version) |
| `accounts_usersession` | session_key = SHA-256 digest of the cookie, session_data, expire_date, user — rows are deleted on logout, reset and deactivation |
| `accounts_grant` | user, permission (`publish_data`, `manage_exclusions`, `export_reports`, `task_manager`), granted_by, granted_at — unique (user, permission); allowed grants per role in `capabilities.GRANTABLE` |
| `audit_auditevent` | at, actor (nullable for failed sign-in and console), actor_name, action, result (success/failure/denied), target_type, target_id, target_label, ip_address, detail JSONB without secrets — append-only |
| `exclusions_revision` | number, actor, at, reason |
| `exclusions_code` | code, active, added_in, removed_in, actor, reason — history kept |
| `demand_adjustment` | snapshot, keep_line, reduce_line, qty, evidence, approved_by |
| `saved_report` | user, report_id, name, columns JSONB, filters JSONB, grouping |
| `favorite` | user, kind, key |
| `task`, `task_assignment`, `task_comment`, `task_event` | assignment intervals drive Pending Days; comments never reset clocks |
| `notification` | user, kind, target, read_at |
| `app_setting` | key, value JSONB, updated_by |

## Snapshot
| Table | Key columns |
|---|---|
| `snapshot` | id, revision (monotonic), snapshot_date, status (draft/preview/published/failed/archived), uploaded_by, published_at, rule_version, exclusion_revision, classification_snapshot, durations |
| `snapshot_pointer` | single row: active snapshot, revision (row-locked on publish/restore) |
| `snapshot_file` | snapshot, role, filename, sha256, size, row_count, storage path (private volume) |
| `validation_issue` | snapshot, severity, role, row, column, code, message |
| `mo_order`, `mo_component` | snapshot + source row; all source fields as text/decimal/date |
| `inventory_row`, `hold_row` | snapshot + source row |
| `incoming_operation` | snapshot + source row, header fields denormalized |
| `classification_row` | snapshot, code, fields |

## Results (per snapshot + rule version)
| Table | Grain |
|---|---|
| `material_pool` | (code, uom): on_hand, hold, opening, incoming_control, status, reasons, supply flags/risk |
| `ledger_line` | demand line: required, stock, overdue, dated, uncovered, gap_at_start, fifo_rank, bucket_month |
| `ledger_allocation` | demand line × source (stock / receipt row): qty, kind, usable date |
| `pool_period` | pool × month (12 months): opening, demand, backlog, dated, conditional, closing, shortage |
| `order_readiness` | (snapshot, exclusion revision) × order: status, ready date, days late, SEC, group, flags |

Numeric columns use `NUMERIC(28,10)`. Identifiers are text. Foreign keys use `(snapshot_id, source_row)`; transient indexes are never exposed. Indexes: pool code, order ref, SO line, PO, supplier, status. The latest ten published snapshots are retained.
