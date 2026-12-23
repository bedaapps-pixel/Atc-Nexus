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
  - React shell: collapsible sidebar, Ctrl+K page search, light/dark/system theme saved per user, narrow-screen drawer; Users, Activity Log and Settings (read-only rules) screens.
  - Docker Compose (db, redis, backend, worker, web/Nginx with security headers), Ubuntu guide with backup/restore, CI with Docker smoke test.
- Tests: 90 backend, 14 frontend unit, 15-check browser e2e against Gunicorn + built SPA. Docker images could not be built in the development container (Docker Hub rate limit); the CI smoke test covers them.

## 2026-12-20
- Phase 2 Data Center done:
  - Upload of 4–5 `.xlsx` exports (stored renamed on the private volume), role detection from columns, validation report with row numbers.
  - Background validation and calculation in the Celery worker into isolated per-batch tables (PostgreSQL COPY); preview with readiness, actions and changes against the active snapshot; preview bound to its uploader and expires after one hour.
  - Atomic publish and Super Admin restore through a row-locked pointer with a monotonic revision; ten publications retained; archived ones purged.
  - Data Quality and Snapshot History screens; top-bar snapshot chip; refresh banner when another user publishes.
- Real 16 Dec export (local container only, never committed): validate + calculate + save in ~19 s; readiness and action counts identical to the engine reconciliation; publish in 0.01 s.
- Tests: 104 backend, 20 frontend unit, 32-check browser e2e (Gunicorn + Celery worker + built SPA). CI smoke now uploads artificial workbooks through Nginx and publishes them.

## 2026-12-22
- Phase 4 planning screens done: Material Plan, Material Explorer, MO Readiness, Shortage Analysis, shared drill-down side panel, Global exclusions with review, reason and history.
- Tables have frozen and resizable columns, saved layout, multi-column sort, keyboard movement and copy; filters live in the URL.
- Synthetic plant-size batch (9,299 orders, ~121k demand lines, 1,669 materials): lists open in under 0.3 s, shortages in 0.5 s for the common periods and 5–7 s the first time a custom period is chosen; an exclusion change re-assesses all orders in ~9 s in the worker.
- Tests: 121 backend, 30 frontend unit, 46-check browser e2e. Not yet run on the real Odoo export.

- Phase 5 procurement follow-up done: every action line with its reason, next step, dates and affected orders, by supplier or by material. Team Tasks (planned for Phase 7) came with it, because follow-up tasks need a place to live.
- Quantities now leave the API as exact decimal strings; they were sent as floating-point numbers before.
- Tests: 131 backend, 35 frontend unit, 51-check browser e2e. Not yet run on the real Odoo export.

- Phase 6 reports done: thirteen reports over the same data as the screens, column choice and order, filters, grouping with Excel outline, preview, personal saved reports, and a green Excel button on every planning screen and Team Tasks. The worker writes the file; it stays private and is removed after 24 hours.
- Synthetic plant-size timing: Shortage Analysis 4 s, MO Readiness (9,299 orders) 2 s, twelve months by week 9 s.
- Tests: 149 backend, 41 frontend unit, 61-check browser e2e. Not yet run on the real Odoo export.

- Phase 7 Overview and notifications done: six linked key figures, orders by Start month and readiness (with a table view), critical materials, overdue suppliers, local and import receipts, orders awaiting confirmation, and the age of the snapshot. Every number opens the records behind it for the same period. No trends are shown, because the data has none.
- Notifications in the menu: new planning data, a task assigned to me, a comment on a task I hold or created. The list refreshes every minute.
- Synthetic plant-size timing: Overview 0.15 s for the common periods, 4–5 s the first time a custom period is chosen.
- Tests: 158 backend, 45 frontend unit, 69-check browser e2e. Not yet run on the real Odoo export.

- Phase 8 enhancements done: Ctrl+K finds materials, orders, purchase orders, SEC Items, suppliers and sales order lines; personal favorites; eight quick filters with counts; the last missing material of each order that waits for only one, on screen and as a report; purchase order and supplier receipts in the side panel; balances explained with formula, allocation, workbook and rules.
- Interpretations to confirm with the owner: "Critical shortages" lists materials to buy; "Delivery due this week" is the seven days from the snapshot date; "Missing" is what no supply covers by the Start date.
- Synthetic plant-size timing: search 0.05 s, last missing material 0.05 s.
- Tests: 172 backend, 49 frontend unit, 75-check browser e2e. Not yet run on the real Odoo export.

