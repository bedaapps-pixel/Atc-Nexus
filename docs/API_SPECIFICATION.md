# API Specification (DRF, `/api/v1/`)

Session authentication (cookie `nexus_session`: HttpOnly, Secure, SameSite=Lax, eight hours; stored server-side as a SHA-256 digest) with CSRF on unsafe methods. No session → 401; a pending temporary password → 403 `password_change_required` on everything except auth endpoints; missing capability → 403 `permission_denied`. Every planning request includes `revision`; a stale revision returns `409 stale_revision` with the active revision.

| Method & path | Purpose | Permission |
|---|---|---|
| `GET auth/csrf` | Sets the `nexus_csrf` cookie echoed in `X-CSRFToken` | public |
| `POST auth/login` | Sign in (CSRF required, rate-limited per address, locked per username after repeated failures). 401 `invalid_credentials`, 429 when locked | public |
| `POST auth/logout`, `GET auth/me`, `PATCH auth/me/preferences` (`theme`, `sidebar_collapsed`), `POST auth/password` (`current_password`, `new_password`) | Session lifecycle; reachable while a temporary password is pending | signed in |
| `GET rules` | Fixed planning rules and rule version, read-only | signed in |
| `GET/POST users/`, `GET/PATCH users/{id}`, `POST users/{id}/reset-password` | Accounts and grants. Create and reset return `temporary_password` once. PATCH accepts `expected_updated_at` (409 `stale_record`). 422 `last_admin`, `self_change`, `grant_not_allowed`, `username_taken` | Super Admin |
| `GET audit/` (`action` prefix, `actor`, `result`, `target_type`, `from`, `to`, `page`) | Activity log | Super Admin |
| `GET snapshots`, `GET snapshots/active` | History and freshness | any |
| `POST imports` (multipart: files[], snapshot_date) | Start validation + proposed calculation (Celery) | publish_data |
| `GET imports/{id}` | Progress, roles, row counts, issues, proposed summary | publish_data |
| `POST imports/{id}/publish` (`expected_revision`) | Atomic publish | publish_data |
| `POST snapshots/{id}/restore` (`expected_revision`) | Restore pointer | Super Admin |
| `GET plan/overview` | KPIs, readiness chart, critical materials, suppliers | any |
| `GET plan/materials`, `GET plan/materials/{code}/{uom}` | Material Plan / Explorer, periods, ledger, lots | any |
| `GET plan/orders`, `GET plan/orders/{ref}` | MO Readiness and detail | any |
| `GET plan/shortages` | Shortage Analysis | any |
| `GET procurement/actions` | Follow-up by supplier or material, action tabs | any |
| `GET/POST/DELETE exclusions` | Global exclusions with preview by code/prefix/category | manage_exclusions |
| `POST reports/{id}/preview`, `POST reports/{id}/export` | Report center, background Excel | export_reports |
| `GET/POST saved-reports`, `GET/POST favorites` | Personal | own |
| `GET/POST tasks`, `POST tasks/{id}/comment|assign|complete` | Team tasks | members / owner / task_manager |
| `GET notifications`, `POST notifications/read` | In-app notifications | own |
| `GET search?q=` | Command palette, grouped by record type | any |
| `GET health` | Liveness and dependencies | public |

Common query parameters: `revision`, `from`, `to` (month offsets), `granularity` (month/half/week), `page`, `page_size`, `sort`, filters per screen. Errors: `{ "code": "...", "message": "...", "detail": {...} }`.
