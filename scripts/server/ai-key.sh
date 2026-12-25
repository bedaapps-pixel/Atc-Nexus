#!/usr/bin/env bash
# Gives the assistant the key of its provider (Anthropic), or takes it away. On the server, as root:
#   scripts/server/ai-key.sh             asks for the key; what is typed or pasted is not shown
#   scripts/server/ai-key.sh --remove    nobody can ask any more; everything else in Nexus goes on
# The key is tried first, which costs nothing. It is written into .env and nowhere else, and only the container of the
# assistant gets it. One that is not taken changes nothing. The application is not touched.
set -euo pipefail
cd "$(dirname "$0")/../.."
say() { echo "$*" >&2; }
[ -s .env ] || { say "There is no .env here: this is not the folder that Nexus runs from."; exit 1; }
[ -n "$(sed -n 's/^NEXUS_VERSION=//p' .env)" ] || { say "No version of Nexus was released here yet."; exit 1; }

KEY=
if [ "${1:-}" != --remove ]; then
  read -rsp "Key of the provider (it is not shown): " KEY || true
  say ""
  KEY=${KEY//[[:space:]]/}
  [[ $KEY =~ ^sk-ant-[A-Za-z0-9_-]{20,300}$ ]] || { say "That is no key of Anthropic: it begins with sk-ant-. Nothing was changed."; exit 1; }
fi

. scripts/lock.sh
export COMPOSE_PROFILES=assistant
# Through its input: what stands in a command can be read by everybody on the server.
if [ -n "$KEY" ] && ! docker compose run --rm --no-deps -T assistant python manage.py assist --try-key <<<"$KEY"; then
  say "Nothing was changed."
  exit 1
fi

# Whole, or not at all: a disk that is full must not take the other secrets with it.
trap 'rm -f .env.key' EXIT
rm -f .env.key
(umask 077 && { grep -v '^NEXUS_AI_KEY=' .env; [ -z "$KEY" ] || echo "NEXUS_AI_KEY=$KEY"; } >.env.key)
[ "$(grep -vc '^NEXUS_AI_KEY=' .env.key)" = "$(grep -vc '^NEXUS_AI_KEY=' .env)" ] && [ "$(sed -n 's/^NEXUS_AI_KEY=//p' .env.key)" = "$KEY" ] ||
  { say ".env could not be written. Nothing was changed."; exit 1; }
mv .env.key .env

./scripts/assistant.sh now || { say "The key is in .env, but the assistant did not start. Look at: docker compose logs --tail 50 assistant"; exit 1; }
if [ -n "$KEY" ]; then echo "The assistant has its key. Who may ask, and for how much a month: Settings, Ask AI."; else echo "The key is gone. Nobody can ask any more."; fi
