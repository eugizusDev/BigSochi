#!/usr/bin/env bash
# Auto-restore the pre-seeded BigSochi database dump on first Postgres init.
# Runs after 01-postgis.sql when the pgdata volume is empty.
set -euo pipefail

DUMP_FILE="${BIGSOCHI_DUMP_FILE:-/dumps/bigsochi.sql.gz}"

if [ ! -f "${DUMP_FILE}" ]; then
  echo "[bigsochi-init] no dump found at ${DUMP_FILE}; skipping auto-restore"
  exit 0
fi

# Skip if migrations or catalog tables already exist (safety guard).
ALREADY_SEEDED="$(psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" -tAc \
  "SELECT to_regclass('public.poi') IS NOT NULL;")"
if [ "${ALREADY_SEEDED}" = "t" ]; then
  echo "[bigsochi-init] schema already present; skipping dump restore"
  exit 0
fi

echo "[bigsochi-init] restoring BigSochi database from ${DUMP_FILE}"
gunzip -c "${DUMP_FILE}" | psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" > /dev/null
echo "[bigsochi-init] restore complete"
