#!/usr/bin/env bash
# The first day, on a server where the Nexus before this one still answers. As root, from the folder of this one, in turn:
#   first-day.sh beside    starts this one where only the server itself reaches it; the owner keeps the password they have
#   first-day.sh plan      gives it the files of the plan that the old one uses, as a person would, and prints the figures
#   first-day.sh switch    takes the address, gives it back once to see that this works, and takes it again
#   first-day.sh back      gives the address back to the old one
#   first-day.sh look      signs in at the address, opens the materials and their Excel, and prints the figures
# The old one is only read. No password is ever shown, written down or passed as an argument.
#   OLD   the folder of the old one (default /opt/atc-nexus)
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077
OLD=${OLD:-/opt/atc-nexus}
HERE=scripts/server
say() { echo "$*" >&2; }
stop() { say "$*"; exit 1; }

old() { (cd "$OLD" && docker compose "$@"); }
old_sql() { old exec -T db sh -c 'psql -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f -' <<<"$1"; }
new_sql() { docker compose exec -T db psql -qAt -v ON_ERROR_STOP=1 -U nexus -d nexus -f - <<<"$1"; }
setting() { sed -n "s/^$2=//p" "$1/.env" | tr -d "\"'\r" | tail -1; }
put() { { grep -v "^$1=" .env || true; echo "$1=$2"; } >.env.new && mv .env.new .env; }
OWNER="select id from accounts_user where role='super_admin' and is_active"

# Who answers at the address: this one names its version at a place that the old one does not have.
who() {
  local d; d=$(setting . NEXUS_DOMAIN)
  if curl -fsS --max-time 10 "https://$d/api/health" 2>/dev/null | grep -q '"version": *"'"$(setting . NEXUS_VERSION)"'"'; then echo new
  elif curl -fsS --max-time 10 "https://$d/api/v1/health" 2>/dev/null | grep -q '"status": *"ok"'; then echo old
  else echo nobody; fi
}
until_answers() { for _ in $(seq 1 40); do [ "$(who)" != "$1" ] || return 0; sleep 2; done; return 1; }
at_the_address() { put COMPOSE_FILE compose.yaml:compose.traefik.yaml; docker compose up -d --no-build --wait app && until_answers new; }
beside_it() { put COMPOSE_FILE compose.yaml; docker compose up -d --no-build --wait app && until_answers old; }

# An account of its own, for as long as it takes, so that nobody else's name stands under what is done here.
as_setup() { # url, then what first-plan.py takes
  local word; word=$(openssl rand -hex 24)
  trap 'rm -rf "${FILES:-}"; docker compose exec -T app python manage.py account setup --close >/dev/null' EXIT
  docker compose exec -T app python manage.py account setup --full-name "Set up on the first day" --may-publish <<<"$word" >/dev/null
  python3 "$HERE/first-plan.py" "$1" "$(setting . NEXUS_DOMAIN)" "${@:2}" <<<"$word"
}
# One line for each list of the plan in use: how many rows, and a mark that changes when any figure in it does.
figures() {
  local t
  for t in material order need receipt take finding; do
    new_sql "select '$t', count(*), md5(string_agg((to_jsonb(r) - 'batch_id')::text, E'\n' order by n))
             from planning_$t r where batch_id = (select active_id from planning_site)"
  done
}

beside() {
  if [ ! -s .env ]; then
    printf '%s\n' "NEXUS_DOMAIN=$(setting "$OLD" NEXUS_DOMAIN)" "NEXUS_SECRET_KEY=$(openssl rand -hex 32)" \
      "POSTGRES_PASSWORD=$(openssl rand -hex 24)" COMPOSE_FILE=compose.yaml >.env
  fi
  [ -n "$(setting . NEXUS_DOMAIN)" ] || stop "$OLD/.env names no NEXUS_DOMAIN."
  if [ ! -s /etc/nexus/backup.key ]; then install -d -m 700 /etc/nexus; openssl rand -base64 32 >/etc/nexus/backup.key; fi
  scripts/release.sh
  [ "$(old_sql "select count(*) from ($OWNER) o")" = 1 ] || stop "The old one has not exactly one owner. Name the one by hand (docs/release.md)."
  local name full
  name=$(old_sql "select username from accounts_user where id = ($OWNER)")
  full=$(old_sql "select full_name from accounts_user where id = ($OWNER)")
  old_sql "select password from accounts_user where id = ($OWNER)" |
    docker compose exec -T app python manage.py account "$name" --full-name "$full" --may-publish --hashed
  [ "$(old_sql "select md5(password) from accounts_user where id = ($OWNER)")" = "$(new_sql "select md5(password) from planning_user where username = '$name'")" ] ||
    stop "The password did not come over as it was."
  echo "It runs beside the old one, with the owner's own password. At the address answers: $(who)."
}

plan() {
  local day from name
  FILES=$(mktemp -d)
  trap 'rm -rf "$FILES"' EXIT # the plant's own files: gone again whatever happens
  day=$(old_sql "select snapshot_date from snapshots_importbatch where id = (select active_id from snapshots_snapshotpointer)")
  [ -n "$day" ] || stop "The old one has no plan in use."
  # Its classification may be the one of an earlier upload.
  old_sql "select f.storage_name || '|' || f.filename from snapshots_importfile f
           join snapshots_importbatch b on b.id = (select active_id from snapshots_snapshotpointer)
           where f.batch_id = b.id or (f.batch_id = b.classification_source_id and f.role = 'classification') order by f.id" >"$FILES/list"
  while IFS='|' read -r from name; do
    old exec -T backend cat "/data/private/imports/$from" </dev/null >"$FILES/$name"
  done <"$FILES/list"
  rm "$FILES/list"
  (cd "$FILES" && sha256sum -- * | cut -c1-16) | sort
  as_setup http://127.0.0.1:"${NEXUS_PORT:-8010}" "$day" "$FILES"
  figures
}

switch() {
  [ -n "$(new_sql "select active_id from planning_site")" ] || stop "There is no plan in it yet: first-day.sh plan."
  [ "$(who)" = old ] || stop "At the address answers: $(who). It should be the old one, so that there is a way back."
  at_the_address || { say "The new one does not answer there."; beside_it || say "AND THE OLD ONE DOES NOT EITHER."; exit 1; }
  echo "The new one answers."
  beside_it || { say "The old one does not come back, so the new one stays."; at_the_address; exit 1; }
  echo "The old one came back."
  at_the_address || { beside_it; stop "The new one did not come a second time. The old one answers."; }
  echo "The new one answers, and stays."
}

case "${1:-}" in
  beside) beside ;;
  plan) plan ;;
  switch) switch ;;
  back) beside_it && echo "The old one answers." ;;
  look) echo "At the address answers: $(who)."; as_setup "https://$(setting . NEXUS_DOMAIN)"; figures ;;
  *) sed -n '2,9p' "$0"; exit 1 ;;
esac
