# Roadmap

Foundation first, then the eight subsystems layered on. Heavy infra is deferred
behind feature flags (ADR-009).

| Phase    | Scope                                                                                                                        | Flag                      |
| -------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 0 (this) | Foundation: monorepo, docker-compose infra, DB schema + migrations, typed packages, CI, ADRs, C4 docs, seed ETL, smoke tests | -                         |
| 1        | Traveler-core slice: map renders POIs, route builder (GraphHopper), POI cards, PWA offline (PMTiles/OPFS)                    | -                         |
| 2        | POI catalog depth + GEO layer: Schema.org, `factual_attrs`, admin ETL, "Hidden Gems"                                         | -                         |
| 3        | pSEO pipeline: Python LLM content gen, ISR pages, drip-indexed sitemaps                                                      | `FLAG_PSEO_PIPELINE`      |
| 4        | UGC + GPS verification + consent flows: reviews, E-E-A-T                                                                     | -                         |
| 5        | B2B cabinet + Promoted Listings + CRM-lite (extract `apps/api` / Hono)                                                       | `FLAG_B2B_CABINET`        |
| 6        | Multimodal routing (Valhalla + GTFS), AR, collaboration                                                                      | `FLAG_MULTIMODAL_ROUTING` |

Parallelizable once the Phase-0 schema is fixed: the pSEO pipeline (Python) can
proceed alongside the traveler-core frontend; the GEO layer alongside the catalog.

## Definition of done for Phase 0

`docker compose up` + `pnpm dev` run; migrations apply; `pnpm test` + `pytest` are
green; the smoke test reaches every service - with zero product features.
