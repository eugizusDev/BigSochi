# ADR-006: Turborepo + pnpm (TS) and uv (Python) monorepo

- Status: Accepted
- Date: 2026-08-01
- Reversibility: costly

## Context

The stack is polyglot: TS for the app, Python for the data/LLM pipeline, plus
Dockerized routing/tile services. We want clean package boundaries and one place to
run tasks.

## Decision

Turborepo + pnpm workspaces orchestrate the TS apps/packages. The Python pipeline
lives in `services/pipeline`, managed by uv, integrated through Postgres (not a
shared runtime). Unified commands live in root `package.json` scripts (primary) and
an optional `justfile`. Internal TS packages export raw `src/*.ts` and are
transpiled by consumers (Next `transpilePackages`, vitest).

## Consequences

- Each language uses its native toolchain; no forced lowest common denominator.
- Package boundaries are enforced by workspace deps.
- Restructuring the repo later is disruptive - hence "costly".
