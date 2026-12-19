# Progress

## 2026-12-19
- Owner decisions Q1–Q9 recorded in `BUSINESS_RULES.md`.
- Engine package `backend/nexus_engine` complete for calculation scope: ingest/validation, allocation ledger, projections (month/half/week), readiness with linked orders and SEC Item, procurement actions, C43 direction-aware verification.
- 52 automated tests pass (acceptance scenarios, worked examples, synthetic Excel round trip).
- Real 16 Dec export: 1,669 pools, 9,231 orders in ~23 s. Pilot-equivalent configuration reproduces pilot readiness and action counts exactly; approved rules differ only where C11 and Q5 intend.

- Owner reconfirmed Q5 (C43 both directions) after seeing its impact.
- Phase 1 foundation done:
  - Django project (`config/`), apps `core`, `accounts`, `audit`; PostgreSQL; Redis cache/broker; Celery worker.
  - Named accounts, role × capability matrix, individual grants per role, last-admin and self-change protection, forced temporary-password change, eight-hour digest sessions revoked on logout/reset/deactivation, sign-in rate limit and username lockout, append-only audit.
  - React shell: collapsible sidebar, top bar, Ctrl+K page search, light/dark/system theme saved per user, narrow-screen drawer; Users, Activity Log and Settings (read-only rules) screens.
  - Docker Compose (db, redis, backend, worker, web/Nginx with security headers), Ubuntu guide with backup/restore, CI with Docker smoke test.
- Tests: 90 backend, 14 frontend unit, 15-check browser e2e against Gunicorn + built SPA. Docker images could not be built in the development container (Docker Hub rate limit); the CI smoke test covers them.

## Open items
- Pending scenarios listed in `ACCEPTANCE_TESTS.md`.
- QC review count 29 vs pilot 30 and action-row count 824 vs 793 are definitional differences; confirm in Phase 5 with the owner.
- Phase 2 (Data Center) next.
- Photo profile field (proposed in the handover) is not implemented yet.
