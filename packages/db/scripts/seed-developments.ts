// Seeds the developer and development tables from the curated research dataset
// plus its geocoded sidecar.
//
//   node scripts/geocode-developments.mjs        # once, produces the sidecar
//   pnpm --filter @bigsochi/db exec tsx scripts/seed-developments.ts
//
// Idempotent: upserts on `slug`, so a re-run after editing the source file
// updates rows in place rather than duplicating them.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import postgres from 'postgres';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = join(HERE, '..', '..', '..', 'data');

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://bigsochi:bigsochi@localhost:5432/bigsochi';

const SOURCE_ATTRIBUTION = 'research:Застройщики и новостройки Большого Сочи (2026-08)';

type Geo = {
  readonly lng?: number;
  readonly lat?: number;
  readonly precision: 'exact' | 'street' | 'failed';
};

type GeoRecord = { readonly slug: string; readonly geo: Geo };

type SourceDeveloper = {
  slug: string;
  name: string;
  legalName?: string;
  scale: string;
  officeAddress?: string;
  phones?: string[];
  email?: string;
  website?: string;
  projectsDelivered?: number;
  builtAreaM2?: number;
  experienceYears?: number;
  foundedYear?: number;
  erzRating?: number;
  description?: string;
};

type SourceDevelopment = {
  slug: string;
  name: string;
  developerSlug: string;
  propertyClass: string;
  propertyType: string;
  district: string;
  locality?: string;
  address: string;
  priceFromMln?: number;
  priceToMln?: number;
  pricePerM2From?: number;
  areaMinM2?: number;
  areaMaxM2?: number;
  buildingsCount?: number;
  floorsMax?: number;
  unitsCount?: number;
  readinessPercent?: number;
  deadline?: string;
  completed?: boolean;
  escrow214?: boolean;
  starRating?: number;
  hotelOperator?: string;
  expectedYieldPercent?: number;
  amenities?: string[];
  description?: string;
  website?: string;
  salesPhone?: string;
  salesAddress?: string;
  dataNote?: string;
};

// Millions of rubles -> whole rubles. Math.round is REQUIRED, not defensive:
// 6.6 * 1_000_000 evaluates to 6600000.000000001 in IEEE-754, and passing that
// to a bigint column throws. Rounding lands it back on the integer the source
// actually meant.
const mlnToRub = (mln: number | undefined): number | null =>
  mln === undefined ? null : Math.round(mln * 1_000_000);

const indexGeo = (records: readonly GeoRecord[]): Map<string, Geo> =>
  new Map(records.map((r) => [r.slug, r.geo]));

