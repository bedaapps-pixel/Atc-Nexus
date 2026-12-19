# ATC Nexus — Material Intelligence

Material planning and decision-support platform built on Odoo Excel exports for transformer, substation and meter-box manufacturing.

## Status
Phase 0 (documents) and the calculation engine are complete. See `docs/PROGRESS.md`.

## Repository
```
backend/
  nexus_engine/      deterministic planning engine (framework-free)
    ingest/          workbook role detection and validation
  scripts/           reconcile.py — control totals for a folder of exports
  tests/             engine acceptance tests and synthetic Excel fixtures
docs/                understanding, business rules, architecture, DB, API, design, matrix, plan, tests, progress
```

## Run the tests
```bash
cd backend && pip install -r requirements-dev.txt && python -m pytest
```

Operational workbooks, credentials and supplier data must never be committed (`.gitignore` blocks `*.xlsx`).
