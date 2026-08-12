import { sql } from 'drizzle-orm';
import type { Database } from './client';

// Max characters we accept: long strings can degrade trigram performance and
// are never typed in a real search box.
const MAX_QUERY_LEN = 120;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 30;

export type PlaceResult = {
  readonly id: string;
  readonly name: string;
  readonly kind: string | null;
  // WGS84 point, pre-unpacked from PostGIS so callers need no spatial library.
  readonly lng: number;
  readonly lat: number;
  // Which table produced this row - lets the UI show a different icon for POIs.
  readonly source: 'poi' | 'place';
};

type Row = {
  id: unknown;
  name: unknown;
  kind: unknown;
  lng: unknown;
  lat: unknown;
  source: unknown;
};

function rowToResult(row: Row): PlaceResult {
  return {
    id: String(row.id),
    name: String(row.name),
    kind: row.kind != null ? String(row.kind) : null,
    lng: Number(row.lng),
    lat: Number(row.lat),
    source: row.source === 'poi' ? 'poi' : 'place',
  };
}

// Ranking rationale:
//   1. Exact case-insensitive prefix match (ilike 'q%') scores highest - a user
//      typing "Роза" expects Rosa Khutor first, not a fuzzy hit for "Розмарин".
//   2. Full trigram similarity (%) covers typos and mid-string matches.
//   lower() is safe for Cyrillic: Postgres's built-in lower() handles Unicode
//   case folding for all Slavic letters (tested against pg_catalog.pg_unicode_folds).
//
// The UNION keeps the POI table as the primary corpus even before OSM places are
// imported. Once the `place` table is populated the same query covers both.
//
// All SQL is here so that swapping the ORM (e.g. migrating from Drizzle to
// Postgres.js raw) touches only this file, not the route handler.
export async function searchPlaces(
  db: Database,
  rawQuery: string,
  limit: number = DEFAULT_LIMIT,
): Promise<PlaceResult[]> {
  const q = rawQuery.trim().slice(0, MAX_QUERY_LEN);
  // Short-circuit before touching the DB - also avoids a trigram index scan
  // with a 1-char prefix which would scan far more entries than needed.
  if (q.length < 2) {
    return [];
  }
  const safeLimit = Math.min(Math.max(limit, 1), MAX_LIMIT);
  const prefix = `${q}%`;

  // Separate score columns let ORDER BY rank without a CASE expression.
  // prefix_match = 1 sorts exact-prefix rows to the top regardless of trgm score.
  const rows = (await db.execute(sql`
    select id, name, kind, lng, lat, source
    from (
      -- POI corpus (always present)
      select
        id::text,
        name,
        category as kind,
        st_x(geom) as lng,
        st_y(geom) as lat,
        'poi' as source,
        (lower(name) like lower(${prefix}))::int as prefix_match,
        similarity(name, ${q})                   as score
      from poi
      where status = 'published'
        and (lower(name) like lower(${prefix}) or name % ${q})

      union all

      -- OSM-derived named places (table may be empty before ETL runs)
      select
        id::text,
        name,
        kind,
        st_x(geom) as lng,
        st_y(geom) as lat,
        'place' as source,
        (lower(name) like lower(${prefix}))::int as prefix_match,
        greatest(
          similarity(name, ${q}),
          coalesce(similarity(name_ru, ${q}), 0)
        ) as score
      from place
      where lower(name) like lower(${prefix})
         or name    % ${q}
         or name_ru % ${q}
    ) combined
    order by prefix_match desc, score desc
    limit ${safeLimit}
  `)) as unknown as Row[];

  return rows.map(rowToResult);
}
