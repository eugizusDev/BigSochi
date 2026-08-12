#!/usr/bin/env bash
# infra/scripts/backup.sh
#
# Supplementary pg_dump backup for BigSochi production.
# This is a SECONDARY backup - the primary is Yandex Cloud managed PITR.
# Run nightly via cron; supplements but does not replace managed backup.
#
# 152-FZ constraint: BACKUP_DIR and any upload target MUST be in Russia.
# Use Yandex Object Storage (storage.yandexcloud.net, ru-central1) only.
# Never configure an AWS us-* or eu-* bucket as a destination.
#
# --- Cron setup ---
# Add to root or deploy user crontab on the VM:
#   0 3 * * * /opt/bigsochi/infra/scripts/backup.sh >> /var/log/bigsochi-backup.log 2>&1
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
# --- Required env vars ---
# DATABASE_URL  - postgres://user:pass@host:port/dbname
# BACKUP_DIR    - local directory for dump files (must be in Russia on production)
# RETENTION_DAYS - how many days of dumps to keep (default: 30)
#
# --- Optional env vars ---
# YOS_BUCKET    - if set, upload the dump to Yandex Object Storage after writing
#                 Requires yandex-cloud CLI (yc) or AWS CLI configured for YOS:
#                   aws --endpoint-url https://storage.yandexcloud.net s3 cp ...
# BACKUP_CIPHER_PASS - if set, encrypt the dump with openssl AES-256-CBC before upload

# pipefail is essential: without it "pg_dump ... | gzip > file" exits 0 even when
# pg_dump fails, because the pipeline status is gzip's (last command) status.
# dash (/bin/sh on Debian) cannot set pipefail, so we require bash explicitly.
set -euo pipefail

# ---------- configuration ----------
BACKUP_DIR="${BACKUP_DIR:-/var/backups/bigsochi}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP_FILE="${BACKUP_DIR}/bigsochi_${TIMESTAMP}.sql.gz"
LOG_PREFIX="[backup ${TIMESTAMP}]"

# ---------- validate prerequisites ----------
if [ -z "${DATABASE_URL:-}" ]; then
  echo "${LOG_PREFIX} ERROR: DATABASE_URL is not set" >&2
  exit 1
fi

if ! command -v pg_dump > /dev/null 2>&1; then
  echo "${LOG_PREFIX} ERROR: pg_dump not found in PATH" >&2
  exit 1
fi

if ! command -v gzip > /dev/null 2>&1; then
  echo "${LOG_PREFIX} ERROR: gzip not found in PATH" >&2
  exit 1
fi

# ---------- prepare backup directory ----------
# 152-FZ: BACKUP_DIR must be a Russia-resident path.
# On the production VM this is a local mount; uploads target YOS ru-central1 only.
mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "${LOG_PREFIX} starting pg_dump to ${DUMP_FILE}"

# ---------- dump ----------
# --no-owner --no-privileges: portable dump; ownership is applied at restore time.
# Pipe directly through gzip to avoid writing an uncompressed intermediate file.
if ! pg_dump \
    --dbname="${DATABASE_URL}" \
    --format=plain \
    --no-owner \
    --no-privileges \
    | gzip -9 > "${DUMP_FILE}"; then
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

# ---------- optional upload to Yandex Object Storage ----------
# 152-FZ: upload ONLY to storage.yandexcloud.net in ru-central1.
# Never change the endpoint to an AWS or other foreign-cloud URL.
if [ -n "${YOS_BUCKET:-}" ]; then
  YOS_ENDPOINT="https://storage.yandexcloud.net"
  YOS_KEY="pg_dump/$(basename "${DUMP_FILE}")"

  echo "${LOG_PREFIX} uploading to s3://${YOS_BUCKET}/${YOS_KEY}"

  if command -v aws > /dev/null 2>&1; then
    if ! aws --endpoint-url "${YOS_ENDPOINT}" s3 cp \
        "${DUMP_FILE}" "s3://${YOS_BUCKET}/${YOS_KEY}" \
        --storage-class STANDARD; then
      echo "${LOG_PREFIX} ERROR: YOS upload failed" >&2
      exit 1
    fi
    echo "${LOG_PREFIX} upload complete"
  else
    # YOS_BUCKET is set but the upload tool is absent - the offsite copy that 152-FZ
    # requires will not be written.  Exiting non-zero ensures cron reports failure
    # rather than silently succeeding with no remote copy.
    echo "${LOG_PREFIX} ERROR: YOS_BUCKET is set but aws CLI not found in PATH; cannot upload offsite copy" >&2
    exit 1
  fi
fi

# ---------- prune old backups ----------
# Keep RETENTION_DAYS days of local dumps; older files are removed.
# Prune runs after successful dump so a prune failure does not mask a dump failure.
echo "${LOG_PREFIX} pruning backups older than ${RETENTION_DAYS} days"

# -mtime +N means strictly older than N days.
find "${BACKUP_DIR}" -maxdepth 1 \
    -name 'bigsochi_*.sql.gz*' \
    -mtime "+${RETENTION_DAYS}" \
    -type f \
    -delete

echo "${LOG_PREFIX} done"

# Optional: ping a dead-man's-switch service to signal success.
# Uncomment and set HEALTHCHECK_URL in the environment.
# curl -fsS --retry 3 "${HEALTHCHECK_URL:-}" > /dev/null 2>&1 || true
