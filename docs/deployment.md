# Deployment runbook

Single-VM deployment to Yandex Cloud (ru-central1). Personal data stays in Russia
per 152-FZ (see ADR-007, ADR-011).

> **Deploying to a REG.RU cloud server?** Follow
> [deployment-regru.md](deployment-regru.md) (RU) - it is the end-to-end runbook
> verified against `infra/docker-compose.prod.yml`.
>
> **All `docker compose -f infra/docker-compose.prod.yml` commands below require
> `infra/.env` -> `../.env.production`** (`ln -s ../.env.production infra/.env`):
> compose resolves `${...}` from `infra/.env`, not from `env_file`, and now
> refuses to start without it. See the header of the compose file.

---

## VM provisioning

### Recommended spec

| Resource | Minimum          | Comfortable      |
| -------- | ---------------- | ---------------- |
| CPU      | 4 vCPU           | 6 vCPU           |
| RAM      | 8 GB             | 16 GB            |
| Disk     | 80 GB SSD        | 120 GB SSD       |
| OS       | Ubuntu 22.04 LTS | Ubuntu 22.04 LTS |
| Network  | 100 Mbit/s       | 100 Mbit/s       |

RAM budget on a running system (rough):

- PostgreSQL: 512 MB - 1 GB
- GraphHopper (serving mode): 768 MB - 1.5 GB
- Next.js web: 256 - 768 MB
- Tiles (nginx): 64 MB
- Pipeline worker (idle): 128 MB
- Caddy: 64 MB
- OS + Docker daemon: ~512 MB

Total: ~3 GB comfortable minimum. 8 GB gives headroom for a graph rebuild or a
sudden traffic spike without triggering OOM. 16 GB is recommended if you plan to
run GlitchTip or Uptime Kuma on the same host.

Disk: the Sochi OSM graph cache, PMTiles archive, and Postgres data together occupy
roughly 8-15 GB. Budget 30 GB for data and 50 GB for Docker image layers and logs.

### Create the VM (Yandex Cloud console or CLI)

```bash
yc compute instance create \
  --name bigsochi-prod \
  --zone ru-central1-a \
  --cores 4 \
  --memory 8 \
  --disk-type network-ssd \
  --disk-size 80 \
  --image-family ubuntu-2204-lts \
  --image-folder-id standard-images \
  --ssh-key ~/.ssh/id_ed25519.pub \
  --platform-id standard-v3
```

After creation note the external IP address. Point your DNS A record at it.

**Firewall rules** (Yandex Cloud security group):

- TCP 22 inbound: your office/home IP only (not 0.0.0.0/0)
- TCP 80 inbound: 0.0.0.0/0 (ACME HTTP-01 challenge + HTTP redirect)
- TCP 443 inbound: 0.0.0.0/0 (HTTPS)
- All other inbound: deny
- All outbound: allow (needed for git pull, Docker image pulls, ACME)

Never open port 5432 (Postgres) or 8989 (GraphHopper) to the internet. Both are
on the internal Docker network only.

---

## First-time server setup

SSH in as the provisioned user (e.g. `ubuntu`), then run the steps below.

