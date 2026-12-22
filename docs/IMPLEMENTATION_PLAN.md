# Implementation Plan

| Phase | Scope | Exit criteria | Status |
|---|---|---|---|
| 0 | Understanding, rules, architecture, DB/API design, matrix | Documents in `docs/` | Done |
| 3 (first, per owner decision Q3) | Engine: ingest, allocation, projection, readiness, procurement | Acceptance tests pass; real export reconciles with pilot | Done |
| 1 | Django project, accounts/grants/audit, Celery/Redis, Docker dev + prod, React shell, design tokens, navigation, themes | Login works end to end in Docker; API auth tests | Done (Docker smoke runs in CI) |
| 2 | Data Center: upload, role detection UI, validation report, background calculation, preview, atomic publish, restore, Data Quality, Snapshot History | I02–I04 pass | Done |
| 4 | Material Plan, Explorer, MO Readiness, Shortage Analysis, side panel drill-down, Global Exclusions | Screens read only persisted results | Done |
| 5 | Procurement follow-up and tabs, follow-up tasks from actions | Counts reconcile with engine | Done (Team Tasks brought forward from Phase 7) |
| 6 | Report center, Excel layouts, saved reports | I05, I10; Excel opens without repair | Done (opened in LibreOffice; Microsoft Excel to be confirmed) |
| 7 | Overview dashboard, notifications | Task clock test (Asia/Riyadh; passes since Phase 5) | Done |
| 8 | Ctrl+K search, favorites, Explain This Number, last missing material, quick filters, freshness | Search and filter results equal the lists they open | Done |
| 9 | Regression, performance, security review, deployment and backup guides | Definition of Done | Done, except the checks that need the real Odoo export and the approved server |

One end-to-end material (Annex D fixture) is carried through every phase before widening to the full dataset.
