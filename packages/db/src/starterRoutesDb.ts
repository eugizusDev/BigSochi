import { sql } from 'drizzle-orm';
import type { Database } from './client';

// Row shape as it comes out of the DB. `mode` and `status` are validated by
// CHECK constraints at write time, so a row that reads is a row that is safe
// to hand to the router.
export type StarterRouteRow = {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly mode: 'foot' | 'bike' | 'car';
  readonly status: 'draft' | 'published';
  readonly position: number;
  readonly waypoints: readonly { readonly lng: number; readonly lat: number }[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

// Public /routes list - published only, ordered by admin-set position.
export async function listPublishedStarterRoutes(
  db: Database,
): Promise<StarterRouteRow[]> {
  const rows = (await db.execute(sql`
    select id, slug, title, summary, mode, status, position, waypoints,
           created_at, updated_at
    from starter_route
    where status = 'published'
    order by position asc, slug asc
  `)) as unknown as StarterRouteRow[];
  return rows;
}

// Admin list - everything, most recently touched first.
export async function listAllStarterRoutes(
  db: Database,
): Promise<StarterRouteRow[]> {
  const rows = (await db.execute(sql`
    select id, slug, title, summary, mode, status, position, waypoints,
           created_at, updated_at
    from starter_route
    order by updated_at desc
  `)) as unknown as StarterRouteRow[];
  return rows;
}

export async function findStarterRouteById(
  db: Database,
  id: string,
): Promise<StarterRouteRow | null> {
  const rows = (await db.execute(sql`
    select id, slug, title, summary, mode, status, position, waypoints,
           created_at, updated_at
    from starter_route
    where id = ${id}
    limit 1
  `)) as unknown as StarterRouteRow[];
  return rows[0] ?? null;
}

export type StarterRouteInput = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly mode: 'foot' | 'bike' | 'car';
  readonly status: 'draft' | 'published';
  readonly position: number;
  readonly waypoints: readonly { readonly lng: number; readonly lat: number }[];
};

export async function insertStarterRoute(
  db: Database,
  input: StarterRouteInput,
): Promise<string> {
  const rows = (await db.execute(sql`
    insert into starter_route (slug, title, summary, mode, status, position, waypoints)
    values (
      ${input.slug}, ${input.title}, ${input.summary},
      ${input.mode}, ${input.status}, ${input.position},
      ${JSON.stringify(input.waypoints)}::jsonb
    )
    returning id
  `)) as unknown as { id: string }[];
  const row = rows[0];
  if (!row) {
    throw new Error('insertStarterRoute returned no row');
  }
  return row.id;
}

export async function updateStarterRoute(
  db: Database,
  id: string,
  input: StarterRouteInput,
): Promise<void> {
  await db.execute(sql`
    update starter_route set
      slug = ${input.slug},
      title = ${input.title},
      summary = ${input.summary},
      mode = ${input.mode},
      status = ${input.status},
      position = ${input.position},
      waypoints = ${JSON.stringify(input.waypoints)}::jsonb
    where id = ${id}
  `);
}

export async function deleteStarterRoute(db: Database, id: string): Promise<void> {
  await db.execute(sql`delete from starter_route where id = ${id}`);
}

// Slim record for the picker inside the admin POI editor (id/slug/title/mode).
// We deliberately do NOT filter to `published` here: the admin who is editing
// a POI needs to see draft routes too (they may be preparing a launch where
// both the route and the POI go live in the same batch).
export type StarterRoutePick = {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly mode: 'foot' | 'bike' | 'car';
  readonly status: 'draft' | 'published';
};

export async function listStarterRoutePicks(db: Database): Promise<StarterRoutePick[]> {
  const rows = (await db.execute(sql`
    select id, slug, title, mode, status
    from starter_route
    order by status desc, position asc, title asc
  `)) as unknown as StarterRoutePick[];
  return rows;
}

// Public read: resolve a POI's `related_route_ids` into displayable route
// stubs. Missing ids are silently dropped - deleted routes leave stale ids
// behind (see 0005_poi_photos.sql), and a stale link must not 500 the page.
// Only PUBLISHED routes surface publicly; drafts stay hidden.
export type LinkedRoute = {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly mode: 'foot' | 'bike' | 'car';
};

export async function findPublishedRoutesByIds(
  db: Database,
  ids: readonly string[],
): Promise<LinkedRoute[]> {
  const unique = [...new Set(ids)].filter((s) => typeof s === 'string' && s.length > 0);
  if (unique.length === 0) return [];
  const rows = (await db.execute(sql`
    select id, slug, title, mode
    from starter_route
    where status = 'published' and id = any(${sql.param(unique)}::uuid[])
  `)) as unknown as LinkedRoute[];
  // Preserve the caller-provided order (the admin chose it deliberately).
  const byId = new Map(rows.map((r) => [r.id, r]));
  return unique.map((id) => byId.get(id)).filter((r): r is LinkedRoute => r !== undefined);
}