### Install Docker

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker ubuntu
```

Log out and back in so the group change takes effect.

### Configure Docker daemon log rotation

Without this a busy container fills the disk in hours. Set this BEFORE starting any
containers:

```bash
sudo tee /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "25m",
    "max-file": "4",
    "compress": "true"
  },
  "live-restore": true
}
EOF
sudo systemctl restart docker
```

`live-restore: true` keeps containers running across Docker daemon restarts (useful
for daemon upgrades with zero downtime).

### Create the deploy user

```bash
sudo useradd -m -s /bin/bash deploy
sudo mkdir -p /home/deploy/.ssh
# Paste the ED25519 public key generated for the deploy GitHub secret.
# Connection is restricted but no command= prefix: the deploy workflow sends
# multiple distinct heredoc commands (pull, build, migrate, up) which are
# incompatible with command= (which intercepts the entire SSH session with
# a single fixed command). Instead access is scoped by the sudoers rule below,
# limiting what the deploy user can actually execute on the VM.
sudo tee /home/deploy/.ssh/authorized_keys <<'EOF'
no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty <DEPLOY_PUBKEY>
EOF
sudo chmod 600 /home/deploy/.ssh/authorized_keys
sudo chown -R deploy:deploy /home/deploy/.ssh
sudo usermod -aG docker deploy
```

Grant the deploy user passwordless sudo scoped to docker compose only:

```bash
sudo tee /etc/sudoers.d/bigsochi-deploy <<'EOF'
deploy ALL=(ALL) NOPASSWD: /usr/bin/docker compose -f /opt/bigsochi/infra/docker-compose.prod.yml *
EOF
```

### Clone the repository

```bash
sudo mkdir -p /opt/bigsochi
sudo chown deploy:deploy /opt/bigsochi
sudo -u deploy git clone https://github.com/<org>/bigsochi.git /opt/bigsochi
```

### Create the env file

The compose file (`infra/docker-compose.prod.yml`) resolves `env_file: ../.env.production`
relative to its own location, which puts the canonical path at `/opt/bigsochi/.env.production`
(the repository root on the VM). Keep it there - do not create it under `/etc/bigsochi/`.

```bash
sudo cp /opt/bigsochi/.env.production.example /opt/bigsochi/.env.production
sudo $EDITOR /opt/bigsochi/.env.production
sudo chmod 600 /opt/bigsochi/.env.production
sudo chown deploy:deploy /opt/bigsochi/.env.production
```

The production compose file references this path via `env_file`. Required variables
(see `.env.production.example` and `packages/config/src/env.ts` for the canonical list):

| Variable                                              | Notes                                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| `DATABASE_URL`                                        | Yandex Cloud managed Postgres connection string with PostGIS enabled         |
| `GRAPHHOPPER_URL`                                     | `http://graphhopper:8989` (internal Docker network name)                     |
| `NEXT_PUBLIC_TILES_URL`                               | `https://<DOMAIN>/tiles/sochi.pmtiles`                                       |
| `NEXT_PUBLIC_MAP_STYLE_URL`                           | `https://<DOMAIN>/map/style.json`                                            |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | For the postgres container healthcheck                                       |
| `DOMAIN`                                              | Public hostname (see the Caddyfile TLS note on LE and .RU domains)           |
| `ACME_EMAIL`                                          | Let's Encrypt registration email                                             |
| `HEALTH_TOKEN`                                        | Random secret for `/api/health/deep` bearer auth (`openssl rand -base64 32`) |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`                | LLM keys scoped to minimum required                                          |

---

## One-time heavy data preparation

These steps are run once (or after a new OSM extract is available). They are
slow and memory-heavy; run them on the VM directly or on a separate prep machine
and rsync the artifacts.

### OSM extract (clip to Greater Sochi bbox)

The South Federal District extract from Geofabrik is ~297 MB. Building a routing
graph or running Planetiler on the full extract requires several GB of RAM and
many minutes. Clip it to the Greater Sochi bounding box (38.9,43.3,40.4,44.1)
first - the clipped file is ~17 MB and builds in seconds.

```bash
cd /opt/bigsochi
bash infra/scripts/prepare-osm.sh
```

The script downloads the South Federal District extract (~297 MB) once, clips it
to the bbox 38.9,43.3,40.4,44.1 (Greater Sochi including Krasnaya Polyana), and
writes the result to `infra/data/osm/sochi.osm.pbf` (~17 MB). That file is the
input for both GraphHopper and the PMTiles generator.

Time: ~5-10 minutes including download (depends on network).

**Important:** always use the clipped extract, not the full federal-district file.
On a VM with 8 GB RAM the full extract will OOM during graph build.

### GraphHopper graph build

> This `-Xmx4g` is **production only**, for a one-time build from a large
> extract on an 8-16 GB VM. The **local** dev stack runs `-Xmx768m` and serves
> in ~222 MiB from a pre-clipped extract - do not copy this flag into local
> compose. Local memory tuning lives in
> [operations/local-memory.md](operations/local-memory.md).

The graph must be built before GraphHopper can serve routing requests. Start
GraphHopper once with a higher heap limit to build the graph, then the compose
file caps it at 1.5 GB for serving:

```bash
cd /opt/bigsochi
# Override JAVA_OPTS for the one-time build pass.
JAVA_OPTS='-Xmx4g' docker compose -f infra/docker-compose.prod.yml \
  run --rm -e JAVA_OPTS='-Xmx4g' graphhopper
