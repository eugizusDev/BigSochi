# ADR-004: Drizzle ORM instead of Prisma

- Status: Accepted
- Date: 2026-08-01
- Reversibility: costly

## Context

The data layer is geospatial. Prisma has no native PostGIS support - geometry
columns must be `Unsupported("geometry")` with raw SQL for every spatial op. Drizzle
ships a native `geometry` column type and lets spatial functions run through its
`sql` template.

## Decision

Use Drizzle ORM + Drizzle Kit. All spatial SQL (`ST_*`) is isolated in
`packages/db/src/geo.ts` so the rest of the codebase never touches raw geometry.

## Consequences

- Typed schema and queries; geometry is first-class.
- Geography-type support is still thin in Drizzle - we use `geometry(Point,4326)`
  plus `sql` helpers and cast to geography where earth-distance matters.
- The isolation in `geo.ts` means a future ORM swap touches one file.
