#!/usr/bin/env bash
# Generate sochi.pmtiles from the prepared OSM extract using Planetiler.
# Run infra/scripts/prepare-osm.sh FIRST - this consumes the same clipped file
# that GraphHopper uses, so the download happens exactly once.
#
# Usage: bash services/tiles/generate.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")/../.." && pwd)"
OSM_DIR="${HERE}/infra/data/osm"
OUT_DIR="${HERE}/services/tiles/data"
PBF="${OSM_DIR}/sochi.osm.pbf"

if [ ! -f "${PBF}" ]; then
  echo "[tiles] missing ${PBF}" >&2
  echo "[tiles] run: bash infra/scripts/prepare-osm.sh" >&2
  exit 1
fi

mkdir -p "${OUT_DIR}"

# Uses our own schema.yml (planetiler `custom` mode) rather than the stock
# OpenMapTiles profile. OpenMapTiles additionally pulls lake_centerline,
# water-polygons and natural_earth (~1.6 GB from GitHub/third parties), which
# is slow and breaks whenever those hosts are unreachable. Our schema derives
# everything from the clipped extract, so this step is offline and repeatable.
#
# Heap is capped because a small Docker host has limited RAM; the clipped
# extract does not need more. Raise PLANETILER_HEAP for larger regions.
echo "[tiles] running Planetiler (custom schema) -> sochi.pmtiles"
docker run --rm \
  -e JAVA_TOOL_OPTIONS="${PLANETILER_HEAP:--Xmx1g}" \
  -v "${OSM_DIR}:/osm:ro" \
  -v "${HERE}/services/tiles:/cfg:ro" \
  -v "${OUT_DIR}:/out" \
  ghcr.io/onthegomap/planetiler:latest \
  custom \
  --schema=/cfg/schema.yml \
  --output=/out/sochi.pmtiles \
  --force

echo "[tiles] done:"
ls -lh "${OUT_DIR}/sochi.pmtiles"
