# ADR-002: GraphHopper as the single routing engine for the MVP

- Status: Accepted
- Date: 2026-08-01
- Reversibility: easy

## Context

Three self-hosted engines were considered: OSRM (fast, but ~64GB+ RAM to serve and
weak multimodality), Valhalla (excellent multimodal/GTFS, low RAM), and GraphHopper
(best-in-class 3D elevation accuracy, custom profiles, CH for speed). Greater Sochi
is mountainous; accurate elevation profiles are the product's killer feature. The
MVP needs one engine, not two.

## Decision

Ship GraphHopper alone for Phase 0/1 (foot/bike/car with elevation enabled).
Defer Valhalla (multimodal city + GTFS transit) to Phase 6 behind
`FLAG_MULTIMODAL_ROUTING`.

## Consequences

- One service to operate; elevation is correct from day one.
- No public-transit routing until Valhalla is added later.
- The `@bigsochi/routing-client` package abstracts the engine, so adding Valhalla
  is additive, not a rewrite - hence "easy".
