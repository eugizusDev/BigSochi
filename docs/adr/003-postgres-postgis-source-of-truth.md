# ADR-003: PostgreSQL + PostGIS as the single source of truth

- Status: Accepted
- Date: 2026-08-01
- Reversibility: costly

## Context

We need spatial types (points, linestrings), spatial indexes (GIST), and a durable
store shared between the TS app and the Python pipeline. A single relational store
also keeps the integration surface small.

## Decision

PostgreSQL 16 with the PostGIS 3.4 extension is the source of truth. The TS app and
the Python pipeline both read/write it; there is no separate app-to-pipeline runtime
channel at Phase 0. Async work (later) uses a Postgres-based queue (ADR-010).

## Consequences

- One datastore to run, back up, and localize (152-FZ, ADR-007).
- Spatial queries are native (`ST_DWithin`, `ST_MakeEnvelope`, ...).
- Schema changes go through migrations only (no raw-SQL drift).