```

The `-Xmx4g` flag is critical: without it the JVM uses the Docker memory limit
(1.5 GB) which is insufficient for graph construction on the Sochi extract.
The clipped extract builds a GraphHopper graph of ~89,600 nodes in well under a
minute when using `-Xmx1g` (the 1 g flag is sufficient for the clipped file;
`-Xmx4g` is a conservative ceiling for first-time setup). After it completes the
graph cache volume (`gh-cache`) is populated and subsequent starts use the cached
graph with the lower 1.5 GB serving limit.

Time: under a minute on the clipped extract with `-Xmx1g`; allow up to 5 minutes
if running on a cold VM with slow disk I/O.

### PMTiles generation

Generate the vector tiles from the clipped OSM extract:

```bash
cd /opt/bigsochi
bash services/tiles/generate.sh
```

The script passes `--download` to fetch the OpenMapTiles auxiliary sources it
needs (boundary polygons, water, land-cover); these are downloaded automatically
on first run and cached. No manual pre-download step is required.

This writes `services/tiles/data/sochi.pmtiles`. The file is mounted read-only
into the tiles container. Regenerate only when you want to refresh the map data.

Time: ~2-5 minutes on the clipped extract.

---

## DNS and TLS

Point your domain's A record at the VM's external IP.

TLS is handled automatically by Caddy using Let's Encrypt (HTTP-01 challenge).
Let's Encrypt does not block the `.ru` zone as a whole (the June 2026 Subscriber
Agreement v1.7 wording was replaced by v1.8 on July 6, 2026), but it refuses
individual names it ties to sanctioned entities with `forbidden by policy`, and
ZeroSSL does not issue for `.ru`. Details and options: the TLS note in
`infra/caddy/Caddyfile` and section 3 of [deployment-regru.md](deployment-regru.md).

Set `DOMAIN` and `ACME_EMAIL` in `/opt/bigsochi/.env.production` before first
start. Caddy obtains the certificate on first request to port 80 and persists it
in the `caddy_data` volume.

If automatic TLS fails, put `fullchain.pem` and `privkey.pem` into
`/opt/bigsochi/certs/` (mounted read-only at `/etc/caddy/certs`) and set
`CADDY_TLS_DIRECTIVE="tls /etc/caddy/certs/fullchain.pem /etc/caddy/certs/privkey.pem"`
in `.env.production`. After replacing the files later, `restart caddy`.

---

## Deploy flow

Deploys are triggered manually from GitHub Actions:

1. Go to Actions -> Deploy -> Run workflow.
2. Choose the branch or tag to deploy.
3. If the `production` GitHub Environment has required reviewers configured, approve
   the deployment in the pending approval UI.
4. The workflow:
   a. SSHs into the VM as the `deploy` user.
   b. `git pull` to the requested ref.
   c. `docker compose build` to rebuild changed images on the VM.
   d. Runs the `migrate` one-shot container and waits for it to exit 0.
   e. `docker compose up -d --remove-orphans` to apply the new images.
   f. Polls the Docker healthcheck until the `web` container is healthy.
   g. Calls `/api/health/deep` with the `HEALTH_TOKEN` bearer token and fails the
   job if it returns anything other than 200.

The deploy takes approximately 3-7 minutes depending on how many images changed.
Services whose image and config did not change are not restarted.

### Manual deploy (without CI)

If CI is unavailable, deploy directly from the VM:

```bash
ssh deploy@<VM_HOST>
cd /opt/bigsochi
git pull --ff-only origin main
docker compose -f infra/docker-compose.prod.yml build
docker compose -f infra/docker-compose.prod.yml run --rm migrate
docker compose -f infra/docker-compose.prod.yml up -d --remove-orphans
```

---

## Running migrations

Migrations are SQL files in `packages/db/drizzle/`, applied by
`packages/db/src/migrate.ts`. The runner uses a PostgreSQL advisory lock
(`pg_advisory_lock`) to prevent concurrent runs, and records applied files in
the `_migrations` table.

The CI deploy workflow runs migrations as a one-shot Docker service before
starting the application. To run migrations manually:

```bash
ssh deploy@<VM_HOST>
cd /opt/bigsochi
docker compose -f infra/docker-compose.prod.yml run --rm migrate
```

The `migrate` service must exit 0 before the `web` container starts. If migrations
fail the job stops and the web service is not updated, preserving the previous
working state.

To add a new migration, create `packages/db/drizzle/<NNNN>_description.sql` where
`NNNN` is the next sequence number. The runner applies files in sort order and is
idempotent (already-applied files are skipped).

---

## Backup and restore

### Backup strategy

Two layers (see ADR-011):

1. Yandex Cloud managed PostgreSQL automated backup with 7-day PITR window.
   Configured in the Yandex Cloud console. No action required from the operator
   beyond verifying the backup schedule in the console monthly.
2. Supplementary daily `pg_dump`, gzip-compressed, AES-256 encrypted, uploaded
   to Yandex Object Storage (YOS) bucket in `ru-central1`.

The supplementary backup is scripted in `infra/scripts/backup.sh`. Schedule it
with cron on the VM:

```bash
crontab -e -u deploy
# Add (cron starts with an empty environment - source the env file first):
0 3 * * * cd /opt/bigsochi && set -a && . ./.env.production && set +a && infra/scripts/backup.sh >> /var/log/bigsochi/backup.log 2>&1
```

With a managed database set `BACKUP_SOURCE=url` (host `pg_dump` against
`DATABASE_URL`); with the postgres container use `BACKUP_SOURCE=compose`.
Upload settings are `S3_ENDPOINT` / `S3_BUCKET` (`YOS_BUCKET` still works).

All backup destinations must be `storage.yandexcloud.net` in `ru-central1`.
Backup buckets outside Russia violate 152-FZ (as amended by 23-FZ, effective
2025-07-01). Retain pg_dump exports for 30+ days to cover the gap beyond the
managed 7-day PITR window.

The pgBackRest passphrase used to encrypt backups is stored in
`/opt/bigsochi/.env.production` and separately in a password manager and a
printed copy in a physical safe. Loss of the passphrase makes backups
unrecoverable.

### Restore from backup

**From managed PITR (preferred for recent data loss):**

Use the Yandex Cloud console to restore the Postgres cluster to any point within
the 7-day window. After restore, update `DATABASE_URL` if the cluster endpoint
changed, then redeploy the application.

**From pg_dump export:**

```bash
# Download the encrypted backup (backup.sh uploads under pg_dump/).
aws s3 cp s3://<backup-bucket>/pg_dump/bigsochi_<timestamp>.sql.gz.enc /tmp/ \
  --endpoint-url https://storage.yandexcloud.net

