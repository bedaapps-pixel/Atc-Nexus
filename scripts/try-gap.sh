#!/usr/bin/env bash
# Proves with real containers that a release leaves nobody without an answer: Nexus behind a Traefik as on the plant's
# server, a good release and then a bad one, while the address is asked all the time. Made-up settings. Not for
# the server itself. try-release.sh plays what can go wrong between the steps.
set -euo pipefail
# Never where a Nexus runs: Traefik would take the two for one and leave both out, and the images of before would go.
if [ -e /opt/nexus ] || [ -n "$(docker ps -aq --filter label=traefik.http.routers.nexus.rule)" ]; then echo "A Nexus runs here. Not on its server." >&2; exit 1; fi
FROM=$(cd "$(dirname "$0")/.." && pwd)
AWAY=$(mktemp -d)
export COMPOSE_PROJECT_NAME=nexus-gap NEXUS_BACKUP_KEY=$AWAY/key NEXUS_BACKUP_DIR=$AWAY/backups NEXUS_ROOM_MB=100
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.invalid GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.invalid
unset NEXUS_VERSION COMPOSE_FILE
NET=nexus-gap-proxy PORT=${NEXUS_GAP_PORT:-8443}
away() {
  rm -f "$AWAY/ask"
  (cd "$AWAY/server" && docker compose --profile assistant down --volumes --remove-orphans) >/dev/null 2>&1 || true
  docker rm --force nexus-gap-traefik >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  docker image ls nexus --format '{{.Tag}}' | grep -xF -f "$AWAY/versions" 2>/dev/null | sed 's/^/nexus:/' | xargs -r docker image rm >/dev/null 2>&1 || true
  rm -rf "$AWAY"
}
trap away EXIT
echo made-up >"$NEXUS_BACKUP_KEY"

# The files as they stand here, in a repository of their own.
git init --quiet --bare -b main "$AWAY/origin"
git clone --quiet "$AWAY/origin" "$AWAY/work" 2>/dev/null
(cd "$FROM" && git ls-files -z -co --exclude-standard | tar --null --ignore-failed-read -cf - -T - 2>/dev/null) | tar -xf - -C "$AWAY/work"
push() { (cd "$AWAY/work" && git add -A && git commit --quiet --allow-empty -m "$1" && git push --quiet origin HEAD:main HEAD:live && git rev-parse --short=12 HEAD | tee -a "$AWAY/versions"); }
ONE=$(push one)
git clone --quiet -b live "$AWAY/origin" "$AWAY/server"
cd "$AWAY/server"
cat >.env <<ENV
NEXUS_DOMAIN=nexus.test
NEXUS_SECRET_KEY=only-for-trying-things-out-0123456789-0123456789-0123456789
POSTGRES_PASSWORD=only-for-trying
COMPOSE_FILE=compose.yaml:compose.traefik.yaml
TRAEFIK_NETWORK=$NET
ENV
docker network create "$NET" >/dev/null
docker run -d --name nexus-gap-traefik --network "$NET" -p "127.0.0.1:$PORT:443" -v /var/run/docker.sock:/var/run/docker.sock:ro traefik:v3.6 \
  --providers.docker.exposedbydefault=false --entrypoints.http.address=:80 --entrypoints.https.address=:443 >/dev/null

./scripts/release.sh
# Four who ask, each about ten times a second: one address may ask a hundred times (compose.traefik.yaml).
# Who answers: the code and the version, one line for each time it was asked.
ask() { curl -sk --noproxy '*' --max-time 10 --resolve "nexus.test:$PORT:127.0.0.1" -w ' %{errormsg} after %{time_total} s: %{http_code}\n' "https://nexus.test:$PORT/api/health" || true; }
for _ in $(seq 1 60); do [[ $(ask) != *': 200' ]] || break; sleep 0.5; done
touch "$AWAY/ask"
for n in 1 2 3 4; do (while [ -e "$AWAY/ask" ]; do ask; sleep 0.1; done >"$AWAY/said-$n") & done

# And a browser: a page, then the program it names, which only the version that made the page has.
visit() {
  local jar=$AWAY/jar-$1 page file
  while [ -e "$AWAY/ask" ]; do
    rm -f "$jar"
    page=$(curl -sk --noproxy '*' --max-time 10 -c "$jar" --resolve "nexus.test:$PORT:127.0.0.1" "https://nexus.test:$PORT/materials")
    file=$(grep -o '/assets/[^"]*\.js' <<<"$page" | head -1) || file=/no-page
    curl -sk --noproxy '*' --max-time 10 -b "$jar" --resolve "nexus.test:$PORT:127.0.0.1" -o /dev/null -w "$file %{http_code}\n" "https://nexus.test:$PORT$file" || true
    sleep 0.05
  done
}
for n in 5 6; do visit $n >"$AWAY/said-$n" & done