async function main(): Promise<void> {
  const source = JSON.parse(await readFile(join(DATA, 'developments.source.json'), 'utf8')) as {
    developers: SourceDeveloper[];
    developments: SourceDevelopment[];
  };
  const geocoded = JSON.parse(await readFile(join(DATA, 'developments.geocoded.json'), 'utf8')) as {
    developers: GeoRecord[];
    developments: GeoRecord[];
  };

  const developerGeo = indexGeo(geocoded.developers);
  const developmentGeo = indexGeo(geocoded.developments);

  const sql = postgres(DATABASE_URL, { max: 1 });
  const skipped: string[] = [];

  try {
    console.log(`[seed] developers: ${source.developers.length}`);
    // slug -> id, so developments can resolve their FK without a second query
    // per row.
    const developerIds = new Map<string, string>();

    for (const dev of source.developers) {
      const geo = developerGeo.get(dev.slug);
      const hasPoint = geo !== undefined && geo.precision !== 'failed';
      // An office that never geocoded still belongs in the catalogue - it just
      // loses its pin. Only a development without coordinates is unusable.
      const point = hasPoint
        ? sql`st_setsrid(st_makepoint(${geo.lng!}, ${geo.lat!}), 4326)`
        : sql`null`;

      const rows = await sql<{ id: string }[]>`
        insert into developer (
          slug, name, legal_name, scale, office_address, office_geom, geo_precision,
          phones, email, website, projects_delivered, built_area_m2,
          experience_years, founded_year, erz_rating, description, status, source
        ) values (
          ${dev.slug}, ${dev.name}, ${dev.legalName ?? null}, ${dev.scale},
          ${dev.officeAddress ?? null}, ${point}, ${hasPoint ? geo.precision : null},
          ${sql.json((dev.phones ?? []) as unknown as postgres.JSONValue)},
          ${dev.email ?? null}, ${dev.website ?? null},
          ${dev.projectsDelivered ?? null}, ${dev.builtAreaM2 ?? null},
          ${dev.experienceYears ?? null}, ${dev.foundedYear ?? null},
          ${dev.erzRating ?? null}, ${dev.description ?? null},
          'published', ${SOURCE_ATTRIBUTION}
        )
        on conflict (slug) do update set
          name = excluded.name,
          legal_name = excluded.legal_name,
          scale = excluded.scale,
          office_address = excluded.office_address,
          office_geom = excluded.office_geom,
          geo_precision = excluded.geo_precision,
          phones = excluded.phones,
          email = excluded.email,
          website = excluded.website,
          projects_delivered = excluded.projects_delivered,
          built_area_m2 = excluded.built_area_m2,
          experience_years = excluded.experience_years,
          founded_year = excluded.founded_year,
          erz_rating = excluded.erz_rating,
          description = excluded.description,
          status = excluded.status,
          source = excluded.source
        returning id
      `;
      const id = rows[0]?.id;
      if (!id) {
        throw new Error(`developer upsert returned no id for ${dev.slug}`);
      }
      developerIds.set(dev.slug, id);
      console.log(`  + ${dev.slug}${hasPoint ? '' : ' (no office pin)'}`);
    }

    console.log(`[seed] developments: ${source.developments.length}`);
    for (const d of source.developments) {
      const geo = developmentGeo.get(d.slug);
      if (!geo || geo.precision === 'failed') {
        // A development is a point on a map. Without coordinates there is
        // nothing to draw, and inventing one would be worse than omitting it.
        skipped.push(`${d.slug} (no coordinates)`);
        continue;
      }
      const developerId = developerIds.get(d.developerSlug);
      if (!developerId) {
        skipped.push(`${d.slug} (unknown developer "${d.developerSlug}")`);
        continue;
      }

      await sql`
        insert into development (
          slug, name, developer_id, property_class, property_type, district, locality,
          address, geom, geo_precision, price_from_rub, price_to_rub, price_per_m2_from_rub,
          area_min_m2, area_max_m2, buildings_count, floors_max, units_count,
          readiness_percent, deadline, is_completed, escrow_214, star_rating,
          hotel_operator, expected_yield_percent, amenities, description, website,
          sales_phone, sales_address, data_note, status, source
        ) values (
          ${d.slug}, ${d.name}, ${developerId}, ${d.propertyClass}, ${d.propertyType},
          ${d.district}, ${d.locality ?? null}, ${d.address},
          st_setsrid(st_makepoint(${geo.lng!}, ${geo.lat!}), 4326), ${geo.precision},
          ${mlnToRub(d.priceFromMln)}, ${mlnToRub(d.priceToMln)},
          ${d.pricePerM2From ?? null},
          ${d.areaMinM2 ?? null}, ${d.areaMaxM2 ?? null},
          ${d.buildingsCount ?? null}, ${d.floorsMax ?? null}, ${d.unitsCount ?? null},
          ${d.readinessPercent ?? null}, ${d.deadline ?? null},
          ${d.completed ?? false}, ${d.escrow214 ?? false}, ${d.starRating ?? null},
          ${d.hotelOperator ?? null}, ${d.expectedYieldPercent ?? null},
          ${sql.json((d.amenities ?? []) as unknown as postgres.JSONValue)},
          ${d.description ?? null}, ${d.website ?? null},
          ${d.salesPhone ?? null}, ${d.salesAddress ?? null}, ${d.dataNote ?? null},
          'published', ${SOURCE_ATTRIBUTION}
        )
        on conflict (slug) do update set
          name = excluded.name,
          developer_id = excluded.developer_id,
          property_class = excluded.property_class,
          property_type = excluded.property_type,
          district = excluded.district,
          locality = excluded.locality,
          address = excluded.address,
          geom = excluded.geom,
          geo_precision = excluded.geo_precision,
          price_from_rub = excluded.price_from_rub,
          price_to_rub = excluded.price_to_rub,
          price_per_m2_from_rub = excluded.price_per_m2_from_rub,
          area_min_m2 = excluded.area_min_m2,
          area_max_m2 = excluded.area_max_m2,
          buildings_count = excluded.buildings_count,
          floors_max = excluded.floors_max,
          units_count = excluded.units_count,
          readiness_percent = excluded.readiness_percent,
          deadline = excluded.deadline,
          is_completed = excluded.is_completed,
          escrow_214 = excluded.escrow_214,
          star_rating = excluded.star_rating,
          hotel_operator = excluded.hotel_operator,
          expected_yield_percent = excluded.expected_yield_percent,
          amenities = excluded.amenities,
          description = excluded.description,
          website = excluded.website,
          sales_phone = excluded.sales_phone,
          sales_address = excluded.sales_address,
          data_note = excluded.data_note,
          status = excluded.status,
          source = excluded.source
      `;
      console.log(`  + ${d.slug} [${d.propertyClass}] ${geo.precision}`);
    }

    if (skipped.length > 0) {
      console.warn(`\n[seed] skipped ${skipped.length}:`);
      for (const s of skipped) {
        console.warn(`  - ${s}`);
      }
    }
    console.log('\n[seed] done');
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
