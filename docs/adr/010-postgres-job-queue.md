# ADR-010: Postgres-based job queue (pg-boss) when async is needed

- Status: Accepted (deferred implementation)
- Date: 2026-08-01
- Reversibility: easy

## Context

The pSEO pipeline (Phase 3) and background verification will need async job
processing. Adding Redis/RabbitMQ means another datastore to run and localize.

## Decision

When async work is required, use pg-boss (a job queue built on PostgreSQL) rather
than introducing a separate broker. This keeps the infrastructure to one datastore,
which also simplifies 152-FZ localization. Not implemented at Phase 0.

## Consequences

- One fewer piece of infra to operate and secure.
- If throughput ever outgrows Postgres queuing, we revisit - swapping the queue is
  localized behind a small interface, hence "easy".
