# ADR-009: Feature-flag deferral of heavy subsystems

- Status: Accepted
- Date: 2026-08-01
- Reversibility: easy

## Context

The whitepaper describes ~8 subsystems. Building them all now would blow the MVP
scope. We need an explicit, codified boundary between "foundation" and "features".

## Decision

A feature-flag registry in `packages/config` (`featureFlagsFromEnv`) gates deferred
subsystems: `FLAG_PSEO_PIPELINE`, `FLAG_B2B_CABINET`, `FLAG_MULTIMODAL_ROUTING`,
`FLAG_ROUTING_CACHE`. All default OFF at Phase 0. Later phases flip them on.

## Consequences

- Scope creep is visible and controlled; Phase 0 hard-stops at the skeleton.
- Flags must be cleaned up once a subsystem is permanently on (avoid flag debt).
