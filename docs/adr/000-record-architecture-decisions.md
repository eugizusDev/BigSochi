# ADR-000: Record architecture decisions

- Status: Accepted
- Date: 2026-08-01
- Reversibility: easy

## Context

BigSochi is a multi-subsystem platform built over many sessions. Decisions need a
durable "why" that a diff cannot convey.

## Decision

Record every significant architectural decision as a short Markdown ADR in
`docs/adr/NNN-title.md` using this template (Context / Decision / Consequences +
a reversibility tag). ADRs are append-only; superseded ones are marked, not deleted.

## Consequences

- New contributors can reconstruct intent without archaeology.
- One more lightweight step per structural decision.
