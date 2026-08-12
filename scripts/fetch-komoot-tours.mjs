// Fetch full tour detail + track geometry for the Sochi hike set from Komoot's
// public HAL API, then derive GeoJSON layers.
//
// Discovered endpoints (Accept: application/hal+json is mandatory - the default
// Accept gets a 406):
//
//   /v007/discover_tours/{id}?_embedded=coordinates,way_types,surfaces,directions
//       -> 3D track ({lat,lng,alt,t}), per-segment surface and way-type spans,
//          turn-by-turn directions, waypoint path with highlight references
//   /v007/smart_tours/{id}
//       -> difficulty grade with technical/fitness explanations, and the
//          surface / way-type breakdown as fractions of total distance
//   /v007/highlights/{id}
//       -> a named point of interest with its own coordinate
//
// Highlights are fetched once per unique id, not once per referencing tour:
// the same waterfall appears on a dozen routes, and re-fetching it a dozen
// times would be both slower and ruder to the origin.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const PARSED = 'C:/Progect/BigSochi/data/scraped/sochi/parsed';
const CACHE = 'C:/Progect/BigSochi/data/scraped/sochi/raw/komoot-api';
const API = 'https://api.komoot.de/v007';

// Politeness settings. This is a one-off pull of ~350 documents from a public
// API; four in flight with a small gap keeps it well under what a single
// browsing session would generate.
const CONCURRENCY = 4;
const DELAY_MS = 120;
const RETRIES = 3;

const HEADERS = {
  Accept: 'application/hal+json',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, label) {
  let lastErr;
  for (let attempt = 1; attempt <= RETRIES; attempt += 1) {
    try {
      const res = await fetch(url, { headers: HEADERS });
      if (res.status === 404) return { notFound: true };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { data: await res.json() };
    } catch (err) {
      lastErr = err;
      // Exponential backoff: a transient 5xx or a dropped socket should not
      // abort a 350-document run.
      if (attempt < RETRIES) await sleep(400 * 2 ** (attempt - 1));
    }
  }
  return { error: `${label}: ${lastErr?.message ?? 'unknown'}` };
}

/** Run tasks with a fixed worker pool; preserves input order in the output. */
async function pool(items, worker) {
  const out = new Array(items.length);
  let cursor = 0;
  const run = async () => {
    while (cursor < items.length) {
      const i = cursor;
      cursor += 1;
      out[i] = await worker(items[i], i);
      await sleep(DELAY_MS);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, run));
  return out;
}

