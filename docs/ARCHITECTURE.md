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
| Workers | Celery | Import → validate → calculate proposed snapshot → preview; export generation |
| Frontend | `frontend/` | React + Vite SPA: `app/` providers and routes, `auth/` session and guards, `layout/` shell, `components/ui/` shadcn-style primitives on Radix, `features/*` screens. TanStack Query for server state, Zustand for UI state, RHF + Zod forms. No business formulas |

## Engine pipeline
1. `ingest.workbooks.parse_batch(files, snapshot_date)` — header-based role detection, continuation rows, validation issues (critical/warning) with source rows.
2. `allocation.allocate(input)` — pools, opening stock, receipt lots, FIFO ledger. Run **once per published snapshot**.
3. `readiness.assess(plan, exclusions, classification)` — line and order readiness, links, SEC Item. Re-run when the exclusion revision changes; never re-allocates.
4. `projection.project(pool, periods)` — monthly / half / weekly balances from the same ledger.
5. `procurement.material_actions(plan, from, to, exclusions)` — action lines for a month range.

## Security
- Every request is authorized on the server from the role and grants in the database (`capabilities.py`); the UI hides what a user cannot do but never decides it.
- Sessions are database rows keyed by a SHA-256 digest of the cookie; revoking a user deletes their rows.
- Every mutation that matters writes an append-only `AuditEvent` in the same transaction.

## Consistency
- Results are cached by `(snapshot revision, RULE_VERSION, exclusion revision)`.
- Publication is atomic: the new snapshot is calculated in isolation, then the active pointer and revision change in one transaction.
- Every read and export carries the revision; stale requests are refused.

## Performance (measured on the 16 Dec export, single process)
Workbook parsing 19 s (121,729 MO rows), allocation + readiness 3.5 s. Both run in Celery, never on page requests.
