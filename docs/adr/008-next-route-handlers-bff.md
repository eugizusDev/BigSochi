# ADR-008: Next.js Route Handlers as the Phase-0 BFF

- Status: Accepted
- Date: 2026-08-01
- Reversibility: easy

## Context

The platform will eventually need a standalone API (mobile PWA, B2B cabinet, IaaS
consumers). But at Phase 0 the only consumer is the web app, and a separate API
process adds deployment + CORS overhead against the "validate fast" intent.

## Decision

Phase 0 exposes a thin BFF via Next.js App Router Route Handlers
(`apps/web/app/api/**/route.ts`) that delegate to `packages/domain` + `packages/db`.
A dedicated `apps/api` (Hono) is extracted in Phase 5 when non-web consumers appear.

## Consequences

- Fewer moving parts now; faster iteration.
- Because business logic lives in shared packages, extracting a standalone service
  later is mechanical - hence "easy".
