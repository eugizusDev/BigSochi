// Load the scraped komoot highlights into the `poi` catalogue table.
//
// Dry run by default; pass --apply to write. The catalogue already holds 2 500+
// OSM-derived POIs, so the interesting problem here is NOT insertion - it is
// deciding which of the 75 highlights are genuinely new.
//
// Dedup rule: an existing POI within DEDUP_RADIUS_M whose category is
// compatible counts as the same place, and the highlight is skipped. Category
// compatibility is required because proximity alone is badly misleading in a
// dense catalogue - the OSM node nearest to "Prometheus Statue" is a restaurant
// 4 m away, and nearest to "Fisht Shelter" is a climbers' memorial. Distance
// says duplicate; category says otherwise, and category is right.
//
// Run: node scripts/ingest-komoot-pois.mjs           (dry run, prints a plan)
//      node scripts/ingest-komoot-pois.mjs --apply   (writes)

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
// Resolved through the workspace package that owns the dependency rather than
// added to the root manifest: `postgres` is packages/db's concern, and a
// one-off maintenance script should not widen the root dependency surface to
// borrow it. pnpm links the real package here, so this path is stable.
import postgres from '../packages/db/node_modules/postgres/src/index.js';
import { poiNameRu, poiCategoryFromKomoot } from './lib/sochi-ru.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const HIGHLIGHTS = join(ROOT, 'data/scraped/sochi/parsed/komoot-highlights.geojson');

const APPLY = process.argv.includes('--apply');
const DEDUP_RADIUS_M = 150;

const CONNECTION =
  process.env.DATABASE_URL ?? 'postgres://bigsochi:bigsochi@localhost:5432/bigsochi';

// Categories that describe the same KIND of thing. A waterfall node and a
// viewpoint node a few metres apart are usually the viewpoint OVER that
// waterfall, i.e. the same destination for a visitor - so they are treated as
// interchangeable. A restaurant is never the same place as a monument.
const COMPATIBLE = [
  new Set(['waterfall', 'viewpoint']),
  new Set(['museum']),
  new Set(['cave']),
  new Set(['beach']),
  new Set(['park', 'trail']),
  new Set(['resort']),
];

function categoriesMatch(a, b) {
  if (a === b) return true;
  return COMPATIBLE.some((group) => group.has(a) && group.has(b));
}

// Cyrillic -> latin, matching the transliteration already used by the existing
// slugs in this table (muzey-istorii-..., zhelannyy).
const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

function slugify(name) {
  const lower = name.toLowerCase();
  let out = '';
  for (const ch of lower) {
    if (TRANSLIT[ch] !== undefined) out += TRANSLIT[ch];
    else if (/[a-z0-9]/.test(ch)) out += ch;
    else out += '-';
  }
  return out.replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'poi';
}

/** Metres between two WGS84 points. Only used for batch self-dedup, where the
 *  distances are small enough that the spherical approximation is exact enough. */
