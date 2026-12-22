# Acceptance Tests

Run: `cd backend && python -m pytest` (needs PostgreSQL, see README), `cd frontend && npm test`, and the browser check `npm run e2e`. Status as of 22 Dec 2026: **305 backend + 68 frontend passed; e2e 119 checks passed**.

| Scenario | Test | Status |
|---|---|---|
| MASTER Test 1 FIFO | `test_fifo_basic_test1` | Pass |
| MASTER Test 2 / A20 QC hold | `test_qc_hold_test2_and_a20` | Pass |
| MASTER Test 3, A27–A29, A54 dates | `test_receipt_usable_dates` | Pass |
| MASTER Test 4 / Annex D | `test_annex_d_fixture`, `test_end_to_end_from_excel` | Pass |
| MASTER Test 5 / A30 / A52 overdue | `test_a30_a52_overdue_credit_is_conditional` | Pass |
| MASTER Test 6 / A53 precision | `test_a53_precision` | Pass |
| MASTER Test 7 / A50 discrepancy | `test_test7_incoming_discrepancy`, `test_c43_undercount_only_affects_short_or_late_lines` | Pass |
| MASTER Test 8 cable | `test_cable_worked_example_test8` | Pass |
| Bushing example | `test_bushing_example` | Pass |
| A1 | `test_a1_release_one_day_late` | Pass |
| A5, A25 | `test_a5_a25_same_day_numeric_order` | Pass |
| A11, A12 | `test_a11_a12_pcon_has_no_preference`, `test_identical_numeric_rank_makes_pool_unresolved` | Pass |
| A17 | `test_a17_states` | Pass |
| A18 / C11 | `test_a18_c11_no_component_lines`, `test_no_material_lines` | Pass |
| A19 | `test_a19_hold_equals_total_deducted_once_across_pool` | Pass |
| A23 | `test_a23_reservations_irrelevant` | Pass |
| A26, I09 | `test_a26_weekly_keeps_need_date_gap`, `test_views_reconcile_month_end` | Pass |
| A34, A35, A36 | receipt and stock code/status tests | Pass |
| A37 | `test_a37_negative_opening` | Pass |
| A38 | `test_a38_linked_semi_fg_child` | Pass |
| A40 | `test_a40_zero_and_unknown_quantities` | Pass |
| A41, A42 | backlog tests | Pass |
| A46 | `test_a46_data_issue_dominates_but_keeps_shortage` | Pass |
| A49 | `test_a49_exclusions_change_status_not_ledger` | Pass |
| D54 / I04 (engine part) | `test_d54_missing_code_flags_order_and_allocates_rest` | Pass |
| Missing vs zero stock, unit mismatch | `test_missing_stock_is_unknown_not_zero`, `test_unit_mismatch_is_unknown` | Pass |
| Ingest: role detection, missing HM01, formulas | `tests/ingest/test_workbooks.py` | Pass |
| A13, A14 / C7 MO and PCON for the same sale: flagged, reduced only by approved evidence | `tests/engine/test_overlap.py`, `tests/api/test_overlaps.py`, `planning.test.tsx`, e2e | Pass |
| A2, A3, A4, A6, A7, A16, A21, A31, A32, A33, A39, A44, A47 | `tests/engine/test_handover_scenarios.py` | Pass |
| A8 | `test_a8_an_invalid_date_is_refused_with_its_row`, unknown stock and unit tests, A30 | Pass |
| A9, I05 | `test_a9_i05_a_filter_never_moves_stock_and_every_page_reaches_the_workbook`, `test_shortages_keep_plant_wide_quantities_under_filters` | Pass |
| A10 | `test_failed_validation_keeps_active_data`, `test_a34_only_ready_vendor_operations` (a Done receipt adds nothing) | Pass |
| A15, A22, A24, A45 | `tests/api/test_handover_integration.py` | Pass |
| A43 Advisory transfer comparison: both orders shown, nothing changed | `tests/engine/test_advisory.py`, `tests/api/test_transfers.py`, `planning.test.tsx`, e2e | Pass |
| A48 | `test_exclusion_changes_readiness_and_actions_only` (new codes wait for review), `test_exclusions_persist_and_apply_to_the_next_snapshot` | Pass |
| A51 | `test_a51_bill_of_material_is_evidence_only`, `test_a51_bill_of_material_differences_reach_data_quality` | Pass |
| I08 server-side denial, session revocation on deactivation | `tests/api/test_users.py`, `frontend/e2e/run.mjs` | Pass |
| Role × capability matrix (handover p.21) | `tests/api/test_capabilities.py` | Pass |
| Sign-in, CSRF, lockout, forced password change, logout | `tests/api/test_auth.py`, e2e | Pass |
| Last administrator protection, stale edit refusal | `tests/api/test_users.py` | Pass |
| I02 stale preview and stale reads refused | `test_i02_stale_preview_and_stale_reads_are_refused`, Vitest refresh banner, e2e | Pass |
| I03 ten retained, restore without a new slot, atomic failure | `test_i03_retention_restore_and_atomic_failure`, e2e restore | Pass |
| I04 missing code → data issue, valid lines allocate, correction clears | `test_i04_missing_code_then_correction`, e2e Data Quality | Pass |
| Upload rejections, failed validation keeps active data, permissions, expiry, classification reuse, processing error, discard | `tests/api/test_data_center.py` | Pass |
| I09 month-end balances agree in month, half-month and week views | `test_material_plan_periods_and_carry_forward` | Pass |
| Stored ledger gives the same projections and actions as the engine | `test_rehydrated_ledger_gives_the_engine_answers` (random plans) | Pass |
| Planning screens: filters, unknown stock, plant-wide quantities, exclusions, permissions | `tests/api/test_planning.py`, `planning.test.tsx`, e2e | Pass |
| Follow-up lines equal the engine's action lines; wording, grouping, linked tasks | `tests/api/test_procurement.py`, e2e | Pass |
| Task permissions, Riyadh calendar clocks, freeze on completion, same-person handover | `tests/api/test_tasks.py`, `tasks.test.tsx`, e2e | Pass |
| Excel equals the filtered screen (materials, periods, orders, actions) | `test_material_workbooks_equal_the_screens`, `test_order_and_action_workbooks_equal_the_screens` | Pass |
| Shortage layout, real numbers and dates, literal codes, leading zeros, unknown never zero, no mixed units | `test_shortage_layout_begins_as_specified`, `test_source_text_stays_literal`, `test_unknown_stock_is_never_zero`, `test_groups_outline_and_never_mix_units` | Pass |
| Export permission, private files, stale revision, 24-hour removal | `test_permission_ownership_and_stale_data`, `test_files_are_removed_after_a_day` | Pass |
| Workbook opens in LibreOffice and openpyxl | manual check 22 Dec 2026 | Pass; Microsoft Excel itself not tried |
| Overview figures equal the lists they open; no quantity where the action has none; notifications only to the holder and creator, never the actor | `tests/api/test_overview.py`, `overview.test.tsx`, e2e | Pass |
| Search, favorites, receipts of a PO, last missing material, quick filter counts | `tests/api/test_search.py`, `palette.test.tsx`, e2e | Pass |
| I01 | `test_i01_source_order_matters_only_between_equal_receipts` | Pass |
| I06 | `test_exclusion_changes_readiness_and_actions_only` | Pass |
| I07 | `test_i07_restoring_a_plan_keeps_tasks_people_and_history` | Pass |
| I10 | Narrow screens, keyboard, panel return and copy in e2e | Pass; desktop Excel not tried |
| Every address refuses anonymous visitors and temporary passwords; viewers change nothing shared; CSRF on every change | `tests/api/test_hardening.py` | Pass |
| Simultaneous publications activate one; double publish; a task is completed once | `tests/api/test_hardening.py` | Pass |
| Number of queries does not grow with the rows | `test_queries_do_not_grow_with_the_number_of_rows` | Pass |
| Clean-up removes only unreachable data; a given-up batch never becomes a preview | `tests/api/test_hardening.py` | Pass |
| Encrypted backup, refused wrong key, damaged data restored | `scripts/docker-smoke.sh` | Runs in CI |
| Keyboard only: skip link, visible focus, focus kept in and returned from the panel | e2e | Pass |
| Every screen fits a phone without sideways scrolling | e2e | Pass |
| 15 people at once on plant-size data | manual run 22 Dec 2026 | No errors; slowest answer 0.83 s |
| Real Odoo export (16 Dec 2026) through the engine | private comparison with the pilot's own code | Every difference explained in `BUSINESS_RULES.md` |
