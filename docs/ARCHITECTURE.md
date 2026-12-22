# Architecture

Modular monolith. One deterministic engine; everything else reads its results.

```
Browser (React + Vite SPA)
   │  HTTPS, same domain: /  and  /api/
Nginx ──► static frontend
   └────► Gunicorn ─► Django + DRF (apps: accounts, snapshots, planning, procurement, reporting, tasks, notifications, audit, settings)
                          │            │
                          │            └─► Celery worker (imports, plan calculation, large Excel exports)
                          ▼                      │
                     PostgreSQL ◄────────────────┘      Redis = broker/cache only, never a source of truth
```

## Layers
| Layer | Location | Responsibility |
|---|---|---|
| Engine | `backend/nexus_engine/` | Pure Python. Ingest/validate workbooks → `SnapshotInput`; `allocate()` → ledger; `project()`, `assess()`, `material_actions()` |
| Domain apps | `backend/apps/*` | `core` (health, rules, errors), `accounts` (users, grants, sessions, capability matrix), `audit` (append-only events). Snapshots, planning, tasks follow in later phases |
| API | DRF | Thin views; every request is bound to an explicit snapshot revision |
| Workers | Celery | Import → validate → calculate proposed snapshot → preview; export generation; clean-up every 30 minutes (`apps/core/housekeeping.py`) and a heartbeat every minute, scheduled by the worker itself, so exactly one worker container runs |
| Frontend | `frontend/` | React + Vite SPA: `app/` providers and routes, `auth/` session and guards, `layout/` shell, `components/ui/` shadcn-style primitives on Radix, `features/*` screens. TanStack Query for server state, Zustand for UI state, RHF + Zod forms. No business formulas |

## Engine pipeline
1. `ingest.workbooks.parse_batch(files, snapshot_date)` — header-based role detection, continuation rows, validation issues (critical/warning) with source rows.
2. `allocation.allocate(input)` — pools, opening stock, receipt lots, FIFO ledger. Run **once per published snapshot**.
3. `readiness.assess(plan, exclusions, classification)` — line and order readiness, links, SEC Item. Re-run when the exclusion revision changes; never re-allocates.
4. `projection.project(pool, periods)` — monthly / half / weekly balances from the same ledger.
5. `procurement.material_actions(plan, from, to, exclusions)` — action lines for a month range.

## Planning screens
- Screens read the stored ledger. For period views and actions the stored rows are loaded back into engine objects and passed to `project()` and `material_actions()`, so there is one copy of every formula and nothing is re-allocated.
- Actions for the common ranges (1, 3, 6 and 12 months) are cached by the worker when it saves a batch; another range is calculated on first use and cached.
- An exclusion change raises the wanted revision; the worker re-assesses the active batch and swaps its readiness rows in one transaction. Until then screens keep the previous readiness and say it is being updated. Demand, ledger and balances are never touched.
- An approved overlap does change demand. The worker calculates the active batch again from its stored source rows, replaces its results in one transaction and raises the revision (`apps/planning/refresh.py`). Reads of several tables run in one repeatable-read transaction, so an answer is entirely old or entirely new.

## Security
- Every request is authorized on the server from the role and grants in the database (`capabilities.py`); the UI hides what a user cannot do but never decides it.
- Sessions are database rows keyed by a SHA-256 digest of the cookie; revoking a user deletes their rows.
- Every mutation that matters writes an append-only `AuditEvent` in the same transaction.

## Consistency
- Results are cached by `(snapshot revision, RULE_VERSION, exclusion revision)`.
- Publication is atomic: the new snapshot is calculated in isolation, then the active pointer and revision change in one transaction.
- Every read and export carries the revision; stale requests are refused.
- Reports read through the same query functions as the screens (`apps/reporting/datasets.py`); a report in `catalog.py` is only a preset of columns, filters and grouping. Quantities are therefore never calculated twice.

## Performance (measured on the 16 Dec export, single process)
Workbook parsing 19 s (121,729 MO rows), allocation + readiness 3.5 s. Both run in Celery, never on page requests.