all_answered() { # what was played, how many applications stand there
  sleep 3
  local asked bad
  asked=$(cat "$AWAY"/said-* | wc -l)
  bad=$(cat "$AWAY"/said-* | grep -vc ' 200$' || true)
  [ "$asked" -gt 100 ] && [ "$bad" = 0 ] || { echo "FAILED: $1: $bad of $asked had no answer"; cat "$AWAY"/said-* | grep -v ' 200$' | sort | uniq -c | head; exit 1; }
  [ "$(docker compose ps -aq app | wc -l)" = "${2:-1}" ] || { echo "FAILED: $1: not ${2:-1} applications stay"; docker compose ps -a; exit 1; }
  echo "ok: $1, asked $asked times, answered every time"
}
runs() { [[ $(ask) == *"\"version\": \"$1\""* ]] || { echo "FAILED: $1 does not answer"; ask; exit 1; }; }

echo '# another version' >>"$AWAY/work/backend/manage.py"
echo 'console.info("another version");' >>"$AWAY/work/frontend/src/main.tsx" # its program has another name
TWO=$(push two)
./scripts/release.sh
runs "$TWO"
all_answered "a good release"
# The assistant comes a minute later, by itself, and goes along with the next version.
helps() { [ "$(docker inspect -f '{{.Config.Image}} {{.State.Health.Status}}' "$(docker compose --profile assistant ps -q assistant)")" = "nexus:$1 healthy" ] || { echo "FAILED: the assistant does not run $1"; exit 1; }; }
./scripts/follow.sh
helps "$TWO"
all_answered "the assistant comes"
# Files go straight through to Nexus, also the reply of a supplier; anything else over 128 KB stops at the door.
# Who is not signed in is refused before the file is read, and the connection closed: on a busy machine the proxy, still
# sending, says 502 to about one in four. Then it is asked again; any other answer than the one expected stops here.
large() { head -c 1000000 /dev/zero | curl -sk --noproxy '*' --max-time 10 --resolve "nexus.test:$PORT:127.0.0.1" -o /dev/null -w '%{http_code}' --data-binary @- "https://nexus.test:$PORT/api/$1" || true; }
for at in uploads:401 replies:401 sign-in:413; do
  for _ in $(seq 20); do code=$(large "${at%:*}"); [ "$code" = 502 ] || break; sleep 0.2; done
  [ "$code" = "${at#*:}" ] || { echo "FAILED: 1 MB to /api/${at%:*} was answered with $code"; exit 1; }
done
echo "ok: files go through and nothing else that is large"
docker image inspect "nexus:$ONE" >/dev/null || { echo "FAILED: the version before is gone"; exit 1; }

echo 'raise RuntimeError("played")' >>"$AWAY/work/backend/nexus/wsgi.py"
push three >/dev/null
CODE=0; ./scripts/release.sh || CODE=$?
[ $CODE = 1 ] || { echo "FAILED: a version that does not start was not refused ($CODE)"; exit 1; }
grep -q played .git/nexus-release.log || { echo "FAILED: what it said was not kept"; exit 1; }
runs "$TWO"
all_answered "a version that does not start"

cd "$AWAY/work" && git revert --no-edit HEAD >/dev/null && cd "$AWAY/server"
FOUR=$(push four)
./scripts/release.sh
runs "$FOUR"
./scripts/follow.sh
helps "$FOUR"
all_answered "the version that puts it right"
if docker image inspect "nexus:$ONE" >/dev/null 2>&1; then echo "FAILED: old images stay"; exit 1; fi

# Docker neither stops nor removes the old one, with a version that changes the tables, and then with the next one.
mkdir "$AWAY/bin"
cat >"$AWAY/bin/docker" <<STUB
#!/usr/bin/env bash
case "\$1" in stop|rm) ! grep -qxF "\${*: -1}" "$AWAY/stuck" 2>/dev/null || { echo "permission denied" >&2; exit 1; } ;; esac
exec $(command -v docker) "\$@"
STUB
chmod +x "$AWAY/bin/docker"
docker compose ps -q app >"$AWAY/stuck"
LAST=$(basename "$(ls "$AWAY"/work/backend/planning/migrations/0*.py | tail -1)" .py)
cat >"$AWAY/work/backend/planning/migrations/0998_played.py" <<PY
from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("planning", "$LAST")]
    operations = [migrations.RunSQL("create table played_well (id int)")]
