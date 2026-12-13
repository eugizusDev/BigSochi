#!/usr/bin/env bash
# infra/scripts/backup.sh
#
# pg_dump backup for BigSochi production.
# With a managed database (Yandex Cloud PITR) this is the SECONDARY layer. On a
# single VM with the postgres container (REG.RU runbook) it is the ONLY one -
# run it nightly and test restores.
#
# 152-FZ constraint: BACKUP_DIR and any upload target MUST be in Russia.
# Use Russia-resident S3 storage only (REG.RU Object Storage, Yandex Object
# Storage ru-central1, ...). Never configure an AWS us-* or eu-* bucket.
#
# --- Cron setup ---
# The script reads its settings from the environment; cron starts with an empty
# one, so source .env.production first (deploy user crontab on the VM):
#   0 3 * * * cd /opt/bigsochi && set -a && . ./.env.production && set +a && infra/scripts/backup.sh >> /var/log/bigsochi/backup.log 2>&1
# The >> redirect captures both stdout and stderr so failures are auditable.
# Cron exits non-zero when the command exits non-zero; monitor via cron mail or
# a dead-man's-switch alert (e.g. Healthchecks.io ping at the END of this script).
#
# --- How to TEST A RESTORE ---
# A backup never tested is not a backup. Test monthly:
#   1. Provision a scratch Postgres container:
#        docker run -d --name pg-restore -e POSTGRES_PASSWORD=restore \
#          postgis/postgis:16-3.4
#   2. Copy the latest backup file from BACKUP_DIR to the scratch host.
#   3. Restore:
#        zcat /path/to/backup.sql.gz | \
#          docker exec -i pg-restore psql -U postgres -d postgres
#   4. Spot-check row counts and a spatial query:
#        docker exec -i pg-restore psql -U postgres -d postgres \
#          -c "SELECT count(*) FROM poi; SELECT ST_AsText(geom) FROM poi LIMIT 1;"
#   5. Confirm counts match production before declaring the backup valid.
#   6. Destroy the scratch container.
#
# --- Dump source (BACKUP_SOURCE) ---
# url (default) - host pg_dump against DATABASE_URL; needs pg_dump on PATH and a
#                 database reachable from the host (managed DB).
# compose       - pg_dump inside the postgres service of docker-compose.prod.yml
#                 via `docker compose exec`; for the single-VM deploy where
#                 postgres has no host port and DATABASE_URL names the container.
#                 Needs POSTGRES_USER / POSTGRES_DB and the infra/.env link.
#
# --- Env vars ---
# DATABASE_URL  - postgres://user:pass@host:port/dbname (BACKUP_SOURCE=url)
# POSTGRES_USER, POSTGRES_DB - container credentials (BACKUP_SOURCE=compose)
# BACKUP_DIR    - local directory for dump files (must be in Russia on production)
# RETENTION_DAYS - how many days of dumps to keep (default: 30)
#
# --- Optional env vars ---
# S3_BUCKET     - if set, upload the dump to S3-compatible storage after writing.
#                 Requires the AWS CLI; keys via AWS_ACCESS_KEY_ID /
#                 AWS_SECRET_ACCESS_KEY or ~/.aws/credentials.
# S3_ENDPOINT   - endpoint URL of that storage (from its control panel).
#                 Default: https://storage.yandexcloud.net (Yandex, ru-central1).
# YOS_BUCKET    - legacy name of S3_BUCKET, still honoured.
# BACKUP_CIPHER_PASS - if set, encrypt the dump with openssl AES-256-CBC before upload

# pipefail is essential: without it "pg_dump ... | gzip > file" exits 0 even when
# pg_dump fails, because the pipeline status is gzip's (last command) status.
# dash (/bin/sh on Debian) cannot set pipefail, so we require bash explicitly.
set -euo pipefail

# cron starts with PATH=/usr/bin:/bin. The AWS CLI is commonly installed as a
# snap (/snap/bin) or by its installer (/usr/local/bin), so without this the
# interactive test passes and every cron run fails with "aws CLI not found".
PATH="${PATH}:/usr/local/bin:/snap/bin"

# ---------- configuration ----------
BACKUP_DIR="${BACKUP_DIR:-/var/backups/bigsochi}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
BACKUP_SOURCE="${BACKUP_SOURCE:-url}"
S3_BUCKET="${S3_BUCKET:-${YOS_BUCKET:-}}"
S3_ENDPOINT="${S3_ENDPOINT:-https://storage.yandexcloud.net}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE_PROD="${REPO_ROOT}/infra/docker-compose.prod.yml"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP_FILE="${BACKUP_DIR}/bigsochi_${TIMESTAMP}.sql.gz"
LOG_PREFIX="[backup ${TIMESTAMP}]"

# ---------- validate prerequisites ----------
case "${BACKUP_SOURCE}" in
  url)
    if [ -z "${DATABASE_URL:-}" ]; then
      echo "${LOG_PREFIX} ERROR: DATABASE_URL is not set" >&2
      exit 1
    fi
    if ! command -v pg_dump > /dev/null 2>&1; then
      echo "${LOG_PREFIX} ERROR: pg_dump not found in PATH" >&2
      exit 1
    fi
    ;;
  compose)
    if [ -z "${POSTGRES_USER:-}" ] || [ -z "${POSTGRES_DB:-}" ]; then
      echo "${LOG_PREFIX} ERROR: POSTGRES_USER and POSTGRES_DB must be set for BACKUP_SOURCE=compose" >&2
      exit 1
    fi
    if ! command -v docker > /dev/null 2>&1; then
      echo "${LOG_PREFIX} ERROR: docker not found in PATH" >&2
      exit 1
    fi
    ;;
  *)
    echo "${LOG_PREFIX} ERROR: BACKUP_SOURCE must be 'url' or 'compose', got '${BACKUP_SOURCE}'" >&2
    exit 1
    ;;
