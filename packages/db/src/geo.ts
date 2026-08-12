import { sql } from 'drizzle-orm';
import { poiSchema, type Poi, type Bounds } from '@bigsochi/domain';
import type { Database } from './client';

type Row = Record<string, unknown>;

// Duck-typed instead of `instanceof Date` on purpose: rows cross a module
// realm boundary under Next.js, where `instanceof` yields false for a genuine
// Date. The old code then fell back to String(date), producing a locale string
// ("Sat Aug 01 2026 ... GMT+0300") that fails zod's .datetime() - which
// silently emptied the whole POI list.
const isDateLike = (v: unknown): v is Date =>
  typeof v === 'object' && v !== null && typeof (v as Date).getTime === 'function';

// Exported so sibling row mappers (developments.ts) reuse the same realm-safe
// conversion rather than re-deriving it and re-introducing the locale-string bug
// described above.
export function toIsoString(value: unknown): string {
  if (isDateLike(value)) {
    return value.toISOString();
  }
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) {
    throw new TypeError(`Cannot convert database timestamp to ISO string: ${String(value)}`);
  }
  return parsed.toISOString();
}

// Map a raw DB row (geom already ST_AsGeoJSON-encoded) into a validated domain
// Poi. Pure and exported so it can be unit-tested without a database.
export function rowToPoi(row: Row): Poi {
  const rawGeom = row.geom;
  const location: unknown = typeof rawGeom === 'string' ? JSON.parse(rawGeom) : rawGeom;
  return poiSchema.parse({
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    location,
    elevationM: row.elevation_m ?? null,
    description: row.description ?? null,
    factualAttrs: row.factual_attrs ?? {},
    photos: row.photos ?? [],
    relatedRouteIds: row.related_route_ids ?? [],
    tier: row.tier ?? 'standard',
    status: row.status,
    source: row.source ?? null,
    createdAt: toIsoString(row.created_at),
  });
}

// Spatial reads are isolated here: swapping the ORM only touches this file.
export async function findPoisInBounds(db: Database, b: Bounds, limit = 200): Promise<Poi[]> {
  const rows = (await db.execute(sql`
    select id, slug, name, category, st_asgeojson(geom) as geom,
           elevation_m, description, factual_attrs, photos, related_route_ids, tier, status, source, created_at
    from poi
    where status = 'published'
      and geom && st_makeenvelope(${b.minLng}, ${b.minLat}, ${b.maxLng}, ${b.maxLat}, 4326)
    order by created_at desc
    limit ${limit}
  `)) as unknown as Row[];
  return rows.map(rowToPoi);
}

export async function countPois(db: Database): Promise<number> {
  const rows = (await db.execute(sql`select count(*)::int as n from poi`)) as unknown as {
    n: number;
  }[];
  return rows[0]?.n ?? 0;
}
