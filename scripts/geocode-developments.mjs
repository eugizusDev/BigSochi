// Resolves the street addresses in data/developments.source.json to coordinates
// via Nominatim (OSM), writing data/developments.geocoded.json.
//
// Why a generated sidecar rather than coordinates typed into the source file:
// the research document ships addresses, not coordinates. Hand-placing ~40 pins
// would bake in invented precision that nobody can audit later. Geocoding makes
// every coordinate traceable to an OSM object id, and records HOW precisely it
// matched so the UI can be honest about it.
//
// Run: node scripts/geocode-developments.mjs
//      node scripts/geocode-developments.mjs --force   (ignore the cache)

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SOURCE = join(ROOT, 'data', 'developments.source.json');
const OUTPUT = join(ROOT, 'data', 'developments.geocoded.json');

// Nominatim's usage policy: max 1 request/second, and a User-Agent that
// identifies the application. Going faster gets the IP blocked, so the delay is
// a correctness requirement rather than politeness.
const RATE_LIMIT_MS = 1100;
const USER_AGENT = 'BigSochi/1.0 (developments layer geocoding; contact via repo)';

// Greater Sochi envelope. `bounded=1` makes this a hard filter, not a hint -
// without it "улица Ленина" resolves to whichever Lenin street OSM ranks
// highest worldwide, which is never the one we want.
const VIEWBOX = { west: 39.0, south: 43.3, east: 40.4, north: 44.1 };

// Match quality, ordered from most to least trustworthy. Stored per record so
// the map can distinguish "this is the building" from "this is the district".
const PRECISION = {
  EXACT: 'exact', // house-number level hit on the primary query
  STREET: 'street', // fell back to the street or locality query
  FAILED: 'failed', // nothing matched inside the bbox
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function buildUrl(query) {
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    limit: '1',
    addressdetails: '1',
    viewbox: `${VIEWBOX.west},${VIEWBOX.north},${VIEWBOX.east},${VIEWBOX.south}`,
    bounded: '1',
  });
  return `https://nominatim.openstreetmap.org/search?${params}`;
}

async function geocodeOnce(query) {
  const response = await fetch(buildUrl(query), {
    headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'ru' },
  });
  if (!response.ok) {
    throw new Error(`Nominatim ${response.status} for "${query}"`);
  }
  const results = await response.json();
  const hit = results[0];
  if (!hit) {
    return null;
  }
  return {
    lng: Number(hit.lon),
    lat: Number(hit.lat),
    osmType: hit.osm_type,
    osmId: hit.osm_id,
    displayName: hit.display_name,
    // A house-number in the response means the geocoder landed on an address
    // point or building, not merely the street centreline.
    hasHouseNumber: Boolean(hit.address?.house_number),
  };
}

// Try the precise query first, then the coarser fallback. Returns the hit plus
// the precision grade that describes which query produced it.
async function geocode(primaryQuery, fallbackQuery) {
  const primary = await geocodeOnce(primaryQuery);
  if (primary) {
    return {
      ...primary,
      precision: primary.hasHouseNumber ? PRECISION.EXACT : PRECISION.STREET,
      matchedQuery: primaryQuery,
    };
  }

  if (!fallbackQuery) {
    return { precision: PRECISION.FAILED, matchedQuery: null };
  }

  await sleep(RATE_LIMIT_MS);
  const fallback = await geocodeOnce(fallbackQuery);
  if (fallback) {
    return { ...fallback, precision: PRECISION.STREET, matchedQuery: fallbackQuery };
  }
  return { precision: PRECISION.FAILED, matchedQuery: null };
}

// Reuse previous results so a re-run after editing one record does not replay
// forty requests against a rate-limited public service.
async function loadCache(force) {
  if (force || !existsSync(OUTPUT)) {
    return new Map();
  }
  try {
    const previous = JSON.parse(await readFile(OUTPUT, 'utf8'));
    const entries = [...(previous.developers ?? []), ...(previous.developments ?? [])]
      .filter((r) => r.geo && r.geo.precision !== PRECISION.FAILED)
      .map((r) => [`${r.kind}:${r.slug}:${r.query}`, r.geo]);
    return new Map(entries);
  } catch {
    return new Map();
  }
}

// A footprint traced for the 3D tour marks the real buildings; an address query
// often lands on a neighbour or on the wrong end of a long avenue.
async function tracedLocation(slug) {
  const file = join(ROOT, 'data', 'development-plans', `${slug}.json`);
  if (!existsSync(file)) return null;
  const { level, origin } = JSON.parse(await readFile(file, 'utf8'));
  if (level === 'schematic') return null;
  return {
    lng: origin.lng,
    lat: origin.lat,
    precision: PRECISION.EXACT,
    matchedQuery: `data/development-plans/${slug}.json`,
  };
}

async function resolveAll(items, kind, cache, stats) {
  const out = [];
  for (const item of items) {
    const query = kind === 'developer' ? item.officeQuery : item.addressQuery;
    const fallback = kind === 'developer' ? null : item.fallbackQuery;
    const cacheKey = `${kind}:${item.slug}:${query}`;

    const traced = kind === 'development' ? await tracedLocation(item.slug) : null;
    if (traced) {
      stats[PRECISION.EXACT] += 1;
      out.push({ kind, slug: item.slug, query, geo: traced });
      continue;
    }

    const cached = cache.get(cacheKey);
    if (cached) {
      stats.cached += 1;
      out.push({ kind, slug: item.slug, query, geo: cached });
      continue;
    }

    process.stdout.write(`  ${item.slug} ... `);
    let geo;
    try {
      geo = await geocode(query, fallback);
    } catch (error) {
      geo = { precision: PRECISION.FAILED, matchedQuery: null, error: String(error.message) };
    }

    if (geo.precision === PRECISION.FAILED) {
      stats.failed += 1;
      process.stdout.write('FAILED\n');
    } else {
      stats[geo.precision] += 1;
      process.stdout.write(`${geo.precision} (${geo.lat.toFixed(5)}, ${geo.lng.toFixed(5)})\n`);
    }

    out.push({ kind, slug: item.slug, query, geo });
    await sleep(RATE_LIMIT_MS);
  }
  return out;
}

async function main() {
  const force = process.argv.includes('--force');
  const source = JSON.parse(await readFile(SOURCE, 'utf8'));
  const cache = await loadCache(force);
  const stats = { exact: 0, street: 0, failed: 0, cached: 0 };

  console.log(`Geocoding ${source.developers.length} developer offices...`);
  const developers = await resolveAll(source.developers, 'developer', cache, stats);

  console.log(`Geocoding ${source.developments.length} developments...`);
  const developments = await resolveAll(source.developments, 'development', cache, stats);

  await writeFile(
    OUTPUT,
    `${JSON.stringify(
      {
        $comment:
          'GENERATED by scripts/geocode-developments.mjs - do not hand-edit. Coordinates from OpenStreetMap/Nominatim (ODbL). Re-run the script to refresh.',
        generatedFrom: 'data/developments.source.json',
        attribution: 'Data (c) OpenStreetMap contributors, ODbL 1.0',
        stats,
        developers,
        developments,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  console.log(
    `\nDone: ${stats.exact} exact, ${stats.street} street-level, ${stats.failed} failed, ${stats.cached} from cache`,
  );
  console.log(`Written to ${OUTPUT}`);

  if (stats.failed > 0) {
    console.warn(
      `\n${stats.failed} address(es) did not resolve. They are recorded with precision="failed" and are SKIPPED by the seed - fix the query in the source file and re-run.`,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
