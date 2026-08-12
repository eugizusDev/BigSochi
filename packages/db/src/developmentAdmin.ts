import { sql } from 'drizzle-orm';
import type {
  Developer,
  DevelopmentStatus,
  DevelopmentWithDeveloper,
  DeveloperScale,
  GeoPrecision,
  Photo,
  PropertyClass,
  PropertyType,
  SochiDistrict,
} from '@bigsochi/domain';
import type { Database } from './client';
import {
  DEVELOPER_COLUMNS,
  DEVELOPMENT_COLUMNS,
  rowToDeveloper,
  rowToDevelopment,
} from './developments';

// Admin-side developer/development writes. developments.ts is the PUBLIC read
// layer (published only); this module is the authenticated editor's read/write
// layer (every status). Kept separate so a public import can never accidentally
// pull a mutation - the same split as catalog.ts vs poiAdmin.ts.

type Row = Record<string, unknown>;

const MAX_ROWS = 500;

// --- Developments -----------------------------------------------------------

// Most recently touched first so a work-in-progress stays at the top
// (updated_at is trigger-maintained, see migration 0006).
export async function listAllDevelopments(
  db: Database,
  limit = MAX_ROWS,
): Promise<DevelopmentWithDeveloper[]> {
  const rows = (await db.execute(sql`
    select ${DEVELOPMENT_COLUMNS}
    from development d
    join developer dev on dev.id = d.developer_id
    order by d.updated_at desc
    limit ${limit}
  `)) as unknown as Row[];
  return rows.map(rowToDevelopment);
}

export async function findDevelopmentById(
  db: Database,
  id: string,
): Promise<DevelopmentWithDeveloper | null> {
  const rows = (await db.execute(sql`
    select ${DEVELOPMENT_COLUMNS}
    from development d
    join developer dev on dev.id = d.developer_id
    where d.id = ${id}
    limit 1
  `)) as unknown as Row[];
  const row = rows[0];
  return row ? rowToDevelopment(row) : null;
}

// Coordinates arrive as separate lng/lat (what a form produces) rather than a
// GeoJSON Point, so the geometry is assembled in SQL - same shape as
// PoiWriteInput.
export type DevelopmentWriteInput = {
  readonly slug: string;
  readonly name: string;
  readonly developerId: string;
  readonly propertyClass: PropertyClass;
  readonly propertyType: PropertyType;
  readonly district: SochiDistrict;
  readonly locality: string | null;
  readonly address: string;
  readonly lng: number;
  readonly lat: number;
  readonly geoPrecision: GeoPrecision;
  readonly priceFromRub: number | null;
  readonly priceToRub: number | null;
  readonly pricePerM2FromRub: number | null;
  readonly areaMinM2: number | null;
  readonly areaMaxM2: number | null;
  readonly buildingsCount: number | null;
  readonly floorsMax: number | null;
  readonly unitsCount: number | null;
  readonly readinessPercent: number | null;
  readonly deadline: string | null;
  readonly isCompleted: boolean;
  readonly escrow214: boolean;
  readonly starRating: number | null;
  readonly hotelOperator: string | null;
  readonly expectedYieldPercent: number | null;
  readonly amenities: readonly string[];
  readonly description: string | null;
  readonly photos: readonly Photo[];
  readonly website: string | null;
  readonly salesPhone: string | null;
  readonly salesAddress: string | null;
  readonly dataNote: string | null;
  readonly status: DevelopmentStatus;
};

