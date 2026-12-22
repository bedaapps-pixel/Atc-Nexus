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
| Monthly / half / weekly views | C20 | `dates.build_periods`, `projection.project`, period picker on every planning screen | I09 test, `test_material_plan_periods_and_carry_forward` | Done |
| Readiness priority and dates | C39, C45, MASTER §17 | `readiness.assess_line/assess` | Annex D, A1, A46 | Done |
| C11 / No Material Lines | C11, MASTER §17 | `readiness.assess` | A18 | Done |
| Linked Semi-FG children | C30, MASTER §18 | `readiness._links` | A38 | Done |
| SEC Item and product group | MASTER §18 | `readiness._classify` | ingest e2e | Done |
| MO/PCON overlap review | C7, A13 | `readiness.assess`, `apps/planning/overlaps.py`, Overlap Review | `tests/engine/test_overlap.py`, `tests/api/test_overlaps.py`, e2e | Done |
| Approved demand adjustments | C7, A14, MASTER §34 | `allocation._adjustments`, `apps/planning/refresh.py` | `tests/engine/test_overlap.py`, `tests/api/test_overlaps.py`, e2e | Done |
| Bill of Material differences | C44 | `bom.bom_exceptions`, Data Quality | A51 | Done |
| Advisory reallocation comparison | C35, A43 | `nexus_engine/advisory.py`, `apps/planning/transfers.py`, order details | `tests/engine/test_advisory.py`, `tests/api/test_transfers.py`, e2e | Done (added by the owner on 22 Dec 2026; MASTER §38 had left it out) |
| Settings: profile, version, health, backup | MASTER §30 | `GET system`, `ProfileCard`, `SystemCard` | `test_system.py`, `settings.test.tsx` | Done |
| Profile photo | Handover p.21, MASTER §4, §30 | `accounts/photos.py`, `PhotoField`, `Avatar` | `test_photos.py`, `photo.test.tsx`, e2e | Done |
| Error monitoring, on the own server | MASTER §36 | `core/monitoring.py`, `views_errors.py`, `ErrorsPage`, `lib/monitor.ts` | `test_errors.py`, `errors.test.tsx`, e2e | Done |
| Lazy loading of screens | MASTER §35 | `app/router.tsx`, `loadFile` | e2e | Done |
| User and administration guides, release notes, known limitations | MASTER §41 | `USER_GUIDE.md`, `ADMIN_GUIDE.md`, `RELEASE_NOTES.md` | — | Done |
| C43 verify supply | C43, Q5 | `allocation`, `DemandResult.supply_affected` | Test 7, undercount test | Done |
| Procurement actions | MASTER §19 | `procurement.material_actions` | Annex D, cable, bushing | Done |
| Procurement follow-up workspace | MASTER §25 | `apps/planning/procurement.py`, `ProcurementPage` | `test_procurement.py`, Vitest, e2e | Done |
| Team tasks, clocks, handover history | MASTER §28 | `apps/tasks`, `TasksPage`, `TaskView` | `test_tasks.py`, Vitest, e2e | Done |
| Global exclusions | C40–C42 | `readiness.assess`, `procurement` | A49, `test_exclusion_changes_readiness_and_actions_only`, e2e | Done |
| Workbook validation | MASTER §9 | `ingest.workbooks` | ingest tests | Done (engine) |
| Snapshot publish/restore, revisions | MASTER §10 | `apps/snapshots`, `apps/planning`, Data Center screens | I02, I03, I04 | Done |
| Auth, roles, grants, audit | MASTER §29, handover p.21 | `apps/accounts`, `apps/audit`, Users and Activity Log screens | I08, `tests/api`, e2e | Done |
| Read-only rules, personal appearance | Handover p.22 | `GET rules`, Settings screen, `auth/me/preferences` | API + e2e | Done |
| App shell: sidebar, Ctrl+K, themes, narrow screens | MASTER §30, handover p.18 | `frontend/src/layout` | Vitest + e2e | Done |
| Material Plan | MASTER §21 | `apps/planning`, `MaterialPlanPage` | `test_planning.py`, Vitest, e2e | Done |
| Material Explorer, stock-only materials, traceability (in the Material Plan) | MASTER §22 | `queries.material_detail`, `MaterialView`, `StockOnlyTable` | `test_material_detail_traces_supply_to_orders`, `test_stock_only_materials_are_separate` | Done |
| MO Readiness workspace and side panel | MASTER §23 | `queries.order_rows`, `ReadinessPage`, `OrderView` | `test_order_list_filters_and_counts`, `test_order_detail_shows_blocking_first_with_child_orders`, e2e | Done |
| Shortage Analysis | MASTER §24 | `queries.shortage_rows`, `ShortagesPage` | `test_shortages_keep_plant_wide_quantities_under_filters` | Done |
| Report center, Excel layouts, saved reports, Excel button on every planning screen | MASTER §27 | `apps/reporting`, `ReportsPage`, `ExportButton` | `test_reports.py`, `reports.test.tsx`, e2e | Done |
| Dashboard, notifications | MASTER §20 | `planning/overview.py`, `apps/notifications`, `OverviewPage`, `NotificationsMenu` | `test_overview.py`, Vitest, e2e | Done |
| Search, favorites, explained numbers, last missing material, quick filters, freshness | MASTER §33 | `planning/search.py`, `apps/favorites`, `CommandPalette`, `PeriodView`, `ReadinessPage`, `quickFilters.ts` | `test_search.py`, Vitest, e2e | Done |
| Docker, Nginx, backups | MASTER §36, Q9 | `docker-compose.yml`, `frontend/nginx.conf`, `docs/DEPLOYMENT.md` | `scripts/docker-smoke.sh` in CI | Done, live since 22 Dec 2026 |
