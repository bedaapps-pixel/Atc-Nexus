# Nexus — Material Intelligence

Material planning and decision-support platform built on Odoo Excel exports for transformer, substation and meter-box manufacturing.

## Status
All planned phases are complete and the application is in use. See `docs/PROGRESS.md` and `docs/IMPLEMENTATION_PLAN.md`.

## Repository
```
backend/
  config/            Django settings, URLs, Celery
  apps/              core (health, rules), accounts (users, grants, sessions), audit
  nexus_engine/      deterministic planning engine (framework-free)
  scripts/           reconcile.py — control totals for a folder of exports
  tests/             engine acceptance, ingest and API tests
frontend/            React + Vite SPA (Tailwind, Radix/shadcn-style UI, TanStack Query/Table)
docs/                understanding, business rules, architecture, DB, API, design, matrix, plan, tests, progress, deployment
scripts/             docker-smoke.sh — builds the stack and proves sign-in through Nginx
```

## Develop
```bash
docker compose -f docker-compose.dev.yml up -d          # PostgreSQL + Redis
cd backend && pip install -r requirements-dev.txt
DJANGO_DEBUG=1 POSTGRES_PASSWORD=devpass python manage.py migrate
DJANGO_DEBUG=1 POSTGRES_PASSWORD=devpass python manage.py create_owner --username owner --full-name "Owner"
DJANGO_DEBUG=1 POSTGRES_PASSWORD=devpass python manage.py runserver
```
```bash
cd frontend && npm install && npm run dev               # http://localhost:5173, proxies /api to :8000
```

## Test
```bash
cd backend && DJANGO_DEBUG=1 POSTGRES_PASSWORD=devpass python -m pytest
```
```bash
cd frontend && npm run lint && npm run typecheck && npm test && npm run build
```
Browser check against a running stack with a worker (see the header of `frontend/e2e/run.mjs`): generate artificial workbooks with `python3 scripts/make-sample-workbooks.py DIR`, then `NEXUS_E2E_WORKBOOKS=DIR npm run e2e`.

## Deploy
`docs/DEPLOYMENT.md` (Ubuntu + Docker Compose). For people using it: `docs/USER_GUIDE.md` and `docs/ADMIN_GUIDE.md`. Changes and known limitations: `docs/RELEASE_NOTES.md`.

Operational workbooks, credentials and supplier data must never be committed (`.gitignore` blocks `*.xlsx`, `.env`).