# Decrypt + restore in one stream (same cipher parameters as backup.sh) into an
# EMPTY database - the dump has no --clean. For the single-VM container flow see
# section 9 of deployment-regru.md.
printf '%s' "${BACKUP_CIPHER_PASS}" \
  | openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
      -in /tmp/bigsochi_<timestamp>.sql.gz.enc -pass stdin \
  | gunzip | psql -v ON_ERROR_STOP=1 "${DATABASE_URL}"
```

After restore, run migrations to ensure the schema is at the current version:

```bash
docker compose -f infra/docker-compose.prod.yml run --rm migrate
```

---

## Rollback

The previous image is not retained in a registry in the MVP setup (build-on-VM),
so rollback means reverting to the previous git commit and rebuilding:

```bash
ssh deploy@<VM_HOST>
cd /opt/bigsochi

# Find the previous commit.
git log --oneline -5

# Check out the previous state.
git checkout <previous-sha>

# Rebuild and redeploy.
docker compose -f infra/docker-compose.prod.yml build
docker compose -f infra/docker-compose.prod.yml run --rm migrate
docker compose -f infra/docker-compose.prod.yml up -d --remove-orphans
```

If the rollback commit includes a schema migration that cannot be reversed, the
only safe path is to restore from a backup taken before the migration was applied.
This is why migrations must be designed to be backward-compatible with the previous
application version where possible.

When you switch to a registry-based deploy (build in CI, push to cr.yandex,
pull on VM), rollback becomes `docker compose up -d` with the previous image tag.

---

## Troubleshooting

### Check container status

```bash
docker compose -f infra/docker-compose.prod.yml ps
```

### View logs for a service

```bash
# Last 100 lines, follow.
docker compose -f infra/docker-compose.prod.yml logs -f --tail=100 web

