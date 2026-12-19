# Deployment Guide — Ubuntu 24.04 with Docker Compose

Owner decision Q9: this guide and the Compose files are delivered; nothing is deployed until hosting is approved. Do not load customer production data before then.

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
The `web` container is published on `127.0.0.1:8080` (`NEXUS_HTTP_BIND`, `NEXUS_HTTP_PORT`). Terminate TLS with the host's Nginx (or the plant's reverse proxy) and forward to it:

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

## 4. Start
```bash
docker compose up -d --build --wait
docker compose ps                       # all services healthy
docker compose exec backend python manage.py create_owner --username owner --full-name "Planning Owner"
```
`create_owner` asks for the password on the console; it is never passed on the command line. Sign in at `https://nexus.plant.local` and create the other accounts from **Administration → Users**. New accounts get a temporary password that must be changed at first sign-in.

## 5. Update
```bash
cd /opt/atc-nexus && git pull
docker compose up -d --build --wait     # the backend applies migrations on start
```

## 6. Backup and restore
PostgreSQL holds everything that matters; Redis holds nothing permanent. Uploaded workbooks live in the `private_storage` volume.

```bash
# nightly (cron): database + uploaded files, 14 days kept
mkdir -p /var/backups/atc-nexus && cd /opt/atc-nexus
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > /var/backups/atc-nexus/db-$(date +%F).dump
docker run --rm -v atc-nexus_private_storage:/data -v /var/backups/atc-nexus:/out alpine tar czf /out/files-$(date +%F).tgz -C /data .
find /var/backups/atc-nexus -type f -mtime +14 -delete
```
Restore on a stopped stack:
```bash
docker compose stop backend worker web
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < db-YYYY-MM-DD.dump
docker run --rm -v atc-nexus_private_storage:/data -v $PWD:/in alpine sh -c 'tar xzf /in/files-YYYY-MM-DD.tgz -C /data'
docker compose up -d --wait
```
Copy backups off the server. Test a restore on a spare machine once a quarter.

## 7. Checks
- `curl -fsS https://nexus.plant.local/api/v1/health` → `{"status":"ok",...}`
- `scripts/docker-smoke.sh` (CI runs it on every push) builds the stack with throwaway settings and proves sign-in through Nginx. Never run it on a server that has a real `.env`; it refuses if `.env` exists.

## Security notes
- No credentials in the repository, images or logs. `.env` is ignored by git and readable only by its owner.
- Sessions are server-side, eight hours, stored as SHA-256 digests; logout, password reset and deactivation end them.
- Sign-in is rate-limited per address and locked per username after repeated failures (`NEXUS_LOGIN_MAX_FAILURES`, `NEXUS_LOGIN_LOCK_SECONDS`).
- Database, Redis and workers publish no ports.
