#!/usr/bin/env bash
# Sets the two clocks of Nexus on this server: a look for a new version every minute, and a backup every night.
# Run once as root, from the folder Nexus stands in. `--take-away` removes them again and touches nothing else.
set -euo pipefail
cd "$(dirname "$0")/../.."
UNITS=${NEXUS_UNITS:-/etc/systemd/system}
NAMES="nexus-follow nexus-backup"
if [ "${1:-}" = --take-away ]; then
  for n in $NAMES; do systemctl disable --now "$n.timer"; rm -f "$UNITS/$n.timer" "$UNITS/$n.service"; done
  systemctl daemon-reload
  exit 0
fi
unit() { # name, what it is, script, when
  printf '[Unit]\nDescription=Nexus: %s\nAfter=docker.service network-online.target\n\n[Service]\nType=oneshot\nWorkingDirectory=%s\nExecStart=%s/scripts/%s\nTimeoutStartSec=60min\n' \
    "$2" "$PWD" "$PWD" "$3" >"$UNITS/$1.service"
  printf '[Unit]\nDescription=Nexus: %s\n\n[Timer]\n%s\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n' "$2" "$4" >"$UNITS/$1.timer"
}
unit nexus-follow "a new version, when there is one" follow.sh $'OnBootSec=2min\nOnUnitInactiveSec=1min'
unit nexus-backup "the backup of the night" backup.sh $'OnCalendar=*-*-* 01:45:00'
systemctl daemon-reload
for n in $NAMES; do systemctl enable --now "$n.timer"; done
systemctl list-timers --no-pager 'nexus-*'
