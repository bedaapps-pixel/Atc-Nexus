#!/usr/bin/env bash
# Proves, on the stack of try.sh, that the assistant starts from the image without a key and says so, that only its own
# container is ever told the key, and that a key which is not taken changes nothing. No provider is asked for an answer.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/try.env
export NEXUS_VERSION=local COMPOSE_PROFILES=assistant
fail() { echo "FAILED: $*" >&2; exit 1; }
[ ! -e .env ] || fail "there is an .env here already, and this would write one"
SAID=$(mktemp)
trap 'rm -f .env "$SAID"' EXIT
sql() { docker compose exec -T db psql -qAt -U nexus -d nexus -c "$1"; }
of() { docker compose exec -T "$1" sh -c "$2"; }
APP=$(docker compose ps -q app)

printf '%s\n' "NEXUS_VERSION=local" "A_SECRET=of-the-trial" >.env
cp .env "$SAID.before"
trap 'rm -f .env "$SAID" "$SAID.before"' EXIT
./scripts/assistant.sh
[ "$(sql "select has_key, seen_at > now() - interval '1 minute' from ai_setting")" = "f|t" ] || fail "it did not say that it is there without a key"
echo "ok: it starts without a key, and says so"
ONE=$(docker compose ps -q assistant)
./scripts/assistant.sh
[ "$(docker compose ps -q assistant)" = "$ONE" ] || fail "one that stood there well was made again"
echo "ok: one that stands there is left alone"

# The letters, the mark and the program that sets a page are in the image, and it asks for no other place than /tmp.
docker compose exec -T assistant python manage.py shell >"$SAID" 2>&1 <<'PY' || { cat "$SAID"; fail "no report can be made in the image"; }
from django.utils import timezone
from ai import paper_excel, paper_pdf
from ai.papers import Content
now = timezone.now()
of = Content("A trial", now.date(), 1, now, "Ann", "Trial", [], "", "Nothing is late.", "", "", [], [], [])
assert paper_pdf.draw(of).startswith(b"%PDF")
assert paper_excel.draw(of).startswith(b"PK")
print("both came")
PY
grep -q "both came" "$SAID" || { cat "$SAID"; fail "no report can be made in the image"; }
echo "ok: a PDF and an Excel file come out of the image"

for key in "not-a-key" "sk-ant-made-up-for-the-trial-0123456789"; do
  if ./scripts/server/ai-key.sh <<<"$key" >"$SAID" 2>&1; then cat "$SAID"; fail "$key was taken"; fi
  grep -q "Nothing was changed" "$SAID" || { cat "$SAID"; fail "$key: it was not said that nothing changed"; }
  if grep -qF "sk-ant-made" "$SAID"; then fail "the key was written out"; fi
  cmp -s .env "$SAID.before" || fail "$key: .env was changed"
done
echo "ok: a key that is not taken changes nothing"

echo "NEXUS_AI_KEY=sk-ant-made-up-for-the-trial-0123456789" >>.env
./scripts/assistant.sh now
of assistant 'test -n "$NEXUS_AI_KEY"' || fail "the assistant has no key"
for each in app worker db; do ! of "$each" 'env | grep -q NEXUS_AI' || fail "the $each was told the key"; done
docker compose up -d --no-build --wait app worker >/dev/null 2>&1
[ "$(docker compose ps -q app)" = "$APP" ] || fail "the application was made again for the key of the assistant"
[ "$(sql "select has_key from ai_setting")" = t ] || fail "it did not say that it has a key"
echo "ok: the key is in the container of the assistant and in no other"

# The questions with known answers: with this key none is answered, but all else of it is played, up to its leaving.
if ./scripts/server/try-answers.sh --times 1 >"$SAID" 2>&1; then cat "$SAID"; fail "with a key that is not taken, the questions came right"; fi
grep -q "no answer: key" "$SAID" || { cat "$SAID"; fail "the questions were not asked"; }
[ "$(sql "select count(*) from pg_database where datname = 'nexus_answers'")" = 0 ] || fail "the database of the questions is still there"
echo "ok: the questions with known answers are asked in a database of their own, which is gone afterwards"

./scripts/server/ai-key.sh --remove >/dev/null
cmp -s .env "$SAID.before" || fail "something else than the key went out of .env"
! of assistant 'test -n "$NEXUS_AI_KEY"' || fail "the assistant still has the key"
echo "ok: the key is taken away, and nothing else"
docker compose stop assistant >/dev/null 2>&1
