#!/usr/bin/env bash
# One-time OSM data prep shared by BOTH consumers (GraphHopper graph + PMTiles).
#
# Why clip: the Geofabrik South-Federal-District extract is ~297 MB. Building a
# routing graph or running Planetiler on it needs several GB of RAM and many
# minutes. Clipped to the Greater Sochi bbox it is ~17 MB, which builds in
# seconds and fits a small Docker host. One download, two consumers.
#
# Usage:  bash infra/scripts/prepare-osm.sh
# Output: infra/data/osm/sochi.osm.pbf
set -euo pipefail

HERE="$(cd "$(dirname "$0")/../.." && pwd)"
DATA_DIR="${HERE}/infra/data/osm"
SOURCE="${DATA_DIR}/south-fed-district.osm.pbf"
CLIPPED="${DATA_DIR}/sochi.osm.pbf"

# Greater Sochi bounding box, extended north past SOCHI_BOUNDS (packages/domain/
# src/geo.ts) on purpose. The Fisht massif trails sit at ~43.96N - inside the
# old 44.1 ceiling - but their ONLY connections to the rest of the trail network
# run through Adygea (Yavorova Polyana, Guzeripl, ~44.0-44.3N). Clipped at 44.1
# those links are cut, the Fisht cluster becomes an isolated subnetwork, and
# GraphHopper's subnetwork removal silently deletes it - which is why routes to
# Приют Фишт failed with "Cannot find point" while the pbf visibly contained
# the trails. Routability needs the CONNECTED graph, not just the local ways.
BBOX="${SOCHI_BBOX:-38.9,43.3,40.45,44.35}"
EXTRACT_URL="${OSM_EXTRACT_URL:-https://download.geofabrik.de/russia/south-fed-district-latest.osm.pbf}"

mkdir -p "${DATA_DIR}"

if [ ! -f "${SOURCE}" ]; then
  echo "[osm] downloading extract: ${EXTRACT_URL}"
  curl -fSL -C - --retry 3 --retry-delay 5 -o "${SOURCE}" "${EXTRACT_URL}"
else
  echo "[osm] source extract already present, skipping download"
fi

echo "[osm] clipping to bbox ${BBOX}"
docker run --rm -v "${DATA_DIR}:/data" stefda/osmium-tool \
  osmium extract -b "${BBOX}" /data/south-fed-district.osm.pbf -o /data/sochi.osm.pbf --overwrite

echo "[osm] ready: ${CLIPPED}"
ls -lh "${CLIPPED}"
