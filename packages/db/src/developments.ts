import { sql } from 'drizzle-orm';
import {
  developerSchema,
  developmentWithDeveloperSchema,
  type Developer,
  type DevelopmentWithDeveloper,
  type PropertyClass,
  type SochiDistrict,
} from '@bigsochi/domain';
import { toIsoString } from './geo';
import type { Database } from './client';

type Row = Record<string, unknown>;

// The whole published set is ~30 rows, so the map layer loads all of it in one
// query. The cap exists so a future import cannot turn that into an unbounded
// scan without someone noticing.
const MAX_PAGE = 200;

// Every column the domain schema needs, with geom encoded as GeoJSON.
//
// NOTE the double-quoted aliases. `db.execute` returns rows keyed by the SQL
// column name verbatim - it does NOT camel-case them the way the query-builder
// API does. Without the quotes, `price_from_rub` would arrive under that key,
// the mapper below would read undefined, and zod would coerce a real price to
// null. Quoting makes the row shape match the domain field names exactly.
export const DEVELOPMENT_COLUMNS = sql`
  d.id, d.slug, d.name,
  d.developer_id           as "developerId",
  d.property_class         as "propertyClass",
  d.property_type          as "propertyType",
  d.district, d.locality, d.address,
  st_asgeojson(d.geom)     as geom,
  d.geo_precision          as "geoPrecision",
  d.price_from_rub         as "priceFromRub",
  d.price_to_rub           as "priceToRub",
  d.price_per_m2_from_rub  as "pricePerM2FromRub",
  d.area_min_m2            as "areaMinM2",
  d.area_max_m2            as "areaMaxM2",
  d.buildings_count        as "buildingsCount",
  d.floors_max             as "floorsMax",
  d.units_count            as "unitsCount",
  d.readiness_percent      as "readinessPercent",
  d.deadline,
  d.is_completed           as "isCompleted",
  d.escrow_214             as "escrow214",
  d.star_rating            as "starRating",
  d.hotel_operator         as "hotelOperator",
  d.expected_yield_percent as "expectedYieldPercent",
  d.amenities, d.description, d.photos, d.website,
  d.sales_phone            as "salesPhone",
  d.sales_address          as "salesAddress",
  d.data_note              as "dataNote",
  d.status, d.source,
  d.created_at             as "createdAt",
  dev.name                 as "developerName",
  dev.slug                 as "developerSlug",
  dev.scale                as "developerScale"
`;

// Catalogue ordering: cheapest entry price first so the list reads as a ladder,
// with unpriced rows ("По запросу") last rather than sorting as zero.
const DEVELOPMENT_ORDER = sql`
  order by d.price_from_rub asc nulls last, d.name asc
`;

