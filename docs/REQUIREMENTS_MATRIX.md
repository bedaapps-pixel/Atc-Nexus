# Requirements Traceability Matrix

| Requirement | Source | Implementation | Verification | Status |
|---|---|---|---|---|
| Eligible demand states, PCON parity | C2, C10, MASTER §11 | `allocation.allocate` | A11, A12, A17 | Done |
| Real Quantity, no BoM substitution | C8, C44 | `allocation.allocate` | A40 | Done |
| Material scope by component path | C12, C31 | `allocation.is_material` | A38, no-material test | Done |
| Exact code+unit pools, no conversion | C4, MASTER §11 | `allocation` | unit mismatch test | Done |
| Opening = max(0, OnHand − HM01) | C14, C29, C36 | `allocation._set_opening` | Test 2, A19, A37 | Done |
| FIFO priority and ties | C16–C18, C35 | `allocation._order_demand` | A5, A25, tie test | Done |
| Receipt eligibility | C25–C27 | `allocation._receipt_problem` | A34, A35 | Done |
| Day-25 rule, overdue credit | C19–C24, C47 | `dates.usable_date` | Test 3, A27–A30, A54 | Done |
| Ledger identity, no reuse | C3 | `allocation._allocate_pool` | identity test | Done |
| Four shortage measures | MASTER §15 | `projection` | cable, bushing, A41, A42 | Done |
| Monthly / half / weekly views | C20 | `dates.build_periods`, `projection.project` | I09 test | Done (engine) |
| Readiness priority and dates | C39, C45, MASTER §17 | `readiness.assess_line/assess` | Annex D, A1, A46 | Done |
| C11 / No Material Lines | C11, MASTER §17 | `readiness.assess` | A18 | Done |
| Linked Semi-FG children | C30, MASTER §18 | `readiness._links` | A38 | Done |
| SEC Item and product group | MASTER §18 | `readiness._classify` | ingest e2e | Done |
| MO/PCON overlap review, adjustments | C7, A13, A14 | `readiness.assess`, `allocation._adjustments` | — | Engine done, tests pending |
| C43 verify supply | C43, Q5 | `allocation`, `DemandResult.supply_affected` | Test 7, undercount test | Done |
| Procurement actions | MASTER §19 | `procurement.material_actions` | Annex D, cable, bushing | Done (engine) |
| Global exclusions | C40–C42 | `readiness.assess`, `procurement` | A49 | Engine done; persistence pending |
| Workbook validation | MASTER §9 | `ingest.workbooks` | ingest tests | Done (engine) |
| Snapshot publish/restore, revisions | MASTER §10 | `apps/snapshots`, `apps/planning`, Data Center screens | I02, I03, I04 | Done |
| Auth, roles, grants, audit | MASTER §29, handover p.21 | `apps/accounts`, `apps/audit`, Users and Activity Log screens | I08, `tests/api`, e2e | Done |
| Read-only rules, personal appearance | Handover p.22 | `GET rules`, Settings screen, `auth/me/preferences` | API + e2e | Done |
| App shell: sidebar, top bar, Ctrl+K, themes, narrow screens | MASTER §30, handover p.18 | `frontend/src/layout` | Vitest + e2e | Done |
| Screens, reports, Excel, tasks | MASTER §20–28 | frontend + apps | — | Pending |
| Docker, Nginx, backups | MASTER §36, Q9 | `docker-compose.yml`, `frontend/nginx.conf`, `docs/DEPLOYMENT.md` | `scripts/docker-smoke.sh` in CI | Done (not deployed) |
