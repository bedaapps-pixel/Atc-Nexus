# Progress

## 2026-12-19
- Owner decisions Q1–Q9 recorded in `BUSINESS_RULES.md`.
- Engine package `backend/nexus_engine` complete for calculation scope: ingest/validation, allocation ledger, projections (month/half/week), readiness with linked orders and SEC Item, procurement actions, C43 direction-aware verification.
- 52 automated tests pass (acceptance scenarios, worked examples, synthetic Excel round trip).
- Real 16 Dec export: 1,669 pools, 9,231 orders in ~23 s. Pilot-equivalent configuration reproduces pilot readiness and action counts exactly; approved rules differ only where C11 and Q5 intend.

## Open items
- Pending scenarios listed in `ACCEPTANCE_TESTS.md`.
- QC review count 29 vs pilot 30 and action-row count 824 vs 793 are definitional differences; confirm in Phase 5 with the owner.
- Phase 1 foundation next.