// bigint columns arrive as strings from postgres.js when the value exceeds the
// int4 range, and as numbers otherwise. Normalising here keeps that driver
// detail out of the domain, where a string price would fail zod's .int().
function toIntOrNull(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

// Pure and exported so it can be unit-tested without a database.
export function rowToDevelopment(row: Row): DevelopmentWithDeveloper {
  const rawGeom = row.geom;
  const location: unknown = typeof rawGeom === 'string' ? JSON.parse(rawGeom) : rawGeom;
  return developmentWithDeveloperSchema.parse({
    id: row.id,
    slug: row.slug,
    name: row.name,
    developerId: row.developerId,
    propertyClass: row.propertyClass,
    propertyType: row.propertyType,
    district: row.district,
    locality: row.locality ?? null,
    address: row.address,
    location,
    geoPrecision: row.geoPrecision ?? 'street',
    priceFromRub: toIntOrNull(row.priceFromRub),
    priceToRub: toIntOrNull(row.priceToRub),
    pricePerM2FromRub: toIntOrNull(row.pricePerM2FromRub),
    areaMinM2: toNumberOrNull(row.areaMinM2),
    areaMaxM2: toNumberOrNull(row.areaMaxM2),
    buildingsCount: toIntOrNull(row.buildingsCount),
    floorsMax: toIntOrNull(row.floorsMax),
    unitsCount: toIntOrNull(row.unitsCount),
    readinessPercent: toIntOrNull(row.readinessPercent),
    deadline: row.deadline ?? null,
    isCompleted: row.isCompleted ?? false,
    escrow214: row.escrow214 ?? false,
    starRating: toIntOrNull(row.starRating),
    hotelOperator: row.hotelOperator ?? null,
    expectedYieldPercent: toNumberOrNull(row.expectedYieldPercent),
    amenities: row.amenities ?? [],
    description: row.description ?? null,
    photos: row.photos ?? [],
    website: row.website ?? null,
    salesPhone: row.salesPhone ?? null,
    salesAddress: row.salesAddress ?? null,
    dataNote: row.dataNote ?? null,
    status: row.status,
    source: row.source ?? null,
    createdAt: toIsoString(row.createdAt),
    developerName: row.developerName,
    developerSlug: row.developerSlug,
    developerScale: row.developerScale,
  });
}

export function rowToDeveloper(row: Row): Developer {
  const rawGeom = row.officeGeom;
  const officeLocation: unknown =
    typeof rawGeom === 'string' ? JSON.parse(rawGeom) : (rawGeom ?? null);
  return developerSchema.parse({
    id: row.id,
    slug: row.slug,
    name: row.name,
    legalName: row.legalName ?? null,
    scale: row.scale,
    officeAddress: row.officeAddress ?? null,
    officeLocation,
    geoPrecision: row.geoPrecision ?? null,
    phones: row.phones ?? [],
    email: row.email ?? null,
    website: row.website ?? null,
    projectsDelivered: toIntOrNull(row.projectsDelivered),
    builtAreaM2: toNumberOrNull(row.builtAreaM2),
    experienceYears: toIntOrNull(row.experienceYears),
    foundedYear: toIntOrNull(row.foundedYear),
    erzRating: toNumberOrNull(row.erzRating),
    description: row.description ?? null,
    status: row.status,
    source: row.source ?? null,
    createdAt: toIsoString(row.createdAt),
  });
}

export const DEVELOPER_COLUMNS = sql`
  id, slug, name,
  legal_name              as "legalName",
  scale,
  office_address          as "officeAddress",
  st_asgeojson(office_geom) as "officeGeom",
  geo_precision           as "geoPrecision",
  phones, email, website,
  projects_delivered      as "projectsDelivered",
  built_area_m2           as "builtAreaM2",
  experience_years        as "experienceYears",
  founded_year            as "foundedYear",
  erz_rating              as "erzRating",
  description, status, source,
  created_at              as "createdAt"
`;

// Powers the map layer: the entire published set, joined to its developers.
export async function listPublishedDevelopments(
  db: Database,
  limit = MAX_PAGE,
): Promise<DevelopmentWithDeveloper[]> {
  const rows = (await db.execute(sql`
    select ${DEVELOPMENT_COLUMNS}
    from development d
    join developer dev on dev.id = d.developer_id
    where d.status = 'published'
    ${DEVELOPMENT_ORDER}
    limit ${Math.min(Math.max(1, limit), MAX_PAGE)}
  `)) as unknown as Row[];
  return rows.map(rowToDevelopment);
}

export async function findDevelopmentBySlug(
  db: Database,
  slug: string,
): Promise<DevelopmentWithDeveloper | null> {
  const trimmed = slug.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const rows = (await db.execute(sql`
    select ${DEVELOPMENT_COLUMNS}
    from development d
    join developer dev on dev.id = d.developer_id
    where d.status = 'published' and d.slug = ${trimmed}
    limit 1
  `)) as unknown as Row[];
  const row = rows[0];
  return row ? rowToDevelopment(row) : null;
}

export async function listDevelopmentsByDeveloper(
  db: Database,
  developerSlug: string,
): Promise<DevelopmentWithDeveloper[]> {
  const trimmed = developerSlug.trim();
  if (trimmed.length === 0) {
    return [];
  }
  const rows = (await db.execute(sql`
    select ${DEVELOPMENT_COLUMNS}
    from development d
    join developer dev on dev.id = d.developer_id
    where d.status = 'published' and dev.slug = ${trimmed}
    ${DEVELOPMENT_ORDER}
    limit ${MAX_PAGE}
  `)) as unknown as Row[];
  return rows.map(rowToDevelopment);
}

export async function listPublishedDevelopers(db: Database): Promise<Developer[]> {
  const rows = (await db.execute(sql`
    select ${DEVELOPER_COLUMNS}
    from developer
    where status = 'published'
    order by name asc
    limit ${MAX_PAGE}
  `)) as unknown as Row[];
  return rows.map(rowToDeveloper);
}

export async function findDeveloperBySlug(db: Database, slug: string): Promise<Developer | null> {
  const trimmed = slug.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const rows = (await db.execute(sql`
    select ${DEVELOPER_COLUMNS}
    from developer
    where status = 'published' and slug = ${trimmed}
    limit 1
  `)) as unknown as Row[];
  const row = rows[0];
  return row ? rowToDeveloper(row) : null;
}

export type DevelopmentStats = {
  readonly total: number;
  readonly developers: number;
  readonly escrowShare: number;
  readonly priceFromMinRub: number | null;
  readonly byClass: ReadonlyArray<{
    readonly propertyClass: PropertyClass;
    readonly count: number;
  }>;
  readonly byDistrict: ReadonlyArray<{ readonly district: SochiDistrict; readonly count: number }>;
};

// One round trip for every headline figure the catalogue prints. Bundled
// deliberately: these numbers sit next to each other in the copy, so they must
// come from the same snapshot or the page can contradict itself.
export async function loadDevelopmentStats(db: Database): Promise<DevelopmentStats> {
  const [totals, byClass, byDistrict] = await Promise.all([
    db.execute(sql`
      select
        count(*)::int                                   as total,
        count(distinct d.developer_id)::int             as developers,
        count(*) filter (where d.escrow_214)::int       as escrowed,
        min(d.price_from_rub)                           as "priceFromMinRub"
      from development d
      where d.status = 'published'
    `) as unknown as Promise<
      { total: number; developers: number; escrowed: number; priceFromMinRub: unknown }[]
    >,
    db.execute(sql`
      select property_class as "propertyClass", count(*)::int as count
      from development
      where status = 'published'
      group by property_class
    `) as unknown as Promise<{ propertyClass: PropertyClass; count: number }[]>,
    db.execute(sql`
      select district, count(*)::int as count
      from development
      where status = 'published'
      group by district
      order by count desc
    `) as unknown as Promise<{ district: SochiDistrict; count: number }[]>,
  ]);

  const row = totals[0];
  const total = row?.total ?? 0;
  return {
    total,
    developers: row?.developers ?? 0,
    escrowShare: total > 0 ? (row?.escrowed ?? 0) / total : 0,
    priceFromMinRub: toIntOrNull(row?.priceFromMinRub),
    byClass,
    byDistrict,
  };
}
