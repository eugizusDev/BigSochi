// Parse the Komoot Sochi hikes CSV export into structured JSON layers.
//
// Input is a hand-exported CSV (Russian headers, mixed ru/en difficulty values,
// semicolon-separated POI lists inside a quoted field). Output is three
// independent layers so downstream consumers can take only what they need:
// routes, POIs and trailheads.
//
// Written as a script rather than by hand because the file has quoted fields
// containing commas, and transcribing 104 rows manually is exactly the kind of
// work that silently introduces a wrong digit in an elevation figure.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const INPUT = process.argv[2] ?? 'C:/Users/1/Downloads/sochi_hikes_104.csv';
const OUT_DIR = process.argv[3] ?? 'C:/Progect/BigSochi/data/scraped/sochi/parsed';

/**
 * Minimal RFC4180 CSV parser.
 *
 * Hand-rolled rather than pulled from npm: this runs once against one known
 * file, and the format actually in use here is the strict subset - quoted
 * fields, doubled quotes for a literal quote, CRLF or LF line endings.
 */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        // A doubled quote inside a quoted field is a literal quote.
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }

  // Trailing field/row when the file does not end with a newline.
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Mixed ru/en source values -> the project's canonical difficulty scale. */
const DIFFICULTY = new Map([
  ['легкий', 'easy'],
  ['лёгкий', 'easy'],
  ['средний', 'moderate'],
  ['difficult', 'difficult'],
  ['сложный', 'difficult'],
]);

function normDifficulty(raw) {
  const key = raw.trim().toLowerCase();
  return DIFFICULTY.get(key) ?? null;
}

