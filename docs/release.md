# The server, publishing, backup, the way back

Not installed yet. It waits for the owner's yes to piece 1.

## How a version comes to the server

1. A merge into `main` starts the checks (`.github/workflows/ci.yml`).
2. When all have passed, the branch `live` moves to that commit.
3. The server looks at `live` every minute (`scripts/follow.sh`). A new one is built, the data is backed up, the version is started, and both the application and the worker have to say that they are well (`scripts/release.sh`).
4. When it is not well, the version before it comes back by itself, and the data of a moment before with it if the tables had changed. The bad one is not tried again; a newer one is.
5. The check `live` on GitHub is green only when the site answers with the new version.

**A merge into `main` is the release.** So nothing is merged before the owner has said yes to that piece. This is a rule and not a lock: GitHub does not offer protected branches for a private repository on the present plan, so whoever may write to the repository could also move `live`. Who may: the owner, and the sessions he gave the repository to.

A release may be cut off anywhere, by a restart or a full disk. A note stands in `.git/nexus-begun` until it is done, and the next minute goes on from there; after the third try the version before comes back.

Nothing reaches into the server: it asks, with a key that can only read this one repository. The plan spoke of a key that starts the release from outside; this does the same without a door.

## Installing it, once

On the server, as root, in a folder of its own. The Nexus before this one in `/opt/atc-nexus` is not touched.

1. `ssh-keygen -t ed25519 -N '' -f /root/.ssh/nexus_read -C 'nexus: reads its repository'`. The **public** part goes to the repository, Settings, Deploy keys, without write access. The private part never leaves the server.
2. `GIT_SSH_COMMAND='ssh -i /root/.ssh/nexus_read -o IdentitiesOnly=yes' git clone git@github.com:bedaapps-pixel/Atc-Nexus.git /opt/nexus`, then `git -C /opt/nexus config core.sshCommand 'ssh -i /root/.ssh/nexus_read -o IdentitiesOnly=yes'`.
3. `cp .env.example .env`, fill it in there, `chmod 600 .env`. `COMPOSE_FILE` as in the example for a server with Coolify's Traefik.
4. The backup key: `install -d -m 700 /etc/nexus` and `(umask 077; openssl rand -base64 32 >/etc/nexus/backup.key)`.
5. `scripts/release.sh`, the first version. The branch `live` is there only after the first merge into `main` has passed its checks. When this first one fails, there is nothing to go back to: `docker compose down`, and the old Nexus answers as before.
6. The owner's account keeps the password he has, and nobody sees it. In one line, with the names filled in and `-At` so that nothing but the password comes out:
   `docker exec OLD_DB psql -U OLD_USER -d OLD_DATABASE -At -c "select password from accounts_user where username='NAME'" | docker compose exec -T app python manage.py account NAME --full-name "…" --may-publish --hashed`
7. `scripts/server/install.sh`: the two clocks, for new versions and for the backup of the night. `--take-away` removes them.
8. In the repository, the variable `NEXUS_DOMAIN`, so that the check `live` asks the site.

Look at before: that Traefik's network is called `coolify` and its resolver `letsencrypt`; that Traefik does not trust `X-Forwarded-For` from anywhere, because the count of wrong passwords goes by that address; that there is room on the disk for two images; how long Traefik lets a request take to arrive (`respondingTimeouts.readTimeout` of its entry point, 60 seconds when nothing is said): five files of 31 MB need 21 Mbit/s for that.

## Beside the old Nexus, and in its place

While the old one runs, the new one answers first (its rule has the higher priority). `scripts/server/install.sh --take-away` and `docker compose down` take the new one away, and the old one answers again; its data stays.

The old one is switched off when the owner says so, not by a release:

1. Its last backup, and the key that opens it, are copied off the server and opened there once.
2. `docker compose stop` in its folder. A few days like this; `docker compose start` brings it back.
3. Removing it, with its data, needs his own yes, typed in the conversation of the Nexus project.

## The backups stand on the same server

Every night, and before every release and restore: the data, and beside it the settings with their secrets (`….env.gpg`), both locked with the key. Fourteen days are kept. **A lost server loses them all.** Two things have to be done outside it, and neither is done yet: a copy of the key, and a copy of the backups now and then on another machine. Where to, is the owner's choice; it may cost money, so it is asked and not assumed.

To open one: `gpg --batch --pinentry-mode loopback --passphrase-file backup.key -d FILE`.

## Every day

| | |
|---|---|
| Is it well? | `https://<domain>/api/health`: the version, and whether the worker was seen |
| What went wrong with a release? | It did not start: `.git/nexus-release.log`. It was not built: `journalctl -u nexus-follow` |
| The cause was outside the version (no room, no key) and is put right | `scripts/release.sh` by hand: the clock does not try the same version again |
| No room | A release needs 4 GB and changes nothing without them. Images of old versions go by themselves; what Docker keeps of every build is shared with the plant's other applications, so it is cleared by whoever looks after the server: `docker builder prune --filter until=168h` |
| A backup now | `scripts/backup.sh`, prints where it is |
| Bring one back | `scripts/restore.sh FILE --yes`. What is there now is backed up first |
| Go back a version | Revert the commit on `main`. It comes like any other version |
| An account | `account NAME --full-name "…" [--may-publish]`, a temporary password on the input; `--close` |

## Tried, and not

Tried: the image started, used, backed up, spoilt and restored in the checks; the releases that go wrong, and one that is cut off at each of its steps, played with a stand-in for docker (`scripts/try-release.sh`); requests that are too large, cut off or stop half way (`scripts/try-limits.sh`), and the lines of `compose.traefik.yaml` once by hand behind a Traefik 3.6. **Not tried yet:** any of it on the plant's server.

Open: a flood from many addresses at once is stopped by neither Nexus nor these lines. While one address floods the sign-in, Traefik lets one try a second through for everybody there, and the page then says that Nexus does not answer.
