# TS <-> Python contracts

The TS app and the Python pipeline share no runtime. They agree on data through
two contracts, both anchored on the POI shape.

## 1. The POI field contract

Single source of intent: the zod schemas in `packages/domain` (`newPoiSchema`,
`poiSchema`). Python mirrors them with pydantic in `services/pipeline/pipeline/models.py`
(`NewPoi`). When a field changes, update both and this doc.

| Field                        | TS (zod)             | Python (pydantic)                | Notes                                                                        |
| ---------------------------- | -------------------- | -------------------------------- | ---------------------------------------------------------------------------- |
| slug                         | string               | str                              | unique                                                                       |
| name                         | string               | str                              | display name (may be non-ASCII data)                                         |
| category                     | enum                 | Literal                          | same 11 values                                                               |
| location / lng+lat           | Point [lng,lat]      | lng, lat floats                  | TS carries GeoJSON; Python carries scalars, DB stores `geometry(Point,4326)` |
| elevationM / elevation_m     | number \| null       | float \| None                    |                                                                              |
| factualAttrs / factual_attrs | record of primitives | dict[str, str\|int\|float\|bool] | GEO facts; no `any`                                                          |
| status                       | enum                 | Literal                          | draft/published/archived                                                     |

## 2. The integration channel

Postgres is the channel. The pipeline writes POIs (`upsert_pois`, keyed on slug,
`ST_SetSRID(ST_MakePoint(lng,lat),4326)`); the BFF reads them
(`findPoisInBounds`, geometry returned as GeoJSON via `ST_AsGeoJSON`). No queue at
Phase 0; async arrives via pg-boss (ADR-010) when the pSEO pipeline scales.

## 3. Routing contract

Browser -> BFF (`POST /api/routing`) -> `@bigsochi/routing-client` -> GraphHopper.
The engine is never called from the browser. GraphHopper elevation triplets
`[lng,lat,ele]` are split into a 2D `LineString` plus an elevation profile
(`ElevationSample[]`: cumulative `distanceM`, `elevationM`, and `progress` 0..1 -
the same parameter as MapLibre's line-progress, per docs/design/02). ascend/descend
become `ascentM`/`descentM`; `time` (ms) becomes `durationS`. `no_route` maps to
HTTP 404, engine faults to 502.
