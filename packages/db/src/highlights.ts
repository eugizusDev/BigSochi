import { sql } from 'drizzle-orm';
import { rowToPoi } from './geo';
import type { Database } from './client';
import type { LineString, Poi } from '@bigsochi/domain';

// ST_DWithin processes at most this many candidates. Without a cap a single
// route query over a large radius could return thousands of rows and swamp
// the detour-scoring loop in the API layer (O(n * waypoints)).
const MAX_LIMIT = 50;

type Row = Record<string, unknown>;

// Validate inputs that can be checked without a round-trip to the database.
// Returns true when the query would always produce an empty result.
export function isEmptyInputGuard(route: LineString, radiusM: number, limit: number): boolean {
  return route.coordinates.length < 2 || radiusM <= 0 || limit <= 0;
}

// Find gems (tier='gem', status='published') within radiusM metres of a route
// LineString, ordered by distance to the line ascending, excluding any POI ids
// already on the route. Returns at most min(limit, MAX_LIMIT) results.
//
// Geography cast rationale: ST_DWithin on ::geography measures true ellipsoidal
// metres rather than degree-based distances. Without the cast, radiusM would be
// treated as degrees, making a 500 m radius behave like ~45 km near Sochi's
// latitude. The partial GIST index on geography is created in 0003_gem_index.sql.
//
// SRID 4326 must be set explicitly on ST_GeomFromGeoJSON because GeoJSON carries
// no SRID metadata. Without it PostGIS defaults to SRID 0, and the ::geography
// cast then rejects the geometry with "only SRID 4326 is accepted".
export async function findGemsNearRoute(
  db: Database,
  route: LineString,
  radiusM: number,
  limit: number,
  excludePoiIds: readonly string[],
): Promise<Poi[]> {
  if (isEmptyInputGuard(route, radiusM, limit)) {
    return [];
  }

  const safeLimit = Math.min(limit, MAX_LIMIT);
  const routeJson = JSON.stringify(route);
  // sql.param is REQUIRED here: drizzle expands a bare array in a template into
  // a comma-separated parameter LIST, so an empty array renders nothing and
  // produces `all(::uuid[])` - a syntax error. sql.param binds the array as a
  // single value, which postgres.js sends as a real Postgres array.
  //
  // With the array bound, `x != all('{}')` is TRUE for every row (all() over an
  // empty set), so the empty-exclusion case needs no separate query - unlike
  // `NOT IN ()`, which is invalid SQL.
  const excluded = sql.param([...excludePoiIds]);

  // The route geography is bound once via a CTE. Note this is readability, not
  // a performance fix: ST_GeomFromGeoJSON and ST_SetSRID are IMMUTABLE, so
  // Postgres already folds the constant subexpression at plan time rather than
  // re-parsing the JSON per row.
  const rows = (await db.execute(sql`
    with route_geog as (
      select st_setsrid(st_geomfromgeojson(${routeJson}), 4326)::geography as g
    )
    select p.id, p.slug, p.name, p.category, st_asgeojson(p.geom) as geom,
           p.elevation_m, p.description, p.factual_attrs, p.tier, p.status,
           p.source, p.created_at
    from poi p, route_geog r
    where p.tier = 'gem'
      and p.status = 'published'
      and p.id != all(${excluded}::uuid[])

      and st_dwithin(p.geom::geography, r.g, ${radiusM})
    order by st_distance(p.geom::geography, r.g) asc
    limit ${safeLimit}
  `)) as unknown as Row[];
  return rows.map(rowToPoi);
}
