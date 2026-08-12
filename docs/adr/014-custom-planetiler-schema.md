# ADR-014: Own Planetiler schema and a clipped OSM extract

- Status: Accepted
- Date: 2026-08-01
- Reversibility: easy

## Context

Two problems surfaced while bringing the tile and routing pipelines up locally.

1. The Geofabrik South-Federal-District extract is ~297 MB. Building a GraphHopper
   graph or running Planetiler over it needs several GB of RAM. The available Docker
   host had 3.8 GB total, and the original compose asked GraphHopper for `-Xmx4g` -
   more than the whole engine had.
2. Planetiler's stock OpenMapTiles profile additionally downloads `lake_centerline`,
   `water-polygons` and `natural_earth` (~1.6 GB) from GitHub and third parties. Those
   downloads timed out repeatedly, and each failure aborted tile generation.

## Decision

- Clip once, consume twice. `infra/scripts/prepare-osm.sh` downloads the regional
  extract a single time and clips it to the Greater Sochi bbox
  (`38.9,43.3,40.4,44.1`, matching `SOCHI_BOUNDS` in `packages/domain`). Result:
  ~17 MB. Both GraphHopper and Planetiler read that same file.
- Replace the OpenMapTiles profile with our own `services/tiles/schema.yml`
  (Planetiler `custom` mode) covering water, waterway, landuse, transportation,
  building and place. Everything is derived from our own extract, so tile generation
  needs no third-party downloads.

## Consequences

- Measured: graph of 89,600 nodes / 108,111 edges builds in seconds with `-Xmx1g`;
  `sochi.pmtiles` is 12.7 MB and generates in ~43 s. Both fit a small VM.
- Tile generation is reproducible and works offline after the one-time extract fetch,
  removing a fragile dependency on GitHub availability.
- We own the map's cartography; layer ids in the schema and in
  `packages/ui/src/basemapStyle.ts` must be kept in sync.
- Labels are absent until glyphs are self-hosted (Phase 1) - required anyway for the
  offline PWA.
- Widening beyond Greater Sochi means re-running the clip with a larger bbox and
  re-checking memory limits.
