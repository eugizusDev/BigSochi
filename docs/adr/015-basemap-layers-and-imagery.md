# ADR-015: Three basemaps, and where the imagery comes from

- Status: Accepted
- Date: 2026-08-01
- Reversibility: easy (code), costly (commercial imagery contract)

## Context

The self-hosted vector schematic reads as sterile next to a shaded topographic
map, and users asked for satellite imagery. But the offline story (ADR-005) is
built on one self-hosted PMTiles archive: raster imagery for a whole region is
orders of magnitude larger and cannot be bundled.

## Decision

Ship a basemap switcher with three layers, and be explicit about which one is
ours:

| Layer   | Source                                | Offline            | Licence position                                  |
| ------- | ------------------------------------- | ------------------ | ------------------------------------------------- |
| Схема   | our PMTiles + terrarium DEM hillshade | yes (DEM degrades) | OSM ODbL + Mapzen/AWS Open Data                   |
| Спутник | Esri World Imagery                    | no                 | **dev/demo only - needs a licence before launch** |
| Рельеф  | OpenTopoMap raster                    | no                 | CC-BY-SA, has a tile usage policy                 |

Hillshade uses the Terrarium DEM from AWS Open Data and sits BELOW a
semi-transparent landuse fill, so relief shows through the forest green.
Painted on top it washes the map to grey.

Only the schematic layer is offline-capable; the switcher disables the others
when the browser reports no network, and says why.

## Consequences

- The map is legible as terrain, which is the point for a mountain product.
- **Open commercial risk:** Esri World Imagery and OpenTopoMap are fine for
  development, not for a monetised product at scale. Before launch, either sign
  with a licensed provider (Maxar/Esri commercial, or a Russian imagery vendor
  which also helps under ADR-007) or drop the satellite layer. This must not be
  discovered at launch - it is tracked here deliberately.
- Third-party origins are now in the CSP (`BASEMAP_ORIGINS` in
  `packages/domain/src/basemaps.ts`). That registry is the single source shared
  by the styles and the CSP middleware; they silently break apart otherwise.
- Switching a basemap calls `setStyle`, which discards custom sources, so the
  route layers are re-applied on `styledata` without replaying the reveal.
