# Deployment Guide — Ubuntu 24.04 with Docker Compose

Hosting was approved by the owner on 22 Dec 2026.

## 1. Server
- Ubuntu Server 24.04 LTS, 4 vCPU, 8 GB RAM, 60 GB SSD (one snapshot parses in about 20 s; ten snapshots are retained).
- A DNS name inside the plant network, for example `nexus.plant.local`, and a TLS certificate for it.
- Only ports 22 (administration) and 443 (users) open.

```bash
sudo apt update && sudo apt install -y ca-certificates curl git ufw
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # sign out and back in
sudo ufw allow OpenSSH && sudo ufw allow 443/tcp && sudo ufw enable
```

## 2. Code and settings
```bash
sudo mkdir -p /opt/atc-nexus && sudo chown $USER /opt/atc-nexus
git clone https://github.com/bedaapps-pixel/atc-nexus.git /opt/atc-nexus
cd /opt/atc-nexus
cp .env.example .env && chmod 600 .env
python3 -c "import secrets; print(secrets.token_urlsafe(50))"   # paste as DJANGO_SECRET_KEY
```
Edit `.env`: `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS=nexus.plant.local`, `DJANGO_CSRF_TRUSTED_ORIGINS=https://nexus.plant.local`, a strong `POSTGRES_PASSWORD`. Keep `DJANGO_DEBUG=0`, `DJANGO_SECURE_COOKIES=1`, `DJANGO_BEHIND_TLS_PROXY=1`.

## 3. HTTPS in front of the stack
The `nexus-web` container is published on `127.0.0.1:8080` (`NEXUS_HTTP_BIND`, `NEXUS_HTTP_PORT`). Terminate TLS with the host's Nginx (or the plant's reverse proxy) and forward to it:

```nginx
server {
    listen 443 ssl http2;
    server_name nexus.plant.local;
    ssl_certificate     /etc/ssl/nexus/fullchain.pem;
    ssl_certificate_key /etc/ssl/nexus/privkey.pem;
    client_max_body_size 160m;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 180s;
    }
}
server { listen 80; server_name nexus.plant.local; return 301 https://$host$request_uri; }
```
Keep `NEXUS_PROXY_COUNT=2` (this proxy plus the web container) so audit addresses and sign-in limits use the real client address. After a week without problems, set `DJANGO_HSTS_SECONDS=31536000`.

### Behind an existing Traefik (Coolify server)
On a server where Coolify's Traefik already owns ports 80 and 443, skip the Nginx above and the firewall change, and add to `.env`:
```bash
COMPOSE_FILE=docker-compose.yml:docker-compose.traefik.yml
NEXUS_DOMAIN=nexus.example.com
TRAEFIK_NETWORK=coolify
```
`docker-compose.traefik.yml` publishes no port, attaches only the web container to Traefik's network, asks for a Let's Encrypt certificate and limits the memory of every container so the other applications keep theirs. The DNS record must exist before the first start. Every command in this guide works unchanged, because Compose reads `COMPOSE_FILE` from `.env`.

## 4. Start
```bash
docker compose up -d --build --wait
docker compose ps                       # all services healthy
docker compose exec backend python manage.py create_owner --username owner --full-name "Planning Owner"
```
`create_owner` asks for the password on the console; it is never passed on the command line. Sign in at `https://nexus.plant.local` and create the other accounts from **Administration → Users**. New accounts get a temporary password that must be changed at first sign-in.

## 5. Backup
PostgreSQL and the uploaded workbooks hold everything that matters; Redis holds nothing permanent. `scripts/backup.sh` writes both, encrypted (AES-256), and never puts unencrypted data on the disk. Exports are left out: they are removed after a day anyway.

Create the key once, and **keep a copy of it outside the server** (a password manager or a safe). Without it no backup can be opened.
```bash
sudo mkdir -p /etc/atc-nexus /var/backups/atc-nexus && sudo chown $USER /etc/atc-nexus /var/backups/atc-nexus
(umask 077; openssl rand -base64 32 > /etc/atc-nexus/backup.key)
scripts/backup.sh                       # prints the folder it wrote
```
Nightly at 01:30, 14 days kept (`NEXUS_BACKUP_DAYS`), with `crontab -e`:
```cron
30 1 * * * /opt/atc-nexus/scripts/backup.sh >> /var/backups/atc-nexus/backup.log 2>&1 || logger -t atc-nexus -p user.err "Nightly backup failed"
```
Copy the finished `nexus-*` folders to another machine every day; they are encrypted, so any storage inside the company will do. A folder appears under its final name only when it is complete. `.env` is not in the backup: keep its values with the key.