function haversineM(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// A name that describes a KIND of thing rather than naming one. Komoot's
// contributors label plenty of waypoints this way, and the resulting rows are
// legitimate geography but indistinguishable from each other in a list.
const GENERIC_PATTERNS = [
  /^Водопад в Сочинском нацпарке$/,
  /^Начало тропы/,
  /^Вид на горы/,
  /^Вид на скалы/,
  /^Родник$/,
  /^Пещера$/,
  /^Деревянный подвесной мост$/,
  /^Подвесной мост(,| на)/,
  /^Деревянный мост/,
  /^Лесной ручей/,
  /^Карьер/,
  /^Водопад с купелью/,
  /^Водопад в каньоне$/,
  /^Купель в /,
  /^Последний водопад/,
  /^Смотровая площадка на \d/,
  // An 1 900 km2 protected area is not a point of interest. Komoot pins it at
  // whichever trail entrance a route crossed, so it arrives several times at
  // unrelated coordinates under one name.
  /^Сочинский национальный парк$/,
];

function isGeneric(nameRu) {
  return GENERIC_PATTERNS.some((re) => re.test(nameRu));
}

/** Factual, data-derived Russian description. Deliberately NOT komoot's prose:
 *  their descriptions are user-generated content under their terms, while a
 *  sentence assembled from coordinates, elevation and route counts is ours. */
function describe(nameRu, category, elevationM, routeCount) {
  const kind = {
    waterfall: 'Водопад',
    viewpoint: 'Смотровая точка',
    cave: 'Пещера',
    beach: 'Пляж',
    trail: 'Тропа',
    park: 'Природная территория',
    museum: 'Достопримечательность',
    resort: 'Курорт',
    other: 'Точка на маршруте',
  }[category] ?? 'Точка на маршруте';

  const parts = [elevationM !== null ? `${kind} на высоте ${Math.round(elevationM)} м` : kind];
  if (routeCount > 0) {
    // Russian requires the adjective to agree with the noun's number too, so a
    // fixed "пешеходных" produces "на 1 пешеходных маршруте" - visibly broken
    // grammar. Prepositional case: 1 -> singular, everything else -> plural.
    const phrase =
      routeCount === 1 ? 'пешеходном маршруте' : 'пешеходных маршрутах';
    parts.push(`точка на ${routeCount} ${phrase}`);
  }
  return `${parts.join('; ')}.`;
}

const sql = postgres(CONNECTION, { max: 4 });

try {
  const geo = JSON.parse(readFileSync(HIGHLIGHTS, 'utf8'));
  console.log(`Loaded ${geo.features.length} highlights`);
  console.log(`Mode: ${APPLY ? 'APPLY (writing)' : 'DRY RUN (no writes)'}\n`);

  const plan = { insert: [], skipDuplicate: [], skipNoName: [], skipSelfDup: [] };
  const usedSlugs = new Set();
  // Accepted rows so far, for de-duplicating the batch against ITSELF. Komoot
  // carries the same feature under two labels in places - "Fisht Minor Glacier"
  // and "Maly Fishtinsky Glacier" are one glacier 100 m apart - and both
  // restore to the same Russian name, so without this they both land.
  const accepted = [];

  for (const f of geo.features) {
    const p = f.properties;
    const [lng, lat, alt] = f.geometry.coordinates;

    if (!p.name) {
      plan.skipNoName.push(p.id);
      continue;
    }

    const nameRu = poiNameRu(p.name);
    const category = poiCategoryFromKomoot(p.category, nameRu);

    const near = await sql`
      select name, category,
             st_distance(geom::geography,
                         st_setsrid(st_makepoint(${lng}, ${lat}), 4326)::geography) as dist
      from poi
      where st_dwithin(geom::geography,
                       st_setsrid(st_makepoint(${lng}, ${lat}), 4326)::geography,
                       ${DEDUP_RADIUS_M})
      order by dist
    `;

    const dup = near.find((n) => categoriesMatch(category, n.category));
    if (dup) {
      plan.skipDuplicate.push({
        name: p.name,
        nameRu,
        existing: dup.name,
        dist: Math.round(Number(dup.dist)),
      });
      continue;
    }

    // Same restored name already accepted within a kilometre: one feature that
    // komoot lists twice, not two features.
    const selfDup = accepted.find(
      (a) => a.name === nameRu && haversineM(a.lat, a.lng, lat, lng) < 1000,
    );
    if (selfDup) {
      plan.skipSelfDup.push({ nameRu, other: p.name });
      continue;
    }

    // Slug uniqueness: the table has a unique index on slug, and the existing
    // rows already use the -2/-4/-19 collision convention.
    let slug = slugify(nameRu);
    if (usedSlugs.has(slug)) {
      let n = 2;
      while (usedSlugs.has(`${slug}-${n}`)) n += 1;
      slug = `${slug}-${n}`;
    }
    usedSlugs.add(slug);

    const elevationM = typeof alt === 'number' && alt !== 0 ? alt : null;
    const generic = isGeneric(nameRu);
    const row = {
      slug,
      name: nameRu,
      nameEn: p.name,
      category,
      lng,
      lat,
      elevationM,
      generic,
      description: describe(nameRu, category, elevationM, p.route_count ?? 0),
      factualAttrs: {
        komoot_highlight_id: String(p.id),
        komoot_category: p.category ?? 'unknown',
        route_count: p.route_count ?? 0,
        name_en: p.name,
      },
      // Always `standard`. Deriving `gem` from route frequency is backwards:
      // a waypoint on thirteen routes is POPULAR, and `gem` is reserved for the
      // deliberately promoted lesser-known place - the exact opposite signal.
      // Promotion to gem is an editorial decision and stays manual.
      tier: 'standard',
      // An unnamed feature ("Родник", "Водопад в Сочинском нацпарке") is real
      // data but not catalogue-grade: published, it puts a dozen identically
      // labelled pins on the public map. Stored as draft so it is available to
      // editors and to route enrichment without polluting the public view.
      status: generic ? 'draft' : 'published',
    };
    accepted.push(row);
    plan.insert.push(row);
  }

  const pub = plan.insert.filter((r) => r.status === 'published');
  const draft = plan.insert.filter((r) => r.status === 'draft');
  console.log(
    `Plan: insert ${plan.insert.length} (${pub.length} published, ${draft.length} draft), ` +
      `skip-duplicate ${plan.skipDuplicate.length}, self-dup ${plan.skipSelfDup.length}\n`,
  );

  console.log('--- WOULD INSERT: published (named places) ---');
  for (const r of pub) {
    console.log(
      `  ${r.name.padEnd(42)} ${r.category.padEnd(10)} ${r.tier.padEnd(8)} ` +
        `${r.elevationM !== null ? Math.round(r.elevationM) + 'm' : '-'}`,
    );
  }

  console.log('\n--- WOULD INSERT: draft (generic labels, kept off the public map) ---');
  for (const r of draft) console.log(`  ${r.name}`);

  console.log('\n--- SKIPPED AS DUPLICATE (already in catalogue) ---');
  for (const r of plan.skipDuplicate) {
    console.log(`  ${r.nameRu.padEnd(42)} == "${r.existing}" (${r.dist}m)`);
  }

  if (plan.skipSelfDup.length) {
    console.log('\n--- SKIPPED AS DUPLICATE WITHIN BATCH ---');
    for (const r of plan.skipSelfDup) console.log(`  ${r.nameRu}  (komoot also lists it as "${r.other}")`);
  }

  if (!APPLY) {
    console.log('\nDry run complete. Re-run with --apply to write these rows.');
  } else {
    let inserted = 0;
    for (const r of plan.insert) {
      const res = await sql`
        insert into poi (slug, name, category, geom, elevation_m, description,
                         factual_attrs, tier, status, source)
        values (${r.slug}, ${r.name}, ${r.category},
                st_setsrid(st_makepoint(${r.lng}, ${r.lat}), 4326),
                ${r.elevationM}, ${r.description},
                ${sql.json(r.factualAttrs)}, ${r.tier}, ${r.status}, 'komoot')
        on conflict (slug) do nothing
        returning id
      `;
      if (res.length > 0) inserted += 1;
    }
    console.log(`\nInserted ${inserted} rows (${plan.insert.length - inserted} hit an existing slug).`);

    const [{ total }] = await sql`select count(*)::int as total from poi`;
    const [{ komoot }] = await sql`select count(*)::int as komoot from poi where source = 'komoot'`;
    console.log(`Catalogue now: ${total} POIs total, ${komoot} from komoot.`);
  }
} finally {
  await sql.end();
}
