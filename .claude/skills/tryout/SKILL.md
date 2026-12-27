---
name: tryout
description: Start Nexus apart from the real data, do its three main tasks and try to break them. Use before a change to it goes out, when a fault has to be made to happen, and when it has to be seen running. Not for a change of papers alone.
---

# Trying Nexus
Followed from its first line to its last: 27 December 2026. Everything is made up; nothing of the plant is needed or allowed. With Docker `scripts/try.sh` does part 1 in one go. What follows is without it, on Linux with Python 3.13, Node 22 and PostgreSQL 16.

## 1. Start
From the folder of the repository, in one shell:
```
export T=$(mktemp -d) PG=/usr/lib/postgresql/16/bin; chmod 755 $T; install -d -o postgres $T/db
su postgres -s /bin/sh -c "$PG/initdb -D $T/db --encoding=UTF8 --locale=C.UTF-8 -A trust && $PG/pg_ctl -D $T/db -o '-p 5434' -l $T/db/log -w start"
su postgres -s /bin/sh -c "psql -p 5434 -c \"create role nexus superuser login password 'nexus'\" -c 'create database nexus owner nexus'"
python3.13 -m venv $T/venv; . $T/venv/bin/activate; pip install -q -r backend/requirements-dev.txt
(cd frontend; npm ci; npx playwright install --only-shell chromium; VITE_ON=all npx vite build)
export POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=5434 POSTGRES_DB=nexus POSTGRES_USER=nexus POSTGRES_PASSWORD=nexus TZ=Asia/Riyadh
export NEXUS_DOMAIN=localhost NEXUS_HTTPS=0 NEXUS_PROXIES=0 NEXUS_SECRET_KEY=only-for-trying-things-out-0123456789-0123456789-0123456789
cd backend
```
**Before the database is touched, apart from the real data?**
```
DJANGO_SETTINGS_MODULE=nexus.settings python -c "from django.conf import settings as s; d=s.DATABASES['default']; print(d['HOST'], d['PORT'], d['NAME'], s.DOMAIN, s.SITE)"
```
It must say `127.0.0.1 5434 nexus localhost` and the `frontend/dist` of this copy. Anything else, or no answer: stop. The fall-back port is 5432, which may be another database of this machine. Nexus sends no mail and never calls Odoo; only the assistant speaks to somebody outside, and not without a key, which a new copy has not.
```
python manage.py migrate --noinput
echo 'Try-Nexus-2030' | python manage.py account ann --full-name "Ann Planner" --super-admin
python -m tools.sample $T/files; python -m tools.sample $T/many "$(date +%F)" plant    # of today: made again when the day changes
nohup gunicorn nexus.wsgi --bind 127.0.0.1:8020 --workers 2 --threads 42 --no-control-socket --pid $T/web.pid > $T/web.log 2>&1 &
nohup python manage.py work > $T/work.log 2>&1 & echo $! > $T/work.pid
sleep 4; curl -s localhost:8020/api/health     # {"ok": true, …, "worker": "ok"}
```
After a new `vite build` start gunicorn again: it keeps the pages it began with.

## 2. Sign in
| Kind of person | Account | Where its password is kept |
|---|---|---|
| Super Admin | `ann` | In the line above; it is asked for a new one at the first sign-in. After the tests of part 3 it is the one at the top of `nexus.spec.ts` |
| Any other role | Made in Settings, Accounts | Shown once, in the panel that makes it |

## 3. The three main tasks
| Task, whose | From opening to saved and opened again | What must be seen | Its browser test |
|---|---|---|---|
| Bring a new plan in, a planner | Data, the five files of `$T/files`, look at what they say, publish, load the page again | The day of the files at the top of every page | `nexus.spec.ts`: takes the files |
| What runs short and what to do, a planner | Material Explorer, a row, its panel, Back | The balance of each month, and the same rows in the Excel file | `nexus.spec.ts`: shows what runs short |
| Which order can start, and who frees the others, a buyer | MO Readiness, an order, its reason, Procurement, the supplier | One figure for one delivery on both pages | `after`: `links.spec.ts` |

All of them, 3 minutes: in `frontend`
```
NEXUS_URL=http://localhost:8020 NEXUS_SAMPLES=$T/files NEXUS_MANY=$T/many npx playwright test --project after
```
It wants a new database, since its first test chooses the password of `ann`.

## 4. Break it
| Do | What must happen |
|---|---|
| Upload the same five files again, then those of an earlier day | Refused, with what can be done; the plan in use stays |
| Take the unit out of one component line and upload | The whole upload is refused, and it names the file and the row |
| Upload `$T/many`, break the worker off (`kill -9 $(cat $T/work.pid)`), start it again | It is worked out from the beginning, and nothing stands there twice |
| Hand one task over in two windows (or `pytest -k test_t121`) | The second is told who was quicker and sees it as it is now |
| Move a long list, stop, press a row without moving the hand; then print it | The row that was seen opens; on paper stand all rows |

## 5. Measure
`NEXUS_PASSWORD=… npm run speed -- http://localhost:8020` in `frontend`, with the files of `$T/many` published and nothing else running; `CHROMIUM=/path` takes a browser that is there already. A small sample hides the causes: it has the size of a plant.
| What somebody waits for | Rows | First measured | Target | Last measured |
|---|---|---|---|---|
| Open Material Explorer | 1,700 | 1,378 ms | 1,000, assumed; the opening mark holds it, and the owner keeps the mark | 1,404 ms, 27 December 2026, with `hadi-ui` 0.21.0, as all below |
| Open MO Readiness | 9,300 | 1,381 ms | the same | 1,363 ms |
| Search Material Explorer | 1,700 | 723 ms | 1,000, assumed | 451 ms |
| Search MO Readiness | 9,300 | 586 ms | 1,000, assumed | 353 ms |
| Ten turns of the wheel in Material Explorer: how long no new picture came | 1,700 | 1,643 ms | a third, the owner's | 205 ms; 128 with 0.17.6 on the same day, which was not drawn once more at the rest |
| The same in MO Readiness | 9,300 | 445 ms | a third, the owner's | 58 ms |

## 6. Afterwards
```
kill $(cat $T/web.pid) $(cat $T/work.pid); su postgres -s /bin/sh -c "$PG/pg_ctl -D $T/db stop"; rm -rf $T
```
`frontend/dist` and `frontend/node_modules` stay; git does not see them. Not seen this way: the line of the plant, Safari and Firefox, a real telephone, a printer, the server's proxy.
