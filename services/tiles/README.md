# Tiles service (PMTiles)

Serves a single `sochi.pmtiles` vector-tile archive and glyph PBF files for
MapLibre text rendering, all over HTTP range requests. The basis for PWA offline
maps via OPFS in Phase 1.

## One-time setup: glyph fonts (required for map labels)

MapLibre needs prebuilt SDF glyph PBF files to render any text. Run this once
before starting the tiles service:

```bash
bash services/tiles/prepare-glyphs.sh
```

This clones the `gh-pages` branch of `openmaptiles/fonts` (sparse checkout,
only the two fontstack directories we actually use) and places them under
`services/tiles/data/fonts/`. The Cyrillic range (U+0400-U+04FF) is included
in `Klokantech Noto Sans Regular` and is verified by the script before it exits.

Why this approach: the `gh-pages` branch ships prebuilt PBF directories with no
compilation required. Alternatives (fontnik, font-maker CLI) need C++ or
Emscripten toolchains that are not available in this Docker host environment.
The protomaps font set was ruled out because it omits the base Noto Sans Regular
TTF and therefore has a Cyrillic gap.

The script is idempotent: re-running it when fonts are already present exits
immediately without network access.

## Generate the tiles (one-time, heavy)

```bash
bash services/tiles/generate.sh
```

This downloads the OSM extract (shared shape with the GraphHopper service) and
runs Planetiler to produce `services/tiles/data/sochi.pmtiles`.

## Serve

```bash
docker compose -f infra/docker-compose.yml up -d tiles
# Tiles:  HEAD http://localhost:8080/sochi.pmtiles  -> 206 Partial Content
# Glyphs: GET  http://localhost:8080/fonts/Klokantech%20Noto%20Sans%20Regular/1024-1279.pbf -> 200
```

The nginx config serves `/fonts/` from `services/tiles/data/fonts/` with CORS
and a 24-hour cache header. MapLibre fetches only the 256-codepoint Unicode
blocks it needs for visible text, so network cost is small.

## Phase-0 note

The web app ships a background-only `public/map/style.json` so the map renders
before tiles exist. Phase 1 swaps in a PMTiles vector style + registers the
`pmtiles://` protocol in the map component.