export async function insertDevelopment(
  db: Database,
  input: DevelopmentWriteInput,
): Promise<string> {
  const rows = (await db.execute(sql`
    insert into development (
      slug, name, developer_id, property_class, property_type, district, locality,
      address, geom, geo_precision, price_from_rub, price_to_rub, price_per_m2_from_rub,
      area_min_m2, area_max_m2, buildings_count, floors_max, units_count,
      readiness_percent, deadline, is_completed, escrow_214, star_rating,
      hotel_operator, expected_yield_percent, amenities, description, photos,
      website, sales_phone, sales_address, data_note, status, source
    ) values (
      ${input.slug}, ${input.name}, ${input.developerId}, ${input.propertyClass},
      ${input.propertyType}, ${input.district}, ${input.locality}, ${input.address},
      st_setsrid(st_makepoint(${input.lng}, ${input.lat}), 4326), ${input.geoPrecision},
      ${input.priceFromRub}, ${input.priceToRub}, ${input.pricePerM2FromRub},
      ${input.areaMinM2}, ${input.areaMaxM2}, ${input.buildingsCount},
      ${input.floorsMax}, ${input.unitsCount}, ${input.readinessPercent},
      ${input.deadline}, ${input.isCompleted}, ${input.escrow214}, ${input.starRating},
      ${input.hotelOperator}, ${input.expectedYieldPercent},
      ${JSON.stringify(input.amenities)}::jsonb, ${input.description},
      ${JSON.stringify(input.photos)}::jsonb, ${input.website},
      ${input.salesPhone}, ${input.salesAddress}, ${input.dataNote},
      ${input.status}, 'admin'
    )
    returning id
  `)) as unknown as { id: string }[];
  const row = rows[0];
  if (!row) {
    throw new Error('insertDevelopment returned no row');
  }
  return row.id;
}

export async function updateDevelopment(
  db: Database,
  id: string,
  input: DevelopmentWriteInput,
): Promise<void> {
  await db.execute(sql`
    update development set
      slug = ${input.slug},
      name = ${input.name},
      developer_id = ${input.developerId},
      property_class = ${input.propertyClass},
      property_type = ${input.propertyType},
      district = ${input.district},
      locality = ${input.locality},
      address = ${input.address},
      geom = st_setsrid(st_makepoint(${input.lng}, ${input.lat}), 4326),
      geo_precision = ${input.geoPrecision},
      price_from_rub = ${input.priceFromRub},
      price_to_rub = ${input.priceToRub},
      price_per_m2_from_rub = ${input.pricePerM2FromRub},
      area_min_m2 = ${input.areaMinM2},
      area_max_m2 = ${input.areaMaxM2},
      buildings_count = ${input.buildingsCount},
      floors_max = ${input.floorsMax},
      units_count = ${input.unitsCount},
      readiness_percent = ${input.readinessPercent},
      deadline = ${input.deadline},
      is_completed = ${input.isCompleted},
      escrow_214 = ${input.escrow214},
      star_rating = ${input.starRating},
      hotel_operator = ${input.hotelOperator},
      expected_yield_percent = ${input.expectedYieldPercent},
      amenities = ${JSON.stringify(input.amenities)}::jsonb,
      description = ${input.description},
      photos = ${JSON.stringify(input.photos)}::jsonb,
      website = ${input.website},
      sales_phone = ${input.salesPhone},
      sales_address = ${input.salesAddress},
      data_note = ${input.dataNote},
      status = ${input.status}
    where id = ${id}
  `);
}

export async function deleteDevelopment(db: Database, id: string): Promise<void> {
  await db.execute(sql`delete from development where id = ${id}`);
}

export type DevelopmentStatusCount = {
  readonly status: DevelopmentStatus;
  readonly count: number;
};

export async function countDevelopmentsByStatus(db: Database): Promise<DevelopmentStatusCount[]> {
  const rows = (await db.execute(sql`
    select status, count(*)::int as count from development group by status
  `)) as unknown as DevelopmentStatusCount[];
  return rows;
}

// --- Developers -------------------------------------------------------------

export async function listAllDevelopers(db: Database, limit = MAX_ROWS): Promise<Developer[]> {
  const rows = (await db.execute(sql`
    select ${DEVELOPER_COLUMNS}
    from developer
    order by updated_at desc
    limit ${limit}
  `)) as unknown as Row[];
  return rows.map(rowToDeveloper);
}

export async function findDeveloperById(db: Database, id: string): Promise<Developer | null> {
  const rows = (await db.execute(sql`
    select ${DEVELOPER_COLUMNS}
    from developer
    where id = ${id}
    limit 1
  `)) as unknown as Row[];
  const row = rows[0];
  return row ? rowToDeveloper(row) : null;
}

// Pick list for the development editor's developer select. Carries `status` so
// the editor can mark a draft company, and `projectCount` so the developer list
// can warn before a delete that would be blocked by the FK.
export type DeveloperPick = {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly projectCount: number;
};