// Komoot ships these as opaque enum codes; map to plain words so downstream
// consumers never have to know the prefix convention.
const strip = (s) => (typeof s === 'string' ? s.replace(/^(sf#|wt#|dh#|d#)/, '') : s);

mkdirSync(CACHE, { recursive: true });

// --- Load the route list produced by parse-sochi-hikes.mjs ------------------
const routesDoc = JSON.parse(readFileSync(join(PARSED, 'komoot-routes.json'), 'utf8'));
const routes = routesDoc.routes;
console.log(`Loaded ${routes.length} routes to enrich\n`);

// --- Stage 1: tour detail + geometry ---------------------------------------
console.log('Stage 1: tour detail + track geometry');
const errors = [];

const tours = await pool(routes, async (route, i) => {
  const cachePath = join(CACHE, `tour-${route.id}.json`);
  if (existsSync(cachePath)) {
    process.stdout.write(`\r  [${i + 1}/${routes.length}] ${route.id} (cached)      `);
    return JSON.parse(readFileSync(cachePath, 'utf8'));
  }

  const detailUrl = `${API}/discover_tours/${route.id}?_embedded=coordinates,way_types,surfaces,directions`;
  const [detail, smart] = await Promise.all([
    getJson(detailUrl, `detail ${route.id}`),
    getJson(`${API}/smart_tours/${route.id}`, `smart ${route.id}`),
  ]);

  if (detail.error) errors.push(detail.error);
  if (smart.error) errors.push(smart.error);

  const record = { id: route.id, detail: detail.data ?? null, smart: smart.data ?? null };
  writeFileSync(cachePath, JSON.stringify(record), 'utf8');
  process.stdout.write(`\r  [${i + 1}/${routes.length}] ${route.id} fetched        `);
  return record;
});
console.log(`\n  done (${errors.length} errors)\n`);

// --- Stage 2: unique highlights --------------------------------------------
// Waypoint references name a place; "poi:7zINO" and "special:back" do not.
// The two endpoints disagree on the prefix for the same entity: smart_tours
// emits a uniform "hl:", while discover_tours distinguishes "hls:" (segment)
// from "hlp:" (point). Both forms must be accepted or the segment highlights -
// which is most of the named terrain here - are silently dropped.
const HL_REF = /^(hl|hls|hlp):(\d+)$/;
const highlightIds = new Set();
for (const t of tours) {
  for (const path of [t?.smart?.path, t?.detail?.path]) {
    for (const p of path ?? []) {
      const m = typeof p.reference === 'string' ? HL_REF.exec(p.reference) : null;
      if (m) highlightIds.add(m[2]);
    }
  }
}
const hlList = [...highlightIds];
console.log(`Stage 2: ${hlList.length} unique highlights`);

const highlights = await pool(hlList, async (hid, i) => {
  const cachePath = join(CACHE, `highlight-${hid}.json`);
  if (existsSync(cachePath)) {
    process.stdout.write(`\r  [${i + 1}/${hlList.length}] ${hid} (cached)      `);
    return JSON.parse(readFileSync(cachePath, 'utf8'));
  }
  const r = await getJson(`${API}/highlights/${hid}`, `highlight ${hid}`);
  if (r.error) errors.push(r.error);
  const record = r.data ?? { id: hid, missing: true };
  writeFileSync(cachePath, JSON.stringify(record), 'utf8');
  process.stdout.write(`\r  [${i + 1}/${hlList.length}] ${hid} fetched        `);
  return record;
});
console.log(`\n  done\n`);

// --- Derive: enriched routes -----------------------------------------------
const byId = new Map(tours.filter(Boolean).map((t) => [String(t.id), t]));

const enriched = routes.map((route) => {
  const t = byId.get(route.id);
  const d = t?.detail;
  const s = t?.smart;
  const coords = d?._embedded?.coordinates?.items ?? [];

  const alts = coords.map((c) => c.alt).filter((a) => typeof a === 'number');

  return {
    ...route,
    // API values supersede the CSV where both exist: they carry full precision
    // and are what the tour actually is, not a rounded listing figure.
    distance_m: d?.distance ?? null,
    duration_s: d?.duration ?? null,
    elevation_up_m: d?.elevation_up ?? null,
    elevation_down_m: d?.elevation_down ?? null,
    start_point: d?.start_point ?? null,
    elevation_profile: alts.length
      ? {
          min_m: Number(Math.min(...alts).toFixed(1)),
          max_m: Number(Math.max(...alts).toFixed(1)),
          range_m: Number((Math.max(...alts) - Math.min(...alts)).toFixed(1)),
        }
      : null,
    difficulty_detail: s?.difficulty
      ? {
          grade: s.difficulty.grade,
          technical: strip(s.difficulty.explanationTechnical),
          fitness: strip(s.difficulty.explanationFitness),
        }
      : null,
    constitution: d?.constitution ?? null,
    surfaces: (s?.summary?.surfaces ?? []).map((x) => ({
      type: strip(x.type),
      fraction: Number(x.amount.toFixed(4)),
      metres: d?.distance ? Math.round(d.distance * x.amount) : null,
    })),
    way_types: (s?.summary?.waytypes ?? []).map((x) => ({
      type: strip(x.type),
      fraction: Number(x.amount.toFixed(4)),
      metres: d?.distance ? Math.round(d.distance * x.amount) : null,
    })),
    track_point_count: coords.length,
    highlight_refs: (d?.path ?? [])
      .map((p) => {
        const m = typeof p.reference === 'string' ? HL_REF.exec(p.reference) : null;
        return m
          ? { id: m[2], kind: m[1] === 'hlp' ? 'point' : 'segment', index: p.index }
          : null;
      })
      .filter(Boolean),
    // Access restrictions along the track, e.g. a stretch marked customers-only.
    // Directly useful for a planner: a route can be legal end to end and still
    // cross ground a stranger cannot walk through.
    restrictions: (d?.tour_information ?? [])
      .filter((info) => info.type === 'RESTRICTED')
      .flatMap((info) =>
        (info.segments ?? []).map((s) => ({
          from_index: s.from,
          to_index: s.to,
          reason: s.restriction_data?.restriction_reason ?? null,
        })),
      ),
    visitors: d?.visitors ?? null,
    rating_score: d?.rating_score ?? null,
    verified: d?.verified ?? null,
    map_image: d?.map_image?.src ?? null,
    komoot_api_urls: {
      detail: `${API}/discover_tours/${route.id}`,
      smart: `${API}/smart_tours/${route.id}`,
    },
  };
});

// --- Derive: GeoJSON track layer -------------------------------------------
const trackFeatures = tours.filter(Boolean).flatMap((t) => {
  const coords = t.detail?._embedded?.coordinates?.items ?? [];
  if (coords.length < 2) return [];
  const meta = routes.find((r) => r.id === String(t.id));
  return [
    {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        // GeoJSON position order is [lng, lat, elevation].
        coordinates: coords.map((c) => [c.lng, c.lat, c.alt ?? 0]),
      },
      properties: {
        id: String(t.id),
        name: t.detail?.name ?? meta?.title ?? null,
        sport: t.detail?.sport ?? 'hike',
        distance_m: t.detail?.distance ?? null,
        duration_s: t.detail?.duration ?? null,
        elevation_up_m: t.detail?.elevation_up ?? null,
        elevation_down_m: t.detail?.elevation_down ?? null,
        difficulty: t.smart?.difficulty?.grade ?? null,
        rating: meta?.rating ?? null,
        url: meta?.url ?? null,
      },
    },
  ];
});

// --- Derive: GeoJSON highlight (POI) layer ---------------------------------
// This is the layer the earlier scrape could not produce at all: named places
// WITH coordinates.
const hlUsage = new Map();
for (const r of enriched) {
  for (const ref of r.highlight_refs) {
    if (!hlUsage.has(ref.id)) hlUsage.set(ref.id, []);
    hlUsage.get(ref.id).push(r.id);
  }
}

// A highlight is either a POINT (a spot, carries `location`) or a SEGMENT (a
// stretch of trail, carries start/mid/end). For a segment the midpoint is the
// honest single-coordinate representative; keying only off `location` would
// silently drop every segment, which is most of the interesting terrain here.
const hlPoint = (h) => h.location ?? h.mid_point ?? h.start_point ?? null;

// `base_name` keeps the original bilingual label ("Cave (Пещера)") while `name`
// is komoot's auto-translation. The Russian side matters for a Russian product.
const russianPart = (base, en) => {
  if (typeof base !== 'string') return null;
  const m = /\(([^)]*[Ѐ-ӿ][^)]*)\)\s*$/.exec(base);
  if (m) return m[1].trim();
  if (/[Ѐ-ӿ]/.test(base) && base !== en) return base.trim();
  return null;
};

