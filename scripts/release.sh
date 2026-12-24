#!/usr/bin/env bash
# Puts the newest version whose checks have all passed (the branch `live`) on this server (docs/release.md).
# When the new version does not work, the version before it is put back, with the data as it was if the tables had changed.
# It may be cut off at any line, by a restart or a full disk: what stands on the disk is true at each of them, and the
# next run goes on from there.
#   .env               NEXUS_VERSION, the last version that was seen to work
#   .git/nexus-begun   a release that has begun: version, how often, the count of table changes before it, its backup
#   .git/nexus-tried   the last version that did not work here
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lock.sh
say() { echo "$*" >&2; }

version() { sed -n 's/^NEXUS_VERSION=//p' .env; }
# Whole, or not at all: a disk that is full must not take the secrets with it. Called where `set -e` does not reach.
remember() {
  rm -f .env.new
  (umask 077 && { grep -v '^NEXUS_VERSION=' .env; echo "NEXUS_VERSION=$1"; } >.env.new) &&
    [ "$(grep -vc '^NEXUS_VERSION=' .env.new)" = "$(grep -vc '^NEXUS_VERSION=' .env)" ] &&
    [ "$(sed -n 's/^NEXUS_VERSION=//p' .env.new)" = "$1" ] &&
    mv .env.new .env
}
tables() { docker compose exec -T db psql -qtA -U nexus -d nexus -c "select count(*) from django_migrations" 2>/dev/null || echo 0; }

# The files of that version, and nothing else that git would leave in their place.
files_of() { git checkout --quiet --detach "$1" && [ "$(git rev-parse HEAD)" = "$(git rev-parse "$1^{commit}")" ]; }
start() {
  local was
  KEPT= # the one that answers while the new one is not yet known to be well
  tidy
  was=$(docker compose ps -q app)
  if beside "$1" "$was"; then
    in_turn "$1" "$was"
  else
    [ "$(image_of "$was" 2>/dev/null)" = "nexus:$1" ] || say "$1 takes the place of what runs: no answer for a few seconds."
    NEXUS_VERSION=$1 docker compose up -d --no-build --wait --wait-timeout 180 # the application and the worker both say they are well
  fi && runs "$1" && remember "$1"
}
health() { docker inspect -f '{{.State.Health.Status}}' "$1" 2>/dev/null; }
# One that was told to leave, by a release that was cut off, gets no visitors and says for ever that it is not well.
# It goes when another one is well, and otherwise starts afresh, which takes the word back (/tmp is not kept).
# One that does not run any more, because a release was cut off before it was taken away, would be started again as the
# second one in place of the new version.
tidy() {
  local each other
  docker compose ps -aq --status exited --status created --status dead app | xargs -r docker rm --force >/dev/null || true
  for each in $(docker compose ps -q app); do
    docker exec "$each" test -e /tmp/leaving 2>/dev/null </dev/null || continue
    for other in $(docker compose ps -q app); do
      [ "$other" = "$each" ] || [ "$(health "$other")" != healthy ] || { docker rm --force "$each" >/dev/null || true; continue 2; }
    done
    stays "$each"
  done
}
# Takes the word back. A container that has said already that it is not well is started afresh.
stays() {
  ! docker exec "$1" rm -f /tmp/leaving 2>/dev/null </dev/null || [ "$(health "$1")" != healthy ] || return 0
  docker restart "$1" >/dev/null || true
}
image_of() { docker inspect -f '{{.Config.Image}}' "$1"; }
# What the containers were really started from.
runs() {
  local of
  for of in app worker; do
    [ "$(image_of "$(docker compose ps -q "$of")")" = "nexus:$1" ] || { say "The $of does not run $1."; return 1; }
  done
}
# Whether that version can stand beside the one that answers now. It cannot when a port of this computer goes to the
# application, for only one can have it, nor when the settings of the application or the database changed with the
# version: two applications that tell Traefik different things are both left out by it.
beside() {
  local as; as=$(docker inspect -f '{{.Config.Image}}' "$2" 2>/dev/null) || return 1
  [ "$as" != "nexus:$1" ] &&
    [ "$(docker inspect -f '{{.State.Health.Status}} {{len .HostConfig.PortBindings}}' "$2")" = "healthy 0" ] &&
    same app "$2" "${as#nexus:}" && same db "$(docker compose ps -q db)" "$1"
}
# The settings of a service as they stand in the files now, but for its version, and the ones its container was made with.
same() {
  local now
  now=$(NEXUS_VERSION=$3 docker compose config --hash "$1") &&
    [ "${now##* }" = "$(docker inspect -f '{{index .Config.Labels "com.docker.compose.config-hash"}}' "$2")" ]
}
# The new one starts beside the old one. When it is well, the old one says that it is not, and Traefik, which sends visitors
# only to a container that is well, leaves it out. It goes when it has answered what it had begun. Meanwhile it works on
# the new tables: what a version takes out of them goes one release after its last use.
in_turn() {
  local -x NEXUS_VERSION=$1
  local new
  KEPT=$2
  tables_for "$1" &&
    docker compose up -d --no-build --no-deps --wait --wait-timeout 180 worker &&
    docker compose up -d --no-build --no-deps --no-recreate --scale app=2 --wait --wait-timeout 180 app &&
    new=$(docker compose ps -q app | grep -vxF "$2") &&
    [ "$(image_of "$new")" = "nexus:$1" ] || return 1
  often docker exec "$2" touch /tmp/leaving || return 1
  for _ in $(seq 1 60); do
    [ "$(health "$2")" = healthy ] || break
    sleep "${NEXUS_PAUSE:-1}"
  done
  sleep "${NEXUS_PAUSE:-3}" # Traefik looks at what changed every two seconds
  if [ "$(health "$new")" != healthy ]; then
    say "$1 was well and is not any more."
    stays "$2"
    return 1
  fi
  KEPT= # From here on the new one is the one that answers: nothing that goes wrong with the old one speaks against it.
  docker stop --time 60 "$2" >/dev/null || true
  often docker rm --force "$2" >/dev/null || say "The application of before could not be taken away. The next release does it."
  docker compose rm --force prepare >/dev/null 2>&1 || true # of a version before, whose image it would hold
}

