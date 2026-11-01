# Ubuntu staging deployment (Docker Compose + Caddy)

Stack: Caddy (automatic HTTPS) -> frontend (nginx-unprivileged) and backend (NestJS) -> PostgreSQL 16 (private network, no published port).
Files: `docker/docker-compose.staging.yml`, `docker/Caddyfile`, `backend/Dockerfile`, `frontend/Dockerfile`, `.env.staging.example`, `.env.staging.backend.example`.

## 1. Prerequisites

- Ubuntu 22.04/24.04 server, 2 vCPU / 4 GB RAM minimum, 20 GB disk.
- A DNS A/AAAA record for the staging domain pointing at the server (needed before Caddy can obtain a certificate).
- Docker Engine and the Compose plugin (https://docs.docker.com/engine/install/ubuntu/). Verify: `docker --version && docker compose version`.
- Firewall (section 9) allowing 22, 80, 443 only.

## 2. Initial setup

```bash
sudo adduser --disabled-password deploy && sudo usermod -aG docker deploy
sudo -iu deploy
git clone https://github.com/Clyptus-Soft/Clyptus-software-solutions-job-portal.git clyptus && cd clyptus
git checkout <release-tag-or-commit>      # deploy tagged releases, not a moving branch
```

## 3. Configuration

```bash
cp .env.staging.example .env.staging
cp .env.staging.backend.example .env.staging.backend
chmod 600 .env.staging .env.staging.backend
```

- `.env.staging` (compose level): `DOMAIN`, `IMAGE_TAG`, `POSTGRES_USER`, `POSTGRES_PASSWORD` (alphanumeric, 32+ chars: it is embedded in `DATABASE_URL`), `POSTGRES_DB`.
- `.env.staging.backend`: `JWT_SECRET` (>= 32 chars, required when `NODE_ENV=production`), `COOKIE_SECRET`, encryption keys, AI/SMTP/storage/R2 credentials.
  Generate secrets with `openssl rand -hex 32`.
- Compose refuses to start if `DOMAIN` or any `POSTGRES_*` value is missing (no default credentials exist). `NODE_ENV`, `DATABASE_URL`, `CORS_ORIGIN`, `APP_URL` are set by the compose file from those values.
- Both files are git-ignored. Never commit them or paste them into tickets.

Check the interpolated config without starting anything:
`docker compose -f docker/docker-compose.staging.yml --env-file .env.staging config -q`

## 4. Build and start

```bash
export COMPOSE="docker compose -f docker/docker-compose.staging.yml --env-file .env.staging"
$COMPOSE build
$COMPOSE up -d
```

Order is enforced: postgres (healthy) -> `migrate` (one-shot `prisma migrate deploy`, must exit 0) -> backend (healthy) -> caddy.
The first start obtains a TLS certificate; this requires ports 80/443 reachable from the internet and the DNS record in place.

## 5. First platform admin

Seeding is a deliberate one-time step, not part of startup. The seed requires `SEED_SUPERADMIN_EMAIL` and `SEED_SUPERADMIN_PASSWORD`
(confirm the names in `backend/prisma/seed.ts` before running). The migrate image contains the Prisma CLI, ts-node and the prisma directory:

```bash
read -r -p "Admin email: " SEED_EMAIL
read -r -s -p "Admin password (16+ chars): " SEED_PW; echo
$COMPOSE run --rm -e SEED_SUPERADMIN_EMAIL="$SEED_EMAIL" -e SEED_SUPERADMIN_PASSWORD="$SEED_PW" \
  migrate npx prisma db seed
unset SEED_PW
```

Log in, then change the password through the application. Do not store the seed password in the env files.

## 6. Health checks and logs

```bash
$COMPOSE ps                                      # services healthy/running; migrate exited (0)
curl -fsS https://<DOMAIN>/api/v1/health         # liveness through the proxy
curl -fsS https://<DOMAIN>/api/v1/health/ready   # readiness (database reachable)
$COMPOSE logs -f --tail=100 backend
$COMPOSE logs migrate
```

Logs are json-file, capped at 5 x 10 MB per container.

## 7. Applying migrations for a new release

Migrations are applied only with `prisma migrate deploy` via the `migrate` service. `migrate dev` and `db push` must never be used on staging.

```bash
git fetch --tags && git checkout <new-tag>
# 1. take a backup first (section 8)
$COMPOSE build
$COMPOSE run --rm migrate          # review output; non-zero exit = stop, do not start the new backend
$COMPOSE up -d
```

`up -d` re-runs `migrate` (idempotent). Review new `backend/prisma/migrations/*/migration.sql` for destructive statements (DROP, type changes) before approving a release.

## 8. Database backup and restore

Backups must go to encrypted storage outside the repository and outside the server. Never write them into the git checkout (`*.sql`/`*.dump` are git-ignored as a safety net only).

```bash
# Backup (custom format, compressed), then encrypt and ship it
sudo install -d -m 700 /var/backups/clyptus
$COMPOSE exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > /var/backups/clyptus/clyptus-$(date +%F-%H%M).dump
age -r <recipient-public-key> -o clyptus-<ts>.dump.age /var/backups/clyptus/clyptus-<ts>.dump   # or: gpg -c
# copy the .age file to off-server storage (object storage with server-side encryption), then delete the plaintext dump
```

Restore into a fresh database (rehearse this regularly on a scratch environment):

```bash
age -d -i <identity> clyptus-<ts>.dump.age > restore.dump
$COMPOSE stop backend
$COMPOSE exec -T postgres sh -c 'dropdb -U "$POSTGRES_USER" --if-exists "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
$COMPOSE exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner' < restore.dump
$COMPOSE up -d backend
shred -u restore.dump
```

Also back up the `backend-storage` volume if `STORAGE_PROVIDER=local` (uploaded files live there).
Automate with cron, alert on failure, keep at least 7 daily and 4 weekly copies.

## 9. Firewall and ports

```bash
sudo ufw default deny incoming && sudo ufw default allow outgoing
sudo ufw allow 22/tcp && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw enable
```

Only Caddy publishes ports (80/443). Postgres, backend and frontend publish nothing. Docker-published ports bypass UFW rules; since only 80/443 are published this is acceptable, but do not add `ports:` to other services.
Swagger (`/api/docs`) is not routed by Caddy.

## 10. Rolling back a release

Images are tagged with `IMAGE_TAG` (for example the git tag).

```bash
# Code-only rollback (the release being undone made no schema change)
sed -i 's/^IMAGE_TAG=.*/IMAGE_TAG=<previous-tag>/' .env.staging
git checkout <previous-tag>
$COMPOSE up -d --build
```

Keep the previous tag's images (`docker images | grep clyptus`) until the new release is confirmed.

Migration caveat: Prisma migrations are forward-only. If the failed release applied a migration, rolling the code back leaves the newer schema in place.
That is safe only when the migration was additive (new nullable columns or tables). For destructive or incompatible migrations, restore the pre-release backup (section 8), accepting data loss since that backup.
Always back up immediately before each release.

## 11. Stopping and cleaning

`$COMPOSE down` stops containers and keeps volumes. `down -v` DELETES the database and certificate volumes: never run it on a live environment.