# All services at once.
docker compose -f infra/docker-compose.prod.yml logs -f --tail=50
```

### Check the shallow health endpoint

The web service uses `expose` (internal Docker network only), not `ports`, so
`curl localhost:3000` from the VM host gets connection refused. Probe from
inside the container instead - with `node`, because the node:slim runtime image
ships neither curl nor wget:

```bash
docker compose -f infra/docker-compose.prod.yml exec -T web node -e \
  "fetch('http://127.0.0.1:3000/api/health').then(async r=>console.log(r.status, await r.text()))"
# Expected: 200 {"status":"ok","service":"web"}
```

### Check the deep health endpoint

```bash
# The container already has HEALTH_TOKEN from env_file.
docker compose -f infra/docker-compose.prod.yml exec -T web node -e \
  "fetch('http://127.0.0.1:3000/api/health/deep',{headers:{authorization:'Bearer '+process.env.HEALTH_TOKEN}}).then(async r=>console.log(r.status, await r.text()))"
# Expected 200: {"status":"ok","checks":{"db":"up","routing":"up"}}
# Degraded 503: {"status":"degraded","checks":{"db":"up","routing":"timeout"}}
```

A 503 response with `checks.routing: "down"` while GraphHopper is starting is
normal in the first 60 seconds after deploy (the start_period in the healthcheck
gives it time).

### GraphHopper not healthy

GraphHopper takes 30-60 seconds to load the graph cache on startup. Check its log:

```bash
docker compose -f infra/docker-compose.prod.yml logs graphhopper
```

If the log shows an OOM error the graph cache may have been built with a heap
too small for the data, or the serving memory limit is too low. Confirm:

- The graph was built with `JAVA_OPTS=-Xmx4g` (see one-time data prep above).
- The clipped Sochi extract was used, not the full South Federal District extract.
- The compose memory limit for graphhopper is at least 1500m.

### Disk full

```bash
df -h
docker system df
# Remove dangling images and stopped containers.
docker system prune -f
```

If the disk is full because log files grew large, verify the Docker daemon
`daemon.json` log rotation is in effect (see first-time setup). Log rotation
applies to new containers; existing containers need a restart to pick up the
new limits.

### Postgres connection refused

Postgres is on the internal Docker network only and never binds to the host
interface in production. Connection errors from the `web` container mean the
`postgres` service is not healthy:

```bash
docker compose -f infra/docker-compose.prod.yml ps postgres
docker compose -f infra/docker-compose.prod.yml logs postgres
```

### Migration failed

If the `migrate` one-shot service exits non-zero, the web container will not
start (compose dependency ordering). View the migration log:

```bash
docker compose -f infra/docker-compose.prod.yml logs migrate
```

Common causes:

- `DATABASE_URL` not set or malformed in `.env.production`.
- Postgres not yet healthy when migrate started (the migrate service depends on
  `postgres: condition: service_healthy`, so this should not happen in practice).
- A migration SQL file contains a syntax error.

Fix the cause, then re-run migrations manually and restart:

```bash
docker compose -f infra/docker-compose.prod.yml run --rm migrate
docker compose -f infra/docker-compose.prod.yml up -d web
```

### TLS certificate not issued

Caddy logs certificate acquisition in its output:

```bash
docker compose -f infra/docker-compose.prod.yml logs caddy | grep -i cert
```

Common causes:

- Port 80 is blocked at the firewall (ACME HTTP-01 challenge requires port 80).
- The domain resolves to a private IP (ACME cannot reach the VM).
- The domain is a `.ru` or `.su` TLD (blocked by LE and ZeroSSL as of 2026;
  use a non-.ru TLD instead - see Caddyfile for full explanation).
- `ACME_EMAIL` is not set in `.env.production`.

### Uptime Kuma alerts firing after a clean deploy

The shallow `/api/health` endpoint (monitored by Uptime Kuma) is served by the
Docker healthcheck. There is a 30-second `start_period` after a container restart
before the healthcheck begins. Alerts during this window are expected and should
clear automatically within 60 seconds of a successful deploy.
