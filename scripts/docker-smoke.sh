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
SAMPLES=$(mktemp -d)
trap 'docker compose down -v >/dev/null 2>&1 || true; rm -rf .env /tmp/nexus-smoke-jar "$SAMPLES"' EXIT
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

curl -fsS "$BASE/api/v1/health" | grep -q '"status":"ok"'
echo "health ok"
curl -fsS "$BASE/" | grep -q 'id="root"'
echo "spa ok"
curl -fsS -o /dev/null -w '%{http_code}\n' "$BASE/admin/users" | grep -q 200
echo "spa fallback ok"

echo 'Smoke-Owner-Pass-1' | docker compose exec -T backend python manage.py create_owner \
  --username owner --full-name "Smoke Owner" --password-stdin

curl -fsS -c "$JAR" "$BASE/api/v1/auth/csrf" >/dev/null
TOKEN=$(awk '$6 == "nexus_csrf" {print $7}' "$JAR")
curl -fsS -b "$JAR" -c "$JAR" -H "X-CSRFToken: $TOKEN" -H "Origin: $BASE" -H 'Content-Type: application/json' \
  -d '{"username":"owner","password":"Smoke-Owner-Pass-1"}' "$BASE/api/v1/auth/login" | grep -q '"role":"super_admin"'
echo "sign-in ok"
# Django rotates the CSRF token at sign-in, so later writes need the new one.
TOKEN=$(awk '$6 == "nexus_csrf" {print $7}' "$JAR")
curl -fsS -b "$JAR" "$BASE/api/v1/users/" | grep -q '"username":"owner"'
echo "authorized api ok"
test "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/v1/users/")" = 401
echo "anonymous refused ok"
PING=$(docker compose exec -T worker celery -A config inspect ping --timeout 10)
grep -q pong <<<"$PING"
echo "worker ok"
# Data Center: upload artificial workbooks through Nginx; the worker calculates from the shared private volume.
python3 scripts/make-sample-workbooks.py "$SAMPLES" >/dev/null
FILES=()
for f in "$SAMPLES"/set1/*.xlsx; do FILES+=(-F "files=@$f"); done
BATCH=$(curl -fsS -b "$JAR" -H "X-CSRFToken: $TOKEN" -H "Origin: $BASE" "${FILES[@]}" \
  -F "snapshot_date=$(TZ=Asia/Riyadh date +%F)" "$BASE/api/v1/imports/" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
STATUS=processing
for _ in $(seq 1 60); do
  STATUS=$(curl -fsS -b "$JAR" "$BASE/api/v1/imports/$BATCH" | python3 -c 'import json,sys; print(json.load(sys.stdin)["status"])')
  [ "$STATUS" != processing ] && break
  sleep 2
done
test "$STATUS" = preview
echo "upload calculated by worker ok"
curl -fsS -b "$JAR" -H "X-CSRFToken: $TOKEN" -H "Origin: $BASE" -H 'Content-Type: application/json' \
  -d '{"expected_revision":0}' "$BASE/api/v1/imports/$BATCH/publish" | grep -q '"status":"published"'
curl -fsS -b "$JAR" "$BASE/api/v1/snapshots/active" | grep -q '"revision":1'
echo "publish ok"
echo "Docker smoke test passed"
