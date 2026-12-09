#!/usr/bin/env bash
set -euo pipefail

DATA_DIR=/gh/data
# Prefer the pre-clipped Sochi extract produced by infra/scripts/prepare-osm.sh.
# Building the graph from a full federal-district extract needs several GB of
# RAM; the clipped file builds in seconds. Fall back to downloading only if no
# prepared file was mounted.
CLIPPED="${DATA_DIR}/sochi.osm.pbf"
FALLBACK="${DATA_DIR}/region.osm.pbf"
EXTRACT_URL="${OSM_EXTRACT_URL:-https://download.geofabrik.de/russia/south-fed-district-latest.osm.pbf}"

mkdir -p "${DATA_DIR}"

CACHE_DIR=/gh/graph-cache
PREBUILD_ARCHIVE=/gh/prebuild/gh-cache.tar.gz

if [ ! -f "${CACHE_DIR}/properties" ] && [ -f "${PREBUILD_ARCHIVE}" ]; then
  echo "[graphhopper] seeding graph cache from ${PREBUILD_ARCHIVE}"
  mkdir -p "${CACHE_DIR}"
  tar -xzf "${PREBUILD_ARCHIVE}" -C "${CACHE_DIR}"
fi

if [ -f "${CLIPPED}" ]; then
  PBF="${CLIPPED}"
  echo "[graphhopper] using prepared extract: ${PBF}"
else
  PBF="${FALLBACK}"
  if [ ! -f "${PBF}" ]; then
    echo "[graphhopper] no prepared extract found; downloading ${EXTRACT_URL}"
    echo "[graphhopper] TIP: run infra/scripts/prepare-osm.sh first for a much smaller build"
    curl -fSL "${EXTRACT_URL}" -o "${PBF}"
  fi
fi

echo "[graphhopper] starting (graph cache is reused across restarts)"
exec java ${JAVA_OPTS:-} \
  -Ddw.graphhopper.datareader.file="${PBF}" \
  -Ddw.graphhopper.graph.location=/gh/graph-cache \
  -jar /gh/graphhopper-web.jar server /gh/config.yml
