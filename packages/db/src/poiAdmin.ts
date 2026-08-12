import { sql } from 'drizzle-orm';
import type {
  PoiCategory,
  PoiTier,
  PoiStatus,
  FactualAttrs,
  Photo,
  Poi,
} from '@bigsochi/domain';
import type { Database } from './client';
import { rowToPoi } from './geo';

// Admin-side POI writes. catalog.ts is the PUBLIC read layer (published only);
// this module is the authenticated editor's read/write layer (every status).
// Kept separate so a public import can never accidentally pull a mutation.

type Row = Record<string, unknown>;

const ADMIN_SELECT = sql`
  id, slug, name, category, st_asgeojson(geom) as geom,
  elevation_m, description, factual_attrs, photos, related_route_ids, tier, status, source, created_at
`;

// The editor list wants EVERY poi - drafts and archived included - most recently
// touched first so a work-in-progress stays at the top (updated_at is trigger
// maintained, added in migration 0004).
export async function listAllPois(db: Database, limit = 500): Promise<Poi[]> {
  const rows = (await db.execute(sql`
    select ${ADMIN_SELECT}
    from poi
    order by updated_at desc
    limit ${limit}
  `)) as unknown as Row[];
  return rows.map(rowToPoi);
}

export async function findPoiById(db: Database, id: string): Promise<Poi | null> {
  const rows = (await db.execute(sql`
    select ${ADMIN_SELECT}
    from poi
    where id = ${id}
    limit 1
  `)) as unknown as Row[];
  const row = rows[0];
  return row ? rowToPoi(row) : null;
}

// Coordinates arrive as separate lng/lat (what a form and a map click produce)
// rather than a GeoJSON Point, so the geometry is assembled in SQL. factualAttrs
// is carried through verbatim: the basic editor does not touch it, but an update
// must not silently wipe structured facts the pipeline set.
export type PoiWriteInput = {
  readonly slug: string;
  readonly name: string;
  readonly category: PoiCategory;
  readonly description: string | null;
  readonly tier: PoiTier;
  readonly status: PoiStatus;
  readonly elevationM: number | null;
  readonly lng: number;
  readonly lat: number;
  readonly factualAttrs: FactualAttrs;
  readonly photos: readonly Photo[];
  readonly relatedRouteIds: readonly string[];
};

export async function insertPoi(db: Database, input: PoiWriteInput): Promise<string> {
  const rows = (await db.execute(sql`
    insert into poi (slug, name, category, description, tier, status, elevation_m, geom, factual_attrs, photos, related_route_ids, source)
    values (
      ${input.slug}, ${input.name}, ${input.category}, ${input.description},
      ${input.tier}, ${input.status}, ${input.elevationM},
      st_setsrid(st_makepoint(${input.lng}, ${input.lat}), 4326),
      ${JSON.stringify(input.factualAttrs)}::jsonb,
      ${JSON.stringify(input.photos)}::jsonb,
      ${JSON.stringify(input.relatedRouteIds)}::jsonb, 'admin'
    )
    returning id
  `)) as unknown as { id: string }[];
  const row = rows[0];
  if (!row) {
    throw new Error('insertPoi returned no row');
  }
  return row.id;
}

export async function updatePoi(db: Database, id: string, input: PoiWriteInput): Promise<void> {
  await db.execute(sql`
    update poi set
      slug = ${input.slug},
      name = ${input.name},
      category = ${input.category},
      description = ${input.description},
      tier = ${input.tier},
      status = ${input.status},
      elevation_m = ${input.elevationM},
      geom = st_setsrid(st_makepoint(${input.lng}, ${input.lat}), 4326),
      factual_attrs = ${JSON.stringify(input.factualAttrs)}::jsonb,
      photos = ${JSON.stringify(input.photos)}::jsonb,
      related_route_ids = ${JSON.stringify(input.relatedRouteIds)}::jsonb
    where id = ${id}
  `);
}

export async function deletePoi(db: Database, id: string): Promise<void> {
  await db.execute(sql`delete from poi where id = ${id}`);
}

// Small dashboard counter: how many POIs exist per status.
export type PoiStatusCount = { readonly status: PoiStatus; readonly count: number };
export async function countPoisByStatus(db: Database): Promise<PoiStatusCount[]> {
  const rows = (await db.execute(sql`
    select status, count(*)::int as count from poi group by status
  `)) as unknown as { status: PoiStatus; count: number }[];
  return rows;
}
