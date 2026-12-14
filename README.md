# BigSochi

B2B2C tourism hub for Greater Sochi - minimalist interactive map, unique route
building, verified reviews, programmatic-SEO content, and a B2B cabinet for local
business.

The public [planner](https://sochi.domavoice.ru/plan),
[travel journal](https://sochi.domavoice.ru/blog) and
[flight game](https://sochi.domavoice.ru/polet/) share route links and terrain
data. The [standalone flight build](infra/shared/README.md#flight-build) uses
WebGPU with a WebGL 2 fallback. Explore a 400 km radius around Sochi, start
anywhere on the flight map, or follow one of eight routes. Fly six manual
trials, collect feathers on the daily flight and share a photo with a
replayable start. See [controls and coverage](docs/flight.md). The separate
[public snapshot](infra/shared/README.md#public-release) also supports road trips.

## Prerequisites

- Node 20+ and pnpm 9 (`corepack enable`)
- Docker (for Postgres/PostGIS, GraphHopper, tiles)
- uv + Python 3.13 (for the pipeline)

## Quickstart

```bash
pnpm install                          # TS deps
uv sync --directory services/pipeline # Python deps
cp .env.example .env                  # then edit if needed

bash infra/scripts/prepare-osm.sh     # one-time: fetch + clip OSM data (see below)
bash services/tiles/generate.sh       # one-time: build sochi.pmtiles (~43 s)

pnpm infra:up                         # postgres + graphhopper + tiles + pipeline
pnpm db:migrate                       # apply drizzle/0000_init.sql
pnpm etl:seed                         # seed 11 real Sochi POIs into PostGIS
pnpm seed:developments                # seed the "застройщики" map layer (see below)
pnpm dev                              # http://localhost:3000 (webpack)
pnpm smoke                            # check every service is reachable
```

On a memory-constrained machine (<= 8 GB) prefer the lower-footprint dev loop and
apply the WSL cap first - both are in the memory runbook:

```bash
pnpm --filter @bigsochi/web dev:turbo # Turbopack: no webpack cache to OOM on
```

> **Dev server dying with `Array buffer allocation failed`?** That is a
> whole-machine RAM budget problem, not a code bug. The one-page fix (cap the
> WSL2 VM, use Turbopack, never `next build` with the stack up) is in
> [docs/operations/local-memory.md](docs/operations/local-memory.md).

### Full-stack Docker (local)

To boot the entire stack (`web` + `migrate` + `postgres` + `graphhopper` + `tiles`)
in Docker without running `pnpm dev` on the host, layer
`infra/docker-compose.local.yml` over the base compose file:

```bash
docker compose -f infra/docker-compose.yml -f infra/docker-compose.local.yml build
docker compose -f infra/docker-compose.yml -f infra/docker-compose.local.yml up -d
# -> http://localhost:3000
```

### Pre-seeded databases & geo-data

The repository includes the pre-seeded datasets so a fresh clone starts with
populated catalogues, vector tiles, and a pre-built routing graph:

| Path                                     | Contents                                                                                                                                                    |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `infra/db/dumps/bigsochi.sql.gz`         | PostGIS dump (2,598 POIs, 119 routes, 13 articles, 16 developers, 27 developments) — auto-restored on empty `pgdata` via `infra/db/init/02-restore-dump.sh` |
| `infra/data/osm/sochi.osm.pbf`           | Clipped Greater Sochi OSM extract + `sochi-poi.geojson` / `.osm.pbf`                                                                                        |
| `infra/data/graphhopper/gh-cache.tar.gz` | Pre-built GraphHopper routing graph & SRTM elevation cache — auto-extracted on empty `gh-cache`                                                             |
| `services/tiles/data/`                   | `sochi.pmtiles` vector archive + MapLibre glyph fonts                                                                                                       |

To restore the database dump manually into an already-running Postgres instance:

```bash
bash infra/scripts/restore-db.sh
```

### The one-time data prep

`prepare-osm.sh` downloads the South-Federal-District extract (~297 MB) **once** and
clips it to the Greater Sochi bbox, yielding `infra/data/osm/sochi.osm.pbf` (~17 MB).
Both GraphHopper and the tile builder read that same file, which is what keeps the
routing graph and tile generation inside a small machine's memory (ADR-014).

Measured on a 3.8 GB Docker host: routing graph 89,600 nodes builds in seconds with
`-Xmx1g`; `sochi.pmtiles` is 12.7 MB.

### The developments ("застройщики") layer

A second, independent map layer: 16 developers and 27 new-build projects with
prices, classes, delivery dates and 214-ФЗ escrow status. Lives at
[/developments](http://localhost:3000/developments) and is available as an
opt-in toggle on the planner.

The research ships addresses, not coordinates, so refreshing it is two steps:

```bash
node scripts/geocode-developments.mjs   # data/developments.source.json -> *.geocoded.json
pnpm seed:developments                  # upserts on slug, idempotent
```

`data/developments.source.json` is the hand-auditable source of truth; the
`.geocoded.json` sidecar is **generated** (Nominatim/OSM) and must not be edited
by hand. Every record records whether its pin is building-level or street-level,
and the UI says so. Design rationale: [ADR-017](docs/adr/017-developments-layer.md).

## Quality gates

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm format:check
uv run --directory services/pipeline ruff check .
uv run --directory services/pipeline pytest
```

## Structure

| Path                      | Purpose                                                            |
| ------------------------- | ------------------------------------------------------------------ |
| `apps/web`                | Next.js 15 App Router: PWA map shell + BFF Route Handlers          |
| `packages/domain`         | Pure TS: `Result<E,T>`, zod entities (POI, Route, Consent, Review) |
| `packages/db`             | Drizzle schema, isolated PostGIS queries, cascade anonymization    |
| `packages/routing-client` | Typed GraphHopper client                                           |
| `packages/config`         | env validation + feature flags                                     |
| `packages/ui`             | Shared React: `CityMap` (MapLibre), `PoiCard`                      |
| `services/graphhopper`    | Routing engine container (elevation on)                            |
| `services/tiles`          | PMTiles generation + static host                                   |
| `services/pipeline`       | Python 3.13 ETL/pSEO (Phase 0: seed only)                          |
| `infra`                   | docker-compose + PostGIS bootstrap                                 |
| `docs`                    | ADRs, C4 diagrams, contracts, roadmap                              |

## Documentation

- Deployment: [docs/deployment.md](docs/deployment.md), REG.RU runbook (RU):
  [docs/deployment-regru.md](docs/deployment-regru.md)
- Architecture: [docs/architecture/](docs/architecture/)
- Decisions: [docs/adr/](docs/adr/)
- Roadmap: [docs/roadmap.md](docs/roadmap.md)
- Design system & motion (RU): [docs/design/](docs/design/)
- Competitive benchmarks (RU): [docs/benchmarks.md](docs/benchmarks.md)
