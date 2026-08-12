#!/usr/bin/env bash
# Obtain prebuilt glyph PBF files for MapLibre and place them under
# services/tiles/data/fonts/{fontstack}/{range}.pbf.
#
# WHY prebuilt from openmaptiles/fonts gh-pages branch:
#   - The gh-pages branch ships ready-to-serve PBF directories; no compilation.
#   - "Klokantech Noto Sans Regular" covers Latin + Greek + Cyrillic in one set.
#     Range 1024-1279.pbf (U+0400-U+04FF) is confirmed present.
#   - Alternatives ruled out:
#       fontnik    - requires node-gyp C++ compile (painful on Windows/Docker)
#       font-maker - requires Emscripten + Boost + CMake
#       protomaps  - does NOT merge NotoSans-Regular.ttf; Cyrillic range missing
#
# Usage: bash services/tiles/prepare-glyphs.sh
# Idempotent: exits early if fonts are already in place.
set -euo pipefail

HERE="$(cd "$(dirname "$0")/../.." && pwd)"
FONTS_DIR="${HERE}/services/tiles/data/fonts"
SENTINEL="${FONTS_DIR}/Klokantech Noto Sans Regular/0-255.pbf"

# The two fontstack directories we actually need for the basemap style.
# "Klokantech Noto Sans Bold" is used for city-level labels.
NEEDED_STACKS=(
  "Klokantech Noto Sans Regular"
  "Klokantech Noto Sans Bold"
)

if [ -f "${SENTINEL}" ]; then
  echo "[glyphs] fonts already present at ${FONTS_DIR}, skipping"
  exit 0
fi

echo "[glyphs] cloning openmaptiles/fonts gh-pages (prebuilt PBF glyphs)"
echo "[glyphs] target: ${FONTS_DIR}"

# Clone only the needed fontstack directories via sparse-checkout to avoid
# pulling the entire ~120 MB repository into the source tree permanently.
# The clone lands in a temp directory and we copy only what we need.
TMPDIR_CLONE="$(mktemp -d)"
trap 'rm -rf "${TMPDIR_CLONE}"' EXIT

echo "[glyphs] sparse clone -> ${TMPDIR_CLONE}"
git clone \
  --branch gh-pages \
  --depth 1 \
  --filter=blob:none \
  --sparse \
  https://github.com/openmaptiles/fonts.git \
  "${TMPDIR_CLONE}"

# Enable sparse-checkout, then add only the directories we need.
# This avoids downloading every other fontstack (~50 families, ~80 MB extra).
#
# Run inside a subshell: a bare `cd` would change the working directory for the
# rest of the script, so any relative path added later would silently resolve
# against the temp clone instead of the repo.
SPARSE_ARGS=()
for STACK in "${NEEDED_STACKS[@]}"; do
  SPARSE_ARGS+=("${STACK}")
done
(
  cd "${TMPDIR_CLONE}"
  git sparse-checkout init --cone
  git sparse-checkout set "${SPARSE_ARGS[@]}"
)

mkdir -p "${FONTS_DIR}"

for STACK in "${NEEDED_STACKS[@]}"; do
  SRC="${TMPDIR_CLONE}/${STACK}"
  DST="${FONTS_DIR}/${STACK}"
  if [ ! -d "${SRC}" ]; then
    echo "[glyphs] ERROR: expected directory not found after sparse-checkout: ${SRC}" >&2
    exit 1
  fi
  echo "[glyphs] installing: ${STACK}"
  cp -r "${SRC}" "${DST}"
done

# Verify the Cyrillic range PBF is present (U+0400-U+04FF = range 1024-1279).
CYRILLIC="${FONTS_DIR}/Klokantech Noto Sans Regular/1024-1279.pbf"
if [ ! -f "${CYRILLIC}" ]; then
  echo "[glyphs] ERROR: Cyrillic range PBF missing after install: ${CYRILLIC}" >&2
  echo "[glyphs] The gh-pages branch may have changed layout. Check the repo." >&2
  exit 1
fi

echo "[glyphs] done. Installed fontstack directories:"
ls -1 "${FONTS_DIR}"
echo "[glyphs] Cyrillic range verified: ${CYRILLIC}"
