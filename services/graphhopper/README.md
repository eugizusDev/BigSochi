# GraphHopper service

Self-hosted routing engine for the traveler-core slice. Elevation is enabled
because accurate 3D profiles for Caucasus terrain are the product's killer feature.

## Build & run (via docker-compose)

```bash
docker compose -f infra/docker-compose.yml up -d graphhopper
```

First start downloads the OSM extract (South Federal District, ~hundreds of MB)
and builds the routing graph into the `graph-cache` volume. This is a one-time,
multi-minute step; later starts reuse the cache.

## Notes

- Pin `GH_VERSION` (build arg) to a real GraphHopper release. `config.yml` field
  names occasionally change across major versions - retune if you bump it.
- Override the extract with `OSM_EXTRACT_URL` (e.g. a smaller Krasnodar-only PBF).
- Health check: `GET http://localhost:8989/health`.
- Sample route: `GET http://localhost:8989/route?point=43.60,39.73&point=43.55,39.88&profile=foot&elevation=true&points_encoded=false`.

Deferred (Phase 6): Valhalla alongside GraphHopper for multimodal + GTFS transit.
