#!/usr/bin/env bash
# What is left of the first day, on the server. As root, from the folder of Nexus:
#   first-day.sh look      signs in at the address, opens the materials and their Excel, and prints the figures
# `beside`, `plan`, `switch` and `back` moved between this Nexus and the one before it. That one was taken off the server
# on 25 December 2026, so they do nothing and say why. No password is ever shown, written down or passed as an argument.
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077
HERE=scripts/server
say() { echo "$*" >&2; }
stop() { say "$*"; exit 1; }

new_sql() { docker compose exec -T db psql -qAt -v ON_ERROR_STOP=1 -U nexus -d nexus -f - <<<"$1"; }
setting() { sed -n "s/^$2=//p" "$1/.env" | tr -d "\"'\r" | tail -1; }

# Whether this Nexus answers at the address.
answers() {
  curl -fsS --max-time 10 "https://$(setting . NEXUS_DOMAIN)/api/health" 2>/dev/null | grep -q '"version": *"'"$(setting . NEXUS_VERSION)"'"'
}

# An account of its own, for as long as it takes, so that nobody else's name stands under what is done here.
as_setup() { # url
  local word; word=$(openssl rand -hex 24)
  trap 'docker compose exec -T app python manage.py account setup --close >/dev/null' EXIT
  docker compose exec -T app python manage.py account setup --full-name "Set up on the first day" --super-admin <<<"$word" >/dev/null
  python3 "$HERE/first-plan.py" "$1" "$(setting . NEXUS_DOMAIN)" <<<"$word"
}
# One line for each list of the plan in use: how many rows, and a mark that changes when any figure in it does.
figures() {
  local t
  for t in material order need receipt take finding; do
    new_sql "select '$t', count(*), md5(string_agg((to_jsonb(r) - 'batch_id')::text, E'\n' order by n))
             from planning_$t r where batch_id = (select active_id from planning_site)"
  done
}

case "${1:-}" in
  beside | plan | switch | back)
    stop "\`$1\` needs the Nexus before this one, and that was taken off the server on 25 December 2026. Nothing was changed: Nexus goes on as it was. To go back a version: docs/release.md, “Every day”."
    ;;
  look)
    answers || stop "At the address does not answer the version that stands in .env."
    echo "Nexus answers at the address."
    as_setup "https://$(setting . NEXUS_DOMAIN)"
    figures
    ;;
  *) sed -n '2,5p' "$0"; exit 1 ;;
esac