## 6. Restore
```bash
scripts/restore.sh /var/backups/atc-nexus/nexus-YYYYMMDD-HHMMSS --yes
```
It replaces **all** current data. The files and the key are checked before anything changes, and the database is replaced in one transaction. The application is stopped meanwhile. Everything entered after the backup is lost, so take a new backup first when the current data still opens.

Practise it on a spare machine every three months: install (steps 1–4), copy the key and one backup, restore, sign in, and compare the snapshot date and a few orders. CI runs the same backup and restore on every change.

## 7. Update and go back
```bash
cd /opt/atc-nexus
scripts/backup.sh                       # always first; note the folder it prints
git rev-parse HEAD                      # note the version that works
git pull
docker compose up -d --build --wait     # the backend applies database changes on start
```
If the new version misbehaves:
```bash
git checkout VERSION_THAT_WORKED
docker compose build
scripts/restore.sh BACKUP_FROM_BEFORE_THE_UPDATE --yes
```
The backup is needed because the older version may not know the newer database layout. Return to `git checkout main` before the next update.

Wrong data published, but the application is fine? Do not restore a backup: a Super Admin restores the earlier snapshot in **Data Center → Snapshot History**; tasks and accounts are kept.

## 8. Watch it
| What | How | Act when |
|---|---|---|
| Application | `curl -fsS https://nexus.plant.local/api/v1/health` every 5 minutes from the plant's monitoring | no answer, or not `"status":"ok"` |
| Worker (imports, exports, clean-up) | `"worker"` in the same answer. The screens keep working without it | `"unavailable"` for 5 minutes: `docker compose restart worker` |
| Errors | Settings → System → View errors; Super Admins are notified. For the full log: `docker compose logs --since 24h backend worker \| grep -E "ERROR\|Traceback"` | anything appears; the lines before it name the request |
| Disk | `df -h /var/lib/docker /var/backups` | above 80 % |
| Backup | newest folder in `/var/backups/atc-nexus` | older than a day |

When someone finds the application slow, `docker compose logs --since 1h nexus-web | grep /api/` shows two times for each request: `total` and `backend`, in seconds. A high `backend` is the server. Traefik takes the answer at once and passes it on, so the way to the visitor is in neither: when both are low, the wait is their connection or browser.

Without a monitoring system, cron can write failures to the system log:
```cron
*/5 * * * * curl -fsS --max-time 10 https://nexus.plant.local/api/v1/health | grep -q '"worker":"ok"' || logger -t atc-nexus -p user.err "Health check failed"
```
Logs stay on the server, at most 100 MB per container. No planning data goes to outside monitoring services.

Every 30 minutes the worker cleans up: unpublished previews after an hour, uploads whose calculation was lost, files nothing refers to, exports after a day, and ended sign-ins. Run only one worker container, because it also keeps this schedule.

## 9. Before the first real use
- [ ] Hosting approved by the owner; until then no customer data on the server.
- [ ] `docker compose ps` shows every service healthy, and health shows `"worker":"ok"`.
- [ ] The site opens only over `https://`, and port 8080 does not answer from another computer.
- [ ] One backup made and restored on a spare machine; the key is stored outside the server.
- [ ] A real Odoo export imported, and its Data Quality page and a few orders compared with Odoo.
- [ ] An Excel report opened in Microsoft Excel.
- [ ] Each person has their own account with only the permissions they need; at least two Super Admins.

`scripts/docker-smoke.sh` (CI runs it on every change) builds the stack with throwaway settings and proves sign-in, import, publication, backup and restore. It refuses to run where `.env` exists, so it cannot touch a real installation.

## Security notes
- No credentials in the repository, images or logs. `.env` is ignored by git and readable only by its owner.
- Sessions are server-side, eight hours, stored as SHA-256 digests; logout, password reset and deactivation end them.
- Sign-in is rate-limited per address and locked after repeated failures per username and address (`NEXUS_LOGIN_MAX_FAILURES`), and per username for everyone after many failures from several addresses (`NEXUS_LOGIN_MAX_FAILURES_ALL`), for `NEXUS_LOGIN_LOCK_SECONDS`.
- Database, Redis and workers publish no ports.
- Automated checks prove that every address refuses anonymous visitors and temporary passwords, that viewers cannot change shared data, and that every change needs the CSRF token (`backend/tests/api/test_hardening.py`).
- CI stops when a library that production runs has a known vulnerability. One exception is accepted: CVE-2026-137940 in Pillow 13.0.0, in a function Nexus does not use. Move to Pillow 13.1.0 when it is released and remove the exception from `ci.yml`. Update the server's own packages monthly (`sudo apt upgrade`), and rebuild with `docker compose build --pull` to renew the base images.
