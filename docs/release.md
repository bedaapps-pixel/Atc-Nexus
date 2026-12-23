# The server, publishing, backup, the way back

Not installed yet. It waits for the owner's yes to piece 1.

## How a version comes to the server

1. A merge into `main` starts the checks (`.github/workflows/ci.yml`).
2. When all have passed, the branch `live` moves to that commit.
3. The server looks at `live` every minute (`scripts/follow.sh`). A new one is built, the data is backed up, the version is started, and both the application and the worker have to say that they are well (`scripts/release.sh`).
4. When it is not well, the version before it comes back by itself, and the data of a moment before with it if the tables had changed. The bad one is not tried again; a newer one is.
5. The check `live` on GitHub is green only when the site answers with the new version.

Nothing reaches into the server: it asks, with a key that can only read this one repository. The plan spoke of a key that starts the release from outside; this does the same without a door.

## Installing it, once

On the server, as root, in a folder of its own. The Nexus before this one in `/opt/atc-nexus` is not touched.

1. `ssh-keygen -t ed25519 -N '' -f /root/.ssh/nexus_read -C 'nexus: reads its repository'`. The **public** part goes to the repository, Settings, Deploy keys, without write access. The private part never leaves the server.
2. `GIT_SSH_COMMAND='ssh -i /root/.ssh/nexus_read -o IdentitiesOnly=yes' git clone git@github.com:bedaapps-pixel/Atc-Nexus.git /opt/nexus`, then `git -C /opt/nexus config core.sshCommand 'ssh -i /root/.ssh/nexus_read -o IdentitiesOnly=yes'`.
3. `cp .env.example .env`, fill it in there, `chmod 600 .env`. `COMPOSE_FILE` as in the example for a server with Coolify's Traefik.
4. The backup key: `install -d -m 700 /etc/nexus` and `(umask 077; openssl rand -base64 32 >/etc/nexus/backup.key)`. **A copy has to stand outside the server**, or a lost server loses the backups too.
5. `scripts/release.sh`, the first version.
6. The owner's account keeps the password he has, and nobody sees it: from the old database `select password from accounts_user where username = …`, piped into `docker compose exec -T app python manage.py account NAME --full-name "…" --may-publish --hashed`.
7. `scripts/server/install.sh`: the two clocks, for new versions and for the backup of the night. `--take-away` removes them.
8. In the repository, the variable `NEXUS_DOMAIN`, so that the check `live` asks the site.

Look at before: that Traefik's network is called `coolify` and its resolver `letsencrypt`; that Traefik does not trust `X-Forwarded-For` from anywhere, because the count of wrong passwords goes by that address; that there is room on the disk for two images.

While the old Nexus runs, the new one answers first (its rule has the higher priority). Take the new one away and the old one answers again.

## Every day

| | |
|---|---|
| Is it well? | `https://<domain>/api/health`: the version, and whether the worker was seen |
| What went wrong with a release? | `.git/nexus-release.log`, and `journalctl -u nexus-follow` |
| A backup now | `scripts/backup.sh`, prints where it is |
| Bring one back | `scripts/restore.sh FILE --yes`. What is there now is backed up first |
| Go back a version | Revert the commit on `main`. It comes like any other version |
| An account | `account NAME --full-name "…" [--may-publish]`, a temporary password on the input; `--close` |

## Tried, and not

Tried: the image started, used, backed up, spoilt and restored in the checks; the releases that go wrong played with a stand-in for docker (`scripts/try-release.sh`). **Not tried yet:** any of it on the plant's server.