# Docker may be busy for a moment. That says nothing about a version.
often() { "$@" || { sleep "${NEXUS_PAUSE:-5}"; "$@"; } || { sleep "${NEXUS_PAUSE:-5}"; "$@"; }; }
# Everybody works on while the tables change. Whoever asks for a table waits behind a change that waits for it, so that one
# waits five seconds only, and is tried again a little later: what it had done is undone by itself.
tables_for() {
  for _ in 1 2 3 4 5; do
    ! NEXUS_VERSION=$1 docker compose run --rm --no-deps -T -e PGOPTIONS='-c lock_timeout=5s' prepare >>.git/nexus-release.log 2>&1 </dev/null || return 0
    tail -n 40 .git/nexus-release.log | grep -q 'LockNotAvailable\|lock timeout' || return 1
    sleep "${NEXUS_PAUSE:-10}"
  done
  return 1
}

main() {
  git fetch --quiet origin +live:refs/remotes/origin/live
  NEW=$(git rev-parse --short=12 origin/live)
  OLD=$(version)
  TIMES=0 BEFORE= BACKUP=
  if [ -s .git/nexus-begun ]; then
    read -r BEGUN TIMES BEFORE BACKUP <.git/nexus-begun
    say "The release of $BEGUN was cut off. Going on from there."
    [ "$BEGUN" = "$NEW" ] || TIMES=0
  fi

  if [ "$(df --output=avail -m . | tail -1)" -lt "${NEXUS_ROOM_MB:-4000}" ]; then
    say "There is less than ${NEXUS_ROOM_MB:-4000} MB of room, so nothing was changed."
    exit 1
  fi
  if [ -n "$OLD" ] && [ -z "$BACKUP" ]; then
    # Also when Nexus is down: that is when the data is most needed. The database stays the one that is there.
    if ! { docker compose up -d --no-build --no-recreate --wait db && BEFORE=$(tables) && BACKUP=$(./scripts/backup.sh); }; then
      say "There is no backup of now, so nothing was changed."
      exit 1
    fi
  fi
  if ! files_of "$NEW" || ! docker build --quiet --tag "nexus:$NEW" . >/dev/null; then
    say "$NEW could not be built. Nothing was changed."
    echo "$NEW" >.git/nexus-tried
    [ -z "$OLD" ] || [ -s .git/nexus-begun ] || { files_of "$OLD" && exit 1; }
    [ -s .git/nexus-begun ] || exit 1
  else
    # From here on something else may run than .env says, until one of the two is seen to work.
    echo "$NEW $((TIMES + 1)) ${BEFORE:-0} $BACKUP" >.git/nexus-begun
    : >.git/nexus-release.log
    if [ "$TIMES" -lt 3 ] && start "$NEW"; then
      rm -f .git/nexus-begun .git/nexus-tried
      # The one before stays, for the way back.
      docker image ls nexus --format '{{.Tag}}' | grep -vxF -e "$NEW" -e "${OLD:-$NEW}" -e local | sed 's/^/nexus:/' | xargs -r docker image rm >/dev/null || true
      echo "Nexus runs $NEW."
      exit 0
    fi
    say "$NEW does not work here."
    # Kept in the folder: the containers it stands in are gone a moment later.
    docker compose logs --no-color --tail 200 prepare app worker >>.git/nexus-release.log 2>&1 || true
    # The one that answered before still does. What was started beside it goes.
    [ -z "${KEPT:-}" ] || docker compose ps -aq app | grep -vxF "$KEPT" | xargs -r docker rm --force >/dev/null || true
    say "What it said is in .git/nexus-release.log."
    echo "$NEW" >.git/nexus-tried
  fi

  if [ -z "$OLD" ] || [ "$OLD" = "$NEW" ]; then
    say "There is no version before it to put back."
    rm -f .git/nexus-begun
    exit 1
  fi
  files_of "$OLD" || say "The files of $OLD could not be taken out."
  if [ "$(tables)" != "$BEFORE" ]; then
    say "The tables had changed, so the data of before is put back too."
    ./scripts/restore.sh "$BACKUP" --yes >&2 && runs "$OLD" && rm -f .git/nexus-begun && say "$OLD is back." && exit 1
  else
    start "$OLD" && rm -f .git/nexus-begun && say "$OLD is back." && exit 1
  fi
  for each in $(docker compose ps -q app); do
    [ "$(health "$each")" = healthy ] || continue
    say "Nexus answers ($(image_of "$each")), but the release did not come to its end. The next minute tries again. The backup is $BACKUP."
    exit 2
  done
  say "NEXUS IS DOWN. $OLD did not start either. The backup is $BACKUP."
  exit 2
}
main "$@"
