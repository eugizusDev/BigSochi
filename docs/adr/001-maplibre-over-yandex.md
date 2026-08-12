# ADR-001: MapLibre GL JS instead of Yandex Maps

- Status: Accepted
- Date: 2026-08-01
- Reversibility: costly

## Context

Yandex is the de-facto RU map standard, but its commercial license forbids storing
geocoding results in our own DB and forbids re-ranking search results - both are
core to our recommendation engine. Pricing scales punitively with DAU (base license
jumps to ~1.82M RUB/year at 100k DAU), and the free tier mandates Yandex logos and
disallows closed B2B areas / real-time tracking.

## Decision

Use MapLibre GL JS (open-source, WebGL vector tiles) with self-hosted tiles. Full
control of the minimalist style, no per-view royalties, and offline PWA capability.

## Consequences

- We own the tile pipeline (see ADR-005) and its ops cost.
- No licensing ceiling on growth; design is unconstrained.
- Migrating away later would touch every map surface - hence "costly".
