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
| Domain apps | `backend/apps/*` (next phase) | Persist snapshots and results, permissions, audit, tasks |
| API | DRF | Thin views; every request is bound to an explicit snapshot revision |
| Workers | Celery | Import → validate → calculate proposed snapshot → preview; export generation |
| Frontend | `frontend/` (next phase) | TanStack Query/Table/Virtual, ECharts, shadcn/ui; no business formulas |

## Engine pipeline
1. `ingest.workbooks.parse_batch(files, snapshot_date)` — header-based role detection, continuation rows, validation issues (critical/warning) with source rows.
2. `allocation.allocate(input)` — pools, opening stock, receipt lots, FIFO ledger. Run **once per published snapshot**.
3. `readiness.assess(plan, exclusions, classification)` — line and order readiness, links, SEC Item. Re-run when the exclusion revision changes; never re-allocates.
4. `projection.project(pool, periods)` — monthly / half / weekly balances from the same ledger.
5. `procurement.material_actions(plan, from, to, exclusions)` — action lines for a month range.

## Consistency
- Results are cached by `(snapshot revision, RULE_VERSION, exclusion revision)`.
- Publication is atomic: the new snapshot is calculated in isolation, then the active pointer and revision change in one transaction.
- Every read and export carries the revision; stale requests are refused.

## Performance (measured on the 16 Dec export, single process)
Workbook parsing 19 s (121,729 MO rows), allocation + readiness 3.5 s. Both run in Celery, never on page requests.