export async function listDeveloperPicks(db: Database): Promise<DeveloperPick[]> {
  const rows = (await db.execute(sql`
    select dev.id, dev.name, dev.status,
           count(d.id)::int as "projectCount"
    from developer dev
    left join development d on d.developer_id = dev.id
    group by dev.id, dev.name, dev.status
    order by dev.name asc
    limit ${MAX_ROWS}
  `)) as unknown as DeveloperPick[];
  return rows;
}

export type DeveloperWriteInput = {
  readonly slug: string;
  readonly name: string;
  readonly legalName: string | null;
  readonly scale: DeveloperScale;
  readonly officeAddress: string | null;
  // Both null when the office has no known coordinate. A developer without a
  // pin is still a valid catalogue row; only a development needs coordinates.
  readonly lng: number | null;
  readonly lat: number | null;
  readonly geoPrecision: GeoPrecision | null;
  readonly phones: readonly string[];
  readonly email: string | null;
  readonly website: string | null;
  readonly projectsDelivered: number | null;
  readonly builtAreaM2: number | null;
  readonly experienceYears: number | null;
  readonly foundedYear: number | null;
  readonly erzRating: number | null;
  readonly description: string | null;
  readonly status: DevelopmentStatus;
};

// Nested sql fragment rather than a ternary on the whole statement: the office
// point is optional, and `null` must reach the geometry column as SQL NULL
// rather than as the string "null".
const officeGeomSql = (input: DeveloperWriteInput) =>
  input.lng !== null && input.lat !== null
    ? sql`st_setsrid(st_makepoint(${input.lng}, ${input.lat}), 4326)`
    : sql`null`;

export async function insertDeveloper(db: Database, input: DeveloperWriteInput): Promise<string> {
  const rows = (await db.execute(sql`
    insert into developer (
      slug, name, legal_name, scale, office_address, office_geom, geo_precision,
      phones, email, website, projects_delivered, built_area_m2,
      experience_years, founded_year, erz_rating, description, status, source
    ) values (
      ${input.slug}, ${input.name}, ${input.legalName}, ${input.scale},
      ${input.officeAddress}, ${officeGeomSql(input)}, ${input.geoPrecision},
      ${JSON.stringify(input.phones)}::jsonb, ${input.email}, ${input.website},
      ${input.projectsDelivered}, ${input.builtAreaM2}, ${input.experienceYears},
      ${input.foundedYear}, ${input.erzRating}, ${input.description},
      ${input.status}, 'admin'
    )
    returning id
  `)) as unknown as { id: string }[];
  const row = rows[0];
  if (!row) {
    throw new Error('insertDeveloper returned no row');
  }
  return row.id;
}

export async function updateDeveloper(
  db: Database,
  id: string,
  input: DeveloperWriteInput,
): Promise<void> {
  await db.execute(sql`
    update developer set
      slug = ${input.slug},
      name = ${input.name},
      legal_name = ${input.legalName},
      scale = ${input.scale},
      office_address = ${input.officeAddress},
      office_geom = ${officeGeomSql(input)},
      geo_precision = ${input.geoPrecision},
      phones = ${JSON.stringify(input.phones)}::jsonb,
      email = ${input.email},
      website = ${input.website},
      projects_delivered = ${input.projectsDelivered},
      built_area_m2 = ${input.builtAreaM2},
      experience_years = ${input.experienceYears},
      founded_year = ${input.foundedYear},
      erz_rating = ${input.erzRating},
      description = ${input.description},
      status = ${input.status}
    where id = ${id}
  `);
}

// Count first, delete second. The FK is ON DELETE RESTRICT, so deleting a
// company that still has projects raises a raw Postgres error; checking up
// front lets the action say "3 объекта" instead of leaking a constraint name.
export async function countDevelopmentsForDeveloper(
  db: Database,
  developerId: string,
): Promise<number> {
  const rows = (await db.execute(sql`
    select count(*)::int as n from development where developer_id = ${developerId}
  `)) as unknown as { n: number }[];
  return rows[0]?.n ?? 0;
}

export async function deleteDeveloper(db: Database, id: string): Promise<void> {
  await db.execute(sql`delete from developer where id = ${id}`);
}