/** "2:56" -> 2.933 hours. Returns null on an unparseable value. */
function durationToHours(raw) {
  const m = /^(\d+):(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  return Number((Number(m[1]) + Number(m[2]) / 60).toFixed(3));
}

function num(raw) {
  const t = raw.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Ratings arrive as full float noise (4.857142925262451); 2dp is the truth. */
function rating(raw) {
  const n = num(raw);
  return n === null ? null : Number(n.toFixed(2));
}

function splitPois(raw) {
  return raw
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

const raw = readFileSync(INPUT, 'utf8').replace(/^﻿/, '');
const rows = parseCsv(raw);
const [header, ...body] = rows;

// Fail loudly if the export shape changed - a silently shifted column would
// write longitudes into the latitude field.
const EXPECTED_COLS = 16;
if (header.length !== EXPECTED_COLS) {
  throw new Error(`Unexpected column count: ${header.length}, expected ${EXPECTED_COLS}`);
}

const routes = body
  .filter((r) => r.length >= EXPECTED_COLS && r[1].trim() !== '')
  .map((r) => {
    const id = r[1].trim();
    return {
      id,
      index: num(r[0]),
      title: r[2].trim(),
      start: {
        name: r[3].trim(),
        lat: num(r[4]),
        lng: num(r[5]),
      },
      distance_km: num(r[6]),
      duration_h: durationToHours(r[7]),
      duration_raw: r[7].trim(),
      ascent_m: num(r[8]),
      descent_m: num(r[9]),
      difficulty: normDifficulty(r[10]),
      difficulty_raw: r[10].trim(),
      rating: rating(r[11]),
      rating_count: num(r[12]),
      visit_count: num(r[13]),
      pois: splitPois(r[14]),
      url: r[15].trim(),
      sport: 'hike',
      source: 'komoot',
    };
  });

// --- POI layer -------------------------------------------------------------
// Every distinct waypoint name across all routes, with the routes that pass it.
// Frequency is the useful signal: a name appearing on 15 routes is a landmark,
// one appearing once is usually a generic marker ("Parking", "Viewpoint").
const poiMap = new Map();
for (const route of routes) {
  for (const name of route.pois) {
    if (!poiMap.has(name)) {
      poiMap.set(name, { name, route_count: 0, route_ids: [], sample_start: null });
    }
    const entry = poiMap.get(name);
    entry.route_count += 1;
    entry.route_ids.push(route.id);
    // Nearest known coordinate: the trailhead of a route that visits it. Not
    // the POI's own position, but a usable bounding hint for later geocoding.
    if (entry.sample_start === null && route.start.lat !== null) {
      entry.sample_start = { lat: route.start.lat, lng: route.start.lng, via: route.start.name };
    }
  }
}

// Generic map furniture, not destinations. Kept in the data but flagged, so a
// consumer building a "things to see" list can drop them without guessing.
const GENERIC = new Set([
  'Parking', 'Viewpoint', 'Beach', 'Vershina', 'Каштан', 'Мегафон',
  'Крытая парковка', 'Автозаправочная станция', 'Посёлок', 'Гостиница',
]);

const pois = [...poiMap.values()]
  .map((p) => ({ ...p, generic: GENERIC.has(p.name) }))
  .sort((a, b) => b.route_count - a.route_count || a.name.localeCompare(b.name));

// --- Trailhead layer -------------------------------------------------------
// Distinct start points with coordinates. These ARE real coordinates from the
// source, unlike the POI names above.
const thMap = new Map();
for (const route of routes) {
  const key = route.start.name;
  if (!thMap.has(key)) {
    thMap.set(key, {
      name: key,
      coords: [],
      route_count: 0,
      route_ids: [],
      total_distance_km: 0,
    });
  }
  const t = thMap.get(key);
  t.route_count += 1;
  t.route_ids.push(route.id);
  t.total_distance_km += route.distance_km ?? 0;
  if (route.start.lat !== null) {
    t.coords.push({ lat: route.start.lat, lng: route.start.lng });
  }
}

const trailheads = [...thMap.values()]
  .map((t) => {
    // Several routes start from the same named place at slightly different
    // pins; the centroid is the stable representative point.
    const n = t.coords.length;
    const lat = n ? Number((t.coords.reduce((s, c) => s + c.lat, 0) / n).toFixed(6)) : null;
    const lng = n ? Number((t.coords.reduce((s, c) => s + c.lng, 0) / n).toFixed(6)) : null;
    return {
      name: t.name,
      lat,
      lng,
      pin_count: n,
      route_count: t.route_count,
      route_ids: t.route_ids,
      total_distance_km: Number(t.total_distance_km.toFixed(2)),
    };
  })
  .sort((a, b) => b.route_count - a.route_count || a.name.localeCompare(b.name));

// --- Stats -----------------------------------------------------------------
const withVal = (key) => routes.map((r) => r[key]).filter((v) => v !== null);
const sum = (a) => a.reduce((s, v) => s + v, 0);
const bounds = routes.filter((r) => r.start.lat !== null);

const stats = {
  route_count: routes.length,
  poi_name_count: pois.length,
  poi_named_destinations: pois.filter((p) => !p.generic).length,
  trailhead_count: trailheads.length,
  difficulty_breakdown: routes.reduce((acc, r) => {
    const k = r.difficulty ?? 'unknown';
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {}),
  distance_km: {
    total: Number(sum(withVal('distance_km')).toFixed(2)),
    min: Math.min(...withVal('distance_km')),
    max: Math.max(...withVal('distance_km')),
    mean: Number((sum(withVal('distance_km')) / withVal('distance_km').length).toFixed(2)),
  },
  ascent_m: {
    total: sum(withVal('ascent_m')),
    min: Math.min(...withVal('ascent_m')),
    max: Math.max(...withVal('ascent_m')),
    mean: Math.round(sum(withVal('ascent_m')) / withVal('ascent_m').length),
  },
  duration_h: {
    min: Math.min(...withVal('duration_h')),
    max: Math.max(...withVal('duration_h')),
  },
  rated_routes: routes.filter((r) => r.rating !== null).length,
  bbox: {
    minLat: Math.min(...bounds.map((r) => r.start.lat)),
    maxLat: Math.max(...bounds.map((r) => r.start.lat)),
    minLng: Math.min(...bounds.map((r) => r.start.lng)),
    maxLng: Math.max(...bounds.map((r) => r.start.lng)),
  },
};

const meta = {
  source: 'komoot.com discover - Sochi hikes',
  source_file: INPUT,
  parsed: '2026-08-10',
  license_note:
    'Scraped from public Komoot listing pages for internal analysis. Komoot tour content is user-generated and subject to komoot terms; do not redistribute verbatim.',
};

mkdirSync(OUT_DIR, { recursive: true });
const write = (name, data) => {
  const path = join(OUT_DIR, name);
  writeFileSync(path, JSON.stringify(data, null, 2), 'utf8');
  console.log(`  ${name}  (${(JSON.stringify(data).length / 1024).toFixed(1)} KB)`);
};

console.log(`Parsed ${routes.length} routes from ${INPUT}`);
write('komoot-routes.json', { meta, count: routes.length, routes });
write('komoot-pois.json', { meta, count: pois.length, pois });
write('komoot-trailheads.json', { meta, count: trailheads.length, trailheads });
write('komoot-stats.json', { meta, stats });

console.log('\nStats:');
console.log(JSON.stringify(stats, null, 2));
