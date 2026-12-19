#!/usr/bin/env bash
# Builds and starts the Compose stack, then proves sign-in works end to end through Nginx.
# Uses throwaway settings (HTTP, local host); never run against a real .env.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f .env ]; then
  echo ".env already exists; refusing to overwrite it." >&2
  exit 1
fi
cp .env.example .env
trap 'docker compose down -v >/dev/null 2>&1 || true; rm -f .env /tmp/nexus-smoke-jar' EXIT
sed -i \
  -e "s/^DJANGO_SECRET_KEY=.*/DJANGO_SECRET_KEY=smoke-$(date +%s)-$RANDOM-$RANDOM-not-secret/" \
  -e 's/^DJANGO_ALLOWED_HOSTS=.*/DJANGO_ALLOWED_HOSTS=localhost/' \
  -e 's#^DJANGO_CSRF_TRUSTED_ORIGINS=.*#DJANGO_CSRF_TRUSTED_ORIGINS=http://localhost:8080#' \
  -e 's/^DJANGO_BEHIND_TLS_PROXY=.*/DJANGO_BEHIND_TLS_PROXY=0/' \
  -e 's/^DJANGO_SECURE_COOKIES=.*/DJANGO_SECURE_COOKIES=0/' \
  -e 's/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=smoke-db-pass/' \
  -e 's/^NEXUS_PROXY_COUNT=.*/NEXUS_PROXY_COUNT=1/' \
  .env

docker compose up -d --build --wait --wait-timeout 300
BASE=http://localhost:8080
JAR=/tmp/nexus-smoke-jar

curl -fsS "$BASE/api/v1/health" | grep -q '"status":"ok"' && echo "health ok"
curl -fsS "$BASE/" | grep -q 'id="root"' && echo "spa ok"
curl -fsS -o /dev/null -w '%{http_code}\n' "$BASE/admin/users" | grep -q 200 && echo "spa fallback ok"

echo 'Smoke-Owner-Pass-1' | docker compose exec -T backend python manage.py create_owner \
  --username owner --full-name "Smoke Owner" --password-stdin

curl -fsS -c "$JAR" "$BASE/api/v1/auth/csrf" >/dev/null
TOKEN=$(awk '$6 == "nexus_csrf" {print $7}' "$JAR")
curl -fsS -b "$JAR" -c "$JAR" -H "X-CSRFToken: $TOKEN" -H "Origin: $BASE" -H 'Content-Type: application/json' \
  -d '{"username":"owner","password":"Smoke-Owner-Pass-1"}' "$BASE/api/v1/auth/login" | grep -q '"role":"super_admin"'
echo "sign-in ok"
curl -fsS -b "$JAR" "$BASE/api/v1/users/" | grep -q '"username":"owner"' && echo "authorized api ok"
test "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/v1/users/")" = 401 && echo "anonymous refused ok"
docker compose exec -T worker celery -A config inspect ping --timeout 10 | grep -q pong && echo "worker ok"
echo "Docker smoke test passed"