const poiFeatures = highlights
  .filter((h) => h && !h.missing && hlPoint(h))
  .map((h) => {
    const pt = hlPoint(h);
    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [pt.lng, pt.lat, pt.alt ?? 0] },
      properties: {
        id: String(h.id),
        name: h.name ?? null,
        name_ru: russianPart(h.base_name, h.name),
        base_name: h.base_name ?? null,
        category: h.category ?? null,
        categories: h.categories ?? [],
        sport: h.sport ?? null,
        highlight_type: h.type ?? null,
        score: h.score ?? null,
        poor_quality: h.poor_quality ?? null,
        // Segments also describe a length of trail; points do not.
        segment: h.type === 'highlight_segment'
          ? {
              distance_m: h.distance ?? null,
              elevation_up_m: h.elevation_up ?? null,
              elevation_down_m: h.elevation_down ?? null,
              start_point: h.start_point ?? null,
              end_point: h.end_point ?? null,
            }
          : null,
        used_by_routes: hlUsage.get(String(h.id)) ?? [],
        route_count: (hlUsage.get(String(h.id)) ?? []).length,
        url: `https://www.komoot.com/highlight/${h.id}`,
      },
    };
  })
  .sort((a, b) => b.properties.route_count - a.properties.route_count);

// --- Write -----------------------------------------------------------------
const meta = {
  source: 'komoot public HAL API (api.komoot.de/v007)',
  fetched: new Date().toISOString().slice(0, 10),
  endpoints: ['discover_tours/{id}?_embedded=...', 'smart_tours/{id}', 'highlights/{id}'],
  license_note:
    'Komoot tour + highlight content is user-generated and subject to komoot terms. Collected for internal analysis; do not redistribute verbatim.',
};

const write = (name, data) => {
  const p = join(PARSED, name);
  writeFileSync(p, JSON.stringify(data, null, 2), 'utf8');
  console.log(`  ${name}  (${(JSON.stringify(data).length / 1024 / 1024).toFixed(2)} MB)`);
};

console.log('Writing derived layers:');
write('komoot-routes-enriched.json', { meta, count: enriched.length, routes: enriched });
write('komoot-tracks.geojson', { type: 'FeatureCollection', meta, features: trackFeatures });
write('komoot-highlights.geojson', { type: 'FeatureCollection', meta, features: poiFeatures });

const totalPoints = trackFeatures.reduce((s, f) => s + f.geometry.coordinates.length, 0);
console.log('\nSummary:');
console.log(`  routes enriched : ${enriched.length}`);
console.log(`  tracks          : ${trackFeatures.length} (${totalPoints} 3D points)`);
console.log(`  highlights/POIs : ${poiFeatures.length} with coordinates`);
console.log(`  cache files     : ${readdirSync(CACHE).length}`);
if (errors.length) {
  console.log(`\n  errors (${errors.length}):`);
  for (const e of errors.slice(0, 15)) console.log(`    ${e}`);
}