PY
STUCK=$(push stuck)
PATH=$AWAY/bin:$PATH ./scripts/release.sh
runs "$STUCK"
all_answered "docker cannot end the old one" 2
echo '# after it' >>"$AWAY/work/backend/manage.py"
FOUR=$(push after)
CODE=0; PATH=$AWAY/bin:$PATH ./scripts/release.sh || CODE=$?
[ $CODE = 1 ] || { echo "FAILED: something was begun beside one that docker cannot end ($CODE)"; exit 1; }
runs "$STUCK"
all_answered "the next one waits, as docker still cannot" 2
rm "$AWAY/stuck"
./scripts/release.sh
runs "$FOUR"
all_answered "the next one, when docker can again"

# A bad one that is cut off while it starts beside the good one.
echo 'raise RuntimeError("played")' >>"$AWAY/work/backend/nexus/wsgi.py"
BAD=$(push bad)
setsid ./scripts/release.sh 2>/dev/null &
RELEASE=$!
for _ in $(seq 1 240); do [ -z "$(docker ps -q --filter "ancestor=nexus:$BAD" --filter name=-app-)" ] || break; sleep 0.5; done
kill -9 -- "-$RELEASE"
CODE=0; ./scripts/release.sh || CODE=$?
[ $CODE = 1 ] || { echo "FAILED: a bad version that was cut off was not refused ($CODE)"; exit 1; }
runs "$FOUR"
all_answered "a bad version, cut off while it starts, and tried again"
cd "$AWAY/work" && git revert --no-edit HEAD >/dev/null && cd "$AWAY/server"

# Cut off while the old one leaves, and then nothing can be built: what stands there has to answer, now and in a while.
# The new one was well already, so it may be the one that stays.
echo '# one more' >>"$AWAY/work/backend/manage.py"
CUT=$(push cut)
setsid ./scripts/release.sh 2>/dev/null &
RELEASE=$!
for _ in $(seq 1 240); do
  for each in $(docker compose ps -q app); do ! docker exec "$each" test -e /tmp/leaving 2>/dev/null || break 2; done
  sleep 0.5
done
kill -9 -- "-$RELEASE"
echo 'RUN false' >>"$AWAY/work/Dockerfile"
push unbuilt >/dev/null
CODE=0; ./scripts/release.sh || CODE=$?
[ $CODE = 1 ] || { echo "FAILED: a version that cannot be built was not refused ($CODE)"; exit 1; }
sleep 40 # as long as it takes a container to say that it is not well
STAYS=$(sed -n 's/^NEXUS_VERSION=//p' .env)
[ "$STAYS" = "$CUT" ] || [ "$STAYS" = "$FOUR" ] || { echo "FAILED: .env names $STAYS"; exit 1; }
FOUR=$STAYS
runs "$FOUR"
[ "$(docker compose ps -aq app | wc -l)" = 1 ] || { echo "FAILED: more than one application stays"; exit 1; }
echo "ok: cut off while the old one leaves, and then one that cannot be built"
sed -i '$d' "$AWAY/work/Dockerfile"

# One that changes the tables and then does not start: the data of before is put back, and for that Nexus stops for a moment.
LAST=$(basename "$(ls "$AWAY"/work/backend/planning/migrations/0*.py | tail -1)" .py)
cat >"$AWAY/work/backend/planning/migrations/9999_played.py" <<PY
from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("planning", "$LAST")]
    operations = [migrations.RunSQL("create table played (id int)")]
PY
echo 'raise RuntimeError("played")' >>"$AWAY/work/backend/nexus/wsgi.py"
push five >/dev/null
CODE=0; ./scripts/release.sh || CODE=$?
[ $CODE = 1 ] || { echo "FAILED: a version that changes the tables and does not start was not refused ($CODE)"; exit 1; }
for _ in $(seq 1 20); do [[ $(ask) != *': 200' ]] || break; sleep 0.5; done
runs "$FOUR"
[ "$(docker compose exec -T db psql -qtA -U nexus -d nexus -c "select to_regclass('played') is null")" = t ] || { echo "FAILED: its table stayed"; exit 1; }
docker compose exec -T app true # commands of every day find the application, whatever its number is
echo "ok: a version that changes the tables and does not start"
