#!/usr/bin/env bash
# Puts the newest version whose checks have all passed (the branch `live`) on this server (docs/release.md).
# When the new version does not work, the version before it is put back, with the data as it was if the tables had changed.
set -euo pipefail
cd "$(dirname "$0")/.."
exec 9>.git/nexus-release.lock
flock -n 9 || { echo "Another release is running." >&2; exit 1; }
say() { echo "$*" >&2; }

# Which version runs is written where compose reads it, so a restore or a restart of the server starts that one and no other.
version() { sed -n 's/^NEXUS_VERSION=//p' .env; }
remember() {
  # Never open to others, not for a moment either.
  (umask 077 && sed '/^NEXUS_VERSION=/d' .env >.env.new)
  [ -z "$1" ] || echo "NEXUS_VERSION=$1" >>.env.new
  mv .env.new .env
}
sql() { docker compose exec -T db psql -qtA -U nexus -d nexus -c "$1"; }
tables() { sql "select count(*) from django_migrations" 2>/dev/null || echo 0; }

# The files of that version, and nothing else that git would leave in their place.
files_of() { git checkout --quiet --detach "$1" && [ "$(git rev-parse HEAD)" = "$(git rev-parse "$1^{commit}")" ]; }
start() {
  remember "$1" &&
    docker compose up -d --no-build --wait --wait-timeout 180 && # both the application and the worker have to say they are well
    runs "$1"
}
# What the containers were really started from.
runs() {
  local of
  for of in app worker; do
    [ "$(docker inspect -f '{{.Config.Image}}' "$(docker compose ps -q "$of")")" = "nexus:$1" ] || { say "The $of does not run $1."; return 1; }
  done
}

main() {
  git fetch --quiet origin +live:refs/remotes/origin/live
  NEW=$(git rev-parse --short=12 origin/live)
  OLD=$(version)
  BACKUP=

  if ! files_of "$NEW" || ! docker build --quiet --tag "nexus:$NEW" . >/dev/null; then
    say "$NEW could not be built. Nothing was changed."
    [ -z "$OLD" ] || files_of "$OLD"
    exit 1
  fi
  if [ -n "$OLD" ]; then
    # Also when Nexus is down: that is when the data is most needed.
    if ! { docker compose up -d --no-build --wait db && BEFORE=$(tables) && BACKUP=$(./scripts/backup.sh); }; then
      say "There is no backup of now, so nothing was changed."
      files_of "$OLD"
      exit 1
    fi
  fi
  if start "$NEW"; then
    # The one before stays, for the way back.
    docker image ls nexus --format '{{.Tag}}' | grep -vxF -e "$NEW" -e "${OLD:-$NEW}" -e local | sed 's/^/nexus:/' | xargs -r docker image rm >/dev/null || true
    echo "Nexus runs $NEW."
    exit 0
  fi

  say "$NEW does not work here."
  # Kept in the folder: the containers it stands in are gone a moment later.
  docker compose logs --no-color --tail 200 prepare app worker >.git/nexus-release.log 2>&1 || true
  say "What it said is on the server, in .git/nexus-release.log."
  if [ -z "$OLD" ] || [ "$OLD" = "$NEW" ]; then
    say "There is no version before it to put back."
    exit 1
  fi
  files_of "$OLD"
  if [ "$(tables)" != "$BEFORE" ]; then
    say "The tables had changed, so the data of before is put back too."
    remember "$OLD"
    ./scripts/restore.sh "$BACKUP" --yes >&2 && runs "$OLD" && say "$OLD is back." && exit 1
  else
    start "$OLD" && say "$OLD is back." && exit 1
  fi
  say "NEXUS IS DOWN. $OLD did not start either. The backup is $BACKUP."
  exit 2
}
main "$@"