esac

# Writes a plain-SQL dump to stdout from the configured source.
# --no-owner --no-privileges: portable dump; ownership is applied at restore time.
run_pg_dump() {
  if [ "${BACKUP_SOURCE}" = "compose" ]; then
    # -T: no TTY, otherwise compose mangles the binary-safe stream.
    docker compose -f "${COMPOSE_FILE_PROD}" exec -T postgres \
      pg_dump --username="${POSTGRES_USER}" --dbname="${POSTGRES_DB}" \
        --format=plain --no-owner --no-privileges
  else
    pg_dump --dbname="${DATABASE_URL}" --format=plain --no-owner --no-privileges
  fi
}

if ! command -v gzip > /dev/null 2>&1; then
  echo "${LOG_PREFIX} ERROR: gzip not found in PATH" >&2
  exit 1
fi

# ---------- prepare backup directory ----------
# 152-FZ: BACKUP_DIR must be a Russia-resident path.
# On the production VM this is a local mount; uploads target YOS ru-central1 only.
mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "${LOG_PREFIX} starting pg_dump (source: ${BACKUP_SOURCE}) to ${DUMP_FILE}"

# ---------- dump ----------
# Pipe directly through gzip to avoid writing an uncompressed intermediate file.
if ! run_pg_dump | gzip -9 > "${DUMP_FILE}"; then
  echo "${LOG_PREFIX} ERROR: pg_dump failed" >&2
  # Remove the incomplete file so it is not mistaken for a valid backup.
  rm -f "${DUMP_FILE}"
  exit 1
fi

# A healthy compressed Postgres dump is at minimum a few kilobytes (schema + pg_dump
# header). Anything under 1 KB indicates an empty or truncated dump, which must fail
# loudly rather than being silently uploaded and treated as a valid backup.
DUMP_BYTES="$(wc -c < "${DUMP_FILE}")"
if [ "${DUMP_BYTES}" -lt 1024 ]; then
  echo "${LOG_PREFIX} ERROR: dump file is suspiciously small (${DUMP_BYTES} bytes); treating as failed" >&2
  rm -f "${DUMP_FILE}"
  exit 1
fi

DUMP_SIZE="$(du -sh "${DUMP_FILE}" | cut -f1)"
echo "${LOG_PREFIX} dump complete: ${DUMP_FILE} (${DUMP_SIZE})"

# ---------- optional encryption ----------
if [ -n "${BACKUP_CIPHER_PASS:-}" ]; then
  ENCRYPTED_FILE="${DUMP_FILE}.enc"
  if ! printf '%s' "${BACKUP_CIPHER_PASS}" | \
      openssl enc -aes-256-cbc -pbkdf2 -iter 600000 \
        -in "${DUMP_FILE}" -out "${ENCRYPTED_FILE}" \
        -pass stdin; then
    echo "${LOG_PREFIX} ERROR: encryption failed" >&2
    rm -f "${ENCRYPTED_FILE}"
    exit 1
  fi
  rm -f "${DUMP_FILE}"
  DUMP_FILE="${ENCRYPTED_FILE}"
  echo "${LOG_PREFIX} encrypted: ${DUMP_FILE}"
fi

# ---------- prune old backups ----------
# Keep RETENTION_DAYS days of local dumps; older files are removed.
# Runs after a successful dump (a prune failure cannot mask a dump failure) but
# BEFORE the upload: a broken off-site copy must not also stop local rotation
# and fill the disk night after night.
echo "${LOG_PREFIX} pruning backups older than ${RETENTION_DAYS} days"

# -mtime +N means strictly older than N days.
find "${BACKUP_DIR}" -maxdepth 1 \
    -name 'bigsochi_*.sql.gz*' \
    -mtime "+${RETENTION_DAYS}" \
    -type f \
    -delete

# ---------- optional upload to S3-compatible storage ----------
# 152-FZ: S3_ENDPOINT must be a Russia-resident storage (REG.RU, Yandex ru-central1).
# Never point it at an AWS or other foreign-cloud URL.
if [ -n "${S3_BUCKET}" ]; then
  S3_KEY="pg_dump/$(basename "${DUMP_FILE}")"

  echo "${LOG_PREFIX} uploading to s3://${S3_BUCKET}/${S3_KEY} via ${S3_ENDPOINT}"

  if command -v aws > /dev/null 2>&1; then
    if ! aws --endpoint-url "${S3_ENDPOINT}" s3 cp \
        "${DUMP_FILE}" "s3://${S3_BUCKET}/${S3_KEY}"; then
      echo "${LOG_PREFIX} ERROR: S3 upload failed" >&2
      exit 1
    fi
    echo "${LOG_PREFIX} upload complete"
  else
    # S3_BUCKET is set but the upload tool is absent - the offsite copy will not
    # be written. Exiting non-zero ensures cron reports failure rather than
    # silently succeeding with no remote copy.
    echo "${LOG_PREFIX} ERROR: S3_BUCKET is set but aws CLI not found in PATH; cannot upload offsite copy" >&2
    exit 1
  fi
fi

echo "${LOG_PREFIX} done"

# Optional: ping a dead-man's-switch service to signal success.
# Uncomment and set HEALTHCHECK_URL in the environment.
# curl -fsS --retry 3 "${HEALTHCHECK_URL:-}" > /dev/null 2>&1 || true
