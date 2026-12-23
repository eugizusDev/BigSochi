import { sql } from 'drizzle-orm';
import { rowToPoi } from './geo';
import type { Database } from './client';
import type { Poi, PoiCategory } from '@bigsochi/domain';

type Row = Record<string, unknown>;

// A page must never be able to ask for an unbounded scan of the catalogue.
const MAX_PAGE = 200;

const SELECT_COLUMNS = sql`
  id, slug, name, category, st_asgeojson(geom) as geom,
  elevation_m, description, factual_attrs, photos, related_route_ids, tier, status, source, created_at
`;

// Ordering rationale, shared by every catalogue listing: editorial tier first
// (anchors are the places a visitor is looking for, gems are what we want to
// surface), then elevation as a stable, meaningful tiebreaker.
const CATALOG_ORDER = sql`
  order by case tier when 'anchor' then 0 when 'gem' then 1 else 2 end,
           elevation_m desc nulls last,
           name asc, id asc
`;

export type CategoryCount = {
  readonly category: PoiCategory;
  readonly count: number;
};

// Powers the "browse places" index: one landing page per category, sized by how
// much content actually backs it.
export async function countPoisByCategory(db: Database): Promise<CategoryCount[]> {
  const rows = (await db.execute(sql`
    select category, count(*)::int as count
    from poi
    where status = 'published'
    group by category
    order by count desc
  `)) as unknown as { category: PoiCategory; count: number }[];
  return rows.map((r) => ({ category: r.category, count: r.count }));
}

export async function findPoisByCategory(
  db: Database,
  category: PoiCategory,
  limit: number,
  offset = 0,
): Promise<Poi[]> {
  if (limit <= 0) {
    return [];
  }
  const safeLimit = Math.min(limit, MAX_PAGE);
  const rows = (await db.execute(sql`
    select ${SELECT_COLUMNS}
    from poi
    where status = 'published' and category = ${category}
    ${CATALOG_ORDER}
    limit ${safeLimit} offset ${Math.max(0, offset)}
  `)) as unknown as Row[];
  return rows.map(rowToPoi);
}

// Curated shortlist for the landing page and route pages: the places worth
// leading with rather than an arbitrary slice of 2500 rows.
export async function findFeaturedPois(db: Database, limit: number): Promise<Poi[]> {
  if (limit <= 0) {
    return [];
  }
  const safeLimit = Math.min(limit, MAX_PAGE);
  const rows = (await db.execute(sql`
    select ${SELECT_COLUMNS}
    from poi
    where status = 'published' and tier in ('anchor', 'gem')
    ${CATALOG_ORDER}
    limit ${safeLimit}
  `)) as unknown as Row[];
  return rows.map(rowToPoi);
}

export type CatalogStats = {
  readonly total: number;
  readonly gems: number;
  // null when no published row carries an elevation.
  readonly maxElevationM: number | null;
};

// One round trip for every headline number the landing page prints. Bundled on
// purpose: these figures are quoted next to each other, so they must come from
// the same snapshot or the copy can contradict itself.
export async function loadCatalogStats(db: Database): Promise<CatalogStats> {
  const rows = (await db.execute(sql`
    select
      count(*)::int as total,
      count(*) filter (where tier = 'gem')::int as gems,
      max(elevation_m)::int as max_elevation_m
    from poi
    where status = 'published'
  `)) as unknown as { total: number; gems: number; max_elevation_m: number | null }[];
  const row = rows[0];
  return {
    total: row?.total ?? 0,
    gems: row?.gems ?? 0,
    maxElevationM: row?.max_elevation_m ?? null,
  };
}

// Batch sibling of findPoiBySlug. Editorial content references places by slug;
// resolving them one query at a time would be an N+1 on every article render.
// Returns only the slugs that exist - a missing slug is a normal outcome (the
// article may name a place the catalogue does not carry), so callers decide
// what to do about it rather than getting an error.
export async function findPoisBySlugs(
  db: Database,
  slugs: readonly string[],
): Promise<Poi[]> {
  const unique = [...new Set(slugs.map((s) => s.trim()).filter((s) => s.length > 0))];
  if (unique.length === 0) {
    return [];
  }
  // sql.param is REQUIRED: drizzle expands a bare array in a template into a
  // comma-separated parameter LIST, which renders `= any(::text[])` for an
  // empty array and is a syntax error. Same trap as findGemsNearRoute.
  const wanted = sql.param(unique.slice(0, MAX_PAGE));
  const rows = (await db.execute(sql`
    select ${SELECT_COLUMNS}
    from poi
    where status = 'published' and slug = any(${wanted}::text[])
  `)) as unknown as Row[];
  return rows.map(rowToPoi);
}

export async function findPoiBySlug(db: Database, slug: string): Promise<Poi | null> {
  const trimmed = slug.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const rows = (await db.execute(sql`
    select ${SELECT_COLUMNS}
    from poi
    where status = 'published' and slug = ${trimmed}
    limit 1
  `)) as unknown as Row[];
  const row = rows[0];
  return row ? rowToPoi(row) : null;
}
