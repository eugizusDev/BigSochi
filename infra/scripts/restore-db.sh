#!/usr/bin/env bash
# Restore the committed BigSochi PostGIS dump into a running Postgres instance.
# Usage:
#   bash infra/scripts/restore-db.sh
#   DATABASE_URL=postgres://... bash infra/scripts/restore-db.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")/../.." && pwd)"
DUMP_FILE="${1:-${HERE}/infra/db/dumps/bigsochi.sql.gz}"

if [ ! -f "${DUMP_FILE}" ]; then
  echo "ERROR: dump file not found: ${DUMP_FILE}" >&2
  exit 1
fi

if [ -n "${DATABASE_URL:-}" ]; then
  echo "[restore] restoring ${DUMP_FILE} into DATABASE_URL..."
  gunzip -c "${DUMP_FILE}" | psql -v ON_ERROR_STOP=1 "${DATABASE_URL}" > /dev/null
else
  echo "[restore] restoring ${DUMP_FILE} into compose postgres service..."
  gunzip -c "${DUMP_FILE}" | docker compose -f "${HERE}/infra/docker-compose.yml" exec -T postgres \
    psql -v ON_ERROR_STOP=1 -U bigsochi -d bigsochi > /dev/null
fi

echo "[restore] done"