- Redesign done (phases A to G): shell and Overview, then the planning screens with details beside the table, procurement, the seven-step import, and the review for light, dark, phone and keyboard. No calculation, database or API change; the figures of the real 16 December export are the same on the new screens.
- Tests: 285 backend, 60 frontend unit, 108-check browser e2e.

- Profile photos, error monitoring and lazy loading done, GitHub issue 15. Choices: photos are kept in the database as small JPEGs; errors are collected from the log at error level and never leave the server; the page is under Settings, so the menu is unchanged.
- The real 16 December export is published on the live site as revision 1 (22 Dec 2026, at the owner's request); the figures equal the private test.
- Tests: 305 backend, 68 frontend unit, 119-check browser e2e.

- Material Plan redesign, GitHub issue 20, phase 1 done: what is short, when and what to do come first; a balance is short, not confirmed or plain. For the 16 December export every figure and Excel column from before is unchanged; three report columns were added at the end.
- Phase 2 done: counts that filter (Short, Not confirmed, Due this week, QC hold, Unknown), one at a time, and a filter for uncovered demand that follows the period.
- Phase 3 done: Material Explorer merged into Material Plan; `/explorer` redirects with its search and scope, `/explorer/material` stays.
- Tests: 321 backend, 80 frontend unit, 121-check browser e2e.

## 2026-12-23
- GitHub issue 28, part 1 done: the Hadi look on every screen, from `hadi-ui` 0.3.1 in `frontend/vendor`. The version before it is commit `2d4beac`.
- Part 2 done: the order of the screens. Overview starts with four steps, the menu has ten entries in two blocks, long filter rows fold. On the 16 December export every link and number of the earlier Overview, Shortage Analysis and Material Plan is still there, with the same rows.
- Tests: 89 frontend unit, 123-check browser e2e. No backend change.
- GitHub issue 31 done: Hadi 0.5.1, and a card beside every count on the Overview that says what it counts. The version before it is commit `b4bf7ce`.
- Tests: 90 frontend unit, 123-check browser e2e. No backend change.

## Open items
- Opening a report in Microsoft Excel.
- What `RELEASE_NOTES.md` lists under known limitations.

- Phase 9 review done:
  - Security: whole-application access and CSRF checks, simultaneous-change checks, dependency audit in CI (one accepted exception, in a part of Pillow that Nexus does not use; see DEPLOYMENT.md).
  - Fixed on the way: an expiring preview could overwrite a publication finishing at the same moment, and a batch whose worker was killed stayed "processing" for ever.
  - The worker cleans up every 30 minutes and reports its health; container logs are limited in size.
  - Encrypted backup and one-command restore, tested in CI; the guide covers restore practice, going back to an earlier version and monitoring.
  - Labels and counts read as separate words to screen readers; keyboard and phone checks for every screen.
- Plant-size synthetic data with 15 people at once: no errors, median under 0.35 s, slowest 0.83 s.
- Tests: 201 backend, 49 frontend unit, 92-check browser e2e.

- Live at the owner's server since 22 Dec 2026, named Nexus.
- Final version compared with the pilot on the real 16 Dec export: every difference is explained in `BUSINESS_RULES.md`.
- MASTER prompt and handover reviewed section by section. Added: tests for the remaining scenarios, Bill of Material differences, Settings (profile, system, last backup), user and administration guides, release notes.

- Overlap approval (C7, A14) and transfer comparison (C35, A43) done, GitHub issue 11. Choices where the prompt is silent: approval by Super Admin, or by an Engineer with the permission; earlier approvals are offered again on newer data; a task can be created from a comparison.
- Real 16 December export: one sale line overlaps (22 orders, 4 materials). An approval recalculates everything in about 12 s, and removing it restores every result exactly. Comparisons take up to 1.4 s.
- Tests: 285 backend, 59 frontend unit, 103-check browser e2e.
- Material Plan redesign done in four phases (GitHub issue 20): what is short, when and what to do; counts that filter; Material Explorer merged in; "Data issue" orders split by cause. Then the age of the data and clearer dialogs. No engine or readiness change: totals and workbooks for the 16 December export equal those from before, apart from added columns.
- On that export, for six months, 3,682 orders are "Data issue". An unconfirmed delivery is the only cause of 2,631, of which 877 have nothing else blocking them. It is one of the causes of 454 more. 578 have an incoming quantity that does not match, and 19 have no component lines.
- Tests: 323 backend, 86 frontend unit, 123-check browser e2e.
