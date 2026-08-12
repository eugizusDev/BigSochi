# ADR-005: PMTiles + MapLibre for tiles and offline

- Status: Accepted
- Date: 2026-08-01
- Reversibility: easy

## Context

Self-hosted vector tiles need a delivery format. PMTiles is a single-file archive
served from any static host over HTTP range requests - no tile server process. For
offline (critical in mountains with no cellular coverage), the
`@makina-corpus/maplibre-offline-pmtiles` plugin stores tiles in OPFS with
near-native performance; glyphs/sprites are hosted locally and cached by the PWA
service worker.

## Decision

Generate `sochi.pmtiles` with Planetiler and serve it statically (nginx). Phase 1
adds the PMTiles vector style and OPFS offline caching. Phase 0 ships a
background-only style so the map renders before tiles exist.

## Consequences

- No tile-server process to operate; trivial CDN story later.
- Offline is region-scoped (user downloads a "Krasnaya Polyana" pack), not the
  whole region, to bound mobile cache size.
