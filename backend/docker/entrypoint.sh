#!/bin/sh
set -e
# Only the web container migrates (RUN_MIGRATIONS=1), so workers never race on schema changes.
if [ "${RUN_MIGRATIONS:-0}" = "1" ]; then
  python manage.py migrate --noinput
fi
exec "$@"
